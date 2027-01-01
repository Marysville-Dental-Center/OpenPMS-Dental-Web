// SPDX-License-Identifier: AGPL-3.0-or-later
//! One page that says who the browser's ticket belongs to, for the test with a made-up domain (`tools/test-domain/run.sh`). Each request is one line of output:
//! browser, HTTP version, account or why not.
//!
//! `test-page <host> <certificate.pem> <key.pem> <port for HTTP/2 and 1.1> <port for HTTP/1.1 alone>`

use axum::{
    Router,
    extract::{Request, State},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use hyper_util::{
    rt::{TokioExecutor, TokioIo},
    server::conn::auto,
    service::TowerToHyperService,
};
use rustls::{
    ServerConfig,
    crypto::CryptoProvider,
    pki_types::{CertificateDer, PrivateKeyDer, pem::PemObject},
};
use std::{env, error::Error, sync::Arc};
use tokio::net::TcpListener;
use tokio_rustls::TlsAcceptor;
use windows_sign_in::{Door, proof, ticket};

async fn who(State(door): State<Door>, request: Request) -> Response {
    let text = |name| request.headers().get(name).and_then(|value| value.to_str().ok());
    let agent = text(header::USER_AGENT).unwrap_or_default();
    let agent = ["curl", "Edg", "Firefox", "Chrome"].into_iter().find(|name| agent.contains(name)).unwrap_or("other");
    let found = ticket(text(header::AUTHORIZATION)).and_then(|ticket| door.check(&ticket));
    let version = request.version();
    match found {
        Ok(passed) => {
            let who = format!("{}@{}", passed.account.name, passed.account.realm);
            println!("{agent} {version:?} account={who}");
            let mut headers = HeaderMap::new();
            if let Some(value) = passed.proof.and_then(|token| proof(&token).parse().ok()) {
                headers.insert(header::WWW_AUTHENTICATE, value);
            }
            (headers, format!("account={who}\n")).into_response()
        }
        Err(refused) => {
            println!("{agent} {version:?} refused={refused}");
            (StatusCode::UNAUTHORIZED, [(header::WWW_AUTHENTICATE, "Negotiate")], format!("refused={refused}\n")).into_response()
        }
    }
}

async fn listen(port: String, tls: ServerConfig, page: Router) -> std::io::Result<()> {
    let listener = TcpListener::bind(format!("127.0.0.2:{port}")).await?;
    let tls = TlsAcceptor::from(Arc::new(tls));
    loop {
        let (stream, _) = listener.accept().await?;
        let (tls, page) = (tls.clone(), page.clone());
        tokio::spawn(async move {
            if let Ok(stream) = tls.accept(stream).await {
                let _ = auto::Builder::new(TokioExecutor::new()).serve_connection(TokioIo::new(stream), TowerToHyperService::new(page)).await;
            }
        });
    }
}

#[expect(deprecated, reason = "ring, as in the whole app (docs/decisions.md, \"Building blocks\")")]
fn provider() -> Arc<CryptoProvider> {
    Arc::new(rustls::crypto::ring::default_provider())
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    let arguments: Vec<String> = env::args().skip(1).collect();
    let [host, certificate, key, both, old] = <[String; 5]>::try_from(arguments).map_err(|_| "five arguments are needed")?;
    let page = Router::new().route("/", get(who)).with_state(Door::open(&host)?);
    let tls = |protocols: &[&str]| -> Result<ServerConfig, Box<dyn Error>> {
        let chain = CertificateDer::pem_file_iter(&certificate)?.collect::<Result<Vec<_>, _>>()?;
        let mut tls = ServerConfig::builder_with_provider(provider())
            .with_safe_default_protocol_versions()?
            .with_no_client_auth()
            .with_single_cert(chain, PrivateKeyDer::from_pem_file(&key)?)?;
        tls.alpn_protocols = protocols.iter().map(|name| name.as_bytes().to_vec()).collect();
        Ok(tls)
    };
    println!("ready");
    tokio::try_join!(listen(both, tls(&["h2", "http/1.1"])?, page.clone()), listen(old, tls(&["http/1.1"])?, page))?;
    Ok(())
}
