// SPDX-License-Identifier: AGPL-3.0-or-later
//! "Hand to patient": a browser in a patient's hands gets what the shown paper needs and can save the one thing, and nothing else. It is the server that holds it so, whatever page or
//! program asks. The way back is somebody of the staff who signs in with name and password (docs/design.md, section 3.6).

use crate::{
    App, guard,
    operations::Operations,
    refusal::Refusal,
    sessions::Session,
    utc::{self, utc},
};
use api_client::Failure;
use axum::{
    Json,
    body::Bytes,
    extract::{ConnectInfo, State},
    http::{HeaderMap, HeaderValue, Method, StatusCode, header},
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use serde_json::{Map, Value};
use std::{
    collections::{HashMap, HashSet},
    net::{IpAddr, SocketAddr},
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant},
};
use tokio::{sync::watch, time::sleep};

/// As long as a session can last. The browser keeps its mark so long, and the server the address.
const KEPT: Duration = Duration::from_secs(12 * 60 * 60);
/// Says that this browser was handed over. Scripts can't read it, and it outlives the session and a restart of the server.
const MARK: &str = "__Host-in-hand";
const MOST_READS: usize = 20;
/// Between so many a patient can choose: the options of a treatment.
const MOST_SAVES: usize = 5;

/// How long a patient may have it.
#[derive(Clone, Copy)]
pub struct Time {
    pub longest: Duration,
    /// So much more at once, when they ask for it.
    pub more: Duration,
    /// So often.
    pub times: u32,
}

impl Default for Time {
    fn default() -> Self {
        Self { longest: Duration::from_secs(30 * 60), more: Duration::from_secs(15 * 60), times: 2 }
    }
}

/// What the page asks for when it hands over: addresses after `/api/v1`, with their query, as it will ask them.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Wanted {
    saves: Vec<Save>,
    #[serde(default)]
    reads: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Save {
    method: String,
    address: String,
    /// What the save has to have in its body, exactly so. Of an object in it only the members that are named here.
    #[serde(default)]
    body: Map<String, Value>,
}

/// A member of `Body`, and what it has to be.
type Need = (&'static str, fn(&Value) -> bool);

/// With this member the API holds a save to what a patient may do. The web server adds it, whatever page asks.
const IN_KIOSK: &str = "InKiosk";

/// Whether the API knows `IN_KIOSK` for an operation.
enum Knows {
    No,
    Yes,
    /// Only where `getCapabilities` lists this feature. Another API would refuse the member.
    With(&'static str),
}

/// A save that can be handed over, by its operation.
struct Kind {
    operation: &'static str,
    /// What `Body` has to say where the record isn't in the address.
    needs: &'static [Need],
    /// The members that a patient may send. With any other one the save is refused.
    only: Members,
    /// Where the record has fields, which of them are the patient's.
    record: Option<&'static Record>,
    /// Of the API's answer only these members go to the page; without it all of them, as all are the patient's.
    answered: Option<Members>,
    /// Handed over by itself: no other save beside it, and nothing to read. The page has read it all before.
    alone: bool,
    in_kiosk: Knows,
}

/// A form with fields, which the web server reads itself when it is handed over.
struct Record {
    /// Its number in `Body`, and where it is read.
    number: &'static str,
    address: [&'static str; 2],
    /// The number of a field.
    field: &'static str,
    /// The kinds of fields that a patient answers, unless one is locked, and the kind that they sign.
    answers: &'static [&'static str],
    signs: &'static str,
    /// A save has each field of the form, as the API deletes or refuses it without.
    is_whole: bool,
}

/// What a value may hold.
type Members = &'static [(&'static str, Only)];

