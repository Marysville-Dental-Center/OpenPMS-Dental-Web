// SPDX-License-Identifier: AGPL-3.0-or-later
//! Printing on printers in the network (docs/web-server.md, "Scanners and printers in the network"): a PDF of a record goes to the server's print system, in
//! the name of who is signed in. The same request never prints twice.

mod system;

use crate::{
    App,
    guard::{self, Done},
    log, pass_on,
    refusal::Refusal,
    sessions::{Session, random},
};
use axum::{
    Json, Router,
    body::Bytes,
    extract::{Path, State},
    http::{HeaderMap, Method, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use http_body_util::{BodyExt, Full, Limited};
use hyper::{Request, header};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant},
};
pub use system::PrintSystem;
use system::{Fault, JobIs, Queue};
use tokio::{sync::Semaphore, time::sleep};

/// So long the same request gives the same job.
const KEPT: Duration = Duration::from_secs(10 * 60);
/// The largest PDF. What is larger the browser prints.
const LARGEST: usize = 32 << 20;
/// So many documents are in memory at once, on their way to the print system.
const AT_ONCE: usize = 2;
/// Between two tries to tell the audit trail.
const AGAIN: [Duration; 3] = [Duration::from_secs(1), Duration::from_secs(5), Duration::from_secs(20)];

/// A printer of the practice's list. The page knows its `id` and its name.
pub struct Listed {
    pub id: String,
    pub name: String,
    /// Its name in the print system. A tray that is used for one kind of paper is a printer of its own there.
    pub queue: String,
}

pub struct Prints {
    listed: Vec<Listed>,
    system: PrintSystem,
    places: Semaphore,
    jobs: Mutex<Vec<Job>>,
}

/// What somebody has sent to a printer.
struct Job {
    id: String,
    session: String,
    /// The key of the request, and what it asked for.
    key: String,
    wanted: Wanted,
    printer: String,
    queue: String,
    is: Is,
    begun: Instant,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Is {
    /// On its way to the print system.
    Going,
    /// The print system has it, under this number.
    Taken(i32),
    /// The print system may have it or not.
    InDoubt,
}

#[derive(Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Wanted {
    doc_num: i64,
    #[serde(default = "one")]
    copies: u8,
}

fn one() -> u8 {
    1
}

fn refused(fault: Fault) -> Refusal {
    let (code, title) = match fault {
        Fault::NotReachable => ("printer_unreachable", "The server's print system can't be reached, so nothing was printed."),
        Fault::Refused => ("printer_refused", "The server's print system didn't take it, so nothing was printed."),
        Fault::InDoubt => ("print_in_doubt", "It isn't known whether this was printed. Please look at the printer before printing it again."),
    };
    Refusal::new(StatusCode::BAD_GATEWAY, code, title)
}

fn no_such_job() -> Refusal {
    Refusal::new(StatusCode::NOT_FOUND, "no_such_job", "This print isn't known here any more.")
}

impl Prints {
    pub fn new(listed: Vec<Listed>, system: PrintSystem) -> Self {
        Self { listed, system, places: Semaphore::new(AT_ONCE), jobs: Mutex::default() }
    }

