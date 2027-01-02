// SPDX-License-Identifier: AGPL-3.0-or-later
//! Where helpers come in (docs/helper.md), and what the page asks about them: pairing, the list, removing, and a series of X-rays, from its start to its end.

use crate::{
    App,
    guard::{self, Done},
    helper_hub::{Limits, NoStart},
    helper_routes::Meeting,
    helper_start::{self, Asked, NotReady},
    helper_waiting,
    refusal::Refusal,
    sessions::Session,
    taking::{self, Point, Taking, Window},
    utc::utc,
};
use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::{HeaderMap, HeaderValue, Method, StatusCode, header},
    response::{
        IntoResponse, Response, Sse,
        sse::{Event, KeepAlive},
    },
    routing::{delete, get, post},
};
use futures_util::StreamExt;
use helper_protocol::{Again, MAX_SLOTS, SeriesKey};
use serde::Deserialize;
use serde_json::json;
use std::{io, path::PathBuf, sync::Arc, time::Duration};

/// Says which helper is beside this browser. Scripts can't read it.
pub const MARK: &str = "__Host-computer";
/// 400 days, the longest that browsers keep a cookie. Each new page begins them anew.
const KEPT: u32 = 400 * 24 * 60 * 60;

pub struct Door {
    pub app: Arc<App>,
    pub point: Point,
    pub taking: Arc<Taking>,
}

pub type Shared = State<Arc<Door>>;

/// `book` is the file with the pairings.
pub fn open(app: &Arc<App>, book: PathBuf) -> io::Result<Arc<Door>> {
    let taking = Taking::new(app);
    let point = Meeting::new(Arc::clone(&taking), book, Limits::default())?;
    Ok(Arc::new(Door { app: Arc::clone(app), point, taking }))
}

pub fn routes(door: &Arc<Door>) -> Router {
    Router::new()
        .route("/app/helper", get(beside))
        .route("/app/helper/pair", post(pair))
        .route("/app/helper/series", post(begin))
        .route("/app/helper/series/{series}/events", get(events))
        .route("/app/helper/series/{series}/target", post(target))
        .route("/app/helper/series/{series}/teeth", post(teeth))
        .route("/app/helper/series/{series}/mount", post(mount))
        .route("/app/helper/series/{series}/again", post(again))
        .route("/app/helper/series/{series}/stop", post(stop))
        .route("/app/helpers", get(list))
        .merge(helper_waiting::routes())
        .route("/app/helpers/{number}", delete(remove))
        .with_state(Arc::clone(door))
        .merge(door.point.routes())
}

fn mark(headers: &HeaderMap) -> Option<&str> {
    let cookies = headers.get_all(header::COOKIE).iter().filter_map(|value| value.to_str().ok()).flat_map(|value| value.split(';'));
    cookies.filter_map(|one| one.trim().split_once('=')).find(|(name, _)| *name == MARK).map(|(_, value)| value)
}

fn set_mark(answer: &mut Response, mark: &str) {
    if let Ok(cookie) = HeaderValue::from_str(&format!("{MARK}={mark}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age={KEPT}")) {
        answer.headers_mut().insert(header::SET_COOKIE, cookie);
    }
}

pub fn noted(answer: impl IntoResponse, what: &'static str, session: &Session) -> Response {
    let mut answer = answer.into_response();
    answer.extensions_mut().insert(Done { what, user: Some(session.user.user_num) });
    answer
}

/// The helper beside this browser, if one was paired.
async fn beside(State(door): Shared, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&door.app, &Method::GET, &headers)?;
    let found = mark(&headers).and_then(|mark| {
        let (number, computer) = door.point.with(|hub, _| {
            let number = hub.book.beside(mark);
            (number.and_then(|number| Some((number, hub.book.helper(number)?.computer.clone()))), vec![])
        })?;
        Some((mark, json!({ "Number": number, "Computer": computer })))
    });
    let (series, of) = door.taking.series_of(&session.id).unzip();
    let answer = json!({ "Helper": found.as_ref().map(|(_, helper)| helper), "Series": series, "Of": of });
    let mut answer = noted(Json(answer), "helper", &session);
    if let Some((mark, _)) = found {
        set_mark(&mut answer, mark);
    }
    Ok(answer)
}

