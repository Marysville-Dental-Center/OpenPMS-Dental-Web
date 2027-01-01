// SPDX-License-Identifier: AGPL-3.0-or-later
//! One scanner from the list in Setup.

use crate::{
    Capabilities, CertificateMark, Error, Limits, Result, ScanJob, ScanSettings, Status,
    address::Address,
    connection::{Answer, Called, Connection, Content},
};
use http::{HeaderValue, Method, StatusCode};
use std::{fmt, sync::Arc};
use tokio::time::sleep;

/// What Setup has about one scanner.
#[derive(Clone)]
pub struct Entry {
    /// What people call it.
    pub name: String,
    /// `http://` or `https://`, its host, and its port and path where they aren't the usual ones.
    pub address: String,
    /// For a scanner that asks who is there. It needs an HTTPS address.
    pub sign_in: Option<SignIn>,
    /// The mark of its certificate. An HTTPS address needs one, and one without HTTPS can't have one.
    pub certificate: Option<CertificateMark>,
}

impl fmt::Debug for Entry {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        // Somebody may have typed a name and password into the address. Such an address can't be used, and it isn't shown either.
        let address = Address::parse(&self.address).map_or("(can't be used)", |_| self.address.as_str());
        f.debug_struct("Entry")
            .field("name", &self.name)
            .field("address", &address)
            .field("sign_in", &self.sign_in)
            .field("certificate", &self.certificate)
            .finish()
    }
}

/// Name and password for a scanner. Neither is ever shown, not even in a `Debug` output.
///
/// They are sent with each request to the address they stand beside, and only there. An address without HTTPS is refused with them.
#[derive(Clone)]
pub struct SignIn {
    name: String,
    password: String,
}

impl SignIn {
    /// Name and password as they are typed.
    pub fn new(name: impl Into<String>, password: impl Into<String>) -> Self {
        Self { name: name.into(), password: password.into() }
    }

    /// The line for the request (HTTP Basic). Another way to sign in isn't supported. Which way scanners want is not verified; sane-airscan has none.
    pub(crate) fn header(&self) -> Result<HeaderValue> {
        // A colon would end the name.
        if self.name.contains(':') || self.name.chars().chain(self.password.chars()).any(char::is_control) {
            return Err(Error::BadEntry);
        }
        let mut line =
            HeaderValue::try_from(format!("Basic {}", base64(format!("{}:{}", self.name, self.password).as_bytes()))).map_err(|_| Error::BadEntry)?;
        line.set_sensitive(true);
        Ok(line)
    }
}

impl fmt::Debug for SignIn {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("SignIn(hidden)")
    }
}

fn base64(bytes: &[u8]) -> String {
    const SIGNS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut text = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for three in bytes.chunks(3) {
        let bits = (0..3).fold(0, |bits, place| (bits << 8) | usize::from(three.get(place).copied().unwrap_or(0)));
        for place in 0..4 {
            text.push(if place <= three.len() { char::from(SIGNS[(bits >> (18 - 6 * place)) & 63]) } else { '=' });
        }
    }
    text
}

/// One scanner that can be asked. Copies of it share everything.
#[derive(Clone)]
pub struct Scanner {
    inner: Arc<Inner>,
}

struct Inner {
    name: String,
    connection: Connection,
    limits: Limits,
}

impl fmt::Debug for Scanner {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Scanner").field("name", &self.inner.name).field("address", &self.inner.connection.address).finish_non_exhaustive()
    }
}

impl Scanner {
    /// Takes an entry from Setup. Nothing is sent yet.
    pub fn new(entry: &Entry, limits: Limits) -> Result<Self> {
        let address = Address::parse(&entry.address)?;
        let connection = Connection::new(address, entry.sign_in.as_ref(), entry.certificate, limits.clone())?;
        Ok(Self { inner: Arc::new(Inner { name: entry.name.clone(), connection, limits }) })
    }

    /// What people call it.
    pub fn name(&self) -> &str {
        &self.inner.name
    }

    pub(crate) fn limits(&self) -> &Limits {
        &self.inner.limits
    }

    pub(crate) fn address(&self) -> &Address {
        &self.inner.connection.address
    }

    /// Asks what it can do. One that says "not yet" is asked again a few times; that scanners say so to this question is not verified.
    pub async fn capabilities(&self) -> Result<Capabilities> {
        let mut tries = 1;
        loop {
            let answer = self.get("ScannerCapabilities", Called::Usual).await?;
            if answer.status.is_success() {
                return Capabilities::read(&answer.content, answer.server.as_deref());
            }
            if !not_yet(answer.status) || tries >= self.limits().tries_to_start {
                return Err(refusal(answer.status));
            }
            tries += 1;
            sleep(self.limits().pause).await;
        }
    }

    /// Asks what it is doing now.
    pub async fn status(&self) -> Result<Status> {
        self.status_called(Called::Usual).await
    }

