// SPDX-License-Identifier: AGPL-3.0-or-later
//! Where a page and the helper beside it meet (docs/helper.md, "Connection" and "Taking X-rays"). Without a network, a clock and the API inside: it is
//! told what has happened and when, and says what to do.
//!
//! The rule everything here follows: a helper deletes its copy of an image on [`FromServer::Filed`] alone, and that is sent only with the number of the
//! API's document. Whatever else happens, a break, a restart, a refusal, the image stays where it is and is offered again.

use crate::helper_pairing::{Book, CODE_LIFE, Codes, Known};
use helper_protocol::{
    Again, Device, FromHelper, FromServer, Image, ImageKey, Mount, NotFiled, NotRead, Note, NoteKey, Refused, Role, SPOKEN, SeriesKey, Shown, Slot,
    Start, State, Stop, common, proof, proof_of_key,
};
use ring::signature::{ECDSA_P256_SHA256_FIXED, UnparsedPublicKey};
use std::{
    collections::{BTreeMap, HashMap},
    time::Duration,
};
use subtle::ConstantTimeEq;

/// The limits. All are settings; these are the values they begin with.
#[derive(Debug, Clone)]
pub struct Limits {
    /// Until a new connection has said who it is.
    pub greeting: Duration,
    /// Between two signs of life, and without one from the helper until it is taken for gone.
    pub alive: Duration,
    pub silence: Duration,
    /// A start that arrives later than this is refused by the helper, in milliseconds.
    pub start_ms: i64,
    /// A series whose page is closed or shows another patient, and one without an image, ends after this.
    pub page_left: Duration,
    pub unused: Duration,
    /// After `send` the upload must have come by then, or it is asked for again.
    pub upload: Duration,
    /// Before filing is tried again that failed because the API was away.
    pub again: Duration,
    /// So many that aren't paired may be connected at once. Anybody in the network can be one.
    pub unpaired: usize,
}

impl Default for Limits {
    fn default() -> Self {
        let seconds = Duration::from_secs;
        Self {
            greeting: seconds(10),
            alive: seconds(10),
            silence: seconds(30),
            start_ms: 10_000,
            page_left: seconds(30),
            unused: seconds(30 * 60),
            upload: seconds(120),
            again: seconds(30),
            unpaired: 32,
        }
    }
}

/// The time: since this server's start, and in milliseconds since 1970 (UTC).
#[derive(Debug, Clone, Copy)]
pub struct Now {
    pub at: Duration,
    pub ms: i64,
}

/// What is to be done.
#[derive(Debug, Clone, PartialEq)]
pub enum Do {
    Say(u64, FromServer),
    /// Close this connection. Nothing more is heard of it.
    Close(u64),
    /// For the windows of this session that show this series.
    Tell(String, SeriesKey, ToPage),
    /// The pairings have changed: keep them.
    Keep,
    /// The files of this image are here, as they were announced: make the file and give it to the API, in the name of this session.
    /// [`Hub::filed`] follows.
    File(Box<Image>, String),
    /// The files of this image are here, for the person who wants to look at it or to file it.
    Show(Box<Image>),
    /// Write this into the audit trail, in the name of this session. [`Hub::noted`] follows.
    Log(Note, String),
    /// A line for the log, without anything from a message.
    Line(&'static str),
}

/// What the page hears.
#[derive(Debug, Clone, PartialEq)]
pub enum ToPage {
    /// Whether the helper of its series is there.
    Connected(bool),
    State(State),
    NotBegun(Refused),
    /// The series is over, and the helper has nothing to do with it any more. Images of it may still be on their way. Should it have begun only after
    /// all, when nobody thought so any more, its state follows.
    Over,
    /// An image is on the computer with the sensor and goes its way.
    Arrived(ImageKey, Option<Slot>, Missing),
    /// An image for this slot waits for a person. The slot isn't empty, or it would be exposed again.
    Waits(ImageKey, Option<Slot>, Missing),
    /// It is in the chart, as this document.
    Filed(ImageKey, Option<Slot>, Missing, Recorded),
}

/// What has become of an image in the chart.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Recorded {
    pub document: u64,
    /// It is incomplete, and its description couldn't be made to say so.
    pub lacks_word: bool,
}

impl From<u64> for Recorded {
    fn from(document: u64) -> Self {
        Self { document, lacks_word: false }
    }
}

/// So many rows of the image never came. None: nobody knows.
pub type Missing = Option<u32>;

/// Why no series begins.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NoStart {
    /// This browser has no helper beside it.
    NoHelper,
    NotConnected,
    MustUpdate,
    /// The sensor belongs to one patient at a time.
    Busy,
}

