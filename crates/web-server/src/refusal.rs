// SPDX-License-Identifier: AGPL-3.0-or-later
//! What the web server itself says no with, in the form that the API uses.

use api_client::Failure;
use axum::{
    http::{HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};
use serde_json::{Value, json};
use std::time::Duration;

#[derive(Debug)]
pub struct Refusal {
    status: StatusCode,
    code: String,
    title: String,
    /// How long to wait.
    after: Option<Duration>,
    /// What else the page is told.
    more: Vec<(&'static str, Value)>,
}

impl Refusal {
    pub fn is(&self, code: &str) -> bool {
        self.code == code
    }

    pub fn new(status: StatusCode, code: &str, title: &str) -> Self {
        Self { status, code: code.into(), title: title.into(), after: None, more: Vec::new() }
    }

    pub fn after(self, rest: Duration) -> Self {
        Self { after: Some(rest), ..self }
    }

    /// Something more for the page, by its name.
    pub fn with(mut self, name: &'static str, value: Option<impl Into<Value>>) -> Self {
        self.more.extend(value.map(|value| (name, value.into())));
        self
    }

    pub fn not_signed_in() -> Self {
        Self::new(StatusCode::UNAUTHORIZED, "not_signed_in", "Nobody is signed in.")
    }

    pub fn ended(reason: &str) -> Self {
        Self::new(StatusCode::UNAUTHORIZED, "session_ended", "The session has ended.").with("EndedReason", Some(reason))
    }

    pub fn another_user() -> Self {
        Self::new(StatusCode::CONFLICT, "another_user", "Somebody else has signed in since this page was opened.")
    }

    pub fn in_hand() -> Self {
        Self::new(StatusCode::FORBIDDEN, "in_hand", "This was given to a patient. Somebody of the staff has to sign in with name and password.")
    }

    pub fn not_to_hand_over() -> Self {
        Self::new(StatusCode::BAD_REQUEST, "not_to_hand_over", "This can't be handed to a patient.")
    }

    pub fn forged() -> Self {
        Self::new(StatusCode::FORBIDDEN, "csrf_failed", "The request doesn't show that it comes from this page.")
    }

    /// The practice has the web app for looking only (`OPENPMS_WEB_READING_ONLY`).
    pub fn reading_only() -> Self {
        Self::new(StatusCode::FORBIDDEN, "reading_only", "This web server only reads. Nothing was saved.")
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

    pub fn no_object() -> Self {
        Self::new(StatusCode::BAD_REQUEST, "malformed_body", "The body is not an object.")
    }

    pub fn too_large(megabytes: usize) -> Self {
        Self::new(StatusCode::PAYLOAD_TOO_LARGE, "too_large", &format!("The request is larger than {megabytes} MB."))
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
                Self::new(status, &problem.code, &problem.title).with("EndedReason", problem.ended_reason)
            }
        }
    }
}

#[cfg(test)]
impl Refusal {
    /// What the page is told.
    pub fn told(self) -> Value {
        let mut told = json!({ "code": self.code });
        for (name, value) in self.more {
            told[name] = value;
        }
        told
    }
}

impl IntoResponse for Refusal {
    fn into_response(self) -> Response {
        let mut problem = json!({ "type": "about:blank", "title": self.title, "status": self.status.as_u16(), "code": self.code });
        for (name, value) in self.more {
            problem[name] = value;
        }
        let kind = HeaderValue::from_static("application/problem+json");
        let mut answer = (self.status, [(header::CONTENT_TYPE, kind)], problem.to_string()).into_response();
        if let Some(after) = self.after {
            answer.headers_mut().insert(header::RETRY_AFTER, after.as_secs().max(1).into());
        }
        answer
    }
}
