// SPDX-License-Identifier: AGPL-3.0-or-later
//! The ways in of a practice: the browser's Kerberos ticket, and name and password of the Windows account. Both end in "this is that Windows account"; the API says which user of Open PMS
//! it belongs to.

use crate::{
    App,
    guard::{self, Done},
    hand, log,
    own::begin,
    refusal::Refusal,
    sessions::Session,
    tries::Tries,
};
use api_client::{DirectoryUser, How, NewSession, SignInUser};
use axum::{
    Json,
    extract::{ConnectInfo, Query, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use serde_json::json;
use std::{net::SocketAddr, pin::Pin, sync::Arc, time::Instant};
use windows_sign_in::{Answer, Refused};
use zeroize::Zeroizing;

/// Which ways there are here.
#[derive(Default)]
pub struct Ways {
    pub directory: Option<Directory>,
    pub tickets: Option<Tickets>,
    pub tries: Tries,
}

/// Asks the practice's directory whether an account and a password belong together.
pub type Directory = Box<dyn Fn(String, Zeroizing<String>) -> Pin<Box<dyn Future<Output = Answer> + Send>> + Send + Sync>;

/// Checks the browsers' tickets.
pub struct Tickets {
    /// `EXAMPLE.TEST`. A ticket of another domain that this one trusts is nobody of the practice.
    pub realm: String,
    pub check: Check,
}

type Check = Box<dyn Fn(&[u8]) -> Result<Shown, Refused> + Send + Sync>;

/// Whose ticket it is, and the server's proof for the browser.
pub struct Shown {
    pub account: windows_sign_in::Account,
    pub proof: Option<Vec<u8>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Typed {
    user_name: String,
    password: Zeroizing<String>,
    /// Which of several users of the account, after `several_users`.
    user_num: Option<i64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Chosen {
    user_num: Option<i64>,
}

fn failed() -> Refusal {
    Refusal::new(
        StatusCode::UNAUTHORIZED,
        "sign_in_failed",
        "The name or the password is wrong, or the Windows account is linked to no user of Open PMS - Dental.",
    )
}

fn locked_out(users: &[DirectoryUser]) -> Refusal {
    let until = users.iter().filter_map(|user| user.locked_until.as_deref()).min();
    Refusal::new(StatusCode::LOCKED, "locked_out", "Too many wrong passwords. Wait some minutes, then try again.").with("Until", until)
}

/// Name and password of the Windows account.
pub async fn with_password(
    State(app): State<Arc<App>>,
    ConnectInfo(from): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(typed): Json<Typed>,
) -> Result<Response, Refusal> {
    guard::from_here(&headers, "signin")?;
    let user = by_password(&app, from, typed).await?;
    enter(&app, &headers, from, user, How::Directory).await
}

/// Whose name and password these are. Every wrong one counts, whatever it was for.
pub async fn by_password(app: &App, from: SocketAddr, typed: Typed) -> Result<SignInUser, Refusal> {
    let directory = app.ways.directory.as_ref().ok_or_else(Refusal::not_allowed)?;
    if typed.user_name.trim().is_empty() || typed.password.is_empty() {
        return Err(failed());
    }
    let taken = Instant::now();
    let wait = |rest| Refusal::new(StatusCode::TOO_MANY_REQUESTS, "too_many_tries", "Too many wrong passwords from this computer.").after(rest);
    app.ways.tries.take(from.ip(), taken).map_err(wait)?;

    // Whoever is linked to nobody is no question for the directory, and a locked one neither.
    let found = app.api.find_directory_users(&typed.user_name).await.map_err(|failure| {
        app.ways.tries.give_back(from.ip(), taken);
        Refusal::from(failure)
    })?;
    if found.items.is_empty() {
        return Err(failed());
    }
    if found.items.iter().all(|user| user.is_locked_out) {
        return Err(locked_out(&found.items));
    }

    let refused = match directory(found.account, typed.password).await {
        Answer::Right => None,
        Answer::Wrong => {
            let after = app.api.record_directory_attempt(&typed.user_name, false).await?;
            let is_locked = after.outcome == "LockedOut" || !after.items.is_empty() && after.items.iter().all(|user| user.is_locked_out);
            return Err(if is_locked { locked_out(&after.items) } else { failed() });
        }
        Answer::AccountOff => Some(Refusal::new(
            StatusCode::FORBIDDEN,
            "account_off",
            "This Windows account is switched off, has expired, or may not sign in here or at this time. Whoever looks after the practice's Windows accounts can help.",
        )),
        Answer::PasswordExpired => Some(Refusal::new(
            StatusCode::FORBIDDEN,
            "password_expired",
            "The Windows password has expired or must be changed. Change it in Windows first. Then sign in here with the new one.",
        )),
        Answer::LockedOut => Some(Refusal::new(
            StatusCode::FORBIDDEN,
            "account_locked",
            "This account is locked in Windows. Open PMS - Dental cannot unlock it. Wait until Windows does, or ask whoever looks after the practice's Windows accounts.",
        )),
        Answer::NoAnswer(why) => {
            log::note("directory", &why);
            Some(Refusal::new(StatusCode::BAD_GATEWAY, "directory_unreachable", "The practice's directory of Windows accounts could not be reached."))
        }
    };
    // Only a wrong password counts.
    app.ways.tries.give_back(from.ip(), taken);
    if let Some(refused) = refused {
        return Err(refused);
    }
    let after = app.api.record_directory_attempt(&typed.user_name, true).await?;
    if after.outcome == "LockedOut" {
        return Err(locked_out(&after.items));
    }
    one_of(after.items, typed.user_num)
}

/// The Windows account that the browser shows by itself.
pub async fn with_ticket(
    State(app): State<Arc<App>>,
    ConnectInfo(from): ConnectInfo<SocketAddr>,
    Query(chosen): Query<Chosen>,
    headers: HeaderMap,
) -> Result<Response, Refusal> {
    // Else a foreign page could sign somebody in here unasked.
    guard::from_here(&headers, "signin")?;
    // It shows who has signed in to the computer, and not who holds it now.
    if !hand::may_show_account(&app, &headers, from.ip()) {
        return Err(Refusal::in_hand());
    }
    let tickets = app.ways.tickets.as_ref().ok_or_else(Refusal::not_allowed)?;
    let authorization = headers.get(header::AUTHORIZATION).and_then(|value| value.to_str().ok());
    let none = || Refusal::new(StatusCode::UNAUTHORIZED, "no_windows_account", "The browser showed no Windows account.");
    let shown = match windows_sign_in::ticket(authorization) {
        // Only the first time. Asked again after a bad ticket, some browsers open a window for name and password.
        Err(Refused::Nothing) => return Ok(asking(none())),
        ticket => ticket.and_then(|ticket| (tickets.check)(&ticket)),
    };
    let shown = match shown {
        Ok(shown) if shown.account.realm.eq_ignore_ascii_case(&tickets.realm) => shown,
        Ok(_) => {
            log::note("ticket", "it is from another domain");
            return Err(none());
        }
        Err(why) => {
            log::note("ticket", &why.to_string());
            return Err(match why {
                Refused::Clock => Refusal::new(
                    StatusCode::UNAUTHORIZED,
                    "clock_differs",
                    "The clock of this computer and the clock of the server differ by more than five minutes.",
                ),
                _ => none(),
            });
        }
    };
    let found = app.api.find_directory_users(&shown.account.name).await?;
    if found.items.is_empty() {
        return Err(Refusal::new(StatusCode::FORBIDDEN, "not_linked", "This Windows account is linked to no user of Open PMS - Dental."));
    }
    if found.items.iter().all(|user| user.is_locked_out) {
        return Err(locked_out(&found.items));
    }
    let user = one_of(found.items, chosen.user_num)?;
    let mut answer = enter(&app, &headers, from, user, How::OperatingSystem).await?;
    if let Some(proof) = shown.proof.and_then(|token| HeaderValue::try_from(windows_sign_in::proof(&token)).ok()) {
        answer.headers_mut().insert(header::WWW_AUTHENTICATE, proof);
    }
    Ok(answer)
}

/// Asks the browser for a ticket.
fn asking(refusal: Refusal) -> Response {
    let mut answer = refusal.into_response();
    answer.headers_mut().insert(header::WWW_AUTHENTICATE, HeaderValue::from_static("Negotiate"));
    answer.extensions_mut().insert(Done { what: "ask for a ticket", user: None });
    answer
}

/// The account's user; of several, the one that the person has chosen.
fn one_of(users: Vec<DirectoryUser>, chosen: Option<i64>) -> Result<SignInUser, Refusal> {
    let mut users: Vec<_> = users.into_iter().filter(|user| !user.is_locked_out && chosen.is_none_or(|number| number == user.user_num)).collect();
    match (users.pop(), users.is_empty()) {
        (None, _) => Err(failed()),
        (Some(user), true) => Ok(SignInUser { user_num: user.user_num, user_name: user.user_name }),
        (Some(last), false) => {
            users.push(last);
            let users = users.iter().map(|user| json!({ "UserNum": user.user_num, "UserName": user.user_name })).collect::<Vec<_>>();
            Err(Refusal::new(StatusCode::CONFLICT, "several_users", "This Windows account has several users. Choose one.").with("Users", Some(users)))
        }
    }
}

/// How the security log and the list of sessions name the computer: so one sees of each line that it came through the web app.
pub fn logged_as(computer: &str) -> String {
    format!("Web app {computer}")
}

async fn enter(app: &App, headers: &HeaderMap, from: SocketAddr, user: SignInUser, how: How) -> Result<Response, Refusal> {
    // Until a browser has a name of its own (docs/design.md, section 3.3), the security log names its address.
    let computer = from.ip().to_string();
    let issued = app.api.open_session(&NewSession { user_num: user.user_num, how, computer: &logged_as(&computer), is_logged: true }).await?;
    Ok(begin(app, headers, from.ip(), Session::new(user, computer, &issued)).await)
}
