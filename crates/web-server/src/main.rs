// SPDX-License-Identifier: AGPL-3.0-or-later
//! The web server of Open PMS - Dental for the web: serves the page, keeps the sessions, passes requests and live changes on between the page and the OpenPMS API.

mod copies;
mod devices;
mod guard;
mod hand;
mod listen;
// Not in the program that is given out until the page and the helper can use it.
#[cfg(any(test, feature = "helper"))]
mod door;
#[cfg(any(test, feature = "helper"))]
mod helper_device;
#[cfg(any(test, feature = "helper"))]
mod helper_file;
#[cfg(any(test, feature = "helper"))]
mod helper_hub;
#[cfg(any(test, feature = "helper"))]
mod helper_pairing;
#[cfg(any(test, feature = "helper"))]
mod helper_routes;
#[cfg(any(test, feature = "helper"))]
mod helper_start;
#[cfg(any(test, feature = "helper"))]
mod helper_stripes;
#[cfg(any(test, feature = "helper"))]
mod helper_waiting;
mod hl7;
mod live;
mod log;
mod operations;
mod own;
mod page;
mod papers;
mod pass_on;
mod pictures;
mod practice;
mod prints;
mod refusal;
mod scans;
mod sessions;
mod settings;
mod sign_in;
mod signers;
#[cfg(any(test, feature = "helper"))]
mod taking;
#[cfg(test)]
mod tests;
mod tries;
mod utc;

use api_client::Api;
use axum::{
    Router, middleware,
    routing::{any, get},
};
use operations::Operations;
use sessions::Sessions;
use settings::Settings;
use sign_in::Ways;
use std::{error::Error, sync::Arc, time::Duration};
use tokio::{net::TcpListener, signal, time::timeout};

/// What all requests share.
struct App {
    api: Api,
    sessions: Arc<Sessions>,
    operations: Operations,
    /// The names under which browsers may ask.
    names: Vec<String>,
    ways: Ways,
    is_https: bool,
    pictures: pictures::Places,
    scans: Arc<scans::Scans>,
    prints: prints::Prints,
    papers: papers::Desk,
    /// Where a browser is in a patient's hands.
    hands: hand::Hands,
    copies: copies::Copies,
}

/// What is made from the settings, each for a part of the server.
struct Parts {
    scans: scans::Scans,
    prints: prints::Prints,
    papers: papers::Desk,
    hands: hand::Hands,
    copies: copies::Copies,
}

impl App {
    fn new(api: Api, names: Vec<String>, ways: Ways, is_https: bool, parts: Parts) -> Arc<Self> {
        Arc::new(Self {
            api,
            sessions: Arc::default(),
            operations: Operations::listed(),
            names,
            ways,
            is_https,
            pictures: pictures::Places::new(),
            scans: Arc::new(parts.scans),
            prints: parts.prints,
            papers: parts.papers,
            hands: parts.hands,
            copies: parts.copies,
        })
    }
}

/// `more` is the door for helpers, where there is one.
fn routes(app: &Arc<App>, more: Router) -> Router {
    Router::new()
        .route("/healthz", get(|| async { "ok" }))
        .merge(own::routes())
        .merge(pictures::routes())
        .merge(scans::routes())
        .merge(prints::routes())
        .merge(papers::routes())
        .merge(hl7::routes())
        .merge(copies::routes())
        .route("/api/{*path}", any(pass_on::pass_on))
        .route(page::FRAME, get(page::frame))
        .fallback_service(get(page::serve))
        .with_state(Arc::clone(app))
        .merge(more)
        .layer(middleware::from_fn_with_state(Arc::clone(app), guard::around))
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error + Send + Sync>> {
    let settings = Settings::read()?;
    let api = Api::new(&settings.api, &settings.authority, &settings.certificate, &settings.key)?;
    let parts = Parts {
        scans: scans::Scans::new(settings.scans, scanning::Limits::default()),
        prints: prints::Prints::new(prints::PrintSystem::new(settings.print_system)),
        papers: papers::Desk::new(&settings.fonts),
        hands: hand::Hands::new(settings.hand),
        copies: settings.copies.map_or_else(|| Ok(copies::Copies::none()), copies::Copies::open)?,
    };
    let app = App::new(api, settings.names, settings.ways, settings.https.is_some(), parts);
    tokio::spawn(copies::look_after(Arc::clone(&app)));
    let listener = TcpListener::bind(settings.listen).await?;
    println!("Listening on {}://{}", if app.is_https { "https" } else { "http" }, listener.local_addr()?);
    if cfg!(feature = "trial") {
        println!("TEST BUILD: whoever opens the page can sign in as anybody. Only for the API's trial server.");
    }
    #[cfg(feature = "helper")]
    let more = match settings.helpers {
        Some(book) => door::routes(&door::open(&app, book)?),
        None => Router::new(),
    };
    #[cfg(not(feature = "helper"))]
    let more = Router::new();
    listen::serve(listener, routes(&app, more), settings.https, stop(app)).await;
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
