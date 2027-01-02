// SPDX-License-Identifier: AGPL-3.0-or-later
//! The states of a series and of its images (docs/helper.md, "Taking X-rays"), without a clock, a network or a disk in it.
//!
//! [`Machine::on`] gets what happened and answers with what is to be done. Whoever runs it does that and comes back with what came of it. So every
//! order of events can be tried in a test, also those that take a broken cable or a power cut. What comes next follows from the facts that are kept
//! ([`Machine::advance`]), not from a state that somebody set.
//!
//! What holds always:
//! - An image that has arrived is held here until the API has it, or a person with the right has discarded it, or a person at this computer has given
//!   it up after it couldn't be written. Nothing else takes it away.
//! - The source is told "got it" only when the image is on the disk or filed.
//! - The sensor is made ready for one image at a time, and only after a record of it is on the disk. That is a *take*, with a number and a slot which
//!   don't change afterwards. Only the image that the take was for goes to its slot by itself, and only if it came before the stop and whole.
//! - After a failure nothing is made ready until a person has said so.
//! - A source is disabled, and a sensor part ended, without a person only if nothing can be lost by it.

use helper_protocol::{
    Again, Device, Failure, File, FromHelper, FromServer, Image, ImageKey, Is, Latest, Mount, Note, NoteKey, Refused, Samples, SeriesKey, Shown,
    Slot, Start, State, Stop, WAITING_AT_ONCE, What,
    pipe::{self, Ended, ImageKind, StopWhy, WhyEnded},
};
use std::collections::{BTreeMap, VecDeque};

/// With less room than this on the disk, in bytes, no series is begun.
pub const MIN_FREE: u64 = 2 << 30;
/// How many ended series, and how many sensor parts, are remembered for what comes too late.
const REMEMBERED: usize = 16;

/// What happened.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Event {
    /// The helper is known to the server, and both can speak.
    Connected,
    /// The connection is gone.
    Disconnected,
    /// The server wants a series. With the free room on the disk, in bytes.
    Start(Box<Start>, u64),
    /// The server says something else.
    Heard(FromServer),
    /// A sensor part says something. Each part that is started has a number of its own.
    Sensor(u64, Sensor),
    /// The store says something.
    Store(Store),
    /// Somebody pressed a button in the helper's window.
    Person(Person),
    /// 30 minutes since [`Action::RestartClock`].
    Unused,
    /// Windows signs out or shuts down. There is no time to ask anybody.
    WindowsEnds,
}

/// What a sensor part says, and what the helper finds out about it ([`pipe::Talk`]).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Sensor {
    /// The source is open.
    Opened(pipe::Opened),
    /// It isn't. Also if the part was ended because it hung while nothing was enabled.
    NotOpened(Failure, Option<i32>),
    /// Where the take is.
    State(u64, pipe::State),
    /// An image is here. The source hasn't been told "got it".
    Image(u64, Arrived),
    /// The take is over. Comes once for each, also for a part that died: then the helper made it itself.
    Ended(u64, Ended),
    /// It doesn't answer while a take runs: no beat, or no end after a stop, or an image that isn't coming.
    Silent,
    /// The part's program has ended. The last word of a part.
    Gone,
}

/// An image as it came.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Arrived {
    /// A new random key.
    pub image: ImageKey,
    /// What it came for.
    pub kind: ImageKind,
    /// Its samples.
    pub samples: Samples,
    /// Its files.
    pub files: Vec<File>,
}

/// What the store says.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Store {
    /// The image is on the disk, pushed through.
    Stored(ImageKey),
    /// It couldn't be written.
    NotStored(ImageKey),
    /// Its file is gone.
    Deleted(ImageKey),
    /// The note is on the disk.
    NoteStored(NoteKey),
    /// It couldn't be written.
    NoteNotStored(NoteKey),
    /// Its file is gone.
    NoteDeleted(NoteKey),
}

/// The buttons of the helper's window. They work without the server.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Person {
    /// End the series.
    End,
    /// After a failure.
    Again(Again),
    /// The image that can't be written is given up.
    GiveUp,
}

/// What is to be done. The actions of one answer in their order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Action {
    /// Start this sensor part and open the source in it.
    Open(u64, Device),
    /// Enable the source for one image: part, number of the take, and how.
    Take(u64, u64, pipe::Take),
    /// Disable the source in the right order. [`Sensor::Ended`] follows.
    Stop(u64, u64, StopWhy),
    /// Close the source and end the part. Only when no take runs. [`Sensor::Gone`] follows.
    Close(u64),
    /// End the part at once. What it may hold is lost, so only a person decides that. [`Sensor::Gone`] follows.
    Kill(u64),
    /// The image is safe, the source may forget it.
    GotIt(ImageKey),
    /// The image isn't on the disk: the sensor part keeps it, and keeps the transfer open.
    NotYet(ImageKey),
    /// A person gave the image up. The source may forget it.
    LetGo(ImageKey),
    /// Write the image to the disk.
    Store(Box<Image>),
    /// Delete its file.
    Delete(ImageKey),
    /// Write the note to the disk, in the place of the one with the same key if there is one.
    StoreNote(Note),
    /// Delete its file.
    DeleteNote(NoteKey),
    /// Give the image over, from the disk or from memory.
    Upload(ImageKey, [u8; 32]),
    /// Tell the server.
    Say(FromHelper),
    /// The 30 minutes begin anew.
    RestartClock,
}

