// SPDX-License-Identifier: AGPL-3.0-or-later
//! The web server of Open PMS - Dental for the web: serves the page, keeps the sessions, passes requests and live changes on between the page and the OpenPMS API.

mod check;
mod copies;
mod devices;
mod guard;
mod hand;
mod listen;
// Not in the program that is given out until the page and the helper can use it.
#[cfg(any(test, feature = "helper"))]
mod door;
mod health;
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
use std::{error::Error, process::ExitCode, sync::Arc, time::Duration};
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
    /// Nothing that saves is passed on (`pass_on`), and of its own addresses only reads and those of `guard::WHILE_READING` are answered.
    reading_only: bool,
    health: health::Health,
}

/// What is made from the settings, each for a part of the server.
struct Parts {
    scans: scans::Scans,
    prints: prints::Prints,
    papers: papers::Desk,
    hands: hand::Hands,
    copies: copies::Copies,
    reading_only: bool,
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
            reading_only: parts.reading_only,
            health: health::Health::default(),
        })
    }
}

/// `more` is the door for helpers, where there is one.
fn routes(app: &Arc<App>, more: Router) -> Router {
    Router::new()
        .route("/healthz", get(|| async { "ok" }))
        .route(health::WITH_API, get(health::with_api))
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
async fn main() -> Result<ExitCode, Box<dyn Error + Send + Sync>> {
    match std::env::args().nth(1).as_deref() {
        None | Some("serve") => serve().await.map(|()| ExitCode::SUCCESS),
        Some("check") => Ok(if check::all().await { ExitCode::SUCCESS } else { ExitCode::FAILURE }),
        Some("--version") => {
            println!("{}", env!("CARGO_PKG_VERSION"));
            Ok(ExitCode::SUCCESS)
        }
        Some(_) => Err("serve (also without a word), check or --version".into()),
    }
}

async fn serve() -> Result<(), Box<dyn Error + Send + Sync>> {
    let settings = Settings::read()?;
    let api = Api::new(&settings.api, &settings.authority, &settings.certificate, &settings.key)?;
    let parts = Parts {
        scans: scans::Scans::new(settings.scans, scanning::Limits::default()),
        prints: prints::Prints::new(prints::PrintSystem::new(settings.print_system)),
        papers: papers::Desk::new(&settings.fonts),
        hands: hand::Hands::new(settings.hand),
        copies: settings.copies.map_or_else(|| Ok(copies::Copies::none()), copies::Copies::open)?,
        reading_only: settings.reading_only,
    };
    let app = App::new(api, settings.names, settings.ways, settings.https.is_some() || settings.behind_proxy, parts);
    tokio::spawn(copies::look_after(Arc::clone(&app)));
    let listener = TcpListener::bind(settings.listen).await?;
    let scheme = if settings.https.is_some() { "https" } else { "http" };
    println!("Listening on {scheme}://{}{}", listener.local_addr()?, if settings.behind_proxy { ", behind a proxy on this computer" } else { "" });
    if cfg!(feature = "trial") {
        println!("TEST BUILD: whoever opens the page can sign in as anybody. Only for the API's trial server.");
    }
    if app.reading_only {
        println!("Reading only: nothing is saved through this server.");
    }
    #[cfg(feature = "helper")]
    let more = match settings.helpers {
        Some(book) => door::routes(&door::open(&app, book)?),
        None => Router::new(),
    };
    #[cfg(not(feature = "helper"))]
    let more = Router::new();
    let way = match settings.https {
        Some(certificate) => listen::Way::Https(certificate),
        None if settings.behind_proxy => listen::Way::Proxy,
        None => listen::Way::Plain,
    };
    listen::serve(listener, routes(&app, more), way, stop(app)).await;
    Ok(())
}

/// Ctrl+C, and what the system's services are stopped with. Without them there is nothing to wait for, and the program ends.
async fn told_to_stop() {
    #[cfg(unix)]
    if let Ok(mut ended) = signal::unix::signal(signal::unix::SignalKind::terminate()) {
        tokio::select! {
            _ = signal::ctrl_c() => {}
            _ = ended.recv() => {}
        }
        return;
    }
    let _ = signal::ctrl_c().await;
}

/// Waits for the signal to stop, then signs everybody out: their tokens would be lost anyway, and the open streams of the windows end with it.
async fn stop(app: Arc<App>) {
    told_to_stop().await;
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