/// A series as the page asks for it.
#[derive(Debug, Clone)]
pub struct Wanted {
    pub user: u64,
    pub device: Device,
    pub patient: Option<u64>,
    pub mount: Option<Mount>,
    pub bits: u8,
    pub provider: Option<u64>,
    pub shown: Shown,
}

/// An image that waits for a person.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Waiting {
    pub helper: u64,
    /// The computer that it is on.
    pub computer: String,
    pub image: Image,
}

/// A helper in the list of all.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Listed {
    pub number: u64,
    /// The computer's name, as it gave it itself.
    pub computer: String,
    /// Who paired it, and when, in milliseconds since 1970 (UTC).
    pub by: i64,
    pub at: i64,
    pub is_connected: bool,
    /// It is connected, but speaks no version that this server does.
    pub must_update: bool,
    /// When it was last heard, the same way; 0: never since it was paired.
    pub seen: i64,
}

#[derive(Debug)]
struct Connection {
    /// The SHA-256 of the certificate it was made to.
    certificate: [u8; 32],
    who: Who,
    began: Duration,
    heard: Duration,
    /// The same moment, in milliseconds since 1970 (UTC).
    heard_ms: i64,
    sent: Duration,
}

#[derive(Debug)]
enum Who {
    /// It hasn't said so yet. What it must sign.
    Unknown([u8; 32]),
    /// It shows a code. Its key and the computer's name.
    New(Vec<u8>, String),
    /// The helper of this number, and the version that is spoken. It was told once that a series of its isn't known here.
    Helper { number: u64, version: Option<u16>, told: Option<SeriesKey> },
}

#[derive(Debug)]
struct Series {
    helper: u64,
    /// Who began it, as long as they are signed in.
    session: Option<String>,
    user: u64,
    patient: Option<u64>,
    mount: Option<u64>,
    /// The helper has said that it runs.
    is_begun: bool,
    /// The connection over which its start went is gone. Whether the helper has the start, its first state over the next one says.
    is_unsure: bool,
    /// The last number that was sent with a message of it.
    no: u64,
    /// The helper has nothing to do with it any more. Images of it may still be under way.
    is_over: bool,
    /// Since when no page shows it.
    left: Option<Duration>,
    /// The beginning, or the last image.
    used: Duration,
    /// It was ended by us, and the helper was told over the connection there is now.
    is_stopped: bool,
}

