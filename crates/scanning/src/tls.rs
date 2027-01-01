// SPDX-License-Identifier: AGPL-3.0-or-later
//! HTTPS with a certificate that nobody has signed: only the one marked in Setup is accepted.

use crate::{Error, Limits, Result, address::Address};
use ring::digest::{SHA256, digest};
use std::{
    fmt, io,
    net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr},
    str::FromStr,
    sync::Arc,
};
use tokio::{
    net::{TcpStream, UdpSocket, lookup_host},
    time::{Instant, timeout_at},
};
use tokio_rustls::{
    TlsConnector,
    client::TlsStream,
    rustls::{
        self, CertificateError, ClientConfig, DigitallySignedStruct, SignatureScheme,
        client::{
            Resumption,
            danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier},
        },
        crypto::{self, CryptoProvider, verify_tls12_signature, verify_tls13_signature},
        pki_types::{CertificateDer, ServerName, UnixTime},
    },
};

/// The mark of a certificate: the SHA-256 of all of it.
///
/// It is written as 32 pairs of hexadecimal digits with colons between them, as browsers show it. It is no secret.
#[derive(Clone, Copy, PartialEq, Eq, Hash)]
pub struct CertificateMark([u8; 32]);

impl CertificateMark {
    fn of(certificate: &CertificateDer<'_>) -> Option<Self> {
        digest(&SHA256, certificate).as_ref().try_into().ok().map(Self)
    }
}

impl fmt::Display for CertificateMark {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        for (place, byte) in self.0.iter().enumerate() {
            write!(f, "{}{byte:02X}", if place == 0 { "" } else { ":" })?;
        }
        Ok(())
    }
}

impl fmt::Debug for CertificateMark {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "CertificateMark({self})")
    }
}

impl FromStr for CertificateMark {
    type Err = Error;

    /// Reads a mark with or without colons and spaces, in large or small letters.
    fn from_str(text: &str) -> Result<Self> {
        let digits: Option<Vec<u8>> =
            text.chars().filter(|c| *c != ':' && !c.is_whitespace()).map(|c| c.to_digit(16).and_then(|digit| u8::try_from(digit).ok())).collect();
        let digits = digits.filter(|digits| digits.len() == 64).ok_or(Error::BadEntry)?;
        let mut mark = [0; 32];
        for (byte, pair) in mark.iter_mut().zip(digits.chunks_exact(2)) {
            *byte = pair.iter().fold(0, |sum, digit| sum * 16 + digit);
        }
        Ok(Self(mark))
    }
}

/// Fetches the mark of the certificate at an HTTPS address, for Setup to show to a person who compares and accepts it.
///
/// Nothing secret is sent: the connection is made and ended again without a request. The answer says only who is there now. Whether that is the
/// scanner, the person decides, best by comparing the mark with the one the scanner shows itself (not verified that scanners show one).
pub async fn certificate_mark(address: &str, limits: &Limits) -> Result<CertificateMark> {
    let address = Address::parse(address)?;
    if !address.https {
        return Err(Error::BadEntry);
    }
    let stream = connect(&address, &connector(None)?, limits).await?;
    let (_, connection) = stream.get_ref();
    connection.peer_certificates().and_then(<[_]>::first).and_then(CertificateMark::of).ok_or(Error::NoSecureConnection)
}

/// ring, the library for the mathematics in all parts of the app (docs/decisions.md, "Building blocks").
#[expect(
    deprecated,
    reason = "ring has no key exchange that withstands quantum computers; both ends of this connection stand in the practice's own network"
)]
fn provider() -> Arc<CryptoProvider> {
    Arc::new(crypto::ring::default_provider())
}

/// What makes locked connections. Without a mark it accepts every certificate; that is only for [`certificate_mark`].
pub(crate) fn connector(mark: Option<CertificateMark>) -> Result<TlsConnector> {
    let provider = provider();
    let mut config = ClientConfig::builder_with_provider(Arc::clone(&provider))
        .with_safe_default_protocol_versions()
        .map_err(|_| Error::NoSecureConnection)?
        .dangerous()
        .with_custom_certificate_verifier(Arc::new(OneCertificate { mark, provider }))
        .with_no_client_auth();
    // So that each connection shows its certificate and is compared.
    config.resumption = Resumption::disabled();
    Ok(TlsConnector::from(Arc::new(config)))
}

/// Connects and makes the locked connection, all within the time for connecting.
pub(crate) async fn connect(address: &Address, connector: &TlsConnector, limits: &Limits) -> Result<TlsStream<TcpStream>> {
    let end = Instant::now() + limits.connecting;
    let name = ServerName::try_from(address.bare_host().to_owned()).map_err(|_| Error::BadEntry)?;
    let stream = reach(address, limits).await?;
    timeout_at(end, connector.connect(name, stream)).await.map_err(|_| Error::TookTooLong)?.map_err(|error| why(&error))
}