#[derive(Clone, Copy)]
enum Only {
    /// A text, a number, yes, no or nothing.
    Plain,
    /// Whatever the API takes there.
    Any,
    Members(Members),
    Each(&'static Only),
    Either(&'static [Only]),
}

impl Only {
    fn fits(self, value: &Value) -> bool {
        match (self, value) {
            (Self::Any, _) => true,
            (Self::Plain, value) => !value.is_object() && !value.is_array(),
            (Self::Members(these), Value::Object(sent)) => Self::all(these, sent),
            (Self::Either(these), value) => these.iter().any(|one| one.fits(value)),
            (Self::Each(one), Value::Array(sent)) => sent.iter().all(|value| one.fits(value)),
            _ => false,
        }
    }

    fn all(these: &[(&str, Self)], sent: &Map<String, Value>) -> bool {
        sent.iter().all(|(name, value)| these.iter().any(|(one, only)| one == name && only.fits(value)))
    }

    /// Without every member that isn't named.
    fn left(these: &[(&str, Self)], answer: Map<String, Value>) -> Map<String, Value> {
        let named = |name: &str| these.iter().find(|(one, _)| *one == name).map(|(_, only)| *only);
        let left = answer.into_iter().filter_map(|(name, value)| match (named(&name)?, value) {
            (Self::Members(below), Value::Object(value)) => Some((name, Self::left(below, value).into())),
            (_, value) => Some((name, value)),
        });
        left.collect()
    }
}

/// A field of an eForm: its answer, or what a hand draws in its box.
const EFORM_FIELD: Only = Only::Either(&[
    Only::Members(&[("EFormFieldNum", Only::Plain), ("ValueString", Only::Plain)]),
    Only::Members(&[("EFormFieldNum", Only::Plain), ("Signature", STROKES)]),
]);
const STROKES: Only = Only::Members(&[("Strokes", Only::Any), ("BoxWidth", Only::Plain), ("BoxHeight", Only::Plain)]);

/// A field of a sheet. One that isn't the patient's has only its number, as the API wants each of them.
const SHEET_FIELD: Only = Only::Either(&[
    Only::Members(&[("SheetFieldNum", Only::Plain), ("FieldValue", Only::Plain), ("FontSize", Only::Plain)]),
    Only::Members(&[("SheetFieldNum", Only::Plain), ("Signature", STROKES)]),
]);
/// Of a sheet what its paper needs, and nothing that the staff notes beside it.
const SHEET: Only = Only::Members(&[
    ("SheetNum", Only::Plain),
    ("SheetType", Only::Plain),
    ("SheetDefNum", Only::Plain),
    ("PatNum", Only::Plain),
    ("ClinicNum", Only::Plain),
    ("DocNum", Only::Plain),
    ("Description", Only::Plain),
    ("DateTimeSheet", Only::Plain),
    ("DateTimeSubmitted", Only::Plain),
    ("DateTSheetEdited", Only::Plain),
    ("ShowInTerminal", Only::Plain),
    ("IsDeleted", Only::Plain),
    ("FontSize", Only::Plain),
    ("FontName", Only::Plain),
    ("Width", Only::Plain),
    ("Height", Only::Plain),
    ("IsLandscape", Only::Plain),
    ("IsMultiPage", Only::Plain),
    ("HasMobileLayout", Only::Plain),
    ("RevID", Only::Plain),
]);
/// What a patient does in their own box of a treatment plan.
const PLAN_BOX: Only =
    Only::Members(&[("SignatureText", Only::Plain), ("Strokes", Only::Any), ("BoxWidth", Only::Plain), ("BoxHeight", Only::Plain)]);

fn is_number(value: &Value) -> bool {
    value.as_u64().is_some_and(|number| number > 0)
}

/// No other save is handed over. A new one comes here with what it takes to hold it to one record.
const SAVES: &[Kind] = &[
    Kind {
        operation: "signTreatPlan",
        needs: &[],
        only: &[("Patient", PLAN_BOX), ("ExpectedPatAmt", Only::Plain), ("ExpectedKeyText", Only::Plain), ("ClinicNum", Only::Plain)],
        record: None,
        answered: None,
        alone: false,
        in_kiosk: Knows::No,
    },
    Kind {
        operation: "saveSheet",
        needs: &[("SheetNum", is_number)],
        only: &[
            ("SheetNum", Only::Plain),
            ("Sheet", Only::Members(&[])),
            ("Fields", Only::Each(&SHEET_FIELD)),
            ("RequiredSkipped", Only::Plain),
            (IN_KIOSK, Only::Plain),
        ],
        record: Some(&Record {
            number: "SheetNum",
            address: ["/sheets/", "/Whole"],
            field: "SheetFieldNum",
            answers: &["InputField", "CheckBox", "ComboBox"],
            signs: "SigBox",
            is_whole: true,
        }),
        answered: Some(&[("Sheet", SHEET), ("Fields", Only::Any), ("Signatures", Only::Any), ("Grids", Only::Any), ("Pictures", Only::Any)]),
        alone: false,
        in_kiosk: Knows::Yes,
    },
    Kind {
        operation: "saveEForm",
        needs: &[("EFormNum", is_number)],
        only: &[
            ("EFormNum", Only::Plain),
            ("EForm", Only::Members(&[("DateTimeSubmitted", Only::Plain)])),
            ("Fields", Only::Each(&EFORM_FIELD)),
            ("IsMedicationNone", Only::Plain),
        ],
        record: Some(&Record {
            number: "EFormNum",
            address: ["/eforms/", "/Whole"],
            field: "EFormFieldNum",
            answers: &["TextField", "DateField", "CheckBox", "RadioButtons", "MedicationList", "PatientList", "InsPick"],
            signs: "SigBox",
            is_whole: false,
        }),
        answered: Some(&[
            ("EForm", Only::Any),
            ("Fields", Only::Any),
            ("Signatures", Only::Any),
            ("IsAutoImportDue", Only::Plain),
            ("IsMinor", Only::Plain),
        ]),
        alone: true,
        in_kiosk: Knows::With("UnfinishedForms"),
    },
];

/// The fields of a form that was handed over, by their numbers.
#[derive(Default)]
struct Ours {
    all: HashSet<u64>,
    answers: HashSet<u64>,
    signs: HashSet<u64>,
}

impl Ours {
    /// None: the API's answer isn't such a form.
    fn of(record: &Record, form: &Value) -> Option<Self> {
        let mut ours = Self::default();
        for field in form["Fields"].as_array()? {
            let number = field[record.field].as_u64()?;
            let kind = field["FieldType"].as_str()?;
            ours.all.insert(number);
            if record.answers.contains(&kind) && field["IsLocked"] != true {
                ours.answers.insert(number);
            }
            // A box that only a provider signs isn't the patient's.
            if kind == record.signs && field["IsSigProvRestricted"] != true {
                ours.signs.insert(number);
            }
        }
        Some(ours)
    }

    /// Whether each of the fields that are sent is there once, and has only what a patient may give it.
    fn fits(&self, record: &Record, sent: &Map<String, Value>) -> bool {
        let Some(fields) = sent.get("Fields") else { return true };
        let mut seen = HashSet::new();
        let each = fields.as_array().is_some_and(|fields| {
            fields
                .iter()
                .filter_map(Value::as_object)
                .filter(|field| {
                    field.get(record.field).and_then(Value::as_u64).is_some_and(|number| {
                        let of = if field.contains_key("Signature") {
                            &self.signs
                        } else if field.len() > 1 {
                            &self.answers
                        } else {
                            &self.all
                        };
                        of.contains(&number) && seen.insert(number)
                    })
                })
                .count()
                == fields.len()
        });
        each && (!record.is_whole || seen.len() == self.all.len())
    }
}

/// The reads that can be handed over: the pictures of a paper, each one file. Its words the page has read before.
const READS: &[&str] = &["getDocumentFile", "getPracticeFile"];

/// One save in a patient's hands.
struct Held {
    method: Method,
    address: String,
    body: Map<String, Value>,
    kind: &'static Kind,
    /// It goes on with `IN_KIOSK`.
    in_kiosk: bool,
    /// Which fields of the form are the patient's. Of one with a record it is there before anything can be saved.
    ours: Option<Ours>,
}

impl Held {
    fn read(mut one: Save, operations: &Operations) -> Option<Self> {
        let method = Method::from_bytes(one.method.as_bytes()).ok()?;
        let operation = operations.find(&method, path(&one.address)).filter(|operation| operation.saves && !operation.has_file)?;
        let kind = SAVES.iter().find(|kind| kind.operation == operation.name)?;
        let is_one_record = kind.needs.iter().all(|(name, fits)| one.body.get(*name).is_some_and(fits));
        // A page that says it too says the same.
        let fits = is_one_record && one.body.remove(IN_KIOSK).is_none_or(|is| is == true);
        fits.then_some(Self { method, address: one.address, body: one.body, kind, in_kiosk: matches!(kind.in_kiosk, Knows::Yes), ours: None })
    }

    /// Whether this is the save that was handed over.
    fn is(&self, sent: &Map<String, Value>) -> bool {
        has(sent, &self.body)
            && sent.get(IN_KIOSK).is_none_or(|is| *is == true)
            && Only::all(self.kind.only, sent)
            && self.kind.record.is_none_or(|record| self.ours.as_ref().is_some_and(|ours| ours.fits(record, sent)))
    }
}

/// Whether all that is wanted stands in it, exactly so.
fn has(sent: &Map<String, Value>, wanted: &Map<String, Value>) -> bool {
    wanted.iter().all(|(name, value)| match (sent.get(name), value) {
        (Some(Value::Object(sent)), Value::Object(wanted)) => has(sent, wanted),
        (sent, value) => sent == Some(value),
    })
}

/// An address without its query.
fn path(address: &str) -> &str {
    address.split('?').next().unwrap_or_default()
}

/// What a session in hand may still do.
pub struct Hand {
    /// One of these can be done.
    saves: Vec<Held>,
    reads: Vec<String>,
    /// Held while a save is under way, so that there is never a second one beside it.
    is: tokio::sync::Mutex<Is>,
    rest: watch::Sender<Rest>,
}

/// How long it still goes.
#[derive(Clone, Copy)]
struct Rest {
    until: Instant,
    /// The same by the clock, in milliseconds since 1970: what the page is told.
    said: i64,
    /// The session's own end, which nothing moves.
    at_most: Instant,
    more: Duration,
    times: u32,
}

impl Rest {
    fn new(time: Time, session: &Session) -> Self {
        let now = Instant::now();
        // A session whose end can't be read gives no more than the first time.
        let left =
            utc::read(session.ends_at()).map_or(time.longest, |end| Duration::from_millis(u64::try_from(end - utc::now()).unwrap_or_default()));
        let first = time.longest.min(left);
        Self { until: now + first, said: utc::now() + ms(first), at_most: now + left, more: time.more, times: time.times }
    }

    /// With one more step, if there is one and it gives any time.
    fn longer(self) -> Option<Self> {
        let until = (self.until + self.more).min(self.at_most);
        let said = self.said + ms(until.saturating_duration_since(self.until));
        (self.times > 0 && until > self.until && Instant::now() < self.until).then(|| Self { until, said, times: self.times - 1, ..self })
    }
}

fn ms(time: Duration) -> i64 {
    i64::try_from(time.as_millis()).unwrap_or(i64::MAX)
}

/// How far it is with the one save.
#[derive(Clone, Default)]
pub enum Is {
    /// It can be done: none was sent, or the API has refused it.
    #[default]
    Open,
    /// This one went out, and no answer says what became of it. Only the very same may go again, by its key and its content: the API then does it once.
    InDoubt(usize, Option<HeaderValue>, Bytes),
    /// An answer has said so. The others are closed with it.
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
    /// Only what is on the lists here, and of that what the page may ask anyway.
    fn read(wanted: Wanted, operations: &Operations, rest: Rest) -> Option<Self> {
        let saves = wanted.saves.into_iter().map(|one| Held::read(one, operations)).collect::<Option<Vec<_>>>()?;
        let is_read = |one: &String| operations.find(&Method::GET, path(one)).is_some_and(|operation| READS.contains(&operation.name));
        let fits = (1..=MOST_SAVES).contains(&saves.len()) && wanted.reads.len() <= MOST_READS && wanted.reads.iter().all(is_read);
        let by_itself = saves.len() == 1 && wanted.reads.is_empty();
        let fits = fits && (by_itself || !saves.iter().any(|save| save.kind.alone));
        fits.then(|| Self { saves, reads: wanted.reads, is: tokio::sync::Mutex::default(), rest: watch::Sender::new(rest) })
    }

    /// Whether this is a read that the paper needs.
    pub fn reads(&self, method: &Method, address: &str) -> bool {
        *method == Method::GET && self.reads.iter().any(|one| one == address)
    }

    /// Whether one of the saves has this address. Which one it is, its content says: `held`.
    pub fn saves(&self, method: &Method, address: &str) -> bool {
        self.saves.iter().any(|one| one.method == *method && one.address == address)
    }

    /// Which of the saves this is, and its content as it goes on: what was looked at here, and not the text it came as, which could say a thing twice.
    pub fn held(&self, method: &Method, address: &str, content: &[u8]) -> Result<(usize, Bytes), Refusal> {
        let content = if content.is_empty() { b"{}" } else { content };
        let mut sent: Map<String, Value> = serde_json::from_slice(content).map_err(|_| Refusal::no_object())?;
        let save = self.saves.iter().position(|one| one.method == *method && one.address == address && one.is(&sent)).ok_or_else(Refusal::in_hand)?;
        if self.saves[save].in_kiosk {
            sent.insert(IN_KIOSK.into(), true.into());
        }
        Ok((save, Value::Object(sent).to_string().into()))
    }

    /// What of the answer to this save is for who holds the browser. None: all of it.
    pub fn answer(&self, save: usize, content: &[u8]) -> Option<Bytes> {
        let named = self.saves[save].kind.answered?;
        // What can't be read isn't given out.
        let answer: Map<String, Value> = serde_json::from_slice(content).unwrap_or_default();
        Some(Value::Object(Only::left(named, answer)).to_string().into())
    }

    /// Lets a save go out, unless one is done, or may be and this is another.
    pub async fn send(&self, save: usize, key: Option<&HeaderValue>, content: &Bytes) -> Result<OnItsWay<'_>, Refusal> {
        let mut is = self.is.lock().await;
        let goes = match &*is {
            Is::Open => true,
            Is::InDoubt(one, before, same) => *one == save && before.is_some() && before.as_ref() == key && same == content,
            Is::Done => false,
        };
        if !goes {
            return Err(Refusal::in_hand());
        }
        let before = std::mem::replace(&mut *is, Is::InDoubt(save, key.cloned(), content.clone()));
        Ok(OnItsWay { is, before })
    }
}

/// The addresses from which a browser was handed over, until somebody signs in from there with name and password. Many computers can come from one address, so it decides one thing
/// only: whether the Windows account of the computer is taken for whoever sits there. Name and password are never refused for it.
pub struct Hands {
    held: Mutex<HashMap<IpAddr, Instant>>,
    time: Time,
}

impl Hands {
    pub fn new(time: Time) -> Self {
        Self { held: Mutex::default(), time }
    }

