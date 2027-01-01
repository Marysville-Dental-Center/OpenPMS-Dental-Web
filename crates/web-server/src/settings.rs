// SPDX-License-Identifier: AGPL-3.0-or-later
//! What the server must know to start. Everything else is a setting of the practice in Open PMS.

use crate::{
    listen::Certificate,
    sign_in::{Directory, Tickets, Ways},
};
use rustls::{
    ClientConfig, RootCertStore,
    pki_types::{CertificateDer, pem::PemObject},
};
use std::{env, error::Error, net::SocketAddr, path::PathBuf, sync::Arc};

type Fault = Box<dyn Error + Send + Sync>;

pub struct Settings {
    pub listen: SocketAddr,
    /// The names, with their port, under which browsers may ask. Another name in a request is a trick.
    pub names: Vec<String>,
    pub https: Option<Arc<Certificate>>,
    pub ways: Ways,
    /// The file with the pairings of helpers. Without it none can come in.
    #[cfg(feature = "helper")]
    pub helpers: Option<PathBuf>,
    /// `https://name:port`
    pub api: String,
    pub authority: PathBuf,
    pub certificate: PathBuf,
    pub key: PathBuf,
}

fn given(name: &str) -> Option<String> {
    env::var(name).ok().filter(|value| !value.trim().is_empty())
}

fn needed(name: &str) -> Result<String, Fault> {
    given(name).ok_or_else(|| format!("{name} is missing (docs/web-server.md, \"Starting it\")").into())
}

impl Settings {
    pub fn read() -> Result<Self, Fault> {
        let listen: SocketAddr = given("OPENPMS_WEB_LISTEN").as_deref().unwrap_or("127.0.0.1:8080").parse()?;
        let https = match given("OPENPMS_WEB_CERTIFICATE") {
            Some(chain) => Some(Certificate::read(chain.into(), needed("OPENPMS_WEB_KEY")?.into())?),
            None => None,
        };
        may_listen(listen, https.is_some(), cfg!(feature = "trial"))?;
        let names = match given("OPENPMS_WEB_NAMES") {
            Some(names) => names,
            None if https.is_some() => return Err("OPENPMS_WEB_NAMES is missing: the name that stands in the browsers' address line.".into()),
            None => format!("127.0.0.1:{0},localhost:{0}", listen.port()),
        };
        let names: Vec<_> = names.split(',').map(|name| name.trim().to_ascii_lowercase()).collect();
        let host = names.first().and_then(|name| name.split(':').next()).unwrap_or_default();
        let ways = Ways { directory: directory()?, tickets: tickets(host)?, ..Ways::default() };
        #[cfg(feature = "helper")]
        let helpers = given("OPENPMS_WEB_HELPERS").map(PathBuf::from);
        #[cfg(feature = "helper")]
        if helpers.is_some() && https.is_none() {
            return Err("OPENPMS_WEB_HELPERS needs HTTPS: a helper checks the server's certificate.".into());
        }
        Ok(Self {
            #[cfg(feature = "helper")]
            helpers,
            listen,
            https,
            ways,
            names,
            api: needed("OPENPMS_API_ADDRESS")?,
            authority: needed("OPENPMS_API_AUTHORITY")?.into(),
            certificate: needed("OPENPMS_API_CERTIFICATE")?.into(),
            key: needed("OPENPMS_API_KEY")?.into(),
        })
    }
}

/// Other computers reach the server only with HTTPS, and a test build never.
fn may_listen(listen: SocketAddr, has_https: bool, is_trial: bool) -> Result<(), Fault> {
    if listen.ip().is_loopback() {
        Ok(())
    } else if is_trial {
        Err("This is a test build, in which anybody can sign in as anybody. It listens only on this computer itself (127.0.0.1).".into())
    } else if has_https {
        Ok(())
    } else {
        Err("Without HTTPS the server listens only on this computer itself (127.0.0.1). OPENPMS_WEB_CERTIFICATE and OPENPMS_WEB_KEY are missing."
            .into())
    }
}

/// The practice's directory, for name and password.
fn directory() -> Result<Option<Directory>, Fault> {
    let Some(addresses) = given("OPENPMS_DIRECTORY_ADDRESS") else { return Ok(None) };
    let file = needed("OPENPMS_DIRECTORY_AUTHORITY")?;
    let mut roots = RootCertStore::empty();
    for certificate in CertificateDer::pem_file_iter(&file).map_err(|e| format!("{file}: {e}"))? {
        roots.add(certificate.map_err(|e| format!("{file}: {e}"))?)?;
    }
    if roots.is_empty() {
        return Err(format!("{file}: no certificate in it").into());
    }
    let tls = ClientConfig::builder_with_provider(api_client::provider())
        .with_safe_default_protocol_versions()?
        .with_root_certificates(roots)
        .with_no_client_auth();
    let addresses: Vec<_> = addresses.split(',').map(str::trim).collect();
    let directory = windows_sign_in::Directory::new(&addresses, &needed("OPENPMS_DIRECTORY_DOMAIN")?, Arc::new(tls))?;
    Ok(Some(Box::new(move |account, password| {
        let directory = directory.clone();
        Box::pin(async move { directory.check(&account, &password).await })
    })))
}

/// The browsers' tickets, if the server has a key for them.
fn tickets(host: &str) -> Result<Option<Tickets>, Fault> {
    let Some(realm) = given("OPENPMS_KERBEROS_REALM") else { return Ok(None) };
    #[cfg(feature = "kerberos")]
    {
        let door = windows_sign_in::Door::open(host).map_err(|e| format!("No key for HTTP/{host} in the key table (KRB5_KTNAME): {e}"))?;
        let check = move |ticket: &[u8]| door.check(ticket).map(|passed| crate::sign_in::Shown { account: passed.account, proof: passed.proof });
        Ok(Some(Tickets { realm, check: Box::new(check) }))
    }
    #[cfg(not(feature = "kerberos"))]
    {
        let _ = (host, realm);
        Err("This program was built without Kerberos (the feature `kerberos`), so OPENPMS_KERBEROS_REALM can't be used.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn other_computers_need_https_and_never_reach_a_test_build() {
        let (own, all) = (SocketAddr::from(([127, 0, 0, 1], 8080)), SocketAddr::from(([0, 0, 0, 0], 443)));
        for (listen, has_https, is_trial, may) in
            [(own, false, false, true), (own, false, true, true), (all, false, false, false), (all, true, false, true), (all, true, true, false)]
        {
            assert_eq!(may_listen(listen, has_https, is_trial).is_ok(), may, "{listen} {has_https} {is_trial}");
        }
    }
}
