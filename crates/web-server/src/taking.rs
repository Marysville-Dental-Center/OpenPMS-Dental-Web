// SPDX-License-Identifier: AGPL-3.0-or-later
//! Taking X-rays, between the page and the meeting point (docs/web-server.md, "Taking X-rays"): what is told of a series, kept for a window that opens
//! later, the end of a series with its session, and the lines in the audit trail. What may be filed the meeting point decides alone.

use crate::{
    App, helper_file,
    helper_hub::ToPage,
    helper_routes::{Around, Files, Meeting},
    helper_start::{NotReady, Order, Ready},
    log,
    sessions::Session,
};
use axum::response::sse::Event;
use futures_util::{Stream, stream};
use helper_protocol::{Image, Is, NotFiled, Note, SeriesKey, Slot, State, What};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, HashMap, VecDeque},
    convert::Infallible,
    pin::Pin,
    sync::{Arc, Mutex, MutexGuard, PoisonError},
};
use tokio::sync::broadcast::{self, Receiver};

/// A window that is further behind than this is let go. It comes back by itself and is told how things stand.
const BEHIND: usize = 256;

type Answer<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;
type Line = Arc<str>;

/// The rest of the web server, as the helpers need it.
pub struct Taking {
    app: Arc<App>,
    /// By session: one takes one series at a time.
    told: Mutex<HashMap<String, Told>>,
    /// What the images of each series need to be filed, and its session: also of the series before, as their images may still be on their way.
    orders: Mutex<HashMap<SeriesKey, (String, Order)>>,
}

/// A series, as its session was told of it.
struct Told {
    series: SeriesKey,
    /// All slots of the mount.
    slots: Vec<Slot>,
    /// So many windows show it.
    windows: usize,
    /// How things stand: the last line of each kind, and of each image.
    now: BTreeMap<String, Line>,
    tell: broadcast::Sender<Line>,
}

pub type Point = Arc<Meeting<Arc<Taking>>>;

impl Taking {
    pub fn new(app: &Arc<App>) -> Arc<Self> {
        Arc::new(Self { app: Arc::clone(app), told: Mutex::default(), orders: Mutex::default() })
    }

    /// Only for a moment, and never while the meeting point is asked: it tells from within.
    fn told(&self) -> MutexGuard<'_, HashMap<String, Told>> {
        self.told.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn orders(&self) -> MutexGuard<'_, HashMap<SeriesKey, (String, Order)>> {
        self.orders.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The series that this session began last.
    pub fn series(&self, session: &str) -> Option<SeriesKey> {
        self.told().get(session).map(|told| told.series)
    }

    /// The slots with these numbers of the API. None, if one isn't in the mount of this series.
    pub fn slots(&self, session: &str, series: SeriesKey, items: &[u64]) -> Option<Vec<Slot>> {
        let all = self.told();
        let told = all.get(session).filter(|told| told.series == series)?;
        items.iter().map(|item| told.slots.iter().find(|slot| slot.item == *item).copied()).collect()
    }

    /// Taking X-rays is work, and the API sees nothing of it: without this somebody would be signed out between two exposures.
    pub fn works(&self, session: &Arc<Session>) {
        let (app, session) = (Arc::clone(&self.app), Arc::clone(session));
        tokio::spawn(async move {
            // If the API is away, the next sign tries again.
            let _ = session.active(&app.api).await;
        });
    }

    fn session(&self, id: &str) -> Option<Arc<Session>> {
        self.app.sessions.all().into_iter().find(|session| session.id == id && session.ended().is_none())
    }

    async fn write(&self, note: &Note, patient: u64, session: &str) -> bool {
        let Some(session) = self.session(session) else { return false };
        let (text, key, api) = (sentence(note), note.note.to_string(), &self.app.api);
        let (text, key) = (text.as_str(), key.as_str());
        let written = session.ask(api, |token| async move { api.log_capture_event(&token, patient, text, key).await }).await;
        if let Err(failure) = &written {
            log::note("helper", &format!("an event isn't in the audit trail yet: {failure}"));
        }
        written.is_ok()
    }
}