    fn jobs(&self) -> MutexGuard<'_, Vec<Job>> {
        // Each change is whole in itself, so a panic elsewhere leaves nothing half done.
        let mut jobs = self.jobs.lock().unwrap_or_else(PoisonError::into_inner);
        jobs.retain(|job| job.is == Is::Going || job.begun.elapsed() < KEPT);
        jobs
    }

    fn listed(&self, id: &str) -> Result<&Listed, Refusal> {
        let found = self.listed.iter().find(|one| one.id == id);
        found.ok_or_else(|| Refusal::new(StatusCode::NOT_FOUND, "no_such_printer", "This printer isn't on the list."))
    }

    /// Sends a document to a printer, once for each key. Gives the job.
    async fn print(app: &Arc<App>, session: &Arc<Session>, printer: &str, key: &str, wanted: Wanted) -> Result<String, Refusal> {
        let listed = app.prints.listed(printer)?;
        let (id, queue) = (random::<16>(), listed.queue.clone());
        {
            let mut jobs = app.prints.jobs();
            if let Some(job) = jobs.iter().find(|job| job.session == session.id && job.key == key) {
                if job.wanted != wanted || job.printer != printer {
                    return Err(Refusal::new(StatusCode::CONFLICT, "idempotency_mismatch", "This key was used for another print."));
                }
                return if job.is == Is::InDoubt { Err(refused(Fault::InDoubt)) } else { Ok(job.id.clone()) };
            }
            jobs.push(Job {
                id: id.clone(),
                session: session.id.clone(),
                key: key.into(),
                wanted: wanted.clone(),
                printer: printer.into(),
                queue: queue.clone(),
                is: Is::Going,
                begun: Instant::now(),
            });
        }
        // It goes on when the page no longer waits. A panic leaves it in doubt, and not under way for ever.
        let (app, session, its) = (Arc::clone(app), Arc::clone(session), id.clone());
        let work = tokio::spawn(async move {
            let mut kept = InDoubt { app: Arc::clone(&app), job: its, is: Is::InDoubt };
            let sent = send(&app, &session, &queue, &wanted).await;
            match &sent {
                Ok(number) => kept.is = Is::Taken(*number),
                Err((_, true)) => {}
                // Nothing was printed, so the same key may try again.
                Err((_, false)) => app.prints.jobs().retain(|job| job.id != kept.job),
            }
            drop(kept);
            if sent.is_ok() {
                tokio::spawn(async move { note(&app, &session, wanted.doc_num).await });
            }
            sent.map_err(|(refusal, _)| refusal)
        });
        work.await.unwrap_or_else(|_| Err(refused(Fault::InDoubt)))?;
        Ok(id)
    }
}

/// Writes down how a job stands when its task is through, however that ends.
struct InDoubt {
    app: Arc<App>,
    job: String,
    is: Is,
}

impl Drop for InDoubt {
    fn drop(&mut self) {
        if let Some(job) = self.app.prints.jobs().iter_mut().find(|job| job.id == self.job) {
            job.is = self.is;
        }
    }
}

/// Fetches the document and gives it to the print system. With a refusal comes whether it may have been printed all the same.
async fn send(app: &App, session: &Session, queue: &str, wanted: &Wanted) -> Result<i32, (Refusal, bool)> {
    // Never closed, so there is always a place in the end.
    let _place = app.prints.places.acquire().await;
    let pdf = fetch(app, session, wanted.doc_num).await.map_err(|refusal| (refusal, false))?;
    app.prints.system.print(queue, wanted.copies, pdf).await.map_err(|fault| (refused(fault), fault == Fault::InDoubt))
}

/// The document, whole, as a print that breaks off in the middle would still be paper. The API says whether the person may have it.
async fn fetch(app: &App, session: &Session, document: i64) -> Result<Bytes, Refusal> {
    let answer = pass_on::read(app, session, &format!("/documents/{document}/File"), None).await?;
    if !answer.status().is_success() {
        let refused = api_client::read_json::<Value>(answer).await.err().unwrap_or(api_client::Failure::Unreadable);
        return Err(refused.into());
    }
    let too_large =
        || Refusal::new(StatusCode::UNPROCESSABLE_ENTITY, "not_printable", "This file is too large for the server. The browser can print it.");
    let length = answer.headers().get(header::CONTENT_LENGTH).and_then(|length| length.to_str().ok()?.parse::<usize>().ok());
    if length.is_some_and(|length| length > LARGEST) {
        return Err(too_large());
    }
    let content = Limited::new(answer.into_body(), LARGEST).collect().await;
    let content =
        content.map_err(|error| if error.is::<http_body_util::LengthLimitError>() { too_large() } else { api_client::Failure::Broken.into() })?;
    let content = content.to_bytes();
    // A stored picture lacks what the record says about it: turned, cropped, brightness. So it isn't what the person sees.
    if !content.starts_with(b"%PDF-") {
        let title = "Only PDFs are printed by the server. The browser can print this.";
        return Err(Refusal::new(StatusCode::UNPROCESSABLE_ENTITY, "not_printable", title));
    }
    Ok(content)
}

/// Tells the audit trail. The paper is there already, so this is tried again, and the log says it when nothing helps.
async fn note(app: &App, session: &Session, document: i64) {
    let key = &random::<16>();
    let said = &json!({ "Kind": "ImagePdf", "Action": "Printed", "DocNum": document }).to_string();
    for wait in [Duration::ZERO].into_iter().chain(AGAIN) {
        sleep(wait).await;
        let tell = |token: Arc<str>| async move {
            let request = Request::post("/").header(header::CONTENT_TYPE, "application/json").header("idempotency-key", key);
            let request = request.body(Full::from(said.clone())).map_err(|_| api_client::Failure::Unreadable)?;
            let answer = app.api.send(request, "/audit/trail/Printing", Some(&token)).await?;
            if answer.status().is_success() { Ok(()) } else { api_client::read_json::<Value>(answer).await.map(drop) }
        };
        if session.ask(&app.api, tell).await.is_ok() {
            return;
        }
    }
    log::line(&json!({ "what": "a print that isn't in the audit trail", "user": session.user.user_num }));
}

