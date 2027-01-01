// SPDX-License-Identifier: AGPL-3.0-or-later
//! A second person who signs in beside the one who is signed in, for the signature of one save. Their session of the API is kept here, beside the session that asked, and the page knows
//! only a number for it.

use crate::{App, guard, own::noted, pass_on, refusal::Refusal, sessions::Session, sign_in};
use api_client::{Api, How, NewSession, SignInUser};
use axum::{
    Json,
    extract::{ConnectInfo, Path, State},
    http::{HeaderMap, HeaderValue, Method, StatusCode},
    response::Response,
};
use serde_json::json;
use std::{net::SocketAddr, sync::Arc, time::Duration};
use tokio::{
    sync::oneshot::{self, Sender},
    time::sleep,
};

/// So long a person may take to sign. The API's token is good for longer.
pub const LIFE: Duration = Duration::from_secs(10 * 60);
/// Two can sign one save, and one of them may be exchanged for another.
const MOST: usize = 3;
/// What the page sends with a save, and what the API takes.
const HEADERS: [(&str, &str); 2] = [("openpms-sign-as", "openpms-signer"), ("openpms-sign-as-2", "openpms-signer2")];

/// Who signs. Once it is dropped, its session of the API is closed.
pub struct Signer {
    id: String,
    user: SignInUser,
    token: Arc<str>,
    _here: Sender<()>,
}

/// Keeps a second person's session beside this one, until they have signed, until it is ended, and for `life` at most. Gives the number for it.
pub fn keep(session: &Arc<Session>, api: &Api, token: &str, user: SignInUser, life: Duration) -> Result<String, Refusal> {
    let (token, id): (Arc<str>, _) = (token.into(), crate::sessions::random::<8>());
    let (here, gone) = oneshot::channel();
    let signer = Signer { id: id.clone(), user, token: Arc::clone(&token), _here: here };
    let kept = session.signers(|all| {
        if session.hand().is_some() {
            return Err(Refusal::in_hand());
        }
        if all.len() >= MOST {
            return Err(too_many());
        }
        all.push(signer);
        Ok(id.clone())
    });
    // Also when there was no place: then it is gone already, and its session is closed at once.
    let (session, api) = (Arc::clone(session), api.clone());
    tokio::spawn(async move {
        tokio::select! {
            _ = gone => {}
            () = sleep(life) => {}
            () = session.over() => {}
        }
        end(&session, &id);
        // If the API can't be told, it ends by itself after its time without use.
        let _ = api.close_session(&token).await;
    });
    kept
}

/// They have signed, or don't sign after all.
pub fn end(session: &Session, id: &str) {
    session.signers(|all| all.retain(|one| one.id != id));
}

fn too_many() -> Refusal {
    Refusal::new(StatusCode::CONFLICT, "too_many_signers", "Three other people have signed in for a signature already. Let one of them go first.")
}

fn ended() -> Refusal {
    Refusal::new(StatusCode::FORBIDDEN, "signer_ended", "The sign-in of the person who signs has ended. They have to sign in once more.")
}

/// Who has this number: it, their token, and who they are.
pub fn find(session: &Session, id: &[u8]) -> Result<(String, Arc<str>, SignInUser), Refusal> {
    let found =
        session.signers(|all| all.iter().find(|one| one.id.as_bytes() == id).map(|one| (one.id.clone(), Arc::clone(&one.token), one.user.clone())));
    found.ok_or_else(ended)
}

/// Those whom the page names with a request: their numbers, and the headers for the API.
pub fn named(session: &Session, headers: &HeaderMap, is_save: bool) -> Result<Vec<(String, &'static str, HeaderValue)>, Refusal> {
    let mut signers = Vec::new();
    for (from_page, to_api) in HEADERS {
        let Some(id) = headers.get(from_page) else { continue };
        if !is_save {
            return Err(Refusal::new(StatusCode::BAD_REQUEST, "signer_not_taken", "Nobody signs what is only read."));
        }
        let (id, token, _) = find(session, id.as_bytes())?;
        let mut value = HeaderValue::try_from(format!("Bearer {token}")).map_err(|_| ended())?;
        value.set_sensitive(true);
        signers.push((id, to_api, value));
    }
    Ok(signers)
}

/// Opens the second person's session, whoever they have shown to be.
async fn let_in(app: &App, session: &Arc<Session>, from: SocketAddr, user: SignInUser, how: How) -> Result<Response, Refusal> {
    if session.signers(|all| all.len() >= MOST) {
        return Err(too_many());
    }
    let computer = from.ip().to_string();
    // They sign and don't log on: the security log has the signature.
    let issued = app.api.open_session(&NewSession { user_num: user.user_num, how, computer: &computer, is_logged: false }).await?;
    let id = keep(session, &app.api, &issued.access_token, user.clone(), LIFE)?;
    Ok(noted(Json(json!({ "SignerId": id, "User": user })), "second sign in", Some(session)))
}

/// Name and password of the second person, checked as at the sign-in.
pub async fn with_password(
    State(app): State<Arc<App>>,
    ConnectInfo(from): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(typed): Json<sign_in::Typed>,
) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::POST, &headers)?;
    pass_on::touch(&session, &headers);
    let user = sign_in::by_password(&app, from, typed).await?;
    let_in(&app, &session, from, user, How::Directory).await
}

/// Ends it. That it has ended already is no fault.
pub async fn remove(State(app): State<Arc<App>>, Path(id): Path<String>, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::DELETE, &headers)?;
    end(&session, &id);
    Ok(noted(StatusCode::NO_CONTENT, "end second sign in", Some(&session)))
}

#[cfg(feature = "trial")]
pub mod trial {
    use super::{App, Arc, ConnectInfo, HeaderMap, How, Json, Method, Refusal, Response, SocketAddr, State, guard, let_in};
    use crate::own::trial::{Chosen, find};

    /// Without a password, for the made-up users of the API's trial server.
    pub async fn sign_in(
        State(app): State<Arc<App>>,
        ConnectInfo(from): ConnectInfo<SocketAddr>,
        headers: HeaderMap,
        Json(chosen): Json<Chosen>,
    ) -> Result<Response, Refusal> {
        let session = guard::from_page(&app, &Method::POST, &headers)?;
        let user = find(&app, &chosen).await?;
        let_in(&app, &session, from, user, How::Other).await
    }
}
