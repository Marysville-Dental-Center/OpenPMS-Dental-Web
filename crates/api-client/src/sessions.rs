// SPDX-License-Identifier: AGPL-3.0-or-later
//! Sessions of the API, and what is asked before anybody is signed in.

use crate::{Api, Failure, post};
use bytes::Bytes;
use http::{HeaderValue, Request};
use http_body_util::Full;
use serde::{Deserialize, Serialize};
use std::{fmt, time::Duration};

/// How this program made sure who somebody is, for the API's audit log.
#[derive(Clone, Copy, Debug, Serialize)]
pub enum How {
    /// The practice's directory checked name and password of the Windows account.
    Directory,
    /// The person had signed in to the computer, whose Kerberos ticket shows the Windows account.
    OperatingSystem,
    /// None of the ways of a practice: the trial's list of users.
    Other,
}

/// Who signs in, and where.
#[derive(Clone, Debug)]
pub struct NewSession<'a> {
    /// The Open PMS user.
    pub user_num: i64,
    /// How they were checked.
    pub how: How,
    /// The name of the computer, which the security log shows.
    pub computer: &'a str,
    /// Whether the security log gets a line for the sign-in itself.
    pub is_logged: bool,
}

/// The tokens of a session and what the API says of it.
#[derive(Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Issued {
    /// For each request, for 15 minutes.
    pub access_token: String,
    /// For the next tokens, once.
    pub refresh_token: String,
    /// When the session ends at the latest.
    pub expires_at: String,
    /// `00:20:00`: it ends after this long without use.
    #[serde(default)]
    idle_timeout: Option<String>,
}

impl Issued {
    /// How long the session lasts without use; none: as long as any.
    #[must_use]
    pub fn idle(&self) -> Option<Duration> {
        let mut seconds = 0;
        for part in self.idle_timeout.as_deref()?.split(':') {
            seconds = seconds * 60 + part.parse::<u64>().ok()?;
        }
        (seconds > 0).then(|| Duration::from_secs(seconds))
    }
}

impl fmt::Debug for Issued {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Issued").field("expires_at", &self.expires_at).finish_non_exhaustive()
    }
}

/// The names that the practice shows before anybody is signed in.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct SignInScreen {
    /// The name is typed, so there are none to choose.
    pub is_name_typed: bool,
    /// The names.
    #[serde(default)]
    pub users: Vec<SignInUser>,
}

/// One name to choose.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "PascalCase")]
pub struct SignInUser {
    /// The user's number.
    pub user_num: i64,
    /// The user's name.
    pub user_name: String,
}

/// An Open PMS user that a Windows account belongs to.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct DirectoryUser {
    /// The user's number.
    pub user_num: i64,
    /// The user's name.
    pub user_name: String,
    /// Too many wrong passwords, in this or another program of the practice.
    pub is_locked_out: bool,
    /// Until when.
    #[serde(default)]
    pub locked_until: Option<String>,
}

/// The users of a Windows account.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct DirectoryUsers {
    /// The account's name without its domain, as the API read it from what was typed.
    pub account: String,
    /// None: the account is linked to nobody.
    pub items: Vec<DirectoryUser>,
}

/// What the API made of an attempt.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct DirectoryAttempt {
    /// `Recorded`, `LockedOut` (nothing was recorded) or `NoLinkedUser`.
    pub outcome: String,
    /// The users it was recorded on, as they are after it.
    pub items: Vec<DirectoryUser>,
}

#[derive(Serialize)]
#[serde(rename_all = "PascalCase")]
struct Create<'a> {
    method: &'a str,
    user_num: i64,
    auth_method: How,
    session_name: &'a str,
    log_sign_in: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "PascalCase")]
struct Account<'a> {
    account: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    succeeded: Option<bool>,
}

#[derive(Serialize)]
#[serde(rename_all = "PascalCase")]
struct Refresh<'a> {
    refresh_token: &'a str,
}