/// What comes with every event, as the machine has no clock and no random numbers.
#[derive(Debug, Clone, Copy)]
pub struct Now {
    /// The server's time as far as it is known, in milliseconds since 1970 (UTC).
    pub at: i64,
    /// It was compared with the server's.
    pub is_sure: bool,
    /// New random keys: one event makes at most one note about what happened, and one about what it begins.
    pub notes: [NoteKey; 2],
}

/// Where the only safe copy is.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum At {
    /// Writing it failed.
    Memory,
    Writing,
    Disk,
}

#[derive(Debug)]
struct Held<T> {
    what: T,
    at: At,
    /// Filed, discarded, noted or no longer true: only its file is still to be deleted.
    is_done: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Stage {
    /// Its record isn't on the disk yet. The source knows nothing of it.
    Marking,
    /// The source was told to take one and hasn't said that it is ready.
    Armed,
    Ready {
        says_so: bool,
    },
    /// An image is under way.
    Receiving,
}

/// One time that the sensor is made ready.
#[derive(Debug)]
struct Take {
    no: u64,
    slot: Option<Slot>,
    bits: u8,
    /// For the last images once more, not for an exposure.
    is_again: bool,
    stage: Stage,
    /// The note that is on the disk while there may be an exposure without an image.
    mark: Option<NoteKey>,
    /// [`Sensor::Ended`] hasn't come.
    is_open: bool,
    /// The source took "disabling is safe" for it.
    is_safe: bool,
    is_stopped: bool,
    /// Its image came, also one with rows missing.
    is_used: bool,
    /// What still comes is looked at by a person.
    is_left: bool,
    /// It is for an extra, and somebody wants a slot first. An exposure from just before is still an extra, as the sensor was ready for one.
    is_swapped: bool,
    /// Rows of its image are missing.
    is_incomplete: bool,
    /// Its slot is taken again before the next one.
    is_due: bool,
    /// An exposure was reported, or an image announced, that hasn't come yet. Also after the first one.
    is_coming: bool,
}

/// Something went wrong, and nothing goes on before a person has looked.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Trouble {
    why: Failure,
    code: Option<i32>,
    may_be_exposed: bool,
    may_hold: bool,
}

#[derive(Debug)]
struct Part {
    no: u64,
    is_open: bool,
    is_closing: bool,
}

#[derive(Debug)]
struct Run {
    start: Start,
    next: VecDeque<Slot>,
    heard: Latest,
    take: Option<Take>,
    trouble: Option<Trouble>,
    /// Somebody wants the end, which is never taken back. True: a person was told to wait for an exposure that was just taken.
    ending: Option<bool>,
    /// The next take is for the last images once more.
    wants_again: bool,
    /// The driver isn't the one of the test image.
    is_test_due: bool,
    /// Images with more than 8 bits can't be read from this source.
    is_unreadable: bool,
}

/// The states of this computer's helper.
#[derive(Debug, Default)]
pub struct Machine {
    run: Option<Run>,
    /// The sensor part that runs.
    part: Option<Part>,
    /// Counts the parts.
    parts: u64,
    /// For whom each of the last parts was started. An image that comes late belongs to that patient, whoever sits there by then.
    started: VecDeque<(u64, Start)>,
    /// Counts the takes, over all series.
    takes: u64,
    images: BTreeMap<ImageKey, Held<Image>>,
    notes: BTreeMap<NoteKey, Held<Note>>,
    is_connected: bool,
    /// Counts the states that were told.
    no: u64,
    told: Option<State>,
    ended: VecDeque<SeriesKey>,
    todo: Vec<Action>,
}

impl Machine {
    /// With what the store holds from before. A record of a take that hasn't ended says that the helper was ended, or the power was off, while there
    /// may have been an exposure: that becomes a note. Also if an image of it is there: a second one may have been on its way.
    pub fn new(images: Vec<Image>, notes: Vec<Note>) -> Self {
        let mut machine = Self::default();
        for mut note in notes {
            let mut at = At::Disk;
            if note.what == What::Enabled {
                note.what = What::HelperEnded;
                // Written anew at the next chance. Until then the record is still on the disk.
                at = At::Memory;
            }
            machine.notes.insert(note.note, Held { what: note, at, is_done: false });
        }
        machine.images = images.into_iter().map(|i| (i.image, Held { what: i, at: At::Disk, is_done: false })).collect();
        machine.told = Some(machine.state());
        machine
    }

    /// What is to be done now that this has happened.
    pub fn on(&mut self, event: Event, now: &Now) -> Vec<Action> {
        match event {
            Event::Connected => self.connected(),
            Event::Disconnected => self.is_connected = false,
            Event::Start(start, free) => self.start(*start, free, now),
            Event::Heard(message) => self.heard(message, now),
            Event::Sensor(part, says) => self.sensor(part, says, now),
            Event::Store(says) => self.store(says),
            Event::Person(Person::End) => self.end(StopWhy::Person, now),
            Event::Person(Person::Again(how)) => self.again(how),
            Event::Person(Person::GiveUp) => self.give_up(now),
            // Not while an image is on its way.
            Event::Unused => {
                if !matches!(self.is(), Is::Receiving | Is::Storing) {
                    self.end(StopWhy::Series, now);
                }
            }
            Event::WindowsEnds => self.end(StopWhy::Windows, now),
        }
        self.advance(now);
        self.tell_state();
        std::mem::take(&mut self.todo)
    }

