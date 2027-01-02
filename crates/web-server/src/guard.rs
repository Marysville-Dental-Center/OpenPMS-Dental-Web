// SPDX-License-Identifier: AGPL-3.0-or-later
//! Who may ask: the cookie, the tab's own session, and the proof that a request comes from our page. And the headers of every answer.

use crate::{
    App, health, log, page,
    refusal::Refusal,
    sessions::{Session, random},
};
use axum::{
    extract::{Request, State},
    http::{HeaderMap, HeaderValue, Method, StatusCode, header},
    middleware::Next,
    response::{IntoResponse, Response},
};
use serde_json::json;
use std::{sync::Arc, time::Instant};
use subtle::ConstantTimeEq;

pub const COOKIE: &str = "__Host-session";

const POLICY: &str = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; media-src blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; \
                      frame-src 'self' blob:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; trusted-types filter-worker read-xml; \
                      require-trusted-types-for 'script'";

/// For what isn't the page: data and files. Should one ever be shown by itself, nothing in it runs.
const CLOSED: &str = "default-src 'none'; sandbox; frame-ancestors 'none'";

const ALWAYS: [(&str, &str); 7] = [
    ("content-security-policy", POLICY),
    ("x-content-type-options", "nosniff"),
    ("x-frame-options", "DENY"),
    ("referrer-policy", "no-referrer"),
    ("cross-origin-opener-policy", "same-origin"),
    ("cross-origin-resource-policy", "same-origin"),
    ("permissions-policy", "camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), serial=(), hid=(), bluetooth=()"),
];

/// What the empty page for the pictures of an e-mail (`page::FRAME`) has in place of these: pictures may come from the web, and our own page may frame it.
/// Nothing else is allowed there, and no script at all.
const FRAME: [(&str, &str); 5] = [
    (
        "content-security-policy",
        "default-src 'none'; img-src https: blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-same-origin",
    ),
    ("x-frame-options", "SAMEORIGIN"),
    ("x-dns-prefetch-control", "off"),
    ("permissions-policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=(), bluetooth=()"),
    ("cache-control", "no-store"),
];

/// What is no read and is answered all the same while this server only reads (`OPENPMS_WEB_READING_ONLY`), each with the reason: none of it changes the
/// practice's data. All else of its own is refused, so an address that is added later is too, until somebody names it here. `{}` is one part of an address.
pub const WHILE_READING: [(&str, &str); 9] = [
    ("/app/signin", "who asks"),
    ("/app/signin/trial", "who asks, at the API's trial server"),
    ("/app/signout", "the session ends"),
    ("/app/active", "somebody is still there"),
    ("/app/papers/Chart", "draws what is stored; a paper doesn't leave without its line in the audit trail"),
    ("/app/papers/SheetDefs", "draws what the page sends"),
    ("/app/papers/Sheets", "draws what the page sends"),
    ("/app/printers/{}/jobs", "prints; a paper doesn't leave without its line in the audit trail"),
    ("/app/schedule-copy/{}/printed", "a paper doesn't leave without its line in the audit trail"),
];

/// What the API is asked for is looked at where it is passed on (`pass_on`), by its operation.
pub fn is_answered_while_reading(method: &Method, path: &str) -> bool {
    let is_it =
        |named: &str| named.split('/').count() == path.split('/').count() && named.split('/').zip(path.split('/')).all(|(a, b)| a == "{}" || a == b);
    method == Method::GET
        || method == Method::HEAD
        || path.starts_with("/api/")
        || method == Method::POST && WHILE_READING.iter().any(|(named, _)| is_it(named))
}

/// What the log says of a request, set by whoever answers it.
#[derive(Clone)]
pub struct Done {
    /// The operation, or a word for it. Never the address: it has patients' numbers.
    pub what: &'static str,
    pub user: Option<i64>,
}

/// Around every request: the name asked for, the headers of the answer, one line in the log.
pub async fn around(State(app): State<Arc<App>>, mut request: Request, next: Next) -> Response {
    let began = Instant::now();
    let number = random::<8>();
    let method = request.method().clone();
    let path = request.uri().path().to_owned();
    let data = path.starts_with("/app/") || path.starts_with("/api/");
    let frame = method == Method::GET && path == page::FRAME && request.uri().query().is_none();
    // HTTP/2 has the name in the address. From here on it stands in one place.
    if let Some(host) = request.uri().authority().and_then(|name| HeaderValue::from_str(name.as_str()).ok()) {
        request.headers_mut().insert(header::HOST, host);
    }
    // Behind a foreign name that leads to this address, a foreign page would count as our own.
    let known = text(request.headers(), "host").is_some_and(|host| app.names.iter().any(|name| name.eq_ignore_ascii_case(host)));
    let mut answer = if !(known || path == "/healthz" || path == health::WITH_API) {
        Refusal::new(StatusCode::MISDIRECTED_REQUEST, "unknown_name", "This server isn't known by that name.").into_response()
    } else if app.reading_only && !is_answered_while_reading(&method, &path) {
        Refusal::reading_only().into_response()
    } else {
        next.run(request).await
    };
    let done = answer.extensions_mut().remove::<Done>();
    // What can't be read is refused before anybody here sees it, with a line of plain text. The page reads one form only.
    if path.starts_with("/app/") && answer.status().is_client_error() && !is_json(&answer) {
        answer = Refusal::new(answer.status(), "bad_request", "The server can't read what the page sent.").into_response();
    }
    let headers = answer.headers_mut();
    for (name, value) in ALWAYS {
        headers.insert(name, HeaderValue::from_static(value));
    }
    if frame && known {
        for (name, value) in FRAME {
            headers.insert(name, HeaderValue::from_static(value));
        }
    }
    if app.is_https {
        // A month: long enough to matter, short enough to get out of a mistake with the certificate.
        headers.insert(header::STRICT_TRANSPORT_SECURITY, HeaderValue::from_static("max-age=2592000"));
    }
    if data {
        headers.insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static(CLOSED));
        headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    }
    if let Ok(value) = HeaderValue::from_str(&number) {
        headers.insert("openpms-request", value);
    }
    if data || answer.status().is_server_error() {
        let line = json!({
            "request": number,
            "method": method.as_str(),
            "what": done.as_ref().map_or("other", |done| done.what),
            "user": done.and_then(|done| done.user),
            "status": answer.status().as_u16(),
            "ms": u64::try_from(began.elapsed().as_millis()).unwrap_or(u64::MAX),
        });
        log::line(&line);
    }
    answer
}