/// Connects without a lock.
pub(crate) async fn reach(address: &Address, limits: &Limits) -> Result<TcpStream> {
    let end = Instant::now() + limits.connecting;
    // A scanner that is switched off doesn't answer at all, so here running out of time means that it can't be reached.
    timeout_at(end, find(address, limits)).await.map_err(|_| Error::NotReachable)?
}

/// Looks up the name and connects to exactly what was found, if it may be a scanner. So no name can lead elsewhere between looking and connecting.
async fn find(address: &Address, limits: &Limits) -> Result<TcpStream> {
    let mut error = Error::NotPrivate;
    for found in lookup_host((address.bare_host(), address.port)).await.map_err(|_| Error::NotReachable)? {
        let may = is_private(found.ip()) && !is_own(found).await || limits.this_computer_too && found.ip().is_loopback();
        if may {
            match TcpStream::connect(found).await {
                Ok(stream) => return Ok(stream),
                Err(_) => error = Error::NotReachable,
            }
        }
    }
    Err(error)
}

/// The networks of RFC 1918 and RFC 4193. A scanner isn't anywhere else, and the web server must not be led anywhere else.
fn is_private(ip: IpAddr) -> bool {
    match ip.to_canonical() {
        IpAddr::V4(ip) => ip.is_private(),
        IpAddr::V6(ip) => ip.is_unique_local(),
    }
}

/// Whether this computer would be talking to itself. Connecting UDP sends nothing; it only chooses the own address for the way there.
async fn is_own(found: SocketAddr) -> bool {
    let any: IpAddr = if found.is_ipv4() { Ipv4Addr::UNSPECIFIED.into() } else { Ipv6Addr::UNSPECIFIED.into() };
    let Ok(socket) = UdpSocket::bind((any, 0)).await else { return false };
    socket.connect(found).await.is_ok() && socket.local_addr().is_ok_and(|own| own.ip().to_canonical() == found.ip().to_canonical())
}

fn why(error: &io::Error) -> Error {
    match error.get_ref().and_then(|inner| inner.downcast_ref::<rustls::Error>()) {
        Some(rustls::Error::InvalidCertificate(CertificateError::ApplicationVerificationFailure)) => Error::CertificateChanged,
        Some(_) => Error::NoSecureConnection,
        None => Error::ConnectionLost,
    }
}

/// Accepts the marked certificate, whatever name, date and signer it has, and only from someone who has its key.
#[derive(Debug)]
struct OneCertificate {
    mark: Option<CertificateMark>,
    provider: Arc<CryptoProvider>,
}

impl ServerCertVerifier for OneCertificate {
    fn verify_server_cert(
        &self,
        end_entity: &CertificateDer<'_>,
        _intermediates: &[CertificateDer<'_>],
        _server_name: &ServerName<'_>,
        _ocsp_response: &[u8],
        _now: UnixTime,
    ) -> std::result::Result<ServerCertVerified, rustls::Error> {
        match self.mark {
            Some(mark) if CertificateMark::of(end_entity) != Some(mark) => Err(CertificateError::ApplicationVerificationFailure.into()),
            _ => Ok(ServerCertVerified::assertion()),
        }
    }

    fn verify_tls12_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> std::result::Result<HandshakeSignatureValid, rustls::Error> {
        verify_tls12_signature(message, cert, dss, &self.provider.signature_verification_algorithms)
    }

    fn verify_tls13_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> std::result::Result<HandshakeSignatureValid, rustls::Error> {
        verify_tls13_signature(message, cert, dss, &self.provider.signature_verification_algorithms)
    }

    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        self.provider.signature_verification_algorithms.supported_schemes()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_private_networks_have_scanners() {
        for ip in ["10.1.2.3", "172.16.0.1", "172.31.255.254", "192.168.1.20", "fd12::20", "::ffff:192.168.1.20"] {
            assert!(is_private(ip.parse().expect("an address")), "{ip}");
        }
        for ip in [
            "127.0.0.1",
            "0.0.0.0",
            "169.254.169.254",
            "172.32.0.1",
            "192.0.2.20",
            "224.0.0.251",
            "::1",
            "::",
            "fe80::1",
            "2001:db8::1",
            "::ffff:127.0.0.1",
        ] {
            assert!(!is_private(ip.parse().expect("an address")), "{ip}");
        }
    }

    #[test]
    fn a_mark_is_written_as_it_is_read() {
        // The SHA-256 of "abc", from FIPS 180-4.
        let text = "BA:78:16:BF:8F:01:CF:EA:41:41:40:DE:5D:AE:22:23:B0:03:61:A3:96:17:7A:9C:B4:10:FF:61:F2:00:15:AD";
        let mark = CertificateMark::of(&CertificateDer::from_slice(b"abc")).expect("a mark");
        assert_eq!(mark.to_string(), text);
        assert_eq!(text.parse(), Ok(mark));
        assert_eq!(text.replace(':', " ").to_lowercase().parse(), Ok(mark));
        for bad in ["", "BA", &text[1..], &format!("{text}:00"), &text.replace('F', "G")] {
            assert_eq!(bad.parse::<CertificateMark>(), Err(Error::BadEntry), "{bad}");
        }
    }
}