    fn all(&self) -> MutexGuard<'_, HashMap<IpAddr, Instant>> {
        let mut all = self.held.lock().unwrap_or_else(PoisonError::into_inner);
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

/// Whether this server can take a browser back: that needs name and password.
pub fn can_hand_over(app: &App) -> bool {
    // What a patient signs or fills in is saved.
    !app.reading_only && (app.ways.directory.is_some() || cfg!(feature = "trial"))
}

/// What the page is given at the start, with what the session itself doesn't know.
pub fn shown(app: &App, session: &Session) -> Value {
    let mut shown = session.shown();
    shown["CanHandOver"] = can_hand_over(app).into();
    shown["ReadingOnly"] = app.reading_only.into();
    if let Some(hand) = session.hand() {
        let rest = *hand.rest.borrow();
        shown["HandEndsAt"] = utc(rest.said).into();
        shown["CanExtendHand"] = rest.longer().is_some().into();
    }
    shown
}

/// Whether `getCapabilities` names this at one of its resources. `list`: `Features` or `Operations`.
pub fn is_listed(said: &Value, list: &str, name: &str) -> bool {
    let all = |of: &Value, name: &str| of[name].as_array().cloned().unwrap_or_default();
    all(said, "Parts").iter().flat_map(|part| all(part, "Resources")).flat_map(|one| all(&one, list)).any(|one| one == name)
}

/// Reads the form that is handed over, for its fields. It isn't another opening of it, as the page has it open.
async fn fields_of(app: &App, session: &Session, record: &Record, body: &Map<String, Value>) -> Result<Ours, Refusal> {
    let number = body.get(record.number).and_then(Value::as_u64).ok_or_else(Refusal::not_to_hand_over)?;
    let [before, after] = record.address;
    let (api, address) = (&app.api, &format!("{before}{number}{after}"));
    let form: Value = session.ask(api, |token| async move { api.get_by_itself(&token, address).await }).await?;
    Ok(Ours::of(record, &form).ok_or(Failure::Unreadable)?)
}

/// Whether the API says that it has this.
async fn has_feature(app: &App, session: &Session, feature: &str) -> Result<bool, Failure> {
    let api = &app.api;
    let said: Value = session.ask(api, |token| async move { api.get(&token, "/capabilities").await }).await?;
    Ok(is_listed(&said, "Features", feature))
}

/// From now on a patient has it. There is no way to take it back or to change it, but the end of the session.
pub async fn over(
    State(app): State<Arc<App>>,
    ConnectInfo(from): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(wanted): Json<Wanted>,
) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::POST, &headers)?;
    let rest = Rest::new(app.hands.time, &session);
    let mut hand = Hand::read(wanted, &app.operations, rest).filter(|_| can_hand_over(&app)).ok_or_else(Refusal::not_to_hand_over)?;
    for save in &mut hand.saves {
        if let Some(record) = save.kind.record {
            save.ours = Some(fields_of(&app, &session, record, &save.body).await?);
        }
        if let Knows::With(feature) = save.kind.in_kiosk {
            save.in_kiosk = has_feature(&app, &session, feature).await?;
        }
    }
    let mut changes = hand.rest.subscribe();
    // The address first: should anything after it fail, too much is held and not too little.
    app.hands.all().insert(from.ip().to_canonical(), Instant::now());
    session.hand_over(hand)?;
    let held = Arc::clone(&session);
    let mut answer = Json(shown(&app, &session)).into_response();
    tokio::spawn(async move {
        loop {
            let until = changes.borrow_and_update().until;
            tokio::select! {
                () = held.over() => return,
                () = sleep(until.saturating_duration_since(Instant::now())) => {
                    let _ = held.sign_out(&app.api, "InHand").await;
                    return;
                }
                Ok(()) = changes.changed() => {}
            }
        }
    });
    set_mark(&mut answer, KEPT.as_secs());
    answer.extensions_mut().insert(guard::Done { what: "hand over", user: Some(session.user.user_num) });
    Ok(answer)
}