    /// Where the series is, for the server and for the helper's window.
    pub fn state(&self) -> State {
        let run = self.run.as_ref();
        let take = run.and_then(|r| r.take.as_ref());
        State {
            series: run.map(|r| r.start.series),
            no: self.no,
            take: self.takes,
            slot: take.and_then(|t| t.slot),
            next: run.iter().flat_map(|r| r.next.iter().copied()).collect(),
            is: self.is(),
            is_test_due: run.is_some_and(|r| r.is_test_due),
            extras: run.is_some_and(Run::has_extras),
        }
    }

    fn is(&self) -> Is {
        let Some(run) = &self.run else { return Is::Idle };
        let has = |at: At| self.images.values().any(|h| h.at == at);
        if has(At::Memory) {
            return Is::Failed { why: Failure::NotStored, code: None, may_be_exposed: true, may_hold: false, can_ask_again: false };
        }
        if let Some(Trouble { why, code, may_be_exposed, may_hold }) = run.trouble.filter(|_| !has(At::Writing)) {
            // The source's latest session is still the one of the take. Nothing that it gave before can be had once more.
            let is_over = run.take.as_ref().is_some_and(|t| !t.is_open);
            let can_ask_again = why != Failure::NothingToGive && is_over && run.start.device.settings.again_capability.is_some();
            return Is::Failed { why, code, may_be_exposed, may_hold, can_ask_again };
        }
        if has(At::Writing) {
            return Is::Storing;
        }
        match &run.take {
            Some(take) if take.is_open => match take.stage {
                _ if take.is_stopped => Is::Stopping,
                // The image is on the disk. The source is being disabled.
                _ if take.is_used => Is::Storing,
                Stage::Receiving => Is::Receiving,
                Stage::Ready { says_so } => run.ending.map_or(Is::Ready { says_so }, |asked| Is::EndWaits { asked }),
                Stage::Marking | Stage::Armed if run.ending.is_some() => Is::Stopping,
                Stage::Marking | Stage::Armed => Is::Opening,
            },
            _ if run.ending.is_some() => Is::Stopping,
            // Also if the sensor part is gone: nothing is opened for it.
            _ if !run.has_next() => Is::AllTaken,
            _ => Is::Opening,
        }
    }

    /// For whom the series is, for the helper's window only.
    pub fn shown(&self) -> Option<&Shown> {
        self.run.as_ref().map(|r| &r.start.shown)
    }

    /// How many images are held here that nobody has filed.
    pub fn waiting(&self) -> usize {
        self.images.values().filter(|h| !h.is_done).count()
    }

    /// No series runs, and nothing is only in memory: the program may end or be updated.
    pub fn may_end(&self) -> bool {
        self.run.is_none() && self.part.is_none() && self.images.values().all(|h| h.at == At::Disk) && self.notes.values().all(|h| h.at == At::Disk)
    }

    fn say(&mut self, message: FromHelper) {
        if self.is_connected {
            self.todo.push(Action::Say(message));
        }
    }

    /// Tells the state if it is another than the last that was told. While the connection is away it only counts on.
    fn tell_state(&mut self) {
        let state = self.state();
        if self.told.as_ref() != Some(&state) {
            self.no += 1;
            let state = State { no: self.no, ..state };
            self.told = Some(state.clone());
            self.say(FromHelper::State(state));
        }
    }

    fn connected(&mut self) {
        self.is_connected = true;
        let mut images: Vec<Image> = self.images.values().filter(|h| !h.is_done).map(|h| h.what.clone()).collect();
        let is_told = |h: &&Held<Note>| !h.is_done && h.what.what != What::Enabled;
        let mut notes: Vec<Note> = self.notes.values().filter(is_told).map(|h| h.what.clone()).collect();
        loop {
            let some = images.split_off(images.len().saturating_sub(WAITING_AT_ONCE));
            let few = notes.split_off(notes.len().saturating_sub(WAITING_AT_ONCE - some.len()));
            let more = !images.is_empty() || !notes.is_empty();
            self.say(FromHelper::Waiting { images: some, notes: few, more });
            if !more {
                break;
            }
        }
        self.told = None;
        // What should have been deleted and wasn't.
        self.todo.extend(self.images.iter().filter(|(_, h)| h.is_done && h.at == At::Disk).map(|(key, _)| Action::Delete(*key)));
        self.todo.extend(self.notes.iter().filter(|(_, h)| h.is_done && h.at == At::Disk).map(|(key, _)| Action::DeleteNote(*key)));
        if self.run.is_none() {
            self.write_again();
        }
    }

    fn start(&mut self, start: Start, free: u64, now: &Now) {
        let series = start.series;
        // The same message twice, or one of a series that is over.
        if self.run.as_ref().is_some_and(|r| r.start.series == series) || self.ended.contains(&series) {
            return;
        }
        let why = if self.run.is_some() || self.part.is_some() {
            Some(Refused::Busy)
        } else if now.at > start.valid_until {
            Some(Refused::TooLate)
        } else if free < MIN_FREE || self.images.values().any(|h| h.at == At::Memory) {
            Some(Refused::DiskFull)
        } else {
            None
        };
        if let Some(why) = why {
            return self.say(FromHelper::Refused { series, why });
        }
        let mut heard = Latest::default();
        heard.is_new(start.no);
        let next = start.mount.iter().flat_map(|m| m.next.iter().copied()).collect();
        let (take, trouble, ending, wants_again, is_test_due, is_unreadable) = (None, None, None, false, false, false);
        self.run = Some(Run { start, next, heard, take, trouble, ending, wants_again, is_test_due, is_unreadable });
        self.todo.push(Action::RestartClock);
    }