impl Around for Arc<Taking> {
    /// Only for the one who took it, while they are signed in, and as it was ordered. On the number of a document the helper deletes its copy.
    fn file(&self, image: Image, files: Files, session: String) -> Answer<'_, Result<u64, NotFiled>> {
        Box::pin(async move {
            let order = image.series.and_then(|series| self.orders().get(&series).cloned());
            let order = order.filter(|(of, _)| *of == session).map(|(_, order)| order);
            let fits = |order: &Order| (image.patient, image.device, image.mount) == (Some(order.patient), Some(order.device), order.mount);
            let order = order.filter(fits).filter(|order| image.slot.is_some() == order.mount.is_some() && !image.is_unassigned);
            let (Some(order), Some(session)) = (order, self.session(&session)) else { return Err(NotFiled::Person) };
            helper_file::file(&self.app.api, &session, image, files, order).await
        })
    }

    fn log(&self, note: Note, session: String) -> Answer<'_, bool> {
        Box::pin(async move {
            let Some(patient) = note.patient else {
                // A test image: nobody was exposed, and the audit trail is about patients.
                self.line("an event while a test image was taken");
                return true;
            };
            self.write(&note, patient, &session).await
        })
    }

    fn tell(&self, session: &str, series: SeriesKey, what: ToPage) {
        let (kind, line) = shown(&what);
        let line = Line::from(line.to_string());
        // What still comes of the series before has no place in this one.
        if let Some(told) = self.told().get_mut(session).filter(|told| told.series == series) {
            told.now.insert(kind, Arc::clone(&line));
            // Nobody listening is no fault.
            let _ = told.tell.send(line);
        }
        let is_work = matches!(what, ToPage::Arrived(..) | ToPage::State(State { is: Is::Receiving, .. }));
        if let Some(session) = self.session(session).filter(|_| is_work) {
            self.works(&session);
        }
    }

    fn line(&self, text: &str) {
        log::note("helper", text);
    }
}

pub fn slot(slot: &Slot) -> Value {
    json!({ "MountItemNum": slot.item, "Number": slot.number, "Bits": slot.bits })
}

/// The names of the protocol's variants are the page's words.
fn name(variant: impl std::fmt::Debug) -> String {
    format!("{variant:?}")
}

/// What the page is told, and under which name the last of its kind is kept.
fn shown(what: &ToPage) -> (String, Value) {
    let image = |image: &helper_protocol::ImageKey, place: &Option<Slot>, state: &str, document: Option<u64>| {
        let line = json!({ "Is": "Image", "Image": image, "Slot": place.as_ref().map(slot), "State": state, "DocNum": document });
        (format!("image {image}"), line)
    };
    match what {
        ToPage::Connected(is) => ("connected".into(), json!({ "Is": "Helper", "IsConnected": is })),
        ToPage::NotBegun(why) => ("state".into(), json!({ "Is": "NotBegun", "Why": name(why) })),
        // In the place of the last state: a window that opens later hears only this.
        ToPage::Over => ("state".into(), json!({ "Is": "Over" })),
        ToPage::Arrived(key, place) => image(key, place, "Arrived", None),
        ToPage::Waits(key, place) => image(key, place, "Waits", None),
        ToPage::Filed(key, place, document) => image(key, place, "Filed", Some(*document)),
        ToPage::State(state) => {
            let mut line = json!({
                "Is": "State",
                "Take": state.take,
                "Slot": state.slot.as_ref().map(slot),
                "Next": state.next.iter().map(slot).collect::<Vec<_>>(),
                "IsTestDue": state.is_test_due,
            });
            let (word, more) = match state.is {
                Is::Idle => ("Idle", json!({})),
                Is::Opening => ("Opening", json!({})),
                Is::Ready { says_so } => ("Ready", json!({ "SaysSo": says_so })),
                Is::Receiving => ("Receiving", json!({})),
                Is::Storing => ("Storing", json!({})),
                Is::AllTaken => ("AllTaken", json!({})),
                Is::EndWaits { asked } => ("EndWaits", json!({ "WasAsked": asked })),
                Is::Stopping => ("Stopping", json!({})),
                Is::Failed { why, code, may_be_exposed, may_hold, can_ask_again } => (
                    "Failed",
                    json!({ "Why": name(why), "Code": code, "MayBeExposed": may_be_exposed, "MayHold": may_hold, "CanAskAgain": can_ask_again }),
                ),
            };
            line["State"] = word.into();
            if let (Value::Object(line), Value::Object(more)) = (&mut line, more) {
                line.extend(more);
            }
            ("state".into(), line)
        }
    }
}

