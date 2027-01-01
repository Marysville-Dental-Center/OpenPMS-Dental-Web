// SPDX-License-Identifier: AGPL-3.0-or-later
//! What can go wrong between this program and the API.

use http::StatusCode;
use serde::Deserialize;
use std::fmt;

/// The API said no, and why. Only the members that this program reads; what is passed on to the page is passed on whole.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default)]
pub struct Problem {
    /// The HTTP status.
    pub status: u16,
    /// What programs branch on.
    pub code: String,
    /// The kind of problem in a few words.
    pub title: String,
    /// What was wrong in this case.
    pub detail: String,
    /// How the session ended, with `session_ended`.
    #[serde(rename = "EndedReason")]
    pub ended_reason: Option<String>,
    /// The records that the text names.
    pub references: Box<[Reference]>,
}

/// A record that a refusal names.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default)]
pub struct Reference {
    /// What it is, such as `Patient`.
    pub kind: String,
    /// Its number.
    pub num: u64,
}

impl Problem {
    pub(crate) fn read(status: StatusCode, body: &[u8]) -> Self {
        let mut problem: Self = serde_json::from_slice(body).unwrap_or_default();
        problem.status = status.as_u16();
        if problem.code.is_empty() {
            problem.code = "no_problem".into();
        }
        problem
    }
}

/// Why there is no answer to work with.
#[derive(Clone, Debug)]
pub enum Failure {
    /// No connection: nothing was done.
    Unreachable,
    /// The connection broke off. What was asked may have been done.
    Broken,
    /// No answer in time. What was asked may have been done.
    TimedOut,
    /// An answer that isn't what the specification says.
    Unreadable,
    /// The API said no.
    Refused(Problem),
}

impl fmt::Display for Failure {
    /// For the log: no text of the API, as it could name somebody.
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Unreachable => f.write_str("the API can't be reached"),
            Self::Broken => f.write_str("the connection to the API broke"),
            Self::TimedOut => f.write_str("the API didn't answer in time"),
            Self::Unreadable => f.write_str("the API's answer can't be read"),
            Self::Refused(problem) => write!(f, "the API refused: {} {}", problem.status, problem.code),
        }
    }
}

impl std::error::Error for Failure {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_refusal_is_read_and_its_text_stays_out_of_the_log() {
        let body = br#"{"type":"about:blank","title":"Ended","status":401,"code":"session_ended","detail":"Anna Sample","EndedReason":"Idle"}"#;
        let problem = Problem::read(StatusCode::UNAUTHORIZED, body);
        assert_eq!(problem.ended_reason.as_deref(), Some("Idle"));
        assert_eq!(Failure::Refused(problem).to_string(), "the API refused: 401 session_ended");
    }

    #[test]
    fn an_answer_without_a_problem_has_a_code_too() {
        let problem = Problem::read(StatusCode::BAD_GATEWAY, b"<html>");
        assert_eq!((problem.status, problem.code.as_str()), (502, "no_problem"));
    }
}