    fn heard(&mut self, message: FromServer, now: &Now) {
        // Whether the message is a new one of the series that runs.
        let mut is_new = |series: SeriesKey, no: u64| self.run.as_mut().is_some_and(|r| r.start.series == series && r.heard.is_new(no));
        match message {
            FromServer::Target { series, no, take, next, at_once } => {
                if is_new(series, no) {
                    self.target(take, next, at_once);
                }
            }
            FromServer::Again { series, no, how } => {
                if is_new(series, no) {
                    self.again(how);
                }
            }
            FromServer::Stop { series, no, why } => {
                if is_new(series, no) {
                    self.end(if why == Stop::End { StopWhy::Person } else { StopWhy::Series }, now);
                }
            }
            FromServer::Send { image, ticket } => match self.images.get(&image) {
                Some(held) if !held.is_done => self.todo.push(Action::Upload(image, ticket)),
                _ => self.say(FromHelper::Gone { image }),
            },
            FromServer::Filed { image, .. } | FromServer::Discarded { image } => self.done(image),
            FromServer::Noted { note } => {
                // Never the record of a take: the server doesn't know it.
                if self.notes.get(&note).is_some_and(|h| h.what.what != What::Enabled) {
                    self.note_done(note);
                }
            }
            // The image stays; what is to be done about it is the server's matter. The others are the connection's.
            // A start comes as an event of its own, and the connection keeps its own words to itself.
            FromServer::NotFiled { .. } | FromServer::Start(_) | FromServer::Alive => {}
            FromServer::Hello { .. } | FromServer::Welcome { .. } | FromServer::NotKnown | FromServer::Code { .. } | FromServer::Paired { .. } => {}
        }
    }

    /// Filed or discarded: the copy may go.
    fn done(&mut self, image: ImageKey) {
        let Some(held) = self.images.get_mut(&image) else { return };
        held.is_done = true;
        match held.at {
            // It was given over from memory.
            At::Memory => {
                self.images.remove(&image);
                self.todo.push(Action::GotIt(image));
                self.unmark();
            }
            // Deleted when the disk has answered.
            At::Writing => {}
            At::Disk => self.todo.push(Action::Delete(image)),
        }
    }

    fn note_done(&mut self, note: NoteKey) {
        if let Some(held) = self.notes.get_mut(&note) {
            held.is_done = true;
            match held.at {
                At::Writing => {}
                // An older text of it may be on the disk though the last one couldn't be written.
                At::Memory | At::Disk => {
                    held.at = At::Disk;
                    self.todo.push(Action::DeleteNote(note));
                }
            }
        }
    }

    /// The record of a take goes when the take is over and every image of it is safe, not with the first image: a second one may be on its way.
    fn unmark(&mut self) {
        let Some(take) = self.run.as_mut().and_then(|r| r.take.as_mut()).filter(|t| !t.is_open) else { return };
        if self.images.values().any(|h| h.at != At::Disk) {
            return;
        }
        if let Some(mark) = take.mark.take() {
            self.note_done(mark);
        }
    }

    fn target(&mut self, take: u64, next: Vec<Slot>, at_once: bool) {
        // Made for another moment: the slot that it means to come next may have been taken since. The state is told once more, and the server decides
        // again.
        if take != self.takes {
            self.told = None;
            return;
        }
        self.todo.push(Action::RestartClock);
        let Some(run) = self.run.as_mut().filter(|r| r.ending.is_none()) else { return };
        run.next = next.into();
        let Some(take) = &mut run.take else { return };
        if !take.is_open {
            // The list is the whole of what comes next, so the slot that failed is taken again only if it is on it.
            take.is_due = false;
        } else if at_once && !take.is_stopped && !take.is_used && take.stage != Stage::Receiving {
            // Skip is a person's word, so the source is disabled for it, in the right order.
            take.is_swapped = take.slot.is_none() && run.start.mount.is_some();
            take.is_left = !take.is_swapped;
            take.is_due = false;
            self.stop_take(StopWhy::Person);
        }
    }

    /// Disables the source for the running take, or takes the take back if the source doesn't know of it yet.
    fn stop_take(&mut self, why: StopWhy) {
        let (Some(run), Some(part)) = (&mut self.run, &self.part) else { return };
        let Some(take) = run.take.as_mut().filter(|t| t.is_open && !t.is_stopped) else { return };
        if take.stage == Stage::Marking {
            take.is_open = false;
            let mark = take.mark.take();
            return mark.into_iter().for_each(|m| self.note_done(m));
        }
        take.is_stopped = true;
        self.todo.push(Action::Stop(part.no, take.no, why));
    }

