// SPDX-License-Identifier: AGPL-3.0-or-later
//! Where helpers come in (docs/helper.md), and what the page asks about the one beside it: pairing and removing. Taking X-rays comes with the Images module;
//! until then no series begins, and a helper that holds images keeps them.

use crate::{
    App,
    guard::{self, Done},
    helper_hub::{Limits, ToPage},
    helper_routes::{Around, Files, Meeting},
    log,
    refusal::Refusal,
    sessions::Session,
};
use api_client::Failure;
use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, HeaderValue, Method, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{delete, get, post},
};
use helper_protocol::{Image, NotFiled, Note};
use serde::Deserialize;
use serde_json::json;
use std::{future::ready, io, path::PathBuf, pin::Pin, sync::Arc};

/// Says which helper is beside this browser. Scripts can't read it.
const MARK: &str = "__Host-computer";
/// 400 days, the longest that browsers keep a cookie. Each new page begins them anew.
const KEPT: u32 = 400 * 24 * 60 * 60;

type Answer<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// The rest of the web server, as the helpers need it.
pub struct Rest;

impl Around for Rest {
    /// Never "filed": on that word a helper deletes its copy.
    fn file(&self, _: Image, _: Files, _: String) -> Answer<'_, Result<u64, NotFiled>> {
        Box::pin(ready(Err(NotFiled::Person)))
    }
    fn log(&self, _: Note, _: String) -> Answer<'_, bool> {
        Box::pin(ready(false))
    }
    fn tell(&self, _: &str, _: ToPage) {}
    fn line(&self, text: &str) {
        log::note("helper", text);
    }
}

struct Door {
    app: Arc<App>,
    meeting: Arc<Meeting<Rest>>,
}

type Shared = State<Arc<Door>>;

/// `book` is the file with the pairings.
pub fn open(book: PathBuf) -> io::Result<Arc<Meeting<Rest>>> {
    Meeting::new(Rest, book, Limits::default())
}

pub fn routes(app: &Arc<App>, meeting: &Arc<Meeting<Rest>>) -> Router {
    Router::new()
        .route("/app/helper", get(beside))
        .route("/app/helper/pair", post(pair))
        .route("/app/helpers/{number}", delete(remove))
        .with_state(Arc::new(Door { app: Arc::clone(app), meeting: Arc::clone(meeting) }))
        .merge(meeting.routes())
}

fn mark(headers: &HeaderMap) -> Option<&str> {
    let cookies = headers.get_all(header::COOKIE).iter().filter_map(|value| value.to_str().ok()).flat_map(|value| value.split(';'));
    cookies.filter_map(|one| one.trim().split_once('=')).find(|(name, _)| *name == MARK).map(|(_, value)| value)
}

fn set_mark(answer: &mut Response, mark: &str) {
    if let Ok(cookie) = HeaderValue::from_str(&format!("{MARK}={mark}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age={KEPT}")) {
        answer.headers_mut().insert(header::SET_COOKIE, cookie);
    }
}

fn noted(answer: impl IntoResponse, what: &'static str, session: &Session) -> Response {
    let mut answer = answer.into_response();
    answer.extensions_mut().insert(Done { what, user: Some(session.user.user_num) });
    answer
}

/// The helper beside this browser, if one was paired.
async fn beside(State(door): Shared, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&door.app, &Method::GET, &headers)?;
    let found = mark(&headers).and_then(|mark| {
        let (number, computer) = door.meeting.with(|hub, _| {
            let number = hub.book.beside(mark);
            (number.and_then(|number| Some((number, hub.book.helper(number)?.computer.clone()))), vec![])
        })?;
        Some((mark, json!({ "Number": number, "Computer": computer })))
    });
    let mut answer = noted(Json(json!({ "Helper": found.as_ref().map(|(_, helper)| helper) })), "helper", &session);
    if let Some((mark, _)) = found {
        set_mark(&mut answer, mark);
    }
    Ok(answer)
}

/// The API says who may set up computers.
async fn may_set_up(app: &App, session: &Session) -> Result<(), Refusal> {
    let token = session.token(&app.api, None).await?;
    let permissions = match app.api.permissions(&token).await {
        Err(Failure::Refused(problem)) if problem.status == 401 => app.api.permissions(&session.token(&app.api, Some(&token)).await?).await?,
        answer => answer?,
    };
    if permissions.iter().any(|one| one == "Setup") {
        return Ok(());
    }
    Err(Refusal::new(StatusCode::FORBIDDEN, "permission_denied", "This needs the permission Setup."))
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Typed {
    code: String,
}

async fn pair(State(door): Shared, headers: HeaderMap, Json(typed): Json<Typed>) -> Result<Response, Refusal> {
    let session = guard::from_page(&door.app, &Method::POST, &headers)?;
    may_set_up(&door.app, &session).await?;
    let paired = door.meeting.with(|hub, now| hub.typed(&typed.code, session.user.user_num, now));
    let (number, mark) = paired.ok_or_else(|| {
        Refusal::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "wrong_code",
            "No helper shows this code now. A code is good for five minutes and for one use.",
        )
    })?;
    let mut answer = noted(Json(json!({ "Number": number })), "pair a helper", &session);
    set_mark(&mut answer, &mark);
    Ok(answer)
}

async fn remove(State(door): Shared, Path(number): Path<u64>, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&door.app, &Method::DELETE, &headers)?;
    may_set_up(&door.app, &session).await?;
    door.meeting.with(|hub, now| ((), hub.remove(number, now)));
    Ok(noted(StatusCode::NO_CONTENT, "remove a helper", &session))
}