type Shared = State<Arc<App>>;

pub fn routes() -> Router<Arc<App>> {
    Router::new()
        .route("/app/printers", get(list))
        .route("/app/printers/queues", get(queues))
        .route("/app/printers/{id}/jobs", post(print))
        .route("/app/printers/{id}/jobs/{job}", get(job))
}

fn noted(answer: impl IntoResponse, what: &'static str, session: &Session) -> Response {
    let mut answer = answer.into_response();
    answer.extensions_mut().insert(Done { what, user: Some(session.user.user_num) });
    answer
}

/// The printers of the list, and how they are. When the print system doesn't answer, none can be used.
async fn list(State(app): Shared, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::GET, &headers)?;
    let prints = &app.prints;
    let known = if prints.listed.is_empty() { Vec::new() } else { prints.system.queues().await.unwrap_or_default() };
    let shown = prints.listed.iter().map(|one| {
        let (is, reason) = known.iter().find(|queue| queue.name == one.queue).map_or(("Missing", None), |queue| (queue.state, queue.reason));
        json!({ "Id": one.id, "Name": one.name, "Is": is, "Reason": reason })
    });
    Ok(noted(Json(json!({ "Printers": shown.collect::<Vec<_>>() })), "printers", &session))
}

/// For Setup: what the print system has.
async fn queues(State(app): Shared, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::GET, &headers)?;
    guard::may(&app, &session, "Setup").await?;
    let shown = app.prints.system.queues().await.map_err(refused)?.into_iter().map(|queue| {
        let Queue { name, about, place, state, reason } = queue;
        json!({ "Queue": name, "About": about, "Place": place, "Is": state, "Reason": reason })
    });
    Ok(noted(Json(json!({ "Queues": shown.collect::<Vec<_>>() })), "print queues", &session))
}

async fn print(State(app): Shared, Path(id): Path<String>, headers: HeaderMap, Json(wanted): Json<Wanted>) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::POST, &headers)?;
    let bad = |title| Refusal::new(StatusCode::BAD_REQUEST, "bad_request", title);
    let key = headers.get("idempotency-key").and_then(|key| key.to_str().ok()).filter(|key| (1..=255).contains(&key.len()));
    let key = key.ok_or_else(|| bad("A print needs an `Idempotency-Key`."))?;
    if !(1..=20).contains(&wanted.copies) {
        return Err(bad("`Copies` is a number from 1 to 20."));
    }
    let job = Prints::print(&app, &session, &id, key, wanted).await?;
    Ok(noted((StatusCode::ACCEPTED, Json(json!({ "JobId": job }))), "print", &session))
}

async fn job(State(app): Shared, Path((id, job)): Path<(String, String)>, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::GET, &headers)?;
    let found = {
        let jobs = app.prints.jobs();
        let found = jobs.iter().find(|one| one.id == job && one.printer == id && one.session == session.id);
        found.map(|one| (one.is, one.queue.clone()))
    };
    let (is, reason) = match found.ok_or_else(no_such_job)? {
        (Is::InDoubt, _) => return Err(refused(Fault::InDoubt)),
        (Is::Going, _) => ("Waiting", None),
        (Is::Taken(number), queue) => {
            let is = app.prints.system.job(&queue, number).await.map_err(|_| refused(Fault::NotReachable))?;
            // Why it doesn't come out, the printer says and not the job.
            let why = async || app.prints.system.queues().await.ok()?.into_iter().find(|one| one.name == queue)?.reason;
            match is {
                JobIs::Done => ("Done", None),
                JobIs::Gone => ("Gone", None),
                JobIs::Waiting => ("Waiting", why().await),
                JobIs::Printing => ("Printing", why().await),
                JobIs::Stopped => ("Stopped", why().await),
            }
        }
    };
    Ok(noted(Json(json!({ "Is": is, "Reason": reason })), "a print", &session))
}

#[cfg(test)]
mod tests;