/// Whether an answer has the form of a `Problem`, or of anything else that the page reads.
fn is_json(answer: &Response) -> bool {
    text(answer.headers(), "content-type").is_some_and(|kind| kind.starts_with("application/") && kind.contains("json"))
}

fn text<'a>(headers: &'a HeaderMap, name: &str) -> Option<&'a str> {
    headers.get(name).and_then(|value| value.to_str().ok())
}

pub fn cookie<'a>(headers: &'a HeaderMap, wanted: &str) -> Option<&'a str> {
    let cookies = headers.get_all(header::COOKIE).iter().filter_map(|value| value.to_str().ok()).flat_map(|value| value.split(';'));
    cookies.filter_map(|one| one.trim().split_once('=')).find(|(name, _)| *name == wanted).map(|(_, value)| value)
}

/// The session of the cookie, ended or not.
pub fn by_cookie(app: &App, headers: &HeaderMap) -> Option<Arc<Session>> {
    app.sessions.find(cookie(headers, COOKIE)?)
}

/// Who asks. `tab` is the session that the page says it was opened in; none only where the page doesn't know it yet. Refused while the session is in a patient's hands.
pub fn signed_in(app: &App, headers: &HeaderMap, tab: Option<&str>) -> Result<Arc<Session>, Refusal> {
    let session = signed_in_or_in_hand(app, headers, tab)?;
    if session.hand().is_some() { Err(Refusal::in_hand()) } else { Ok(session) }
}

/// The same for the few requests that are answered in a patient's hands too.
pub fn signed_in_or_in_hand(app: &App, headers: &HeaderMap, tab: Option<&str>) -> Result<Arc<Session>, Refusal> {
    let session = by_cookie(app, headers).ok_or_else(Refusal::not_signed_in)?;
    if tab.is_some_and(|tab| tab != session.id) {
        return Err(Refusal::another_user());
    }
    match session.ended() {
        Some(reason) => Err(Refusal::ended(&reason)),
        None => Ok(session),
    }
}

/// Who asks, for a request of the page that carries its headers; for everything but a read also its secret.
pub fn from_page(app: &App, method: &Method, headers: &HeaderMap) -> Result<Arc<Session>, Refusal> {
    let session = from_page_or_in_hand(app, method, headers)?;
    if session.hand().is_some() { Err(Refusal::in_hand()) } else { Ok(session) }
}

/// The same for the few requests that are answered in a patient's hands too.
pub fn from_page_or_in_hand(app: &App, method: &Method, headers: &HeaderMap) -> Result<Arc<Session>, Refusal> {
    let session = signed_in_or_in_hand(app, headers, Some(text(headers, "openpms-session").unwrap_or_default()))?;
    if method != Method::GET {
        from_here(headers, &session.csrf)?;
    }
    Ok(session)
}

/// Whether the person may do this. The API says so, as it would for the same thing in any other program.
pub async fn may(app: &App, session: &Session, permission: &str) -> Result<(), Refusal> {
    let api = &app.api;
    let permissions = session.ask(api, |token| async move { api.permissions(&token).await }).await?;
    if permissions.iter().any(|one| one == permission) {
        return Ok(());
    }
    // `ImageCreate` is "Image Create" for a person.
    let words = permission.char_indices().flat_map(|(at, letter)| (at > 0 && letter.is_uppercase()).then_some(' ').into_iter().chain([letter]));
    let title = format!("This needs the permission {}.", words.collect::<String>());
    Err(Refusal::new(StatusCode::FORBIDDEN, "permission_denied", &title))
}

/// The secret is right, and the browser says that our own page sent the request.
pub fn from_here(headers: &HeaderMap, secret: &str) -> Result<(), Refusal> {
    let given = text(headers, "openpms-csrf").unwrap_or_default();
    let ours = match text(headers, "sec-fetch-site") {
        Some(site) => site == "same-origin",
        // An old browser: the page's own address must be the one it asks.
        None => text(headers, "origin").and_then(|origin| origin.split_once("://")).is_some_and(|(_, host)| Some(host) == text(headers, "host")),
    };
    if ours && bool::from(given.as_bytes().ct_eq(secret.as_bytes())) { Ok(()) } else { Err(Refusal::forged()) }
}
