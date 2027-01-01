// SPDX-License-Identifier: AGPL-3.0-or-later
//! The web server of Open PMS - Dental for the web. So far it serves the built page and says that it runs.

mod page;

use axum::{Router, routing::get};
use std::{env, error::Error, net::SocketAddr};
use tokio::{net::TcpListener, signal};

fn app() -> Router {
    Router::new().route("/healthz", get(|| async { "ok" })).fallback_service(get(page::serve))
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    let address: SocketAddr = env::var("OPENPMS_WEB_LISTEN").as_deref().unwrap_or("127.0.0.1:8080").parse()?;
    let listener = TcpListener::bind(address).await?;
    println!("Listening on http://{}", listener.local_addr()?);
    axum::serve(listener, app())
        .with_graceful_shutdown(async {
            // Without the signal there is nothing to wait for, and the program ends.
            let _ = signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        body::Body,
        http::{Request, StatusCode},
    };
    use tower::ServiceExt;

    async fn status(method: &str, address: &str) -> StatusCode {
        let request = Request::builder().method(method).uri(address).body(Body::empty()).expect("a valid request");
        app().oneshot(request).await.expect("an answer").status()
    }

    #[tokio::test]
    async fn it_says_that_it_runs() {
        assert_eq!(status("GET", "/healthz").await, StatusCode::OK);
    }

    #[tokio::test]
    async fn nothing_can_be_sent_to_it() {
        assert_eq!(status("POST", "/healthz").await, StatusCode::METHOD_NOT_ALLOWED);
        assert_eq!(status("POST", "/").await, StatusCode::METHOD_NOT_ALLOWED);
    }
}
