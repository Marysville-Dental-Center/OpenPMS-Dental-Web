// SPDX-License-Identifier: AGPL-3.0-or-later
//! Passes the page's requests on to the API, as they are, in the name of who is signed in.

use crate::{
    App,
    guard::{self, Done},
    refusal::Refusal,
    sessions::Session,
    signers,
};
use api_client::Failure;
use axum::{
    BoxError,
    body::{self, Body, HttpBody},
    extract::{Request, State},
    http::{self, HeaderMap, HeaderName, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};
use http_body_util::{Empty, Full, Limited};
use hyper::body::{Bytes, Incoming};
use serde_json::{Map, Value};
use std::{sync::Arc, time::Duration};

/// What isn't a file.
const LARGEST: usize = 2 << 20;
/// Of an answer that is read here: a form with all its strokes.
const LARGEST_ANSWER: usize = 32 << 20;
/// A clearinghouse's report goes as text in the body. The API takes 15 MB of it, and the rest is room for what stands around it.
const REPORT: &str = "importLegacyReport";
const LARGEST_REPORT: usize = 16 << 20;
/// The practice sets the limit for files, and the API holds to it. This one is only against what never ends.
const LARGEST_FILE: usize = 2 << 30;

/// Another read with the answer of a save: whatever the page shows, and so nothing for a patient.
const SCREEN: &str = "openpms-screen";
const ASKED: [&str; 9] =
    ["accept", "accept-encoding", "content-type", "if-match", "if-none-match", "idempotency-key", SCREEN, "openpms-background", "range"];
const ANSWERED: [HeaderName; 9] = [
    header::ACCEPT_RANGES,
    header::CONTENT_RANGE,
    header::CONTENT_TYPE,
    header::CONTENT_LENGTH,
    header::CONTENT_ENCODING,
    header::CONTENT_DISPOSITION,
    header::ETAG,
    header::LOCATION,
    header::RETRY_AFTER,
];

pub async fn pass_on(State(app): State<Arc<App>>, request: Request) -> Result<Response, Refusal> {
    let (head, content) = request.into_parts();
    let session = guard::from_page_or_in_hand(&app, &head.method, &head.headers)?;
    let path = head.uri.path().strip_prefix("/api/v1").unwrap_or_default();
    let operation = app.operations.find(&head.method, path).ok_or_else(Refusal::not_allowed)?;
    if app.reading_only && operation.saves {
        return Err(Refusal::reading_only());
    }
    let path = head.uri.query().map_or_else(|| path.to_owned(), |query| format!("{path}?{query}"));
    let hand = session.hand();
    let hand_saves = hand.filter(|hand| hand.saves(&head.method, &path));
    if hand.is_some_and(|hand| hand_saves.is_none() && !hand.reads(&head.method, &path)) {
        return Err(Refusal::in_hand());
    }
    let signers = signers::named(&session, &head.headers, operation.saves)?;
    touch(&session, &head.headers);

    let fill = |request: &mut http::request::Parts| {
        request.method = head.method.clone();
        for (_, name, value) in &signers {
            request.headers.insert(*name, value.clone());
        }
        // The answer to a patient's save is read here, so it comes as it is.
        let goes = |name: &&str| if *name == SCREEN { hand.is_none() } else { *name != "accept-encoding" || hand_saves.is_none() };
        for name in ASKED.into_iter().filter(goes) {
            if let Some(value) = head.headers.get(name) {
                request.headers.insert(name, value.clone());
            }
        }
    };
    let token = session.token(&app.api, None).await.map_err(|failure| over(&session, failure))?;
    let lost = |failure| if operation.saves { Refusal::of_save(failure) } else { failure.into() };
    // When the API refuses the token, it is too old, or the session is over. A refused request did nothing, so it can be sent again.
    let renew = async || session.token(&app.api, Some(&token)).await.map_err(|failure| over(&session, failure));
    let answer = if operation.has_file {
        let (mut parts, content) = http::Request::new(Limited::new(content, LARGEST_FILE)).into_parts();
        fill(&mut parts);
        let answer = app.api.send_file(http::Request::from_parts(parts, content), &path, Some(&token)).await.map_err(lost)?;
        if answer.status() == StatusCode::UNAUTHORIZED {
            renew().await?;
            // The file has gone by, and only the page still has it.
            return Err(
                Refusal::new(StatusCode::SERVICE_UNAVAILABLE, "send_again", "The file has to be sent once more.").after(Duration::from_secs(1))
            );
        }
        answer.map(Body::new)
    } else {
        let largest = if operation.name == REPORT { LARGEST_REPORT } else { LARGEST };
        let mut content = body::to_bytes(content, largest).await.map_err(|_| Refusal::too_large(largest >> 20))?;
        let save = match hand_saves {
            Some(hand) => {
                let save;
                (save, content) = hand.held(&head.method, &path, &content)?;
                Some((hand, save))
            }
            None => None,
        };
        if let Some(member) = operation.computer {
            content = at_computer(&content, member, &session.web_app)?;
        }
        let make = || {
            let (mut parts, content) = http::Request::new(Full::from(content.clone())).into_parts();
            fill(&mut parts);
            // This body is the web server's own, also where the page sent none.
            if operation.computer.is_some() || save.is_some() {
                parts.headers.insert(header::CONTENT_TYPE, HeaderValue::from_static("application/json"));
            }
            http::Request::from_parts(parts, content)
        };
        let key = head.headers.get("idempotency-key");
        let takes = operation.takes.unwrap_or_default();
        let on_its_way = match save {
            Some((hand, save)) => Some(hand.send(save, key, &content).await?),
            None => None,
        };
        let mut sent = app.api.send_long(takes, make(), &path, Some(&token)).await;
        let mut ended = None;
        if sent.as_ref().is_ok_and(|answer| answer.status() == StatusCode::UNAUTHORIZED) {
            match renew().await {
                Ok(token) => sent = app.api.send_long(takes, make(), &path, Some(&token)).await,
                Err(refusal) => ended = Some(refusal),
            }
        }
        // In a patient's hands the answer is read here, before the save counts as done: when it breaks off, nobody knows what became of it.
        let sent = match (sent, save) {
            (Ok(answer), Some((hand, save))) if answer.status().is_success() => read_for(answer, |content| hand.answer(save, content)).await,
            (sent, _) => sent.map(|answer| answer.map(Body::new)),
        };
        if let Some(save) = on_its_way {
            save.answered(sent.as_ref().map(|answer| answer.status()));
        }
        if let Some(refusal) = ended {
            return Err(refusal);
        }
        sent.map_err(lost)?
    };

    if operation.saves && answer.status().is_success() {
        for (id, ..) in &signers {
            signers::end(&session, id);
        }
    }
    Ok(answered(answer, operation.name, &session))
}

/// The same answer with what `of` leaves of its content, or all of it where it says none.
async fn read_for(answer: http::Response<Incoming>, of: impl FnOnce(&[u8]) -> Option<Bytes>) -> Result<http::Response<Body>, Failure> {
    let (mut head, content) = answer.into_parts();
    let content = api_client::read_up_to(http::Response::new(content), LARGEST_ANSWER).await?;
    let content = of(&content).unwrap_or(content);
    head.headers.insert(header::CONTENT_LENGTH, content.len().into());
    Ok(http::Response::from_parts(head, Body::from(content)))
}

/// The body with the web server's name for the computer, whatever the page said of it.
fn at_computer(content: &[u8], member: &str, web_app: &str) -> Result<Bytes, Refusal> {
    let content = if content.is_empty() { b"{}" } else { content };
    let mut body: Map<String, Value> = serde_json::from_slice(content).map_err(|_| Refusal::no_object())?;
    body.insert(member.to_owned(), web_app.into());
    Ok(Value::Object(body).to_string().into())
}

/// The API's answer for the page: its content as it comes, and of its headers those that are for the page.
pub fn answered<B>(answer: http::Response<B>, what: &'static str, session: &Session) -> Response
where
    B: HttpBody<Data = Bytes> + Send + 'static,
    B::Error: Into<BoxError>,
{
    let (from, content) = answer.into_parts();
    let mut headers = HeaderMap::new();
    for (name, value) in &from.headers {
        if ANSWERED.contains(name) || name.as_str().starts_with("openpms-") {
            headers.append(name, value.clone());
        }
    }
    let mut answer = (from.status, headers, Body::new(content)).into_response();
    answer.extensions_mut().insert(Done { what, user: Some(session.user.user_num) });
    answer
}

/// Somebody did something, unless the page says that it asks by itself. `reread` is a person who wants to see the same patient again.
pub fn touch(session: &Session, headers: &HeaderMap) {
    if headers.get("openpms-background").is_none_or(|value| value != "true") {
        session.touch();
    }
}

/// What the web server itself needs of the API, in the name of who is signed in. `held` is the `ETag` of what the page has already.
pub async fn read(app: &App, session: &Session, path: &str, held: Option<&HeaderValue>) -> Result<http::Response<Incoming>, Refusal> {
    read_with(app, session, path, held.map(|held| (header::IF_NONE_MATCH, held.clone()))).await
}

/// The same for what the person sees already, so that the audit trail has no second opening of the patient.
pub async fn read_again(app: &App, session: &Session, path: &str) -> Result<http::Response<Incoming>, Refusal> {
    read_with(app, session, path, Some((HeaderName::from_static("openpms-background"), HeaderValue::from_static("reread")))).await
}

async fn read_with(app: &App, session: &Session, path: &str, more: Option<(HeaderName, HeaderValue)>) -> Result<http::Response<Incoming>, Refusal> {
    let ask = async |token: &str| {
        let mut request = http::Request::new(Empty::new());
        request.headers_mut().extend(more.clone());
        app.api.send(request, path, Some(token)).await
    };
    let token = session.token(&app.api, None).await.map_err(|failure| over(session, failure))?;
    let answer = ask(&token).await?;
    if answer.status() != StatusCode::UNAUTHORIZED {
        return Ok(answer);
    }
    let token = session.token(&app.api, Some(&token)).await.map_err(|failure| over(session, failure))?;
    Ok(ask(&token).await?)
}

/// The API gave no new tokens, so the request itself never went out. If the session is over, the page learns how it ended.
fn over(session: &Session, failure: Failure) -> Refusal {
    match (session.ended(), failure) {
        (Some(reason), _) => Refusal::ended(&reason),
        (None, Failure::Refused(problem)) => Failure::Refused(problem).into(),
        (None, _) => Failure::Unreachable.into(),
    }
}
