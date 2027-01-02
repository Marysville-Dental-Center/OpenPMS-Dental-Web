// SPDX-License-Identifier: AGPL-3.0-or-later
//! Listens, with HTTPS, for HTTP/2 and HTTP/1.1.

use crate::{log, refusal::Refusal};
use axum::{
    Router,
    body::Body,
    extract::ConnectInfo,
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
};
use hyper::{Request, body::Incoming, service::service_fn};
use hyper_util::{
    rt::{TokioExecutor, TokioIo, TokioTimer},
    server::conn::auto,
};
use ring::digest::{SHA256, digest};
use rustls::{
    ServerConfig,
    pki_types::{CertificateDer, PrivateKeyDer, pem::PemObject},
};
use std::{
    collections::HashMap,
    convert::Infallible,
    error::Error,
    fs,
    net::{IpAddr, SocketAddr},
    path::{Path, PathBuf},
    sync::{Arc, Mutex, PoisonError, RwLock},
    time::{Duration, Instant, SystemTime},
};
use tokio::{
    io::{AsyncRead, AsyncWrite},
    net::TcpListener,
    sync::watch,
    time::{sleep, timeout},
};
use tokio_rustls::TlsAcceptor;
use tower_service::Service;

/// Whoever takes longer for these isn't a browser of the office.
const HANDSHAKE: Duration = Duration::from_secs(10);
const HEADERS: Duration = Duration::from_secs(15);
/// A browser that answers nothing for so long is away.
const ALIVE: Duration = Duration::from_secs(30);

/// In which a proxy on this computer says whose browser asks. It is believed only where the practice has set that one stands in front.
const ASKED_BY: &str = "x-real-ip";

/// Connections open at once: for all, and for one address, behind which a remote desktop's people may sit.
const OPEN: usize = 800;
const OPEN_FROM_ONE: usize = 200;

type Fault = Box<dyn Error + Send + Sync>;

/// Counts the open connections.
#[derive(Default)]
struct Places(Mutex<HashMap<IpAddr, usize>>);

/// One open connection. Dropped, its place is free.
struct Place(Arc<Places>, IpAddr);

impl Places {
    /// `is_proxy`: behind this address are all browsers, so only the limit for all counts.
    fn take(self: &Arc<Self>, from: IpAddr, is_proxy: bool) -> Option<Place> {
        let mut open = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        if open.values().sum::<usize>() >= OPEN || !is_proxy && open.get(&from).is_some_and(|own| *own >= OPEN_FROM_ONE) {
            return None;
        }
        *open.entry(from).or_default() += 1;
        Some(Place(Arc::clone(self), from))
    }
}

impl Drop for Place {
    fn drop(&mut self) {
        let mut open = self.0.0.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(own) = open.get_mut(&self.1) {
            *own -= 1;
            if *own == 0 {
                open.remove(&self.1);
            }
        }
    }
}

/// The SHA-256 of the certificate that this connection was made to; each of its requests has it. A helper signs for the one it was shown, and that may be
/// another than the one that is in use now.
#[derive(Clone, Copy)]
#[cfg_attr(not(any(test, feature = "helper")), expect(dead_code, reason = "only helpers ask for it"))]
pub struct Certified(pub [u8; 32]);

type Loaded = (Arc<ServerConfig>, Certified);

/// The server's certificate, read again when its files change, so that a renewed one needs no restart.
pub struct Certificate {
    chain: PathBuf,
    key: PathBuf,
    now: RwLock<(Loaded, [Option<SystemTime>; 2])>,
}

impl Certificate {
    pub fn read(chain: PathBuf, key: PathBuf) -> Result<Arc<Self>, Fault> {
        let changed = [changed(&chain), changed(&key)];
        let now = RwLock::new((load(&chain, &key)?, changed));
        Ok(Arc::new(Self { chain, key, now }))
    }

    fn loaded(&self) -> Loaded {
        self.now.read().unwrap_or_else(PoisonError::into_inner).0.clone()
    }

    /// Takes changed files, if they fit together. Otherwise the old certificate stays, and the log says why.
    pub fn look(&self) {
        let changed = [changed(&self.chain), changed(&self.key)];
        if self.now.read().unwrap_or_else(PoisonError::into_inner).1 == changed {
            return;
        }
        match load(&self.chain, &self.key) {
            Ok(loaded) => {
                *self.now.write().unwrap_or_else(PoisonError::into_inner) = (loaded, changed);
                log::note("certificate", "a new one is in use");
            }
            Err(error) => log::note("certificate", &format!("the changed files can't be used: {error}")),
        }
    }

    async fn watch(&self) {
        loop {
            sleep(Duration::from_secs(60)).await;
            self.look();
        }
    }
}

fn changed(file: &Path) -> Option<SystemTime> {
    fs::metadata(file).and_then(|about| about.modified()).ok()
}