    fn sensor(&mut self, part: u64, says: Sensor, now: &Now) {
        if let Sensor::Image(take, arrived) = says {
            return self.image(part, take, arrived, now);
        }
        // Whatever else a part says that is gone already is of no interest.
        let Some(is) = self.part.as_mut().filter(|p| p.no == part) else { return };
        match says {
            Sensor::Opened(opened) => {
                is.is_open = true;
                if let Some(run) = &mut self.run {
                    let tested = run.start.device.tested.as_ref();
                    run.is_test_due =
                        tested.is_some_and(|t| t.version != opened.source.version || t.version_text.trim() != opened.version_text.trim());
                }
            }
            Sensor::NotOpened(why, code) => {
                // A part opens one source in its life.
                if !std::mem::replace(&mut is.is_closing, true) {
                    self.todo.push(Action::Close(part));
                }
                if let Some(run) = self.run.as_mut().filter(|r| r.ending.is_none()) {
                    run.trouble = Some(Trouble { why, code, may_be_exposed: false, may_hold: false });
                }
            }
            Sensor::State(no, state) => self.taking(no, state),
            Sensor::Ended(no, ended) => self.take_ended(no, &ended, now),
            Sensor::Silent => {
                if let Some(run) = &mut self.run
                    && run.take.as_ref().is_some_and(|t| t.is_open)
                {
                    run.trouble = Some(Trouble { why: Failure::Silent, code: None, may_be_exposed: true, may_hold: true });
                }
            }
            Sensor::Gone => {
                let was_opening = !is.is_open && !is.is_closing;
                self.part = None;
                // Not tried again by itself, or a driver that crashes at once would do it for ever.
                if let Some(run) = self.run.as_mut().filter(|r| was_opening && r.ending.is_none()) {
                    run.trouble = Some(Trouble { why: Failure::Crashed, code: None, may_be_exposed: false, may_hold: false });
                }
                // Its end was told before. If not, nothing is known of it.
                if let Some(take) = self.run.as_ref().and_then(|r| r.take.as_ref()).filter(|t| t.is_open) {
                    let (no, images, said) = (take.no, u32::from(take.is_used), pipe::Said::default());
                    let ended = Ended { why: WhyEnded::SourceGone, said, images, may_hold: true, bits: None, lower: String::new() };
                    self.take_ended(no, &ended, now);
                }
            }
            Sensor::Image(..) => {}
        }
    }

    fn taking(&mut self, no: u64, state: pipe::State) {
        let Some(run) = &mut self.run else { return };
        let Some(take) = run.take.as_mut().filter(|t| t.no == no && t.is_open && t.stage != Stage::Marking) else { return };
        // While a take runs there are two: it didn't answer, and now it does; or its sensor was away.
        if run.trouble.is_some_and(|t| t.why == Failure::Silent || state != pipe::State::Enabling) {
            run.trouble = None;
        }
        take.is_coming |= matches!(state, pipe::State::Exposed | pipe::State::Receiving);
        match (state, take.stage) {
            (pipe::State::SensorAway, stage) => {
                let was_under_way = stage == Stage::Receiving;
                if !was_under_way {
                    take.stage = Stage::Ready { says_so: false };
                }
                // Once its image is here, nothing more is expected of the sensor.
                if !take.is_used && (run.ending.is_none() || was_under_way) {
                    run.trouble = Some(Trouble { why: Failure::NoSensor, code: None, may_be_exposed: was_under_way, may_hold: was_under_way });
                }
            }
            (pipe::State::Ready { safe }, Stage::Armed) => {
                take.is_safe = safe;
                take.stage = Stage::Ready { says_so: false };
            }
            (pipe::State::SensorReady, Stage::Armed | Stage::Ready { .. }) => take.stage = Stage::Ready { says_so: true },
            (pipe::State::Exposed | pipe::State::Receiving, _) => take.stage = Stage::Receiving,
            _ => {}
        }
    }

    fn image(&mut self, part: u64, no: u64, arrived: Arrived, now: &Now) {
        // The same image twice from the helper's own pipe.
        if self.images.contains_key(&arrived.image) {
            return;
        }
        let start = self.started.iter().find(|(p, _)| *p == part).map(|(_, start)| start);
        let is_of_this_part = self.part.as_ref().is_some_and(|p| p.no == part);
        let mut take = self.run.as_mut().filter(|_| is_of_this_part).and_then(|r| r.take.as_mut()).filter(|t| t.no == no);
        let is_incomplete = arrived.samples.height != Some(arrived.samples.rows);
        let is_its_own = take.as_ref().is_some_and(|t| {
            let is_wanted = arrived.kind == ImageKind::Asked || arrived.kind == ImageKind::Late && t.is_swapped;
            is_wanted && t.is_open && !t.is_again && !t.is_used && !t.is_left
        });
        let image = Image {
            image: arrived.image,
            series: start.map(|s| s.series),
            take: no,
            came: arrived.kind,
            patient: start.and_then(|s| s.patient),
            mount: start.and_then(|s| s.mount.as_ref()).map(|m| m.mount),
            // Kept also when a person has to look: it says what the image may be.
            slot: take.as_ref().and_then(|t| t.slot),
            is_unassigned: !is_its_own,
            user: start.map(|s| s.user),
            provider: start.and_then(|s| s.provider),
            device: start.map(|s| s.device.device),
            taken_at: now.at,
            is_time_sure: now.is_sure,
            samples: arrived.samples,
            files: arrived.files,
        };
        if let Some(take) = &mut take {
            take.is_coming = false;
        }
        if let Some(take) = take.as_mut().filter(|_| is_its_own) {
            // With rows missing too: it is filed in its slot and named so, and the next slot is the next one's.
            take.is_used = true;
            take.is_incomplete = is_incomplete;
        }
        self.todo.push(Action::Store(Box::new(image.clone())));
        self.todo.push(Action::RestartClock);
        self.images.insert(image.image, Held { what: image, at: At::Writing, is_done: false });
    }