/// The API says who may set up computers.
async fn may_set_up(app: &App, session: &Session) -> Result<(), Refusal> {
    guard::may(app, session, "Setup").await
}

/// Begins a series of X-rays. All is looked at before anybody is exposed.
async fn begin(State(door): Shared, headers: HeaderMap, Json(asked): Json<Asked>) -> Result<Response, Refusal> {
    let session = guard::from_page(&door.app, &Method::POST, &headers)?;
    let no_helper = || Refusal::from(NotReady::Helper(NoStart::NoHelper));
    let mark = mark(&headers).ok_or_else(no_helper)?;
    let computer = door.point.with(|hub, _| {
        let helper = hub.book.beside(mark).and_then(|number| hub.book.helper(number));
        (helper.map(|helper| helper.computer.clone()), vec![])
    });
    let computer = computer.ok_or_else(no_helper)?;
    guard::may(&door.app, &session, "ImageCreate").await?;
    let known = helper_start::known(&door.app, &session, &asked).await?;
    let user = u64::try_from(session.user.user_num).map_err(|_| Refusal::not_signed_in())?;
    let ready = helper_start::ready(&asked, known, &computer, user)?;
    let (slots, why) = (ready.slots.clone(), ready.why_8_bits);
    let series = taking::begin(&door.point, &door.taking, &session, mark, ready)?;
    door.taking.works(&session);
    let slots: Vec<_> = slots.iter().map(taking::slot).collect();
    Ok(noted((StatusCode::CREATED, Json(json!({ "Series": series.to_string(), "Slots": slots, "Why8Bits": why }))), "series: begin", &session))
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Typed {
    code: String,
}

async fn pair(State(door): Shared, headers: HeaderMap, Json(typed): Json<Typed>) -> Result<Response, Refusal> {
    let session = guard::from_page(&door.app, &Method::POST, &headers)?;
    may_set_up(&door.app, &session).await?;
    let paired = door.point.with(|hub, now| hub.typed(&typed.code, session.user.user_num, now));
    let (number, mark) = paired.ok_or_else(|| {
        Refusal::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "wrong_code",
            "No helper shows this code now. A code is good for five minutes and for one use.",
        )
    })?;
    let mut answer = noted(Json(json!({ "Number": number })), "pair a helper", &session);
    set_mark(&mut answer, &mark);
    Ok(answer)
}

async fn remove(State(door): Shared, Path(number): Path<u64>, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&door.app, &Method::DELETE, &headers)?;
    may_set_up(&door.app, &session).await?;
    door.point.with(|hub, now| ((), hub.remove(number, now)));
    Ok(noted(StatusCode::NO_CONTENT, "remove a helper", &session))
}

/// All helpers, for Setup > Shared devices.
async fn list(State(door): Shared, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&door.app, &Method::GET, &headers)?;
    may_set_up(&door.app, &session).await?;
    let all = door.point.with(|hub, _| (hub.list(), vec![]));
    let time = |ms: i64| (ms != 0).then(|| utc(ms));
    let shown = all.into_iter().map(|one| {
        json!({
            "Number": one.number,
            "Computer": one.computer,
            "PairedBy": one.by,
            "DateTPaired": time(one.at),
            "IsConnected": one.is_connected,
            "MustUpdate": one.must_update,
            "DateTLastHeard": time(one.seen),
        })
    });
    Ok(noted(Json(json!({ "Helpers": shown.collect::<Vec<_>>() })), "helpers", &session))
}

fn no_series() -> Refusal {
    Refusal::new(StatusCode::NOT_FOUND, "no_series", "This series of X-rays isn't yours, or there is none.")
}