/// More time for a patient who isn't through yet. What they can read and save stays as it was named.
pub async fn more(State(app): State<Arc<App>>, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page_or_in_hand(&app, &Method::POST, &headers)?;
    let longer = |rest: &mut Rest| rest.longer().inspect(|longer| *rest = *longer).is_some();
    if !session.hand().is_some_and(|hand| hand.rest.send_if_modified(longer)) {
        return Err(Refusal::new(StatusCode::CONFLICT, "no_more_time", "There is no more time for this."));
    }
    let mut answer = Json(shown(&app, &session)).into_response();
    answer.extensions_mut().insert(guard::Done { what: "more time in hand", user: Some(session.user.user_num) });
    Ok(answer)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_name_on_the_lists_is_an_operation_of_the_page() {
        let all = include_str!("../operations.tsv");
        let is_there = |name: &str, kind: &str| all.lines().any(|line| line.split('\t').skip(2).take(2).eq([name, kind]));
        assert!(SAVES.iter().all(|one| is_there(one.operation, "save")));
        assert!(READS.iter().all(|one| is_there(one, "read")));
    }

    #[test]
    fn more_time_ends_with_the_session() {
        let now = Instant::now();
        let minutes = |minutes: u64| Duration::from_secs(minutes * 60);
        let rest = Rest { until: now + minutes(30), said: 0, at_most: now + minutes(50), more: minutes(15), times: 9 };
        let once = rest.longer().expect("fifteen more");
        assert_eq!((once.until, once.said), (now + minutes(45), 900_000));
        let twice = once.longer().expect("the last five");
        assert_eq!(twice.until, now + minutes(50));
        assert!(twice.longer().is_none(), "the session's end");
    }
}
