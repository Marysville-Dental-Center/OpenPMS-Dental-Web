// SPDX-License-Identifier: AGPL-3.0-or-later
//! Taking X-rays, between the page and the meeting point (docs/web-server.md, "Taking X-rays"): what is told of a series, kept for a window that opens
//! later, the end of a series with its session, and the lines in the audit trail. What may be filed the meeting point decides alone.

use crate::{
    App, helper_file,
    helper_hub::{Missing, Recorded, ToPage},
    helper_routes::{Around, Files, Meeting},
    helper_start::{MountView, NotReady, Order, Ready},
    log,
    sessions::Session,
    utc::utc,
};
use axum::response::sse::Event;
use futures_util::{Stream, stream};
use helper_protocol::{Image, ImageKey, Is, NotFiled, Note, SeriesKey, Slot, State, What};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, HashMap, HashSet, VecDeque},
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
    /// What the images of each series need to be filed: also of the series before, as their images may still be on their way.
    orders: Mutex<HashMap<SeriesKey, Kept>>,
}

/// What is kept of a series to file its images.
struct Kept {
    session: String,
    order: Order,
    /// Of single images: what somebody has chosen for the next one. It stays until they choose others.
    teeth: String,
    /// Those of each image, as they stood there when it came. An image that is offered again keeps them.
    of: HashMap<ImageKey, String>,
    /// The images beside the mount after the last slot, in the order in which they came: their numbers.
    extras: Vec<ImageKey>,
}

impl Kept {
    fn extra(&self, image: ImageKey) -> Option<usize> {
        self.extras.iter().position(|one| *one == image).map(|at| at + 1)
    }
}

/// A series, as its session was told of it.
struct Told {
    series: SeriesKey,
    /// Whose it is and what it was begun with, for a page that was loaded anew.
    of: Value,
    /// All slots of the mount.
    slots: Vec<Slot>,
    /// It ended, or never began.
    is_over: bool,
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

    fn orders(&self) -> MutexGuard<'_, HashMap<SeriesKey, Kept>> {
        self.orders.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The series that this session began last.
    pub fn series(&self, session: &str) -> Option<SeriesKey> {
        self.told().get(session).map(|told| told.series)
    }

    /// The same, whose it is, and whether it is over: opening its stream to find out would keep it alive.
    pub fn series_of(&self, session: &str) -> Option<(SeriesKey, Value)> {
        self.told().get(session).map(|told| {
            let mut of = told.of.clone();
            of["IsOver"] = told.is_over.into();
            (told.series, of)
        })
    }

    /// The slots with these numbers of the API. None, if one isn't in the mount of this series.
    pub fn slots(&self, session: &str, series: SeriesKey, items: &[u64]) -> Option<Vec<Slot>> {
        let all = self.told();
        let told = all.get(session).filter(|told| told.series == series)?;
        items.iter().map(|item| told.slots.iter().find(|slot| slot.item == *item).copied()).collect()
    }

    /// The teeth of the next single image. `false`: it isn't the series of this session, or its images go into slots, which have teeth of their own.
    pub fn choose(&self, session: &str, series: SeriesKey, teeth: &str) -> bool {
        if self.series(session) != Some(series) {
            return false;
        }
        match self.orders().get_mut(&series).filter(|kept| kept.order.mount.is_none()) {
            Some(kept) => teeth.clone_into(&mut kept.teeth),
            None => return false,
        }
        self.hear(session, series, "teeth".into(), &json!({ "Is": "Teeth", "ToothNumbers": teeth }));
        true
    }

    /// The teeth of a single image, if the one who took it is still signed in.
    pub fn teeth_of(&self, image: &Image) -> Option<String> {
        self.orders().get(&image.series?)?.of.get(&image.image).cloned()
    }

    /// The number of an extra, under the same condition.
    pub fn extra_of(&self, image: &Image) -> Option<usize> {
        self.orders().get(&image.series?)?.extra(image.image)
    }

    /// The mount of this session's series.
    pub fn mount(&self, session: &str, series: SeriesKey) -> Option<u64> {
        self.orders().get(&series).filter(|kept| kept.session == session)?.order.mount
    }