    /// The source is disabled. What it came to decides whether the next slot may begin.
    fn take_ended(&mut self, no: u64, ended: &Ended, now: &Now) {
        let Some(run) = &mut self.run else { return };
        let Some(take) = run.take.as_mut().filter(|t| t.no == no && t.is_open && t.stage != Stage::Marking) else { return };
        take.is_open = false;
        // That the last images came once more says nothing about the slot: whether it still needs one was known before.
        // An extra is due to nobody: what was ordered since comes first.
        take.is_due = if take.is_again { take.is_due } else { !take.is_used && !take.is_left && take.slot.is_some() };
        run.trouble = None;
        run.is_unreadable |= ended.why == WhyEnded::LayoutUnusable;
        let was_under_way = take.stage == Stage::Receiving;
        let code = ended.said.code.map(i32::from);
        let (why, what) = match ended.why {
            WhyEnded::ClosedByPerson => (Failure::Closed, What::NoImage),
            WhyEnded::NotConnected => (Failure::NoSensor, What::NoImage),
            WhyEnded::EnableRefused => (Failure::NotOpened, What::NoImage),
            WhyEnded::NothingToGiveAgain => (Failure::NothingToGive, What::NoImage),
            WhyEnded::Stopped => (Failure::NoImage, What::Stopped),
            WhyEnded::TransferFailed => (Failure::Broken, What::Broken),
            WhyEnded::LayoutUnusable => (Failure::Unreadable, What::Broken),
            WhyEnded::SourceGone => (Failure::Crashed, What::PartEnded),
            WhyEnded::Delivered | WhyEnded::ClosedWithReason | WhyEnded::Error => (Failure::NoImage, What::NoImage),
        };
        // Ends of which the source itself says that there was no image.
        let is_quiet = matches!(ended.why, WhyEnded::ClosedByPerson | WhyEnded::NotConnected | WhyEnded::EnableRefused | WhyEnded::Stopped);
        let may_be_exposed = !is_quiet || was_under_way || ended.may_hold;
        let trouble = if take.is_again {
            let why = if ended.images > 0 { Failure::HandedOver } else { why };
            Some(Trouble { why, code, may_be_exposed: true, may_hold: ended.may_hold })
        } else if take.is_used {
            // The source may still have the whole one.
            let why = if take.is_incomplete { Failure::Incomplete } else { why };
            ended.may_hold.then_some(Trouble { why, code, may_be_exposed: true, may_hold: true })
        } else if ended.why == WhyEnded::Stopped && !may_be_exposed {
            None
        } else {
            Some(Trouble { why, code, may_be_exposed, may_hold: ended.may_hold })
        };
        // At the end nobody is held up, except by an image that may still be there.
        run.trouble = trouble.filter(|t| run.ending.is_none() || t.may_hold);
        let mark = take.mark;
        // The record stays until every image is on the disk. Without one it becomes the note of what happened, or goes. It becomes that also if one
        // more was announced, may still be held, or went wrong: of two exposures the first may be safe, and the second nowhere.
        let is_bad = matches!(ended.why, WhyEnded::TransferFailed | WhyEnded::LayoutUnusable | WhyEnded::SourceGone | WhyEnded::Error);
        let is_one_missing = ended.may_hold || take.is_coming || is_bad;
        if !take.is_used || is_one_missing {
            take.mark = None;
            match mark {
                Some(mark) if may_be_exposed || is_one_missing => self.note_becomes(mark, what, code, now),
                Some(mark) => self.note_done(mark),
                None => {}
            }
        }
        self.unmark();
        // The source is gone, but not its part: a new part opens it anew.
        if matches!(ended.why, WhyEnded::SourceGone | WhyEnded::Error) {
            self.close();
        }
    }

    fn close(&mut self) {
        if let Some(part) = self.part.as_mut().filter(|p| !p.is_closing) {
            part.is_closing = true;
            self.todo.push(Action::Close(part.no));
        }
    }

    fn store(&mut self, says: Store) {
        match says {
            Store::Stored(image) => {
                let Some(held) = self.images.get_mut(&image) else { return };
                held.at = At::Disk;
                self.todo.push(Action::GotIt(image));
                if held.is_done {
                    self.todo.push(Action::Delete(image));
                } else {
                    let what = held.what.clone();
                    self.say(FromHelper::Image(Box::new(what)));
                }
                self.unmark();
            }
            Store::NotStored(image) => {
                let Some(held) = self.images.get_mut(&image) else { return };
                if held.is_done {
                    self.images.remove(&image);
                    self.todo.push(Action::GotIt(image));
                    self.unmark();
                } else {
                    held.at = At::Memory;
                    self.todo.push(Action::NotYet(image));
                    // The server may still get it, from memory.
                    let what = held.what.clone();
                    self.say(FromHelper::Image(Box::new(what)));
                }
            }
            Store::Deleted(image) => {
                // Only what was to be deleted: an image that isn't filed is never forgotten.
                if self.images.get(&image).is_some_and(|h| h.is_done) {
                    self.images.remove(&image);
                }
            }
            Store::NoteStored(note) => self.note_written(note, At::Disk),
            Store::NoteNotStored(note) => self.note_written(note, At::Memory),
            Store::NoteDeleted(note) => {
                if self.notes.get(&note).is_some_and(|h| h.is_done) {
                    self.notes.remove(&note);
                }
            }
        }
    }

