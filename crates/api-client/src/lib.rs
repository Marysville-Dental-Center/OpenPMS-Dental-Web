// SPDX-License-Identifier: AGPL-3.0-or-later
//! Talks to the OpenPMS API: mutual TLS, sessions, the event stream.

mod captures;
mod copies;
pub mod events;
mod patient;
mod problem;
mod sessions;

pub use captures::{Capture, CaptureFile, Filed, InChart, NewFile, Reassign, Recovery};
pub use copies::CopyUse;
pub use problem::{Failure, Problem, Reference};
pub use sessions::{DirectoryAttempt, DirectoryUser, DirectoryUsers, How, Issued, NewSession, SignInScreen, SignInUser};

use bytes::Bytes;
use http::{HeaderValue, Method, Request, Response, StatusCode, header};
use http_body_util::{BodyExt, Full, Limited, combinators::UnsyncBoxBody};
use hyper::body::{Body, Incoming};
use hyper_rustls::{HttpsConnector, HttpsConnectorBuilder};
use hyper_util::{
    client::legacy::{Client, connect::HttpConnector},
    rt::TokioExecutor,
};
use patient::Patient;
use rustls::{
    ClientConfig, RootCertStore,
    crypto::CryptoProvider,
    pki_types::{CertificateDer, PrivateKeyDer, pem::PemObject},
};
use serde::{Serialize, de::DeserializeOwned};
use std::{error::Error, path::Path, sync::Arc, time::Duration};

type Cause = Box<dyn Error + Send + Sync>;

/// The largest answer that is read whole here. Answers that are only passed on have no limit.
const LARGEST: usize = 4 << 20;

/// How long this program waits for the API.
#[derive(Clone, Copy, Debug)]
pub struct Limits {
    /// For a connection, with its TLS. Packets may be swallowed without a word, so this is another case than "refused".
    pub connect: Duration,
    /// For the beginning of an answer, once the request has gone out.
    pub answer: Duration,
    /// The same for a request that carries a file, from its first byte on.
    pub file: Duration,
    /// For a sign of life on the stream of events. The API says something every 5 seconds.
    pub silence: Duration,
}

impl Default for Limits {
    fn default() -> Self {
        Self {
            connect: Duration::from_secs(4),
            answer: Duration::from_secs(60),
            file: Duration::from_secs(15 * 60),
            silence: Duration::from_secs(20),
        }
    }
}

/// The API at one address, as one registered client.
#[derive(Clone, Debug)]
pub struct Api {
    http: Client<Patient<HttpsConnector<HttpConnector>>, UnsyncBoxBody<Bytes, Cause>>,
    base: String,
    limits: Limits,
}

impl Api {
    /// `address` is `https://name:port`. `authority` is the file of the authority that the API's certificate must come from; `certificate` and `key` are this program's own, all as
    /// PEM.
    ///
    /// # Errors
    /// When a file can't be read, or the key isn't the certificate's.
    pub fn new(address: &str, authority: &Path, certificate: &Path, key: &Path) -> Result<Self, Box<dyn Error + Send + Sync>> {
        if !address.starts_with("https://") {
            return Err("The API's address must begin with https://".into());
        }
        let mut roots = RootCertStore::empty();
        for one in certificates(authority)? {
            roots.add(one)?;
        }
        let key = PrivateKeyDer::from_pem_file(key).map_err(|e| format!("{}: {e}", key.display()))?;
        let tls = ClientConfig::builder_with_provider(provider())
            .with_safe_default_protocol_versions()?
            .with_root_certificates(roots)
            .with_client_auth_cert(certificates(certificate)?, key)?;
        Ok(Self::with(address, HttpsConnectorBuilder::new().with_tls_config(tls).https_only(), Limits::default()))
    }

    /// A made-up API for tests: without TLS, or with `https://` one that no certificate is good enough for.
    #[cfg(feature = "plain")]
    #[must_use]
    pub fn plain(address: &str, limits: Limits) -> Self {
        let tls = ClientConfig::builder_with_provider(provider())
            .with_safe_default_protocol_versions()
            .expect("the library's own versions")
            .with_root_certificates(RootCertStore::empty())
            .with_no_client_auth();
        Self::with(address, HttpsConnectorBuilder::new().with_tls_config(tls).https_or_http(), limits)
    }

    fn with(address: &str, builder: HttpsConnectorBuilder<hyper_rustls::builderstates::WantsProtocols1>, limits: Limits) -> Self {
        let mut connector = HttpConnector::new();
        connector.enforce_http(false);
        connector.set_nodelay(true);
        let http = Client::builder(TokioExecutor::new())
            .pool_idle_timeout(Duration::from_secs(30))
            .build(Patient { inner: builder.enable_http1().wrap_connector(connector), limit: limits.connect });
        Self { http, base: format!("{}/api/v1", address.trim_end_matches('/')), limits }
    }

    /// Sends a request. `path` begins with `/` and may have a query; `token` is the user's.
    ///
    /// # Errors
    /// Only when no answer came. Whatever the API answers is an answer here. After [`Failure::Unreachable`] nothing was done; after the others it may have been.
    pub async fn send<B>(&self, request: Request<B>, path: &str, token: Option<&str>) -> Result<Response<Incoming>, Failure>
    where
        B: Body<Data = Bytes> + Send + 'static,
        B::Error: Into<Cause>,
    {
        self.send_within(self.limits.answer, request, path, token).await
    }