/// "2026-12-31T23:14:09Z" for milliseconds since 1970.
pub fn utc(ms: i64) -> String {
    let (days, seconds) = (ms.div_euclid(86_400_000), ms.rem_euclid(86_400_000) / 1000);
    // Years that begin in March have their leap day at the end; 400 of them are 146,097 days.
    let day = days + 719_468;
    let (era, day) = (day.div_euclid(146_097), day.rem_euclid(146_097));
    let year = (day - day / 1460 + day / 36_524 - day / 146_096) / 365;
    let day = day - (365 * year + year / 4 - year / 100);
    let month = (5 * day + 2) / 153;
    let day = day - (153 * month + 2) / 5 + 1;
    let month = if month < 10 { month + 3 } else { month - 9 };
    let year = year + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z", seconds / 3600, seconds / 60 % 60, seconds % 60)
}

/// For the audit trail. The patient stands beside it, never in it.
fn sentence(note: &Note) -> String {
    let what = match note.what {
        What::Enabled => "The sensor was made ready.",
        What::HelperEnded => "The helper program ended, or the computer went off, while the sensor was ready or an image was on its way.",
        What::NoImage => "The sensor's software ended without an image.",
        What::Broken => "An image was on its way and didn't arrive whole.",
        What::PartEnded => "The sensor's software crashed or hung while the sensor was ready or an image was on its way.",
        What::Stopped => "The sensor was switched off while it may have held an image.",
        What::GivenUp => "An image was there, couldn't be stored, and was given up by a person.",
    };
    let mut text = format!("{what} There may have been an exposure without an image. {}", utc(note.at));
    if !note.is_time_sure {
        text.push_str(" by that computer's own clock");
    }
    let place = [
        note.mount.map(|mount| format!("mount {mount}")),
        note.slot.map(|slot| format!("slot {}", slot.number)),
        Some(format!("device {}", note.device)),
        Some(format!("exposure {} of series {}", note.take, note.series)),
        note.code.map(|code| format!("code {code}")),
    ];
    place.into_iter().flatten().for_each(|one| {
        text.push_str(", ");
        text.push_str(&one);
    });
    text
}

/// Begins a series for this session at the helper beside its browser. Until a window shows it, its time runs as for a page that was left. The caller has
/// asked the API for the person's rights.
pub fn begin(point: &Point, taking: &Arc<Taking>, session: &Arc<Session>, mark: &str, ready: Ready) -> Result<SeriesKey, NotReady> {
    let Ready { wanted, slots, order, .. } = ready;
    let (key, is_first) = point
        .with(|hub, now| {
            let (begun, todo) = hub.start(&session.id, mark, wanted, now);
            let begun = begun.map(|series| {
                hub.watched(&session.id, series, false, now);
                // Before the helper hears of it, so that no image comes without.
                taking.orders().insert(series, (session.id.clone(), order));
                let told = Told { series, slots, windows: 0, now: BTreeMap::new(), tell: broadcast::channel(BEHIND).0 };
                (series, taking.told().insert(session.id.clone(), told).is_none())
            });
            (begun, todo)
        })
        .map_err(NotReady::Helper)?;
    if is_first {
        let (point, taking, session) = (Arc::clone(point), Arc::clone(taking), Arc::clone(session));
        tokio::spawn(async move {
            session.over().await;
            // Its windows end with it.
            taking.told().remove(&session.id);
            taking.orders().retain(|_, (of, _)| *of != session.id);
            point.with(|hub, now| ((), hub.signed_out(&session.id, now)));
        });
    }
    Ok(key)
}

/// A browser window that shows a series. While there is one, the series isn't ended for want of a page.
pub struct Window {
    point: Point,
    taking: Arc<Taking>,
    session: String,
    series: SeriesKey,
}