    /// The disk has answered about a note. If it is the record of a take, the sensor may be made ready now, or must not.
    fn note_written(&mut self, note: NoteKey, at: At) {
        let Some(held) = self.notes.get_mut(&note) else { return };
        held.at = at;
        if held.is_done {
            return self.note_done(note);
        }
        let Some(run) = &mut self.run else { return };
        let Some(take) = run.take.as_mut().filter(|t| t.is_open && t.stage == Stage::Marking && t.mark == Some(note)) else { return };
        if let (At::Disk, Some(part)) = (at, self.part.as_ref().filter(|p| p.is_open && !p.is_closing)) {
            take.stage = Stage::Armed;
            return self.todo.push(Action::Take(part.no, take.no, pipe::Take { bits: take.bits, again: false }));
        }
        // The disk is full, or the part went away meanwhile. There was no exposure.
        take.is_open = false;
        take.is_due = take.slot.is_some();
        take.mark = None;
        if at != At::Disk {
            run.trouble = Some(Trouble { why: Failure::DiskFull, code: None, may_be_exposed: false, may_hold: false });
        }
        self.note_done(note);
    }

    /// Begins whatever can begin. Called after every event.
    fn advance(&mut self, now: &Now) {
        let Some(run) = &mut self.run else { return };
        if let Some(take) = run.take.as_ref().filter(|t| t.is_open) {
            // The end was wished before it was known whether the source may be disabled, and now it may.
            if run.ending.is_some() && take.is_safe && matches!(take.stage, Stage::Ready { .. }) && !take.is_used {
                self.stop_take(StopWhy::Series);
            }
            return;
        }
        // No exposure, and no end, while an image isn't on the disk or somebody has to look.
        if self.images.values().any(|h| h.at != At::Disk) || run.trouble.is_some() {
            return;
        }
        if run.ending.is_some() {
            if self.part.is_some() {
                return self.close();
            }
            self.ended.push_back(run.start.series);
            if self.ended.len() > REMEMBERED {
                self.ended.pop_front();
            }
            self.run = None;
            return self.write_again();
        }
        if !run.has_next() {
            return;
        }
        let Some(part) = &self.part else { return self.open() };
        if !part.is_open || part.is_closing {
            return;
        }
        self.takes += 1;
        let last = run.take.take();
        let (is_again, is_due) = (std::mem::take(&mut run.wants_again), last.as_ref().is_some_and(|t| t.is_due));
        let slot = if is_again || is_due { last.and_then(|t| t.slot) } else { run.next.pop_front() };
        let most = match &run.start.device.tested {
            _ if run.is_test_due || run.is_unreadable => 8,
            Some(tested) => tested.bits,
            None if run.start.patient.is_some() => 8,
            // The test image itself.
            None => 16,
        };
        let bits = slot.map_or(run.start.bits, |s| s.bits).min(most);
        let (no, part) = (self.takes, part.no);
        let stage = if is_again { Stage::Armed } else { Stage::Marking };
        let mark = (!is_again).then_some(now.notes[1]);
        run.take = Some(Take {
            no,
            slot,
            bits,
            is_again,
            stage,
            mark,
            is_open: true,
            is_safe: false,
            is_stopped: false,
            is_used: false,
            is_left: false,
            is_swapped: false,
            is_incomplete: false,
            is_due,
            is_coming: false,
        });
        match mark {
            Some(mark) => self.note(mark, What::Enabled, None, now),
            // No exposure comes of it, so there is nothing to record.
            None => self.todo.push(Action::Take(part, no, pipe::Take { bits, again: true })),
        }
    }

    fn open(&mut self) {
        let Some(run) = &self.run else { return };
        self.parts += 1;
        let start = Start { shown: Shown::default(), mount: run.start.mount.clone().map(|m| Mount { next: vec![], ..m }), ..run.start.clone() };
        self.todo.push(Action::Open(self.parts, start.device.clone()));
        self.started.push_back((self.parts, start));
        if self.started.len() > REMEMBERED {
            self.started.pop_front();
        }
        self.part = Some(Part { no: self.parts, is_open: false, is_closing: false });
    }

    /// Somebody has looked and wants to go on.
    fn again(&mut self, how: Again) {
        let Is::Failed { why, can_ask_again, .. } = self.is() else { return };
        self.todo.push(Action::RestartClock);
        if why == Failure::NotStored {
            return self.write_again();
        }
        let Some(run) = &mut self.run else { return };
        match (how, why) {
            (Again::EndPart, Failure::Silent) => self.todo.extend(self.part.as_ref().map(|p| Action::Kill(p.no))),
            (Again::EndPart, _) => {}
            (Again::GoOn, _) => {
                run.trouble = None;
                // It didn't answer, or its sensor is away. If it answers after all, what it gives is taken and looked at.
                self.stop_take(StopWhy::Person);
            }
            (Again::SameImage, _) if can_ask_again => {
                run.trouble = None;
                run.wants_again = true;
            }
            (Again::SameImage, _) => {}
        }
    }