    /// The same for what may take longer than others.
    ///
    /// # Errors
    /// As [`Api::send`].
    pub async fn send_long<B>(&self, limit: Duration, request: Request<B>, path: &str, token: Option<&str>) -> Result<Response<Incoming>, Failure>
    where
        B: Body<Data = Bytes> + Send + 'static,
        B::Error: Into<Cause>,
    {
        self.send_within(limit.max(self.limits.answer), request, path, token).await
    }

    /// The same for a request that carries a file, which is sent on while it still comes in.
    ///
    /// # Errors
    /// As [`Api::send`].
    pub async fn send_file<B>(&self, request: Request<B>, path: &str, token: Option<&str>) -> Result<Response<Incoming>, Failure>
    where
        B: Body<Data = Bytes> + Send + 'static,
        B::Error: Into<Cause>,
    {
        self.send_within(self.limits.file, request, path, token).await
    }

    async fn send_within<B>(&self, limit: Duration, request: Request<B>, path: &str, token: Option<&str>) -> Result<Response<Incoming>, Failure>
    where
        B: Body<Data = Bytes> + Send + 'static,
        B::Error: Into<Cause>,
    {
        let mut request = request.map(|content| content.map_err(Into::into).boxed_unsync());
        *request.uri_mut() = format!("{}{path}", self.base).parse().map_err(|_| Failure::Unreadable)?;
        if let Some(token) = token {
            let mut value = HeaderValue::try_from(format!("Bearer {token}")).map_err(|_| Failure::Unreadable)?;
            value.set_sensitive(true);
            request.headers_mut().insert(header::AUTHORIZATION, value);
        }
        match tokio::time::timeout(self.limits.connect + limit, self.http.request(request)).await {
            Err(_) => Err(Failure::TimedOut),
            Ok(Err(error)) if error.is_connect() => Err(Failure::Unreachable),
            // The connection broke after the request went out: what it asked for may have been done.
            Ok(Err(_)) => Err(Failure::Broken),
            Ok(Ok(answer)) => Ok(answer),
        }
    }

    /// Reads something in this program's own name, by its certificate alone. No person stands behind it, so what comes isn't for a page as it is.
    ///
    /// # Errors
    /// When the API can't be reached or says no, and when the answer isn't what was asked for.
    pub async fn read_as_itself<T: DeserializeOwned>(&self, path: &str) -> Result<T, Failure> {
        self.json(Request::new(Full::default()), path, None).await
    }

    /// Sends and reads JSON, for the requests that this program makes itself.
    async fn json<T: DeserializeOwned>(&self, request: Request<Full<Bytes>>, path: &str, token: Option<&str>) -> Result<T, Failure> {
        read_json(self.send(request, path, token).await?).await
    }
}

/// An answer in JSON.
///
/// # Errors
/// When the API said no, and when the answer breaks off or isn't what was asked for.
pub async fn read_json<T: DeserializeOwned>(answer: Response<Incoming>) -> Result<T, Failure> {
    let status = answer.status();
    let body = read(answer).await?;
    if status.is_success() {
        return serde_json::from_slice(&body).map_err(|_| Failure::Unreadable);
    }
    Err(Failure::Refused(Problem::read(status, &body)))
}

/// ring, the library for the mathematics in all parts of the app (docs/decisions.md, "Building blocks").
#[must_use]
#[expect(
    deprecated,
    reason = "ring has no key exchange that withstands quantum computers; the app is for the practice's own network and its VPN (docs/obstacles.md, 4)"
)]
pub fn provider() -> Arc<CryptoProvider> {
    Arc::new(rustls::crypto::ring::default_provider())
}

/// The whole content of a small answer.
///
/// # Errors
/// When it breaks off, or is larger than 4 MB.
pub async fn read(answer: Response<Incoming>) -> Result<Bytes, Failure> {
    read_up_to(answer, LARGEST).await
}

/// The whole content of an answer that may be larger, like a file.
///
/// # Errors
/// When it breaks off, or is larger than `limit`.
pub async fn read_up_to(answer: Response<Incoming>, limit: usize) -> Result<Bytes, Failure> {
    Limited::new(answer.into_body(), limit).collect().await.map(|all| all.to_bytes()).map_err(|_| Failure::Broken)
}

fn post(body: &impl Serialize) -> Result<Request<Full<Bytes>>, Failure> {
    let body = serde_json::to_vec(body).map_err(|_| Failure::Unreadable)?;
    let mut request = Request::new(Full::from(body));
    *request.method_mut() = Method::POST;
    request.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("application/json"));
    Ok(request)
}

fn certificates(file: &Path) -> Result<Vec<CertificateDer<'static>>, Box<dyn Error + Send + Sync>> {
    let found =
        CertificateDer::pem_file_iter(file).and_then(Iterator::collect::<Result<Vec<_>, _>>).map_err(|e| format!("{}: {e}", file.display()))?;
    if found.is_empty() {
        return Err(format!("{}: no certificate in it", file.display()).into());
    }
    Ok(found)
}

/// Whether the API refused the token itself.
#[must_use]
pub fn token_refused(status: StatusCode) -> bool {
    status == StatusCode::UNAUTHORIZED
}
