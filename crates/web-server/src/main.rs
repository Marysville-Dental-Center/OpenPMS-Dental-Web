// SPDX-License-Identifier: AGPL-3.0-or-later
//! The web server of Open PMS - Dental for the web: serves the page, keeps the sessions, passes requests and live changes on between the page and the OpenPMS API.

mod guard;
mod live;
mod operations;
mod own;
mod page;
mod pass_on;
mod refusal;
mod sessions;
mod settings;
#[cfg(test)]
mod tests;

use api_client::Api;
use axum::{
    Router, middleware,
    routing::{any, get},
};
use operations::Operations;
use sessions::Sessions;
use settings::Settings;
use std::{error::Error, net::SocketAddr, sync::Arc, time::Duration};
use tokio::{net::TcpListener, signal, time::timeout};

/// What all requests share.
struct App {
    api: Api,
    sessions: Arc<Sessions>,
    operations: Operations,
    /// The names under which browsers may ask.
    names: Vec<String>,
}

impl App {
    fn new(api: Api, names: Vec<String>) -> Arc<Self> {
        Arc::new(Self { api, sessions: Arc::default(), operations: Operations::listed(), names })
    }
}

fn routes(app: &Arc<App>) -> Router {
    Router::new()
        .route("/healthz", get(|| async { "ok" }))
        .merge(own::routes())
        .route("/api/{*path}", any(pass_on::pass_on))
        .fallback_service(get(page::serve))
        .layer(middleware::from_fn_with_state(Arc::clone(app), guard::around))
        .with_state(Arc::clone(app))
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error + Send + Sync>> {
    let settings = Settings::read()?;
    let app = App::new(Api::new(&settings.api, &settings.authority, &settings.certificate, &settings.key)?, settings.names);
    let listener = TcpListener::bind(settings.listen).await?;
    println!("Listening on http://{}", listener.local_addr()?);
    if cfg!(feature = "trial") {
        println!("TEST BUILD: whoever opens the page can sign in as anybody. Only for the API's trial server.");
    }
    let service = routes(&app).into_make_service_with_connect_info::<SocketAddr>();
    axum::serve(listener, service).with_graceful_shutdown(stop(app)).await?;
    Ok(())
}

/// Waits for the signal to stop, then signs everybody out: their tokens would be lost anyway, and the open streams of the windows end with it.
async fn stop(app: Arc<App>) {
    // Without the signal there is nothing to wait for, and the program ends.
    let _ = signal::ctrl_c().await;
    let sign_out = |session| {
        let app = Arc::clone(&app);
        let session: Arc<sessions::Session> = session;
        tokio::spawn(async move { session.sign_out(&app.api, "Restarted").await })
    };
    let all: Vec<_> = app.sessions.all().into_iter().filter(|session| session.ended().is_none()).map(sign_out).collect();
    let _ = timeout(Duration::from_secs(5), async {
        for one in all {
            let _ = one.await;
        }
    })
    .await;
}