impl Window {
    /// Opens it: how things stand, and what comes. None: this isn't the series of this session.
    pub fn open(point: &Point, taking: &Arc<Taking>, session: &str, series: SeriesKey) -> Option<(VecDeque<Line>, Receiver<Line>, Self)> {
        let (first, receiver) = point.with(|hub, now| {
            let mut all = taking.told();
            let told = all.get_mut(session).filter(|told| told.series == series);
            let opened = told.map(|told| {
                told.windows += 1;
                hub.watched(session, series, true, now);
                (told.now.values().cloned().collect(), told.tell.subscribe())
            });
            (opened, vec![])
        })?;
        Some((first, receiver, Self { point: Arc::clone(point), taking: Arc::clone(taking), session: session.to_owned(), series }))
    }
}

impl Drop for Window {
    /// Closed, gone to another page, or the connection broke: the meeting point waits a while before it ends the series.
    fn drop(&mut self) {
        self.point.with(|hub, now| {
            let mut all = self.taking.told();
            if let Some(told) = all.get_mut(&self.session).filter(|told| told.series == self.series) {
                told.windows = told.windows.saturating_sub(1);
                if told.windows == 0 {
                    hub.watched(&self.session, self.series, false, now);
                }
            }
            ((), vec![])
        });
    }
}

/// The lines for this window. It ends with the session, with the next series, and when the window is too far behind; the browser then asks anew.
pub fn lines(opened: (VecDeque<Line>, Receiver<Line>, Window)) -> impl Stream<Item = Result<Event, Infallible>> + use<> {
    stream::unfold(opened, |(mut first, mut receiver, window)| async move {
        let line = match first.pop_front() {
            Some(line) => line,
            None => receiver.recv().await.ok()?,
        };
        Some((Ok(Event::default().event("helper").data(&*line)), (first, receiver, window)))
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use helper_protocol::{Failure, NoteKey};

    #[test]
    fn a_time_is_written_as_utc() {
        assert_eq!(utc(0), "1970-01-01T00:00:00Z");
        assert_eq!(utc(-1000), "1969-12-31T23:59:59Z");
        assert_eq!(utc(951_782_400_000), "2000-02-29T00:00:00Z");
        assert_eq!(utc(1_798_761_599_999), "2026-12-31T23:59:59Z");
        assert_eq!(utc(1_798_761_600_000), "2027-01-01T00:00:00Z");
    }

    #[test]
    fn the_audit_trail_says_what_when_and_where() {
        let mut note = Note {
            note: NoteKey::from_random([1; 16]),
            what: What::NoImage,
            code: Some(12),
            at: 1_798_761_600_000,
            is_time_sure: false,
            series: SeriesKey::from_random([2; 16]),
            take: 3,
            patient: Some(912),
            mount: Some(55),
            slot: Some(Slot { item: 702, number: 2, bits: 8 }),
            user: 3,
            device: 4,
        };
        let text = sentence(&note);
        assert!(
            text.starts_with(
                "The sensor's software ended without an image. There may have been an exposure without an image. 2027-01-01T00:00:00Z by"
            )
        );
        assert!(text.ends_with(&format!(", mount 55, slot 2, device 4, exposure 3 of series {}, code 12", note.series)), "{text}");
        assert!(!text.contains("912"), "the patient stands beside it");
        (note.is_time_sure, note.mount, note.slot, note.code) = (true, None, None, None);
        assert!(sentence(&note).contains("00:00:00Z, device 4, exposure 3"));
    }

    #[test]
    fn the_page_is_told_in_its_own_words() {
        assert_eq!(shown(&ToPage::Over), ("state".into(), json!({ "Is": "Over" })));
        let place = Slot { item: 702, number: 2, bits: 8 };
        let failed = Is::Failed { why: Failure::NoImage, code: Some(5), may_be_exposed: true, may_hold: false, can_ask_again: false };
        let state = State { series: None, no: 1, take: 3, slot: Some(place), next: vec![place], is: failed, is_test_due: false };
        let (kind, line) = shown(&ToPage::State(state));
        assert_eq!(kind, "state");
        assert_eq!(
            line,
            json!({
                "Is": "State", "State": "Failed", "Take": 3, "IsTestDue": false,
                "Slot": { "MountItemNum": 702, "Number": 2, "Bits": 8 }, "Next": [{ "MountItemNum": 702, "Number": 2, "Bits": 8 }],
                "Why": "NoImage", "Code": 5, "MayBeExposed": true, "MayHold": false, "CanAskAgain": false,
            })
        );
    }
}
