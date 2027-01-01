// SPDX-License-Identifier: AGPL-3.0-or-later
//! Passes the page's requests on to the API, as they are, in the name of who is signed in.

use crate::{
    App,
    guard::{self, Done},
    refusal::Refusal,
    sessions::Session,
};
use api_client::Failure;
use axum::{
    body::{self, Body},
    extract::{Request, State},
    http::{self, HeaderMap, HeaderName, StatusCode, header},
    response::{IntoResponse, Response},
};
use std::sync::Arc;

/// Uploads, which are larger, come with the Images module.
const LARGEST: usize = 2 << 20;

const ASKED: [&str; 8] =
    ["accept", "accept-encoding", "content-type", "if-match", "if-none-match", "idempotency-key", "openpms-screen", "openpms-background"];
const ANSWERED: [HeaderName; 7] = [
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
    let session = guard::from_page(&app, &head.method, &head.headers)?;
    let path = head.uri.path().strip_prefix("/api/v1").unwrap_or_default();
    let operation = app.operations.find(&head.method, path).ok_or_else(Refusal::not_allowed)?;
    let path = head.uri.query().map_or_else(|| path.to_owned(), |query| format!("{path}?{query}"));
    let content = body::to_bytes(content, LARGEST).await.map_err(|_| Refusal::too_large())?;
    if !head.headers.contains_key("openpms-background") {
        session.touch();
    }

    let make = || {
        let mut request = http::Request::new(content.clone().into());
        *request.method_mut() = head.method.clone();
        for name in ASKED {
            if let Some(value) = head.headers.get(name) {
                request.headers_mut().insert(name, value.clone());
            }
        }
        request
    };
    let token = session.token(&app.api, None).await.map_err(|failure| over(&session, failure))?;
    let lost = |failure| if operation.saves { Refusal::of_save(failure) } else { failure.into() };
    let mut answer = app.api.send(make(), &path, Some(&token)).await.map_err(lost)?;
    if answer.status() == StatusCode::UNAUTHORIZED {
        // The token is too old, or the session is over. A refused request did nothing, so it can be sent again.
        let token = session.token(&app.api, Some(&token)).await.map_err(|failure| over(&session, failure))?;
        answer = app.api.send(make(), &path, Some(&token)).await.map_err(lost)?;
    }

    let (from, content) = answer.into_parts();
    let mut headers = HeaderMap::new();
    for (name, value) in &from.headers {
        if ANSWERED.contains(name) || name.as_str().starts_with("openpms-") {
            headers.append(name, value.clone());
        }
    }
    let mut answer = (from.status, headers, Body::new(content)).into_response();
    answer.extensions_mut().insert(Done { what: operation.name, user: Some(session.user.user_num) });
    Ok(answer)
}

/// The API gave no new tokens, so the request itself never went out. If the session is over, the page learns how it ended.
fn over(session: &Session, failure: Failure) -> Refusal {
    match (session.ended(), failure) {
        (Some(reason), _) => Refusal::ended(&reason),
        (None, Failure::Refused(problem)) => Failure::Refused(problem).into(),
        (None, _) => Failure::Unreachable.into(),
    }
}
