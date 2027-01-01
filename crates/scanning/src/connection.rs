// SPDX-License-Identifier: AGPL-3.0-or-later
//! One request to the scanner and its answer.
//!
//! Each request has a connection of its own. So it is always clear whether a scanner has got it: with a connection that is used again, a request for
//! the next page could be lost together with the page.

use crate::{CertificateMark, Error, Limits, Result, SignIn, address::Address, tls};
use bytes::{Bytes, BytesMut};
use http::{
    HeaderName, HeaderValue, Method, Request, StatusCode,
    header::{AUTHORIZATION, CONNECTION, CONTENT_TYPE, HOST, LOCATION, SERVER},
};
use http_body_util::{BodyExt, Full};
use hyper::{
    body::{Body, Incoming},
    client::conn::http1,
};
use hyper_util::rt::TokioIo;
use std::time::Duration;
use tokio::{
    io::{AsyncRead, AsyncWrite},
    time::timeout,
};
use tokio_rustls::TlsConnector;

/// Room for the lines before the content of an answer. That some hundred bytes are usual is not verified for scanners.
const MOST_BEFORE_CONTENT: usize = 64 * 1024;

/// How the scanner is called in the `Host` line.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) enum Called {
    /// By its address, with the port only if it isn't the usual one.
    #[default]
    Usual,
    /// By its address, always with the port. sane-airscan: for scanners of Epson.
    WithPort,
    /// `localhost`. Known from sane-airscan for some scanners of HP, not verified on a device. It is only a word in the request, which
    /// goes to the address from Setup all the same.
    Localhost,
}

/// What is wanted of the content of an answer that says yes.
#[derive(Clone, Copy, Debug)]
pub(crate) enum Content {
    /// Nothing; it isn't read.
    Ignored,
    /// All of it, if it has no more bytes than this.
    UpTo(usize),
}

/// An answer. Its content is there only if the scanner said yes.
pub(crate) struct Answer {
    pub status: StatusCode,
    pub location: Option<String>,
    /// The name of its web server.
    pub server: Option<String>,
    pub content: Bytes,
}

/// The way to one scanner.
pub(crate) struct Connection {
    pub address: Address,
    sign_in: Option<HeaderValue>,
    tls: Option<TlsConnector>,
    limits: Limits,
}

impl Connection {
    pub fn new(address: Address, sign_in: Option<&SignIn>, mark: Option<CertificateMark>, limits: Limits) -> Result<Self> {
        // Before anything else, so that they never cross the network unlocked.
        if sign_in.is_some() && !address.https {
            return Err(Error::SignInWithoutHttps);
        }
        let tls = match (address.https, mark) {
            (true, None) => return Err(Error::CertificateNotMarked),
            (true, mark) => Some(tls::connector(mark)?),
            // A mark beside an address without HTTPS: someone expects a locked connection that there wouldn't be.
            (false, Some(_)) => return Err(Error::BadEntry),
            (false, None) => None,
        };
        Ok(Self { address, sign_in: sign_in.map(SignIn::header).transpose()?, tls, limits })
    }

    /// Asks the scanner. `time` is for all after connecting.
    pub async fn ask(&self, method: Method, path: &str, sent: Option<String>, called: Called, wanted: Content, time: Duration) -> Result<Answer> {
        let host = match called {
            Called::Usual => self.address.host_line(false),
            Called::WithPort => self.address.host_line(true),
            Called::Localhost => "localhost".to_owned(),
        };
        let mut request = Request::builder().method(method).uri(path).header(HOST, host).header(CONNECTION, "close");
        if let Some(sign_in) = &self.sign_in {
            request = request.header(AUTHORIZATION, sign_in);
        }
        if sent.is_some() {
            request = request.header(CONTENT_TYPE, "text/xml");
        }
        let request = request.body(Full::from(sent.unwrap_or_default())).map_err(|_| Error::BadEntry)?;
        let answer = if let Some(connector) = &self.tls {
            let stream = tls::connect(&self.address, connector, &self.limits).await?;
            timeout(time, talk(stream, request, wanted)).await
        } else {
            let stream = tls::reach(&self.address, &self.limits).await?;
            timeout(time, talk(stream, request, wanted)).await
        };
        answer.map_err(|_| Error::TookTooLong)?
    }
}

async fn talk<S>(stream: S, request: Request<Full<Bytes>>, wanted: Content) -> Result<Answer>
where
    S: AsyncRead + AsyncWrite + Unpin,
{
    let (mut sender, connection) =
        http1::Builder::new().max_buf_size(MOST_BEFORE_CONTENT).handshake(TokioIo::new(stream)).await.map_err(|error| why(&error))?;
    let exchange = async {
        let answer = sender.send_request(request).await.map_err(|error| why(&error))?;
        let line = |name: HeaderName| answer.headers().get(name).and_then(|value| value.to_str().ok()).map(str::to_owned);
        let (status, location, server) = (answer.status(), line(LOCATION), line(SERVER));
        let content = match wanted {
            Content::UpTo(most) if status.is_success() => read(answer.into_body(), most).await?,
            // sane-airscan: the Kyocera ECOSYS M6526cdn ends the connection right after the lines of its answer to a new job, so no content is
            // waited for.
            _ => Bytes::new(),
        };
        Ok::<_, Error>(Answer { status, location, server, content })
    };
    // Both in one task, so that leaving this function ends the connection.
    tokio::pin!(exchange, connection);
    tokio::select! {
        biased;
        answer = &mut exchange => answer,
        // The connection is done, and what it has read is waiting to be taken.
        _ = &mut connection => exchange.await,
    }
}

async fn read(mut content: Incoming, most: usize) -> Result<Bytes> {
    // So that what announces itself as too large isn't even begun.
    if content.size_hint().lower() > u64::try_from(most).unwrap_or(u64::MAX) {
        return Err(Error::TooLarge);
    }
    let mut all = BytesMut::new();
    while let Some(part) = content.frame().await {
        if let Ok(part) = part.map_err(|error| why(&error))?.into_data() {
            if part.len() > most - all.len() {
                return Err(Error::TooLarge);
            }
            all.extend_from_slice(&part);
        }
    }
    Ok(all.freeze())
}

/// A head that is too large is "not understood" too: hyper tells the two apart only for servers.
fn why(error: &hyper::Error) -> Error {
    if error.is_parse() { Error::NotUnderstood } else { Error::ConnectionLost }
}