impl Api {
    /// The names to choose from.
    ///
    /// # Errors
    /// When the API can't be asked or says no.
    pub async fn sign_in_screen(&self) -> Result<SignInScreen, Failure> {
        self.json(Request::new(Full::default()), "/auth/signinscreen", None).await
    }

    /// The names of the permissions that the user of this token has.
    ///
    /// # Errors
    /// When the API can't be asked or says no.
    pub async fn permissions(&self, token: &str) -> Result<Vec<String>, Failure> {
        #[derive(Deserialize)]
        #[serde(rename_all = "PascalCase")]
        struct Me {
            permissions: Vec<Permission>,
        }
        #[derive(Deserialize)]
        #[serde(rename_all = "PascalCase")]
        struct Permission {
            perm_type: String,
        }
        let me: Me = self.json(Request::new(Full::default()), "/auth/me", Some(token)).await?;
        Ok(me.permissions.into_iter().map(|one| one.perm_type).collect())
    }

    /// The users that a Windows account belongs to. `account` is what was typed.
    ///
    /// # Errors
    /// When the API can't be asked or says no: `directory_sign_in_off`, `service_account`.
    pub async fn find_directory_users(&self, account: &str) -> Result<DirectoryUsers, Failure> {
        self.json(post(&Account { account, succeeded: None })?, "/auth/directory/Users", None).await
    }

    /// Tells whether the directory took the password, for the lock that all programs of the practice share.
    ///
    /// # Errors
    /// When the API can't be asked or says no.
    pub async fn record_directory_attempt(&self, account: &str, succeeded: bool) -> Result<DirectoryAttempt, Failure> {
        self.json(post(&Account { account, succeeded: Some(succeeded) })?, "/auth/directory/Attempts", None).await
    }

    /// Opens a session for somebody whom this program has checked.
    ///
    /// # Errors
    /// When the API can't be asked or says no.
    pub async fn open_session(&self, new: &NewSession<'_>) -> Result<Issued, Failure> {
        let body = Create { method: "Client", user_num: new.user_num, auth_method: new.how, session_name: new.computer, log_sign_in: new.is_logged };
        self.json(post(&body)?, "/auth/sessions", None).await
    }

    /// New tokens for old. `key` belongs to this refresh token and is the same each time it is sent, so that a lost answer can be asked for again. With `by_itself` nobody did
    /// anything, and the session's time without use runs on.
    ///
    /// # Errors
    /// When the API can't be asked or says no: then the session is over, and the refusal says how it ended.
    pub async fn refresh_session(&self, refresh_token: &str, key: &str, by_itself: bool) -> Result<Issued, Failure> {
        let mut request = post(&Refresh { refresh_token })?;
        request.headers_mut().insert("Idempotency-Key", HeaderValue::from_str(key).map_err(|_| Failure::Unreadable)?);
        if by_itself {
            request.headers_mut().insert("Openpms-Background", HeaderValue::from_static("true"));
        }
        self.json(request, "/auth/sessions/Refresh", None).await
    }

    /// Ends the session.
    ///
    /// # Errors
    /// When the API can't be asked. That the session was over already is none.
    pub async fn close_session(&self, token: &str) -> Result<(), Failure> {
        let mut request = Request::new(Full::<Bytes>::default());
        *request.method_mut() = http::Method::POST;
        self.send(request, "/auth/sessions/SignOut", Some(token)).await.map(drop)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn issued(idle: &str) -> Issued {
        let text = format!(
            r#"{{"SessionNum":1,"AccessToken":"secret-a","RefreshToken":"secret-r","ExpiresAt":"2027-01-01T08:00:00-08:00","IdleTimeout":{idle}}}"#
        );
        serde_json::from_str(&text).expect("as the API writes it")
    }

    #[test]
    fn the_time_without_use_is_read() {
        assert_eq!(issued(r#""00:20:00""#).idle(), Some(Duration::from_secs(1200)));
        assert_eq!(issued("null").idle(), None);
        assert_eq!(issued(r#""00:00:00""#).idle(), None);
    }

    #[test]
    fn no_token_is_ever_written_out() {
        assert!(!format!("{:?}", issued("null")).contains("secret"));
    }
}