    pub(crate) async fn status_called(&self, called: Called) -> Result<Status> {
        let answer = self.get("ScannerStatus", called).await?;
        if answer.status.is_success() { Status::read(&answer.content) } else { Err(refusal(answer.status)) }
    }

    /// Starts a scan. The settings must be among what the scanner has said it can do.
    ///
    /// If this is left in the middle, a job that was made all the same is ended at the scanner. It must run inside tokio.
    pub async fn start(&self, capabilities: &Capabilities, settings: &ScanSettings) -> Result<ScanJob> {
        ScanJob::start(self, capabilities, settings).await
    }

    async fn get(&self, name: &str, called: Called) -> Result<Answer> {
        let content = Content::UpTo(self.limits().answer_size);
        self.ask(Method::GET, &self.address().path(name), None, called, content).await
    }

    /// Any request that isn't for a page.
    pub(crate) async fn ask(&self, method: Method, path: &str, sent: Option<String>, called: Called, wanted: Content) -> Result<Answer> {
        self.inner.connection.ask(method, path, sent, called, wanted, self.limits().answer).await
    }

    /// A request for a page. `room` is what is left of the bytes of the whole job.
    pub(crate) async fn ask_for_page(&self, path: &str, called: Called, room: usize) -> Result<Answer> {
        let limits = self.limits();
        self.inner.connection.ask(Method::GET, path, None, called, Content::UpTo(limits.page_size.min(room)), limits.page).await
    }
}

/// Whether the scanner says that it can't do it now. 503 is known from sane-airscan. Not verified: 409 as "not yet".
pub(crate) fn not_yet(status: StatusCode) -> bool {
    matches!(status, StatusCode::SERVICE_UNAVAILABLE | StatusCode::CONFLICT)
}

/// What an answer means that isn't a yes.
pub(crate) fn refusal(status: StatusCode) -> Error {
    match status {
        // Not verified: that scanners say 401 or 403 when they want a name and password.
        StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => Error::AsksForSignIn,
        status if not_yet(status) => Error::Busy,
        // Never followed: the web server would be sent to an address nobody has set up.
        status if status.is_redirection() => Error::OtherAddress,
        _ => Error::NotUnderstood,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_is_as_in_rfc_4648() {
        for (bytes, text) in
            [("", ""), ("f", "Zg=="), ("fo", "Zm8="), ("foo", "Zm9v"), ("foob", "Zm9vYg=="), ("fooba", "Zm9vYmE="), ("foobar", "Zm9vYmFy")]
        {
            assert_eq!(base64(bytes.as_bytes()), text);
        }
        assert_eq!(base64(&[0xfb, 0xff]), "+/8=");
    }

    #[test]
    fn name_and_password_are_never_shown() {
        let entry = Entry {
            name: "Front desk".into(),
            address: "https://192.0.2.20".into(),
            sign_in: Some(SignIn::new("example-name", "example-password")),
            certificate: Some("00".repeat(32).parse().expect("a mark")),
        };
        let scanner = Scanner::new(&entry, Limits::default()).expect("a scanner");
        let shown = format!("{entry:?} {scanner:?} {:?}", entry.sign_in.as_ref().map(SignIn::header));
        assert!(shown.contains("Front desk") && shown.contains("192.0.2.20"), "{shown}");
        assert!(!shown.contains("example-") && !shown.contains("Basic"), "{shown}");
        // Typed into the address.
        let entry = Entry { address: "https://example-name:example-password@192.0.2.20".into(), ..entry };
        let shown = format!("{entry:?} {:?}", Scanner::new(&entry, Limits::default()));
        assert!(!shown.contains("example-"), "{shown}");
    }

    #[test]
    fn a_bad_entry_is_refused_before_anything_is_sent() {
        let mark: CertificateMark = "00".repeat(32).parse().expect("a mark");
        let entry = |address: &str, name: Option<&str>, certificate| Entry {
            name: "Front desk".into(),
            address: address.into(),
            sign_in: name.map(|name| SignIn::new(name, "x")),
            certificate,
        };
        for (entry, error) in [
            (entry("https://192.0.2.20", Some("a"), None), Error::CertificateNotMarked),
            (entry("http://192.0.2.20", Some("a"), None), Error::SignInWithoutHttps),
            (entry("http://192.0.2.20", None, Some(mark)), Error::BadEntry),
            (entry("192.0.2.20", None, None), Error::BadEntry),
            (entry("https://192.0.2.20", Some("a:b"), Some(mark)), Error::BadEntry),
            (entry("https://192.0.2.20", Some("a\r\nX: y"), Some(mark)), Error::BadEntry),
        ] {
            assert_eq!(Scanner::new(&entry, Limits::default()).err(), Some(error), "{entry:?}");
        }
    }
}
