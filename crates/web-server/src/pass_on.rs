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
use http_body_util::{Full, Limited};
use std::{sync::Arc, time::Duration};

/// What isn't a file.
const LARGEST: usize = 2 << 20;
/// The practice sets the limit for files, and the API holds to it. This one is only against what never ends.
const LARGEST_FILE: usize = 2 << 30;

const ASKED: [&str; 9] =
    ["accept", "accept-encoding", "content-type", "if-match", "if-none-match", "idempotency-key", "openpms-screen", "openpms-background", "range"];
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
    let session = guard::from_page(&app, &head.method, &head.headers)?;
    let path = head.uri.path().strip_prefix("/api/v1").unwrap_or_default();
    let operation = app.operations.find(&head.method, path).ok_or_else(Refusal::not_allowed)?;
    let path = head.uri.query().map_or_else(|| path.to_owned(), |query| format!("{path}?{query}"));
    if !head.headers.contains_key("openpms-background") {
        session.touch();
    }

    let fill = |request: &mut http::request::Parts| {
        request.method = head.method.clone();
        for name in ASKED {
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
        answer
    } else {
        let content = body::to_bytes(content, LARGEST).await.map_err(|_| Refusal::too_large())?;
        let make = || {
            let (mut parts, content) = http::Request::new(Full::from(content.clone())).into_parts();
            fill(&mut parts);
            http::Request::from_parts(parts, content)
        };
        let answer = app.api.send(make(), &path, Some(&token)).await.map_err(lost)?;
        if answer.status() == StatusCode::UNAUTHORIZED { app.api.send(make(), &path, Some(&renew().await?)).await.map_err(lost)? } else { answer }
    };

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
