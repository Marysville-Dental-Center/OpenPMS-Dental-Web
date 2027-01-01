// SPDX-License-Identifier: AGPL-3.0-or-later
//! What the web server itself says no with, in the form that the API uses.

use api_client::{Failure, SignInUser};
use axum::{
    http::{HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};
use serde_json::json;
use std::time::Duration;

#[derive(Debug)]
pub struct Refusal {
    status: StatusCode,
    code: String,
    title: String,
    ended_reason: Option<String>,
    /// How long to wait.
    after: Option<Duration>,
    /// Until when it holds.
    until: Option<String>,
    /// To choose from.
    users: Vec<SignInUser>,
}

impl Refusal {
    pub fn new(status: StatusCode, code: &str, title: &str) -> Self {
        Self { status, code: code.into(), title: title.into(), ended_reason: None, after: None, until: None, users: Vec::new() }
    }

    pub fn after(self, rest: Duration) -> Self {
        Self { after: Some(rest), ..self }
    }

    pub fn until(self, until: Option<&str>) -> Self {
        Self { until: until.map(Into::into), ..self }
    }

    pub fn with_users(self, users: Vec<SignInUser>) -> Self {
        Self { users, ..self }
    }

    pub fn not_signed_in() -> Self {
        Self::new(StatusCode::UNAUTHORIZED, "not_signed_in", "Nobody is signed in.")
    }

    pub fn ended(reason: &str) -> Self {
        Self { ended_reason: Some(reason.into()), ..Self::new(StatusCode::UNAUTHORIZED, "session_ended", "The session has ended.") }
    }

    pub fn another_user() -> Self {
        Self::new(StatusCode::CONFLICT, "another_user", "Somebody else has signed in since this page was opened.")
    }

    pub fn forged() -> Self {
        Self::new(StatusCode::FORBIDDEN, "csrf_failed", "The request doesn't show that it comes from this page.")
    }

    pub fn not_allowed() -> Self {
        Self::new(StatusCode::NOT_FOUND, "operation_not_allowed", "The web server doesn't pass this on.")
    }

    /// A save without an answer: once it has gone out, nobody knows whether it was done.
    pub fn of_save(failure: Failure) -> Self {
        let status = match failure {
            Failure::Broken | Failure::Unreadable => StatusCode::BAD_GATEWAY,
            Failure::TimedOut => StatusCode::GATEWAY_TIMEOUT,
            Failure::Unreachable | Failure::Refused(_) => return failure.into(),
        };
        Self::new(status, "save_in_doubt", "The answer was lost, so it isn't known whether this was saved.")
    }

    pub fn too_large() -> Self {
        Self::new(StatusCode::PAYLOAD_TOO_LARGE, "too_large", "The request is larger than 2 MB.")
    }
}

impl From<Failure> for Refusal {
    fn from(failure: Failure) -> Self {
        match failure {
            Failure::Unreachable | Failure::Broken => Self::new(StatusCode::BAD_GATEWAY, "api_unreachable", "Open PMS can't reach its server."),
            Failure::TimedOut => Self::new(StatusCode::GATEWAY_TIMEOUT, "api_timeout", "Open PMS's server didn't answer in time."),
            Failure::Unreadable => Self::new(StatusCode::BAD_GATEWAY, "api_unreadable", "Open PMS's server gave an answer that can't be read."),
            Failure::Refused(problem) => {
                let status = StatusCode::from_u16(problem.status).unwrap_or(StatusCode::BAD_GATEWAY);
                Self { ended_reason: problem.ended_reason, ..Self::new(status, &problem.code, &problem.title) }
            }
        }
    }
}

impl IntoResponse for Refusal {
    fn into_response(self) -> Response {
        let mut problem = json!({ "type": "about:blank", "title": self.title, "status": self.status.as_u16(), "code": self.code });
        if let Some(reason) = self.ended_reason {
            problem["EndedReason"] = reason.into();
        }
        if let Some(until) = self.until {
            problem["Until"] = until.into();
        }
        if !self.users.is_empty() {
            problem["Users"] = json!(self.users);
        }
        let kind = HeaderValue::from_static("application/problem+json");
        let mut answer = (self.status, [(header::CONTENT_TYPE, kind)], problem.to_string()).into_response();
        if let Some(after) = self.after {
            answer.headers_mut().insert(header::RETRY_AFTER, after.as_secs().max(1).into());
        }
        answer
    }
}
