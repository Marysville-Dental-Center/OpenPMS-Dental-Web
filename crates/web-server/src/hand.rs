// SPDX-License-Identifier: AGPL-3.0-or-later
//! "Hand to patient": a browser in a patient's hands gets what the shown paper needs and can save the one thing, and nothing else. It is the server that holds it so, whatever page or
//! program asks. The way back is somebody of the staff who signs in with name and password (docs/design.md, section 3.6).

use crate::{App, guard, operations::Operations, refusal::Refusal};
use api_client::Failure;
use axum::{
    Json,
    body::Bytes,
    extract::{ConnectInfo, State},
    http::{HeaderMap, HeaderValue, Method, StatusCode, header},
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use std::{
    collections::HashMap,
    net::{IpAddr, SocketAddr},
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant},
};

/// As long as a session can last. The browser keeps its mark so long, and the server the address.
const KEPT: Duration = Duration::from_secs(12 * 60 * 60);
/// Says that this browser was handed over. Scripts can't read it, and it outlives the session and a restart of the server.
const MARK: &str = "__Host-in-hand";
const MOST_READS: usize = 20;

/// What the page asks for when it hands over: addresses after `/api/v1`, with their query, as it will ask them.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Wanted {
    save: Save,
    #[serde(default)]
    reads: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Save {
    method: String,
    address: String,
}

/// What a session in hand may still do.
pub struct Hand {
    save: (Method, String),
    reads: Vec<String>,
    /// Held while the save is under way, so that there is never a second one beside it.
    is: tokio::sync::Mutex<Is>,
}

/// How far the one save is.
#[derive(Clone, Default)]
pub enum Is {
    /// It can be done: it wasn't sent, or the API has refused it.
    #[default]
    Open,
    /// It went out, and no answer says what became of it. Only the very same may go again, by its key and its content: the API then does it once.
    InDoubt(Option<HeaderValue>, Bytes),
    /// An answer has said so.
    Done,
}

/// The one save on its way. Where nobody waits for the answer any more, it stays in doubt.
pub struct OnItsWay<'a> {
    is: tokio::sync::MutexGuard<'a, Is>,
    before: Is,
}

impl OnItsWay<'_> {
    pub fn answered(mut self, answer: Result<StatusCode, &Failure>) {
        match answer {
            Ok(status) if status.is_success() => *self.is = Is::Done,
            // The API says with a 409 too that a save may have been done.
            Ok(status) if status == StatusCode::CONFLICT || status.is_server_error() => {}
            Err(Failure::Broken | Failure::TimedOut | Failure::Unreadable) => {}
            Ok(_) | Err(Failure::Unreachable | Failure::Refused(_)) => *self.is = self.before,
        }
    }
}

impl Hand {
    /// Only what the page may ask anyway: one save, and reads.
    fn read(wanted: Wanted, operations: &Operations) -> Option<Self> {
        let find = |method: &Method, address: &str| operations.find(method, address.split('?').next().unwrap_or_default());
        let method = Method::from_bytes(wanted.save.method.as_bytes()).ok()?;
        let is_save = find(&method, &wanted.save.address).is_some_and(|operation| operation.saves && !operation.has_file);
        let are_reads = wanted.reads.len() <= MOST_READS && wanted.reads.iter().all(|one| find(&Method::GET, one).is_some());
        (is_save && are_reads).then(|| Self { save: (method, wanted.save.address), reads: wanted.reads, is: tokio::sync::Mutex::default() })
    }

    /// Whether this request may be answered at all: a read that the paper needs, or the one save.
    pub fn knows(&self, method: &Method, address: &str) -> bool {
        *method == Method::GET && self.reads.iter().any(|one| one == address) || (method, address) == (&self.save.0, self.save.1.as_str())
    }

    /// Lets the save go out, unless it is done, or may be and this is another one.
    pub async fn send(&self, key: Option<&HeaderValue>, content: &Bytes) -> Result<OnItsWay<'_>, Refusal> {
        let mut is = self.is.lock().await;
        let goes = match &*is {
            Is::Open => true,
            Is::InDoubt(before, same) => before.is_some() && before.as_ref() == key && same == content,
            Is::Done => false,
        };
        if !goes {
            return Err(Refusal::in_hand());
        }
        let before = std::mem::replace(&mut *is, Is::InDoubt(key.cloned(), content.clone()));
        Ok(OnItsWay { is, before })
    }
}

/// The addresses from which a browser was handed over, until somebody signs in from there with name and password. Many computers can come from one address, so it decides one thing
/// only: whether the Windows account of the computer is taken for whoever sits there. Name and password are never refused for it.
#[derive(Default)]
pub struct Hands(Mutex<HashMap<IpAddr, Instant>>);

impl Hands {
    fn all(&self) -> MutexGuard<'_, HashMap<IpAddr, Instant>> {
        let mut all = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        all.retain(|_, since| since.elapsed() < KEPT);
        all
    }
}

/// Whether the computer's own Windows account may say who asks. Not in a browser that was handed over, which its mark and its session say; and not in another one at the same address, as
/// it may be on the same computer.
pub fn may_show_account(app: &App, headers: &HeaderMap, from: IpAddr) -> bool {
    guard::cookie(headers, MARK).is_none()
        && guard::by_cookie(app, headers).is_none_or(|session| session.hand().is_none())
        && !app.hands.all().contains_key(&from.to_canonical())
}

/// Somebody has signed in in this browser.
pub fn back(app: &App, headers: &HeaderMap, from: IpAddr, answer: &mut Response) {
    app.hands.all().remove(&from.to_canonical());
    if guard::cookie(headers, MARK).is_some() {
        set_mark(answer, 0);
    }
}

fn set_mark(answer: &mut Response, seconds: u64) {
    if let Ok(cookie) = HeaderValue::from_str(&format!("{MARK}=1; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age={seconds}")) {
        answer.headers_mut().append(header::SET_COOKIE, cookie);
    }
}

/// From now on a patient has it. There is no way to take it back or to change it, but the end of the session.
pub async fn over(
    State(app): State<Arc<App>>,
    ConnectInfo(from): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(wanted): Json<Wanted>,
) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::POST, &headers)?;
    let hand = Hand::read(wanted, &app.operations).ok_or_else(Refusal::not_to_hand_over)?;
    // The address first: should anything after it fail, too much is held and not too little.
    app.hands.all().insert(from.ip().to_canonical(), Instant::now());
    session.hand_over(hand)?;
    let mut answer = Json(session.shown()).into_response();
    set_mark(&mut answer, KEPT.as_secs());
    answer.extensions_mut().insert(guard::Done { what: "hand over", user: Some(session.user.user_num) });
    Ok(answer)
}