    /// The mount of this series as it is now.
    pub fn renew(&self, series: SeriesKey, mount: &MountView) {
        if let Some(kept) = self.orders().get_mut(&series) {
            kept.order.renew(mount);
        }
    }

    /// For the windows of this session, and kept for one that opens later. What still comes of the series before has no place in this one.
    fn hear(&self, session: &str, series: SeriesKey, kind: String, line: &Value) {
        let line = Line::from(line.to_string());
        if let Some(told) = self.told().get_mut(session).filter(|told| told.series == series) {
            told.now.insert(kind, Arc::clone(&line));
            // Nobody listening is no fault.
            let _ = told.tell.send(line);
        }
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
    fn file(&self, image: Image, files: Files, session: String) -> Answer<'_, Result<Recorded, NotFiled>> {
        Box::pin(async move {
            let (teeth, extra) = (self.teeth_of(&image).unwrap_or_default(), self.extra_of(&image));
            let order = image.series.and_then(|series| {
                let orders = self.orders();
                let kept = orders.get(&series).filter(|kept| kept.session == session)?;
                Some(Order { teeth, extra, ..kept.order.clone() })
            });
            let fits = |order: &Order| (image.patient, image.device, image.mount) == (Some(order.patient), order.device, order.mount);
            let order = order.filter(fits).filter(|order| (image.slot.is_some() || extra.is_some()) == order.mount.is_some() && !image.is_unassigned);
            let (Some(order), Some(session)) = (order, self.session(&session)) else { return Err(NotFiled::Person) };
            helper_file::file(&self.app, &session, image, files, order).await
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
        let (kind, mut line) = shown(&what);
        if let ToPage::Arrived(image, slot, _) | ToPage::Waits(image, slot, _) | ToPage::Filed(image, slot, ..) = &what
            && let Some(kept) = self.orders().get_mut(&series)
        {
            if kept.order.mount.is_none() {
                let teeth = kept.of.entry(*image).or_insert_with(|| kept.teeth.clone());
                line["ToothNumbers"] = teeth.as_str().into();
            } else if slot.is_none() {
                // Only one that may be filed by itself counts. Any other without a slot is nobody knows what.
                if matches!(what, ToPage::Arrived(..)) && !kept.extras.contains(image) {
                    kept.extras.push(*image);
                }
                line["Extra"] = kept.extra(*image).into();
            }
        }
        if let Some(told) = self.told().get_mut(session).filter(|told| told.series == series) {
            match what {
                ToPage::Over | ToPage::NotBegun(_) => told.is_over = true,
                ToPage::State(_) => told.is_over = false,
                _ => {}
            }
        }
        self.hear(session, series, kind, &line);
        let is_work = matches!(what, ToPage::Arrived(..) | ToPage::State(State { is: Is::Receiving, .. }));
        if let Some(session) = self.session(session).filter(|_| is_work) {
            self.works(&session);
        }
    }

    fn line(&self, text: &str) {
        log::note("helper", text);
    }
}

/// Whether the API stores these as teeth: `2,3,A`, in American numbers, each once at most. With 50 or an S more, a tooth beside that one.
pub fn are_teeth(text: &str) -> bool {
    let is_tooth = |one: &str| match one.as_bytes() {
        [b'A'..=b'T'] | [b'A'..=b'T', b'S'] => true,
        [b'1'..=b'9', ..] => one.parse::<u8>().is_ok_and(|number| matches!(number, 1..=32 | 51..=82)),
        _ => false,
    };
    let all: Vec<&str> = text.split(',').collect();
    text.is_empty() || all.iter().all(|one| is_tooth(one)) && all.iter().collect::<HashSet<_>>().len() == all.len()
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
    let image = |image: &ImageKey, place: &Option<Slot>, missing: &Missing, state: &str, recorded: Option<Recorded>| {
        let place = place.as_ref().map(slot);
        let mut line = json!({ "Is": "Image", "Image": image, "Slot": place, "State": state, "MissingRows": missing });
        if let Some(Recorded { document, lacks_word }) = recorded {
            (line["DocNum"], line["LacksWord"]) = (document.into(), lacks_word.into());
        }
        (format!("image {image}"), line)
    };
    match what {
        ToPage::Connected(is) => ("connected".into(), json!({ "Is": "Helper", "IsConnected": is })),
        ToPage::NotBegun(why) => ("state".into(), json!({ "Is": "NotBegun", "Why": name(why) })),
        // In the place of the last state: a window that opens later hears only this.
        ToPage::Over => ("state".into(), json!({ "Is": "Over" })),
        ToPage::Arrived(key, place, missing) => image(key, place, missing, "Arrived", None),
        ToPage::Waits(key, place, missing) => image(key, place, missing, "Waits", None),
        ToPage::Filed(key, place, missing, recorded) => image(key, place, missing, "Filed", Some(*recorded)),
        ToPage::State(state) => {
            let mut line = json!({
                "Is": "State",
                "Take": state.take,
                "Slot": state.slot.as_ref().map(slot),
                "Next": state.next.iter().map(slot).collect::<Vec<_>>(),
                "IsTestDue": state.is_test_due,
                "Extras": state.extras,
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
    let Ready { wanted, slots, order, why_8_bits } = ready;
    let of = json!({
        "PatNum": order.patient,
        "MountNum": order.mount,
        "ImagingDeviceNum": order.device,
        "DocCategory": order.category,
        "ProvNum": order.provider,
        "Slots": slots.iter().map(slot).collect::<Vec<_>>(),
        "Why8Bits": why_8_bits,
    });
    let (key, is_first) = point
        .with(|hub, now| {
            let (begun, todo) = hub.start(&session.id, mark, wanted, now);
            let begun = begun.map(|series| {
                hub.watched(&session.id, series, false, now);
                // Before the helper hears of it, so that no image comes without.
                taking.orders().insert(series, Kept { session: session.id.clone(), order, teeth: String::new(), of: HashMap::new(), extras: vec![] });
                let told = Told { series, of, slots, is_over: false, windows: 0, now: BTreeMap::new(), tell: broadcast::channel(BEHIND).0 };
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
            taking.orders().retain(|_, kept| kept.session != session.id);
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
    fn what_is_no_tooth_is_no_tooth() {
        for right in ["", "1", "14,15", "32,A,T", "51,AS"] {
            assert!(are_teeth(right), "{right}");
        }
        for wrong in ["0", "33", "01", "+1", "14, 15", "14,", "14,14", "U", "a", "14-15", "83", "1S"] {
            assert!(!are_teeth(wrong), "{wrong}");
        }
    }

    #[test]
    fn the_page_is_told_in_its_own_words() {
        assert_eq!(shown(&ToPage::Over), ("state".into(), json!({ "Is": "Over" })));
        let place = Slot { item: 702, number: 2, bits: 8 };
        let failed = Is::Failed { why: Failure::NoImage, code: Some(5), may_be_exposed: true, may_hold: false, can_ask_again: false };
        let state = State { series: None, no: 1, take: 3, slot: Some(place), next: vec![place], is: failed, is_test_due: false, extras: true };
        let (kind, line) = shown(&ToPage::State(state));
        assert_eq!(kind, "state");
        // Of the image itself too, as the helper goes on.
        let key = helper_protocol::ImageKey::from_random([5; 16]);
        let (kind, filed) = shown(&ToPage::Filed(key, Some(place), Some(210), Recorded { document: 9001, lacks_word: true }));
        assert_eq!(
            (kind, &filed["State"], &filed["MissingRows"], &filed["DocNum"], &filed["LacksWord"]),
            (format!("image {key}"), &json!("Filed"), &json!(210), &json!(9001), &json!(true))
        );
        assert_eq!(shown(&ToPage::Waits(key, None, None)).1["MissingRows"], Value::Null, "nobody knows");
        assert_eq!(
            line,
            json!({
                "Is": "State", "State": "Failed", "Take": 3, "IsTestDue": false, "Extras": true,
                "Slot": { "MountItemNum": 702, "Number": 2, "Bits": 8 }, "Next": [{ "MountItemNum": 702, "Number": 2, "Bits": 8 }],
                "Why": "NoImage", "Code": 5, "MayBeExposed": true, "MayHold": false, "CanAskAgain": false,
            })
        );
    }
}