/// An image that a helper holds.
#[derive(Debug)]
struct Held {
    helper: u64,
    image: Image,
    is: Filing,
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum Filing {
    /// Asked for at the next chance, not before this time.
    Due(Duration),
    /// The upload is awaited, with this ticket, until then. The files that have come.
    Asked { ticket: String, until: Duration, come: Vec<Role>, is_for_person: bool },
    /// The API is asked.
    Running,
    /// A person must look.
    Person,
    /// The same, and one wants to: asked for at the next chance.
    Wanted,
}

impl Filing {
    /// It goes nowhere by itself.
    fn is_persons(&self) -> bool {
        matches!(self, Self::Person | Self::Wanted | Self::Asked { is_for_person: true, .. })
    }
}

/// The meeting point.
pub struct Hub {
    limits: Limits,
    /// 32 bytes that nobody can guess.
    random: fn() -> [u8; 32],
    pub book: Book,
    codes: Codes,
    connections: BTreeMap<u64, Connection>,
    last: u64,
    series: HashMap<SeriesKey, Series>,
    images: BTreeMap<ImageKey, Held>,
    /// Notes that were given to the audit trail and aren't answered yet.
    notes: HashMap<NoteKey, u64>,
    todo: Vec<Do>,
}

fn is_signed(key: &[u8], bytes: &[u8], signature: &[u8]) -> bool {
    UnparsedPublicKey::new(&ECDSA_P256_SHA256_FIXED, key).verify(bytes, signature).is_ok()
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

impl Hub {
    pub fn new(book: Book, limits: Limits, random: fn() -> [u8; 32]) -> Self {
        let (codes, connections, series, images) = (Codes::default(), BTreeMap::new(), HashMap::new(), BTreeMap::new());
        Self { limits, random, book, codes, connections, last: 0, series, images, notes: HashMap::new(), todo: vec![] }
    }

    fn done(&mut self) -> Vec<Do> {
        std::mem::take(&mut self.todo)
    }

    fn say(&mut self, connection: u64, message: FromServer, at: Duration) {
        if let Some(c) = self.connections.get_mut(&connection) {
            c.sent = at;
            self.todo.push(Do::Say(connection, message));
        }
    }

    /// The connection of this helper.
    fn of(&self, helper: u64) -> Option<(u64, Option<u16>)> {
        self.connections.iter().find_map(|(id, c)| match c.who {
            Who::Helper { number, version, .. } if number == helper => Some((*id, version)),
            _ => None,
        })
    }

    fn say_to(&mut self, helper: u64, message: FromServer, at: Duration) -> bool {
        let connection = self.of(helper);
        if let Some((id, _)) = connection {
            self.say(id, message, at);
        }
        connection.is_some()
    }

    fn tell(&mut self, series: Option<SeriesKey>, what: ToPage) {
        let told = series.and_then(|key| Some((self.series.get(&key)?.session.clone()?, key)));
        self.todo.extend(told.map(|(session, key)| Do::Tell(session, key, what)));
    }

    // --- The connections

    /// A helper has connected. Its number is that of the connection, not the helper's.
    pub fn connected(&mut self, certificate: [u8; 32], now: Now) -> (u64, Vec<Do>) {
        self.last += 1;
        let (id, random) = (self.last, (self.random)());
        let unpaired = self.connections.values().filter(|c| !matches!(c.who, Who::Helper { .. })).count();
        if unpaired >= self.limits.unpaired {
            return (id, vec![Do::Close(id), Do::Line("too many connections of helpers that aren't paired")]);
        }
        self.connections
            .insert(id, Connection { certificate, who: Who::Unknown(random), began: now.at, heard: now.at, heard_ms: now.ms, sent: now.at });
        self.say(id, FromServer::Hello { versions: SPOKEN.to_vec(), random }, now.at);
        (id, self.done())
    }

    /// The connection is gone, for whatever reason.
    pub fn closed(&mut self, connection: u64) -> Vec<Do> {
        self.codes.forget(connection);
        if let Some(Connection { who: Who::Helper { number, .. }, heard_ms, .. }) = self.connections.remove(&connection) {
            if self.book.seen(number, heard_ms) {
                self.todo.push(Do::Keep);
            }
            self.gone(number);
        }
        self.done()
    }

    fn close(&mut self, connection: u64, why: &'static str) {
        self.todo.extend([Do::Close(connection), Do::Line(why)]);
        let done = self.closed(connection);
        self.todo.extend(done);
    }

    /// This helper isn't connected any more. Its series goes on without us, and it offers its images again when it is back; whether they still exist then
    /// only it knows. One that the API is being asked about stays, so that its answer isn't lost.
    fn gone(&mut self, helper: u64) {
        self.images.retain(|_, held| held.helper != helper || held.is == Filing::Running);
        self.notes.retain(|_, of| *of != helper);
        let running: Vec<_> = self.series.iter().filter(|(_, s)| s.helper == helper && !s.is_over).map(|(key, _)| *key).collect();
        for key in running {
            self.tell(Some(key), ToPage::Connected(false));
            if let Some(s) = self.series.get_mut(&key) {
                // What was said last may not have arrived: neither a stop nor a start. Nobody may be told that it is over: the sensor may be ready.
                (s.is_stopped, s.is_unsure) = (false, !s.is_begun);
            }
        }
    }

    /// A helper says this.
    pub fn heard(&mut self, connection: u64, text: &str, now: Now) -> Vec<Do> {
        let Some(c) = self.connections.get_mut(&connection) else { return vec![] };
        (c.heard, c.heard_ms) = (now.at, now.ms);
        let message = match FromHelper::read(text) {
            Ok(message) => message,
            Err(NotRead::Foreign) => return vec![Do::Line("a message of an unknown kind")],
            Err(_) => {
                self.close(connection, "a message that can't be read");
                return self.done();
            }
        };
        match (&c.who, message) {
            (_, FromHelper::Alive) => {}
            (Who::Unknown(random), FromHelper::Hello { versions, helper, signature, .. }) => {
                let signed = proof(random, helper, &c.certificate);
                match self.book.helper(helper) {
                    Some(known) if is_signed(&known.key, &signed, &signature) => self.greet(connection, helper, common(SPOKEN, &versions), now),
                    Some(_) => self.close(connection, "a helper with a wrong signature"),
                    None => {
                        self.say(connection, FromServer::NotKnown, now.at);
                        self.close(connection, "a helper that isn't paired");
                    }
                }
            }
            (Who::Unknown(random), FromHelper::Pair { key, computer, signature, .. }) => {
                if is_signed(&key, &proof_of_key(random, &c.certificate, &key), &signature) {
                    c.who = Who::New(key, computer);
                    self.show_code(connection, now);
                } else {
                    self.close(connection, "a pairing with a wrong signature");
                }
            }
            (&Who::Helper { number, .. }, message) => self.of_helper(connection, number, message, now),
            _ => self.close(connection, "a message out of its turn"),
        }
        self.done()
    }

    fn show_code(&mut self, connection: u64, now: Now) {
        let code = self.codes.make(connection, &(self.random)(), now.at);
        self.say(connection, FromServer::Code { code, seconds: CODE_LIFE.as_secs() as u32 }, now.at);
    }

    fn greet(&mut self, connection: u64, helper: u64, version: Option<u16>, now: Now) {
        // The newest wins: the older one is a connection whose end nobody has noticed yet.
        if let Some((older, _)) = self.of(helper) {
            self.close(older, "the helper has connected anew");
        }
        if let Some(c) = self.connections.get_mut(&connection) {
            c.who = Who::Helper { number: helper, version, told: None };
        }
        if self.book.seen(helper, now.ms) {
            self.todo.push(Do::Keep);
        }
        self.say(connection, FromServer::Welcome { version, now: now.ms }, now.at);
        let running: Vec<_> = self.series.iter().filter(|(_, s)| s.helper == helper && !s.is_over).map(|(key, _)| *key).collect();
        running.into_iter().for_each(|key| self.tell(Some(key), ToPage::Connected(true)));
    }

    /// Time has passed. To be called every second.
    pub fn tick(&mut self, now: Now) -> Vec<Do> {
        let over = self.codes.over(now.at);
        over.into_iter().for_each(|connection| self.show_code(connection, now));
        let ids: Vec<u64> = self.connections.keys().copied().collect();
        for id in ids {
            let Some(c) = self.connections.get(&id) else { continue };
            if matches!(c.who, Who::Unknown(_)) && now.at >= c.began + self.limits.greeting {
                self.close(id, "a connection that doesn't say who it is");
            } else if now.at >= c.heard + self.limits.silence {
                self.close(id, "a helper that fell silent");
            } else if now.at >= c.sent + self.limits.alive {
                self.say(id, FromServer::Alive, now.at);
            }
        }
        let late = |since: Option<Duration>, limit| since.is_some_and(|since| now.at >= since + limit);
        let ends = self.series.iter().filter(|(_, s)| !s.is_over && !s.is_stopped).filter_map(|(key, s)| match () {
            () if late(s.left, self.limits.page_left) => Some((*key, Stop::PageLeft)),
            () if late(Some(s.used), self.limits.unused) => Some((*key, Stop::Unused)),
            () => None,
        });
        let ends: Vec<_> = ends.collect();
        ends.into_iter().for_each(|(key, why)| self.end(key, why, now.at));
        for held in self.images.values_mut() {
            if let Filing::Asked { until, is_for_person, .. } = held.is
                && now.at >= until
            {
                // A person is told, and may want it again.
                held.is = if is_for_person { Filing::Person } else { Filing::Due(now.at) };
            }
        }
        self.ask(now.at);
        self.done()
    }

    // --- The pairing

    /// Somebody with the Setup permission has typed this code into a browser. Gives the helper's number and the mark for that browser.
    pub fn typed(&mut self, code: &str, by: i64, now: Now) -> (Option<(u64, String)>, Vec<Do>) {
        let paired = self.codes.typed(code, now.at).and_then(|connection| match &self.connections.get(&connection)?.who {
            Who::New(key, computer) => Some((connection, Known { key: key.clone(), computer: computer.clone(), by, at: now.ms, seen: now.ms })),
            _ => None,
        });
        let paired = paired.map(|(connection, known)| {
            let mark = hex(&(self.random)());
            let number = self.book.pair(known, &mark);
            self.todo.push(Do::Keep);
            self.say(connection, FromServer::Paired { helper: number }, now.at);
            (number, mark)
        });
        (paired, self.done())
    }

    /// All helpers, for Setup > Shared devices, in the order in which they were paired.
    pub fn list(&self) -> Vec<Listed> {
        let listed = |(number, known): (u64, &Known)| {
            let (computer, by, at) = (known.computer.clone(), known.by, known.at);
            let found = self.connections.values().find_map(|c| match c.who {
                Who::Helper { number: n, version, .. } if n == number => Some((c.heard_ms, version)),
                _ => None,
            });
            let must_update = matches!(found, Some((_, None)));
            Listed { number, computer, by, at, is_connected: found.is_some(), must_update, seen: found.map_or(known.seen, |(ms, _)| ms) }
        };
        self.book.all().map(listed).collect()
    }

    /// Somebody with the Setup permission has removed this helper.
    pub fn remove(&mut self, helper: u64, now: Now) -> Vec<Do> {
        if self.book.remove(helper) {
            self.todo.push(Do::Keep);
            if let Some((connection, _)) = self.of(helper) {
                self.say(connection, FromServer::NotKnown, now.at);
                self.close(connection, "the helper was removed");
            }
        }
        self.done()
    }

    // --- The page

    /// Begins a series at the helper beside this browser. The caller has asked the API for the person's rights.
    pub fn start(&mut self, session: &str, mark: &str, wanted: Wanted, now: Now) -> (Result<SeriesKey, NoStart>, Vec<Do>) {
        let found = || {
            let helper = self.book.beside(mark).ok_or(NoStart::NoHelper)?;
            let (_, version) = self.of(helper).ok_or(NoStart::NotConnected)?;
            version.ok_or(NoStart::MustUpdate)?;
            if self.series.values().any(|s| s.helper == helper && !s.is_over) { Err(NoStart::Busy) } else { Ok(helper) }
        };
        let helper = match found() {
            Ok(helper) => helper,
            Err(why) => return (Err(why), vec![]),
        };
        let mut bytes = [0; 16];
        bytes.copy_from_slice(&(self.random)()[..16]);
        let key = SeriesKey::from_random(bytes);
        let Wanted { user, device, patient, mount, bits, provider, shown } = wanted;
        let begun = Series {
            helper,
            session: Some(session.to_owned()),
            user,
            patient,
            mount: mount.as_ref().map(|m| m.mount),
            is_begun: false,
            is_unsure: false,
            no: 1,
            is_over: false,
            left: None,
            used: now.at,
            is_stopped: false,
        };
        self.series.insert(key, begun);
        let valid_until = now.ms + self.limits.start_ms;
        let start = Start { series: key, no: 1, valid_until, device, patient, mount, bits, user, provider, shown };
        self.say_to(helper, FromServer::Start(Box::new(start)), now.at);
        (Ok(key), self.done())
    }

    /// The series of this session, if it still runs, and the number of the next message.
    fn next(&mut self, session: &str, key: SeriesKey, at: Duration) -> Option<(u64, u64)> {
        let s = self.series.get_mut(&key).filter(|s| s.session.as_deref() == Some(session) && !s.is_over)?;
        (s.no, s.used) = (s.no + 1, at);
        Some((s.helper, s.no))
    }

    /// The whole list of the next slots. `false`: the helper wasn't told.
    pub fn target(&mut self, session: &str, key: SeriesKey, take: u64, next: Vec<Slot>, at_once: bool, now: Now) -> (bool, Vec<Do>) {
        let told = self
            .next(session, key, now.at)
            .is_some_and(|(helper, no)| self.say_to(helper, FromServer::Target { series: key, no, take, next, at_once }, now.at));
        (told, self.done())
    }

    /// Somebody has looked after a failure.
    pub fn again(&mut self, session: &str, key: SeriesKey, how: Again, now: Now) -> (bool, Vec<Do>) {
        let told = self.next(session, key, now.at);
        let told = told.is_some_and(|(helper, no)| self.say_to(helper, FromServer::Again { series: key, no, how }, now.at));
        (told, self.done())
    }

    /// Somebody has pressed End. Each press is told: the second means more than the first.
    pub fn stop(&mut self, session: &str, key: SeriesKey, now: Now) -> (bool, Vec<Do>) {
        let told = self.next(session, key, now.at);
        let told = told.is_some_and(|(helper, no)| self.say_to(helper, FromServer::Stop { series: key, no, why: Stop::End }, now.at));
        (told, self.done())
    }

    /// Ends a series that nobody ends by hand. If the helper isn't there, it is told when it is back.
    fn end(&mut self, key: SeriesKey, why: Stop, at: Duration) {
        let Some(s) = self.series.get_mut(&key) else { return };
        s.no += 1;
        let (helper, no) = (s.helper, s.no);
        let is_told = self.say_to(helper, FromServer::Stop { series: key, no, why }, at);
        if let Some(s) = self.series.get_mut(&key) {
            s.is_stopped = is_told;
        }
    }

    /// Whether a page of the session shows this series.
    pub fn watched(&mut self, session: &str, key: SeriesKey, is: bool, now: Now) {
        if let Some(s) = self.series.get_mut(&key).filter(|s| s.session.as_deref() == Some(session)) {
            s.left = if is { None } else { s.left.or(Some(now.at)) };
        }
    }

    /// The person is signed out. What isn't filed by now waits for somebody.
    pub fn signed_out(&mut self, session: &str, now: Now) -> Vec<Do> {
        let of: Vec<_> = self.series.iter().filter(|(_, s)| s.session.as_deref() == Some(session)).map(|(key, s)| (*key, s.is_over)).collect();
        for (key, is_over) in of {
            if let Some(s) = self.series.get_mut(&key) {
                s.session = None;
            }
            if is_over {
                self.series.remove(&key);
            } else {
                self.end(key, Stop::SignedOut, now.at);
            }
        }
        let waiting: Vec<_> = self.images.iter().filter(|(_, h)| h.is != Filing::Running && !h.is.is_persons()).map(|(key, _)| *key).collect();
        for key in waiting {
            if self.images.get(&key).is_some_and(|held| self.session_for(&held.image, held.helper).is_none()) {
                self.leave(key, now.at);
            }
        }
        self.done()
    }

    // --- A helper that is known

    fn of_helper(&mut self, connection: u64, helper: u64, message: FromHelper, now: Now) {
        match message {
            FromHelper::State(state) => self.state(connection, helper, state, now),
            FromHelper::Refused { series, why } => {
                if let Some(s) = self.series.get_mut(&series).filter(|s| s.helper == helper) {
                    s.is_over = true;
                    self.tell(Some(series), ToPage::NotBegun(why));
                }
            }
            FromHelper::Image(image) => self.image(helper, *image, now),
            FromHelper::Note(note) => self.note(helper, note),
            FromHelper::Waiting { mut images, notes, .. } => {
                // In the order in which they were taken: extras are numbered as they come.
                images.sort_by_key(|image| (image.taken_at, image.take));
                images.into_iter().for_each(|image| self.image(helper, image, now));
                notes.into_iter().for_each(|note| self.note(helper, note));
            }
            FromHelper::Gone { image } => {
                // It has deleted it after a `filed` that it had from us, or its disk is broken. Either way there is nothing to ask for.
                if self.images.get(&image).is_some_and(|held| held.helper == helper && held.is != Filing::Running) {
                    self.images.remove(&image);
                }
            }
            FromHelper::Hello { .. } | FromHelper::Pair { .. } | FromHelper::Alive => self.close(connection, "a message out of its turn"),
        }
        self.ask(now.at);
    }

    fn state(&mut self, connection: u64, helper: u64, state: State, now: Now) {
        let mut over = vec![];
        for (key, s) in self.series.iter_mut().filter(|(_, s)| s.helper == helper) {
            if state.series == Some(*key) {
                (s.is_begun, s.is_unsure, s.is_over) = (true, false, false);
            } else {
                // Of a series that ran and doesn't any more nothing comes but images. One that hasn't begun yet: this state is older than its start,
                // unless the start went over a connection before this one. Then the helper never had it, or has ended it since.
                if (s.is_begun || s.is_unsure) && !s.is_over {
                    s.is_over = true;
                    over.push(*key);
                }
            }
        }
        over.into_iter().for_each(|key| self.tell(Some(key), ToPage::Over));
        self.series.retain(|_, s| !s.is_over || s.session.is_some());
        let Some(key) = state.series else { return };
        match self.series.get(&key).filter(|s| s.helper == helper) {
            // It was ended while the helper was away.
            Some(s) if s.session.is_none() && !s.is_stopped => self.end(key, Stop::SignedOut, now.at),
            Some(_) => self.tell(Some(key), ToPage::State(state)),
            None => {
                // As after a new start of this server. Once, or each answer to it would bring the next one.
                if let Some(Connection { who: Who::Helper { told, .. }, .. }) = self.connections.get_mut(&connection)
                    && *told != Some(key)
                {
                    *told = Some(key);
                    self.say(connection, FromServer::Stop { series: key, no: state.no + 1, why: Stop::Unknown }, now.at);
                }
            }
        }
    }

    /// The session in whose name this image may be filed by itself: the person who began its series is still signed in, and all that the helper says of it
    /// is what was ordered. Also with rows missing: it is filed in its slot and named so, as in the Windows app.
    fn session_for(&self, image: &Image, helper: u64) -> Option<String> {
        let s = self.series.get(&image.series?).filter(|s| s.helper == helper)?;
        let is_ordered = image.patient.is_some() && (image.patient, image.mount, image.user) == (s.patient, s.mount, Some(s.user));
        let fits = !image.is_unassigned && is_ordered;
        s.session.clone().filter(|_| fits)
    }

    fn image(&mut self, helper: u64, image: Image, now: Now) {
        let (key, series, slot, missing) = (image.image, image.series, image.slot, image.samples.missing());
        if self.images.get(&key).is_some_and(|held| held.helper != helper || held.is == Filing::Running) {
            // It has connected anew while the API is asked; the answer comes. Another helper can't have it.
            return;
        }
        if let Some(s) = series.and_then(|key| self.series.get_mut(&key)).filter(|s| s.helper == helper) {
            s.used = now.at;
        }
        let is_by_itself = self.session_for(&image, helper).is_some();
        let (is, page) = match is_by_itself {
            true => (Filing::Due(now.at), ToPage::Arrived(key, slot, missing)),
            false => (Filing::Person, ToPage::Waits(key, slot, missing)),
        };
        self.images.insert(key, Held { helper, image, is });
        self.tell(series, page);
    }

    fn note(&mut self, helper: u64, note: Note) {
        // In the name of who did it. If they aren't there any more the helper keeps it, and offers it again at each connection.
        let session = self.series.get(&note.series).filter(|s| s.helper == helper && s.user == note.user).and_then(|s| s.session.clone());
        if let Some(session) = session
            && self.notes.insert(note.note, helper).is_none()
        {
            self.todo.push(Do::Log(note, session));
        }
    }

    /// The audit trail has the note, or doesn't.
    pub fn noted(&mut self, note: NoteKey, is: bool, now: Now) -> Vec<Do> {
        if let Some(helper) = self.notes.remove(&note).filter(|_| is) {
            self.say_to(helper, FromServer::Noted { note }, now.at);
        }
        self.done()
    }

    // --- The images

    /// Asks each helper for one image, if none of its is under way.
    fn ask(&mut self, at: Duration) {
        let is_busy = |helper| self.images.values().any(|h| h.helper == helper && matches!(h.is, Filing::Asked { .. } | Filing::Running));
        let mut next: BTreeMap<u64, ImageKey> = BTreeMap::new();
        for (key, held) in &self.images {
            let is_next = held.is == Filing::Wanted || matches!(held.is, Filing::Due(from) if at >= from);
            if is_next && !is_busy(held.helper) && self.of(held.helper).is_some() {
                // The oldest first.
                let first = next.entry(held.helper).or_insert(*key);
                if self.images[first].image.taken_at > held.image.taken_at {
                    *first = *key;
                }
            }
        }
        for (helper, key) in next {
            let ticket = (self.random)();
            if let Some(held) = self.images.get_mut(&key) {
                let is_for_person = held.is == Filing::Wanted;
                held.is = Filing::Asked { ticket: hex(&ticket), until: at + self.limits.upload, come: vec![], is_for_person };
            }
            self.say_to(helper, FromServer::Send { image: key, ticket }, at);
        }
    }

    /// Whether this upload is awaited: its length and SHA-256, as they were announced. Asked before a byte of it is read.
    pub fn awaited(&self, key: ImageKey, role: Role, ticket: &str) -> Option<(u64, [u8; 32])> {
        let held = self.images.get(&key)?;
        let Filing::Asked { ticket: right, come, .. } = &held.is else { return None };
        let is_right = bool::from(right.as_bytes().ct_eq(ticket.as_bytes())) && !come.contains(&role);
        held.image.files.iter().find(|file| file.role == role && is_right).map(|file| (file.bytes, file.sha256))
    }

    /// Whether an upload with this ticket may still come.
    pub fn asks(&self, key: ImageKey, ticket: &str) -> bool {
        self.images.get(&key).is_some_and(|held| matches!(&held.is, Filing::Asked { ticket: right, .. } if right == ticket))
    }

    /// The upload has come to its end. `is_whole`: as long as was announced, and with its SHA-256.
    pub fn uploaded(&mut self, key: ImageKey, role: Role, ticket: &str, is_whole: bool, now: Now) -> Vec<Do> {
        if self.awaited(key, role, ticket).is_none() {
            return vec![];
        }
        let Some(held) = self.images.get_mut(&key) else { return vec![] };
        let is_persons = held.is.is_persons();
        if !is_whole && is_persons {
            held.is = Filing::Person;
            self.ask(now.at);
            return self.done();
        }
        if !is_whole {
            self.not_filed(key, NotFiled::Damaged, now.at);
            return self.done();
        }
        if let Filing::Asked { come, .. } = &mut held.is {
            come.push(role);
            if come.len() < held.image.files.len() {
                return vec![];
            }
        }
        if is_persons {
            held.is = Filing::Person;
            let image = Box::new(held.image.clone());
            self.todo.push(Do::Show(image));
            self.ask(now.at);
            return self.done();
        }
        // Here the image is on two computers and filed on none. The helper hears nothing yet.
        let (image, helper) = (held.image.clone(), held.helper);
        match self.session_for(&image, helper) {
            Some(session) => {
                if let Some(held) = self.images.get_mut(&key) {
                    held.is = Filing::Running;
                }
                self.todo.push(Do::File(Box::new(image), session));
            }
            None => self.leave(key, now.at),
        }
        self.done()
    }

    /// The API's answer: the number of the document that has the image, or why there is none.
    pub fn filed(&mut self, key: ImageKey, answer: Result<Recorded, NotFiled>, now: Now) -> Vec<Do> {
        if self.images.get(&key).is_none_or(|held| held.is != Filing::Running) {
            return vec![];
        }
        match answer {
            Ok(recorded) => {
                if let Some(Held { helper, image, .. }) = self.images.remove(&key) {
                    // Is the helper away, it offers the image again, and the API answers with the same document, as the image's key is the same.
                    self.say_to(helper, FromServer::Filed { image: key, document: recorded.document }, now.at);
                    self.tell(image.series, ToPage::Filed(key, image.slot, image.samples.missing(), recorded));
                }
            }
            Err(why) => self.not_filed(key, why, now.at),
        }
        self.ask(now.at);
        self.done()
    }

    // --- The images that wait for a person

    /// All of them, on all computers whose helper is connected.
    pub fn waiting(&self) -> Vec<Waiting> {
        let of = |held: &Held| Waiting {
            helper: held.helper,
            computer: self.book.helper(held.helper).map(|helper| helper.computer.clone()).unwrap_or_default(),
            image: held.image.clone(),
        };
        let mut all: Vec<_> = self.images.values().filter(|held| held.is.is_persons()).map(of).collect();
        all.sort_by_key(|one| (one.image.taken_at, one.image.image));
        all
    }

    /// With which ticket its files are awaited.
    #[cfg(test)]
    pub fn ticket(&self, key: ImageKey) -> Option<String> {
        self.images.get(&key).and_then(|held| if let Filing::Asked { ticket, .. } = &held.is { Some(ticket.clone()) } else { None })
    }

    /// Somebody wants its files: [`Do::Show`] follows, as long as [`Hub::is_wanted`]. `false`: it doesn't wait for a person.
    pub fn want(&mut self, key: ImageKey, now: Now) -> (bool, Vec<Do>) {
        let Some(held) = self.images.get_mut(&key).filter(|held| held.is.is_persons()) else { return (false, vec![]) };
        if held.is == Filing::Person {
            held.is = Filing::Wanted;
        }
        self.ask(now.at);
        (true, self.done())
    }

    /// Its files are still to come.
    pub fn is_wanted(&self, key: ImageKey) -> bool {
        self.images.get(&key).is_some_and(|held| held.is.is_persons() && held.is != Filing::Person)
    }

    /// A person files or discards it now. Nobody else can until [`Hub::filed`], [`Hub::given_back`] or [`Hub::discarded`]. `false`: it waits no more, or
    /// somebody else has it.
    pub fn take(&mut self, key: ImageKey) -> bool {
        // Somebody who only looks at it meanwhile is told that it's gone.
        let held = self.images.get_mut(&key).filter(|held| held.is.is_persons());
        held.map(|held| held.is = Filing::Running).is_some()
    }

    /// It was neither filed nor discarded, and waits on.
    pub fn given_back(&mut self, key: ImageKey, now: Now) -> Vec<Do> {
        let Some(held) = self.images.get_mut(&key).filter(|held| held.is == Filing::Running) else { return vec![] };
        held.is = Filing::Person;
        let helper = held.helper;
        if self.of(helper).is_none() {
            // It is offered again when its helper is back.
            self.images.remove(&key);
        }
        self.ask(now.at);
        self.done()
    }

    /// It was discarded, and that is in the audit trail. Is the helper away, the image comes again, and waits again.
    pub fn discarded(&mut self, key: ImageKey, now: Now) -> Vec<Do> {
        if self.images.get(&key).is_some_and(|held| held.is == Filing::Running)
            && let Some(Held { helper, .. }) = self.images.remove(&key)
        {
            self.say_to(helper, FromServer::Discarded { image: key }, now.at);
        }
        self.ask(now.at);
        self.done()
    }

    /// A person must look at it.
    fn leave(&mut self, key: ImageKey, at: Duration) {
        self.not_filed(key, NotFiled::Person, at);
    }

    fn not_filed(&mut self, key: ImageKey, why: NotFiled, at: Duration) {
        let Some(held) = self.images.get_mut(&key) else { return };
        held.is = if why == NotFiled::Person { Filing::Person } else { Filing::Due(at + self.limits.again) };
        let (helper, series, slot, missing) = (held.helper, held.image.series, held.image.slot, held.image.samples.missing());
        if !self.say_to(helper, FromServer::NotFiled { image: key, why }, at) {
            self.images.remove(&key);
        }
        if why == NotFiled::Person {
            self.tell(series, ToPage::Waits(key, slot, missing));
        }
    }
}

#[cfg(test)]
mod tests;