fn load(chain: &Path, key: &Path) -> Result<Loaded, Fault> {
    let named = |file: &Path, error: &dyn Error| format!("{}: {error}", file.display());
    let certificates = CertificateDer::pem_file_iter(chain).and_then(Iterator::collect::<Result<Vec<_>, _>>).map_err(|e| named(chain, &e))?;
    let mut shown = [0; 32];
    shown.copy_from_slice(digest(&SHA256, certificates.first().ok_or_else(|| format!("{}: no certificate in it", chain.display()))?).as_ref());
    let private = PrivateKeyDer::from_pem_file(key).map_err(|e| named(key, &e))?;
    let mut config = ServerConfig::builder_with_provider(api_client::provider())
        .with_safe_default_protocol_versions()?
        .with_no_client_auth()
        .with_single_cert(certificates, private)
        .map_err(|e| named(chain, &e))?;
    config.alpn_protocols = vec![b"h2".to_vec(), b"http/1.1".to_vec()];
    Ok((Arc::new(config), Certified(shown)))
}

/// How browsers come to this server.
pub enum Way {
    /// Straight, and without HTTPS: only from this computer itself.
    Plain,
    Https(Arc<Certificate>),
    /// Through a proxy on this computer, which has the certificate and says whose browser asks.
    Proxy,
}

/// Whose browser this is, as the proxy has written it: one address and nothing else.
fn asked_by(headers: &HeaderMap) -> Option<SocketAddr> {
    let mut all = headers.get_all(ASKED_BY).iter();
    let (one, None) = (all.next()?, all.next()) else { return None };
    one.to_str().ok()?.trim().parse::<IpAddr>().ok().map(|address| SocketAddr::from((address.to_canonical(), 0)))
}

/// Answers until `stop` is done, then lets what has begun come to its end for some seconds.
pub async fn serve(listener: TcpListener, routes: Router, way: Way, stop: impl Future<Output = ()>) {
    let (certificate, is_proxy) = match way {
        Way::Plain => (None, false),
        Way::Https(certificate) => (Some(certificate), false),
        Way::Proxy => (None, true),
    };
    // Says to each connection that the end has come; it is closed when the last of them has let go.
    let end = watch::Sender::new(false);
    if let Some(certificate) = certificate.clone() {
        tokio::spawn(async move { certificate.watch().await });
    }
    let mut stop = std::pin::pin!(stop);
    let places = Arc::new(Places::default());
    let mut said: Option<Instant> = None;
    loop {
        let (stream, from) = tokio::select! {
            accepted = listener.accept() => match accepted {
                Ok(both) => both,
                Err(error) => {
                    // Too many open files, for example: some will be closed.
                    log::note("listen", &error.to_string());
                    sleep(Duration::from_millis(200)).await;
                    continue;
                }
            },
            () = &mut stop => break,
        };
        let Some(place) = places.take(from.ip(), is_proxy) else {
            if said.is_none_or(|said| said.elapsed() > Duration::from_secs(60)) {
                said = Some(Instant::now());
                log::note("listen", "too many connections are open, in all or from one computer; new ones are closed");
            }
            continue;
        };
        let _ = stream.set_nodelay(true);
        let (routes, ending, certificate) = (routes.clone(), end.subscribe(), certificate.clone());
        tokio::spawn(async move {
            let _place = place;
            match certificate {
                None => answer(stream, from, None, Protocol { is_http2: false, is_proxy }, routes, ending).await,
                Some(certificate) => {
                    let (config, shown) = certificate.loaded();
                    if let Ok(Ok(stream)) = timeout(HANDSHAKE, TlsAcceptor::from(config).accept(stream)).await {
                        let is_http2 = stream.get_ref().1.alpn_protocol() == Some(b"h2");
                        answer(stream, from, Some(shown), Protocol { is_http2, is_proxy }, routes, ending).await;
                    }
                }
            }
        });
    }
    drop(listener);
    end.send_replace(true);
    let _ = timeout(Duration::from_secs(5), end.closed()).await;
}

/// The proxy doesn't say who asks, or not so that it can be read.
fn unnamed() -> Response {
    log::note("listen", "the proxy in front doesn't say whose browser asks (X-Real-IP)");
    Refusal::new(StatusCode::BAD_REQUEST, "unnamed_browser", "The proxy in front of the web app doesn't say whose browser this is.").into_response()
}

struct Protocol {
    is_http2: bool,
    is_proxy: bool,
}

