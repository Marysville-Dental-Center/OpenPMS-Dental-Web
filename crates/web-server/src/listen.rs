// SPDX-License-Identifier: AGPL-3.0-or-later
//! Listens, with HTTPS, for HTTP/2 and HTTP/1.1.

use crate::log;
use axum::{Router, body::Body, extract::ConnectInfo};
use hyper::{Request, body::Incoming, service::service_fn};
use hyper_util::{
    rt::{TokioExecutor, TokioIo, TokioTimer},
    server::conn::auto,
};
use rustls::{
    ServerConfig,
    pki_types::{CertificateDer, PrivateKeyDer, pem::PemObject},
};
use std::{
    error::Error,
    fs,
    net::SocketAddr,
    path::{Path, PathBuf},
    sync::{Arc, PoisonError, RwLock},
    time::{Duration, SystemTime},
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

type Fault = Box<dyn Error + Send + Sync>;

/// The server's certificate, read again when its files change, so that a renewed one needs no restart.
pub struct Certificate {
    chain: PathBuf,
    key: PathBuf,
    now: RwLock<(Arc<ServerConfig>, [Option<SystemTime>; 2])>,
}

impl Certificate {
    pub fn read(chain: PathBuf, key: PathBuf) -> Result<Arc<Self>, Fault> {
        let changed = [changed(&chain), changed(&key)];
        let now = RwLock::new((load(&chain, &key)?, changed));
        Ok(Arc::new(Self { chain, key, now }))
    }

    fn config(&self) -> Arc<ServerConfig> {
        Arc::clone(&self.now.read().unwrap_or_else(PoisonError::into_inner).0)
    }

    /// Takes changed files, if they fit together. Otherwise the old certificate stays, and the log says why.
    fn look(&self) {
        let changed = [changed(&self.chain), changed(&self.key)];
        if self.now.read().unwrap_or_else(PoisonError::into_inner).1 == changed {
            return;
        }
        match load(&self.chain, &self.key) {
            Ok(config) => {
                *self.now.write().unwrap_or_else(PoisonError::into_inner) = (config, changed);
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

fn load(chain: &Path, key: &Path) -> Result<Arc<ServerConfig>, Fault> {
    let named = |file: &Path, error: &dyn Error| format!("{}: {error}", file.display());
    let certificates = CertificateDer::pem_file_iter(chain).and_then(Iterator::collect::<Result<Vec<_>, _>>).map_err(|e| named(chain, &e))?;
    let private = PrivateKeyDer::from_pem_file(key).map_err(|e| named(key, &e))?;
    let mut config = ServerConfig::builder_with_provider(api_client::provider())
        .with_safe_default_protocol_versions()?
        .with_no_client_auth()
        .with_single_cert(certificates, private)
        .map_err(|e| named(chain, &e))?;
    config.alpn_protocols = vec![b"h2".to_vec(), b"http/1.1".to_vec()];
    Ok(Arc::new(config))
}

/// Answers until `stop` is done, then lets what has begun come to its end for some seconds.
pub async fn serve(listener: TcpListener, routes: Router, certificate: Option<Arc<Certificate>>, stop: impl Future<Output = ()>) {
    // Says to each connection that the end has come; it is closed when the last of them has let go.
    let end = watch::Sender::new(false);
    if let Some(certificate) = certificate.clone() {
        tokio::spawn(async move { certificate.watch().await });
    }
    let mut stop = std::pin::pin!(stop);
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
        let _ = stream.set_nodelay(true);
        let (routes, ending, certificate) = (routes.clone(), end.subscribe(), certificate.clone());
        tokio::spawn(async move {
            match certificate {
                None => answer(stream, from, routes, ending).await,
                Some(certificate) => {
                    if let Ok(Ok(stream)) = timeout(HANDSHAKE, TlsAcceptor::from(certificate.config()).accept(stream)).await {
                        answer(stream, from, routes, ending).await;
                    }
                }
            }
        });
    }
    drop(listener);
    end.send_replace(true);
    let _ = timeout(Duration::from_secs(5), end.closed()).await;
}

async fn answer(stream: impl AsyncRead + AsyncWrite + Unpin + Send + 'static, from: SocketAddr, routes: Router, mut ending: watch::Receiver<bool>) {
    let service = service_fn(move |mut request: Request<Incoming>| {
        request.extensions_mut().insert(ConnectInfo(from));
        routes.clone().call(request.map(Body::new))
    });
    let mut server = auto::Builder::new(TokioExecutor::new());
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

    #[tokio::test]
    async fn what_has_begun_comes_to_its_end() {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
        let address = listener.local_addr().expect("an address");
        let slow = |ConnectInfo(from): ConnectInfo<SocketAddr>| async move {
            sleep(Duration::from_millis(300)).await;
            from.to_string()
        };
        let (stop, stopped) = oneshot::channel::<()>();
        let server = tokio::spawn(serve(listener, Router::new().route("/", get(slow)), None, async { drop(stopped.await) }));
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