    /// The series is to end. Disabling the source may lose an exposure that it is still reading out, unless it has said that disabling is safe. So
    /// without that it is left enabled until a person has pressed End twice, or Windows ends.
    fn end(&mut self, why: StopWhy, now: &Now) {
        let Some(run) = &mut self.run else { return };
        let asked = run.ending.unwrap_or(false);
        run.ending = Some(asked || why == StopWhy::Person);
        run.wants_again = false;
        // A person who ends after a failure has read what it says. Windows doesn't wait. An image that isn't on the disk holds up the end in any
        // case.
        if why != StopWhy::Series {
            run.trouble = None;
        }
        self.write_again();
        let Some(run) = &mut self.run else { return };
        let Some(take) = run.take.as_mut().filter(|t| t.is_open && !t.is_stopped && !t.is_used) else { return };
        let is_waiting = matches!(take.stage, Stage::Marking | Stage::Armed | Stage::Ready { .. });
        // An image that is under way comes first; then the take ends by itself.
        if !is_waiting && why != StopWhy::Windows && !(asked && why == StopWhy::Person) {
            return;
        }
        // The series of a page that is gone: what still comes is looked at by a person. If a person ends it, an exposure from just before is the
        // slot's.
        take.is_left |= why == StopWhy::Series && is_waiting;
        let is_safe = take.is_safe || take.stage == Stage::Marking;
        if is_safe || why == StopWhy::Windows || (asked && why == StopWhy::Person) {
            take.is_left = true;
            let is_unsure = why == StopWhy::Windows && !is_safe;
            let mark = if is_unsure { take.mark.take() } else { None };
            self.stop_take(why);
            if let Some(mark) = mark {
                self.note_becomes(mark, What::Stopped, None, now);
            }
        }
    }

    /// Tries once more to write what is only in memory.
    fn write_again(&mut self) {
        for held in self.images.values_mut().filter(|h| h.at == At::Memory) {
            held.at = At::Writing;
            self.todo.push(Action::Store(Box::new(held.what.clone())));
        }
        for held in self.notes.values_mut().filter(|h| h.at == At::Memory) {
            held.at = At::Writing;
            self.todo.push(Action::StoreNote(held.what.clone()));
        }
    }

    /// The image can't be written, and somebody doesn't want to wait for it.
    fn give_up(&mut self, now: &Now) {
        let lost: Vec<ImageKey> = self.images.iter().filter(|(_, h)| h.at == At::Memory).map(|(key, _)| *key).collect();
        if lost.is_empty() || self.run.is_none() {
            return;
        }
        // Also if the take still runs: the note that its record becomes stays, and covers what may yet come.
        let mark = self.run.as_mut().and_then(|r| r.take.as_mut()).filter(|t| t.stage != Stage::Marking).and_then(|t| t.mark.take());
        for image in lost {
            self.images.remove(&image);
            self.todo.push(Action::LetGo(image));
        }
        // The disk may still take nothing. Then the take's record stays on it, and says enough if the power goes off now.
        match mark {
            Some(mark) => self.note_becomes(mark, What::GivenUp, None, now),
            None => self.note(now.notes[0], What::GivenUp, None, now),
        }
    }

    /// Something for the practice's audit trail, held like an image until it is there; or the record of a take.
    fn note(&mut self, note: NoteKey, what: What, code: Option<i32>, now: &Now) {
        let Some(run) = &self.run else { return };
        let take = run.take.as_ref();
        let note = Note {
            note,
            what,
            code,
            at: now.at,
            is_time_sure: now.is_sure,
            series: run.start.series,
            take: take.map_or(0, |t| t.no),
            patient: run.start.patient,
            mount: run.start.mount.as_ref().map(|m| m.mount),
            slot: take.and_then(|t| t.slot),
            user: run.start.user,
            device: run.start.device.device,
        };
        self.todo.push(Action::StoreNote(note.clone()));
        self.notes.insert(note.note, Held { what: note.clone(), at: At::Writing, is_done: false });
        if what != What::Enabled {
            self.say(FromHelper::Note(note));
        }
    }

    /// The record of a take becomes the note of what came of it, under the same key: so there is never a moment without either.
    fn note_becomes(&mut self, mark: NoteKey, what: What, code: Option<i32>, now: &Now) {
        let Some(held) = self.notes.get_mut(&mark) else { return };
        held.what = Note { what, code, at: now.at, is_time_sure: now.is_sure, ..held.what.clone() };
        held.at = At::Writing;
        let note = held.what.clone();
        self.todo.push(Action::StoreNote(note.clone()));
        self.say(FromHelper::Note(note));
    }
}

impl Run {
    /// After the last slot it goes on beside the mount.
    fn has_extras(&self) -> bool {
        self.start.mount.as_ref().is_some_and(|mount| mount.extras)
    }

    /// There is something to make the sensor ready for.
    fn has_next(&self) -> bool {
        self.start.mount.is_none()
            || self.has_extras()
            || !self.next.is_empty()
            || self.wants_again
            || self.take.as_ref().is_some_and(|t| !t.is_open && t.is_due)
    }
}

#[cfg(test)]
mod tests;