fn key(text: &str) -> Result<SeriesKey, Refusal> {
    text.parse().map_err(|_| no_series())
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Tab {
    session: String,
}

/// As with the live changes, the tab names its session in the address.
async fn events(State(door): Shared, Path(series): Path<String>, Query(tab): Query<Tab>, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::signed_in(&door.app, &headers, Some(&tab.session))?;
    let opened = Window::open(&door.point, &door.taking, &session.id, key(&series)?).ok_or_else(no_series)?;
    // Only by sending is it noticed that a window is gone. And the page has to hear it, or a connection that fell silent goes on showing "ready".
    let sign = Event::default().event("helper").data(r#"{"Is":"Alive"}"#);
    let alive = KeepAlive::new().interval(Duration::from_secs(5)).event(sign);
    Ok(noted(Sse::new(taking::lines(opened).take_until(Box::pin(session.handed()))).keep_alive(alive), "series", &session))
}

/// Somebody has pressed a button. It goes to the helper first; that they work is told to the API beside it.
fn pressed(door: &Door, session: &Arc<Session>, is_told: bool, what: &'static str) -> Result<Response, Refusal> {
    door.taking.works(session);
    if is_told {
        return Ok(noted(StatusCode::NO_CONTENT, what, session));
    }
    Err(Refusal::new(StatusCode::CONFLICT, "helper_not_told", "The helper wasn't told: it isn't connected, or the series is over."))
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Target {
    /// The number of the take that the page saw.
    take: u64,
    /// `MountItemNum`s, in order.
    next: Vec<u64>,
    at_once: bool,
}

async fn target(State(door): Shared, Path(series): Path<String>, headers: HeaderMap, Json(target): Json<Target>) -> Result<Response, Refusal> {
    let session = guard::from_page(&door.app, &Method::POST, &headers)?;
    let series = key(&series)?;
    if door.taking.series(&session.id) != Some(series) {
        return Err(no_series());
    }
    let Target { take, next, at_once } = target;
    let slots = door.taking.slots(&session.id, series, &next).filter(|slots| slots.len() <= MAX_SLOTS);
    let slots = slots.ok_or_else(|| Refusal::new(StatusCode::UNPROCESSABLE_ENTITY, "unknown_slot", "A slot isn't in the mount of this series."))?;
    let is_told = door.point.with(|hub, now| hub.target(&session.id, series, take, slots, at_once, now));
    pressed(&door, &session, is_told, "series: target")
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Teeth {
    tooth_numbers: String,
}

/// The teeth that the next single image shows. The helper hears nothing of them: they are filed with the image.
async fn teeth(State(door): Shared, Path(series): Path<String>, headers: HeaderMap, Json(asked): Json<Teeth>) -> Result<Response, Refusal> {
    let session = guard::from_page(&door.app, &Method::POST, &headers)?;
    if !taking::are_teeth(&asked.tooth_numbers) {
        return Err(Refusal::new(StatusCode::UNPROCESSABLE_ENTITY, "unknown_tooth", "This isn't a list of teeth."));
    }
    if !door.taking.choose(&session.id, key(&series)?, &asked.tooth_numbers) {
        return Err(no_series());
    }
    pressed(&door, &session, true, "series: teeth")
}

/// A slot of the mount was changed while its series runs. Its next image lies in its file as the slot says now.
async fn mount(State(door): Shared, Path(series): Path<String>, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&door.app, &Method::POST, &headers)?;
    let series = key(&series)?;
    let number = door.taking.mount(&session.id, series).ok_or_else(no_series)?;
    door.taking.renew(series, &helper_start::mount(&door.app, &session, number).await?);
    pressed(&door, &session, true, "series: mount")
}

#[derive(Deserialize)]
enum How {
    SameImage,
    GoOn,
    EndPart,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Anew {
    how: How,
}

async fn again(State(door): Shared, Path(series): Path<String>, headers: HeaderMap, Json(anew): Json<Anew>) -> Result<Response, Refusal> {
    let session = guard::from_page(&door.app, &Method::POST, &headers)?;
    let how = match anew.how {
        How::SameImage => Again::SameImage,
        How::GoOn => Again::GoOn,
        How::EndPart => Again::EndPart,
    };
    let series = key(&series)?;
    let is_told = door.point.with(|hub, now| hub.again(&session.id, series, how, now));
    pressed(&door, &session, is_told, "series: again")
}

async fn stop(State(door): Shared, Path(series): Path<String>, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&door.app, &Method::POST, &headers)?;
    let series = key(&series)?;
    let is_told = door.point.with(|hub, now| hub.stop(&session.id, series, now));
    pressed(&door, &session, is_told, "series: stop")
}