async fn answer(
    stream: impl AsyncRead + AsyncWrite + Unpin + Send + 'static,
    from: SocketAddr,
    shown: Option<Certified>,
    Protocol { is_http2, is_proxy }: Protocol,
    routes: Router,
    mut ending: watch::Receiver<bool>,
) {
    let service = service_fn(move |mut request: Request<Incoming>| {
        let from = if is_proxy { asked_by(request.headers()) } else { Some(from) };
        if let Some(from) = from {
            request.extensions_mut().insert(ConnectInfo(from));
        }
        if let Some(shown) = shown {
            request.extensions_mut().insert(shown);
        }
        let mut routes = routes.clone();
        async move {
            if from.is_none() {
                // Never taken for this computer itself: then all browsers would be one.
                return Ok::<Response, Infallible>(unnamed());
            }
            routes.call(request.map(Body::new)).await
        }
    });
    let server = auto::Builder::new(TokioExecutor::new());
    // TLS has settled which it is. To look for it in the first bytes would have no limit of time.
    let mut server = if is_http2 { server.http2_only() } else { server.http1_only() };
    server.http1().timer(TokioTimer::new()).header_read_timeout(HEADERS);
    server.http2().timer(TokioTimer::new()).keep_alive_interval(ALIVE).keep_alive_timeout(HANDSHAKE);
    let mut connection = std::pin::pin!(server.serve_connection_with_upgrades(TokioIo::new(stream), service));
    // Whoever goes away in the middle is no fault.
    tokio::select! {
        _ = connection.as_mut() => return,
        _ = ending.wait_for(|has_come| *has_come) => connection.as_mut().graceful_shutdown(),
    }
    let _ = connection.await;
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::routing::get;
    use tokio::{
        io::{AsyncReadExt, AsyncWriteExt},
        net::TcpStream,
        sync::oneshot,
    };

    #[test]
    fn one_address_can_not_take_all_places() {
        let places = Arc::new(Places::default());
        let address = |last| IpAddr::from([192, 0, 2, last]);
        let mut open: Vec<_> = (0..OPEN_FROM_ONE).map(|_| places.take(address(1), false).expect("a place")).collect();
        assert!(places.take(address(1), false).is_none());
        assert!(places.take(address(1), true).is_some(), "behind a proxy on this computer are all browsers");
        open.pop();
        open.push(places.take(address(1), false).expect("the one that is free again"));
        for last in 2..=4 {
            open.extend((0..OPEN_FROM_ONE).map(|_| places.take(address(last), false).expect("a place")));
        }
        assert!(places.take(address(5), false).is_none() && places.take(address(5), true).is_none(), "the limit for all");
        drop(open);
        assert!(places.0.lock().expect("no test panics while it holds this").is_empty());
    }

    /// Whose browser it is, as the server sees it for this request.
    async fn seen(way: Way, headers: &str) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
        let address = listener.local_addr().expect("an address");
        let whose = |ConnectInfo(from): ConnectInfo<SocketAddr>| async move { from.ip().to_string() };
        let server = tokio::spawn(serve(listener, Router::new().route("/", get(whose)), way, std::future::pending()));
        let mut browser = TcpStream::connect(address).await.expect("it listens");
        browser.write_all(format!("GET / HTTP/1.1\r\nhost: a\r\nconnection: close\r\n{headers}\r\n").as_bytes()).await.expect("it listens");
        let mut answer = String::new();
        timeout(Duration::from_secs(3), browser.read_to_string(&mut answer)).await.expect("an answer").expect("text");
        server.abort();
        answer
    }

    #[tokio::test]
    async fn a_proxy_says_whose_browser_asks_and_nobody_else_is_believed() {
        assert!(seen(Way::Proxy, "x-real-ip: 192.0.2.7\r\n").await.ends_with("\r\n\r\n192.0.2.7"));
        assert!(seen(Way::Proxy, "x-real-ip: 192.0.2.8\r\n").await.ends_with("\r\n\r\n192.0.2.8"));
        // What a browser sends of it itself is only a header.
        assert!(seen(Way::Plain, "x-real-ip: 192.0.2.7\r\n").await.ends_with("\r\n\r\n127.0.0.1"));
        for bad in [
            "",
            "x-real-ip: \r\n",
            "x-real-ip: somebody\r\n",
            "x-real-ip: 192.0.2.7, 192.0.2.8\r\n",
            "x-real-ip: 192.0.2.7\r\nx-real-ip: 192.0.2.8\r\n",
        ] {
            let answer = seen(Way::Proxy, bad).await;
            assert!(answer.starts_with("HTTP/1.1 400") && answer.contains("unnamed_browser"), "{bad}: {answer}");
        }
    }

    #[tokio::test]
    async fn what_has_begun_comes_to_its_end() {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
        let address = listener.local_addr().expect("an address");
        let slow = |ConnectInfo(from): ConnectInfo<SocketAddr>| async move {
            sleep(Duration::from_millis(300)).await;
            from.to_string()
        };
        let (stop, stopped) = oneshot::channel::<()>();
        let server = tokio::spawn(serve(listener, Router::new().route("/", get(slow)), Way::Plain, async { drop(stopped.await) }));
        let mut browser = TcpStream::connect(address).await.expect("it listens");
        browser.write_all(b"GET / HTTP/1.1\r\nhost: a\r\n\r\n").await.expect("it listens");
        sleep(Duration::from_millis(100)).await;
        stop.send(()).expect("it waits for this");
        let mut answer = String::new();
        timeout(Duration::from_secs(3), browser.read_to_string(&mut answer)).await.expect("the connection is closed").expect("text");
        assert!(answer.starts_with("HTTP/1.1 200") && answer.ends_with(&browser.local_addr().expect("an address").to_string()), "{answer}");
        timeout(Duration::from_secs(1), server).await.expect("it stops").expect("no fault");
    }
}
