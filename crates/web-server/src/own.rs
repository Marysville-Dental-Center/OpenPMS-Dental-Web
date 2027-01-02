// SPDX-License-Identifier: AGPL-3.0-or-later
//! The web server's own requests, `/app/...`: signing in and out, the session, live changes.

use crate::{
    App,
    guard::{self, COOKIE, Done},
    hand,
    refusal::Refusal,
    sessions::Session,
    sign_in, signers,
};
use axum::{
    Json, Router,
    extract::{ConnectInfo, Query, State},
    http::{HeaderMap, HeaderValue, Method, StatusCode, header},
    response::{IntoResponse, Response, Sse},
    routing::{any, delete, get, post},
};
use serde::Deserialize;
use serde_json::json;
use std::{
    net::{IpAddr, SocketAddr},
    sync::Arc,
};

type Shared = State<Arc<App>>;

pub fn routes() -> Router<Arc<App>> {
    let routes = Router::new()
        .route("/app/session", get(session))
        .route("/app/signin", get(ways).post(sign_in::with_password))
        .route("/app/signin/windows", get(sign_in::with_ticket))
        .route("/app/signers", post(signers::with_password))
        .route("/app/signers/{id}", delete(signers::remove))
        .route("/app/hand", post(hand::over))
        .route("/app/hand/more", post(hand::more))
        .route("/app/signout", post(sign_out))
        .route("/app/active", post(active))
        .route("/app/events", get(events));
    #[cfg(feature = "trial")]
    let routes = routes.route("/app/signin/trial", post(trial::sign_in)).route("/app/signers/trial", post(signers::trial::sign_in));
    routes.route("/app/{*other}", any(|| async { Refusal::not_allowed() }))
}

pub fn noted(answer: impl IntoResponse, what: &'static str, session: Option<&Session>) -> Response {
    let mut answer = answer.into_response();
    answer.extensions_mut().insert(Done { what, user: session.map(|session| session.user.user_num) });
    answer
}

async fn session(State(app): Shared, headers: HeaderMap) -> Response {
    match guard::signed_in_or_in_hand(&app, &headers, None) {
        Ok(session) => noted(Json(hand::shown(&app, &session)), "session", Some(&session)),
        Err(refusal) => noted(refusal, "session", None),
    }
}

async fn ways(State(app): Shared, ConnectInfo(from): ConnectInfo<SocketAddr>, headers: HeaderMap) -> Result<Response, Refusal> {
    let has_tickets = app.ways.tickets.is_some() && hand::may_show_account(&app, &headers, from.ip());
    let there = [(has_tickets, "Windows"), (app.ways.directory.is_some(), "Form"), (cfg!(feature = "trial"), "Trial")];
    let ways: Vec<_> = there.into_iter().filter_map(|(is_there, way)| is_there.then_some(way)).collect();
    // Names to pick from come with shared computers (docs/plan.md); until then a practice's people type theirs.
    let (is_typed, users) = if cfg!(feature = "trial") {
        let screen = app.api.sign_in_screen().await?;
        (screen.is_name_typed, screen.users)
    } else {
        (true, Vec::new())
    };
    Ok(noted(Json(json!({ "Ways": ways, "IsNameTyped": is_typed, "Users": users, "HasSigners": true })), "ways to sign in", None))
}

/// Keeps a new session and gives its cookie. Whoever was signed in in this browser before is signed out, and it is in no patient's hands any more.
pub async fn begin(app: &App, headers: &HeaderMap, from: IpAddr, new: Session) -> Response {
    if let Some(before) = guard::by_cookie(app, headers) {
        // When the API can't be asked, it ends the old session itself after its time without use.
        let _ = before.sign_out(&app.api, "SignedOut").await;
    }
    let session = app.sessions.add(new, &app.api);
    let mut answer = noted(Json(hand::shown(app, &session)), "sign in", Some(&session));
    set_cookie(&mut answer, session.cookie(), "");
    hand::back(app, headers, from, &mut answer);
    answer
}

fn set_cookie(answer: &mut Response, value: &str, more: &str) {
    if let Ok(cookie) = HeaderValue::from_str(&format!("{COOKIE}={value}; Path=/; Secure; HttpOnly; SameSite=Strict{more}")) {
        answer.headers_mut().insert(header::SET_COOKIE, cookie);
    }
}

/// Also when a patient gives it back: the session is over with it, and the browser keeps its mark until somebody signs in.
async fn sign_out(State(app): Shared, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page_or_in_hand(&app, &Method::POST, &headers)?;
    let result = session.sign_out(&app.api, "SignedOut").await.map_err(Refusal::from);
    let mut answer = noted(result.map(|()| StatusCode::NO_CONTENT), "sign out", Some(&session));
    set_cookie(&mut answer, "", "; Max-Age=0");
    Ok(answer)
}

/// Also in a patient's hands: who reads long isn't signed out meanwhile. That has its own longest time.
async fn active(State(app): Shared, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page_or_in_hand(&app, &Method::POST, &headers)?;
    session.active(&app.api).await?;
    Ok(noted(StatusCode::NO_CONTENT, "active", Some(&session)))
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Window {
    session: String,
    after: Option<String>,
}

/// `EventSource` can't send headers of ours, so the tab names its session in the address. A foreign page can't read the answer.
async fn events(State(app): Shared, Query(window): Query<Window>, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::signed_in(&app, &headers, Some(&window.session))?;
    let after = headers.get("last-event-id").and_then(|value| value.to_str().ok()).map(str::to_owned).or(window.after);
    let changes = session.live.listen(after.as_deref());
    // Handed over since the look above: then this window hasn't heard that its stream ends.
    if session.hand().is_some() {
        return Err(Refusal::in_hand());
    }
    Ok(noted(Sse::new(changes), "events", Some(&session)))
}

#[cfg(feature = "trial")]
pub mod trial {
    use super::{App, Deserialize, HeaderMap, Json, Refusal, Response, Session, Shared, State, begin, guard};
    use api_client::{How, NewSession, SignInUser};
    use axum::extract::ConnectInfo;
    use std::net::SocketAddr;

    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    pub struct Chosen {
        user_num: i64,
    }

    /// The one who was chosen, if the trial server has them.
    pub async fn find(app: &App, chosen: &Chosen) -> Result<SignInUser, Refusal> {
        let screen = app.api.sign_in_screen().await?;
        screen.users.into_iter().find(|user| user.user_num == chosen.user_num).ok_or_else(Refusal::not_signed_in)
    }

    /// Without a password, for the made-up users of the API's trial server.
    pub async fn sign_in(
        State(app): Shared,
        ConnectInfo(from): ConnectInfo<SocketAddr>,
        headers: HeaderMap,
        Json(chosen): Json<Chosen>,
    ) -> Result<Response, Refusal> {
        guard::from_here(&headers, "signin")?;
        let app: &App = &app;
        let user = find(app, &chosen).await?;
        // Until a browser has a name of its own (docs/design.md, section 3.3), the security log names its address.
        let computer = from.ip().to_string();
        let issued = app
            .api
            .open_session(&NewSession { user_num: user.user_num, how: How::Other, computer: &crate::sign_in::logged_as(&computer), is_logged: true })
            .await?;
        Ok(begin(app, &headers, from.ip(), Session::new(user, computer, &issued)).await)
    }
}
