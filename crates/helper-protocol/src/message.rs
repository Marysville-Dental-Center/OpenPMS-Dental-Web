// SPDX-License-Identifier: AGPL-3.0-or-later
//! The messages themselves.

use crate::{
    ImageKey, NoteKey, SeriesKey,
    pipe::{self, Black, ByteOrder, ImageKind},
};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::fmt;

/// The longest message that is read, in bytes.
pub const MAX_MESSAGE: usize = 256 * 1024;
/// The most slots one message names. The largest mounts have 20 or so.
pub const MAX_SLOTS: usize = 200;
/// The most images and notes in one `waiting`.
pub const WAITING_AT_ONCE: usize = 100;
/// The letters and digits of a pairing's code: none that looks like another.
pub const CODE_SIGNS: &str = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/// How many of them a code has.
pub const CODE_LENGTH: usize = 8;
/// The longest text in a message, in characters.
const MAX_TEXT: usize = 255;

/// From the web server to the helper.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum FromServer {
    /// The first message of a connection.
    Hello {
        /// The versions the server speaks.
        versions: Vec<u16>,
        /// Made for this connection ([`crate::proof`]).
        #[serde(with = "hex")]
        random: [u8; 32],
    },
    /// The helper is known.
    Welcome {
        /// The version that is spoken from here on. Without one only images are given over.
        version: Option<u16>,
        /// The server's time, in milliseconds since 1970 (UTC).
        now: i64,
    },
    /// No helper of that number is paired here, or not any more. It keeps its images; somebody has to pair it again.
    NotKnown,
    /// The answer to `pair`, and again when the time of the code before is over. The helper's window shows it, and somebody types it into the browser
    /// beside it.
    Code {
        /// The code ([`CODE_LENGTH`] of [`CODE_SIGNS`]).
        code: String,
        /// For how long it is good.
        seconds: u32,
    },
    /// The code was typed in. The helper keeps its number and connects anew, now with `hello`.
    Paired {
        /// Its number.
        helper: u64,
    },
    /// Every 10 seconds.
    Alive,
    /// Begin a series.
    Start(Box<Start>),
    /// What comes next. The whole list, in the place of the one there was.
    Target {
        /// Of which series.
        series: SeriesKey,
        /// [`crate::Latest`].
        no: u64,
        /// The take ([`State::take`]) the server knew of. If the helper is further, this list was made for another moment and is passed over; the
        /// helper's state then shows the list that holds. Otherwise a slot that was just taken could be taken again.
        take: u64,
        /// The slots, in order, after the one the sensor is ready for.
        next: Vec<Slot>,
        /// Leave the slot the sensor is ready for (Skip). Else it is taken first.
        at_once: bool,
    },
    /// After a failure, somebody has looked and wants to go on.
    Again {
        /// Of which series.
        series: SeriesKey,
        /// [`crate::Latest`].
        no: u64,
        /// What they want.
        how: Again,
    },
    /// End the series, in the right order.
    Stop {
        /// Of which series.
        series: SeriesKey,
        /// [`crate::Latest`].
        no: u64,
        /// Why.
        why: Stop,
    },
    /// Give this image over now.
    Send {
        /// Which.
        image: ImageKey,
        /// Goes with the upload, which is a request of its own and proves with it that it is this helper's. Good for this image and this once.
        #[serde(with = "hex")]
        ticket: [u8; 32],
    },
    /// The API has it. Only now may the helper delete its copy.
    Filed {
        /// Which.
        image: ImageKey,
        /// The API's number of the document. It is what proves it, so there is no `filed` without one.
        document: u64,
    },
    /// It wasn't filed. The helper keeps it.
    NotFiled {
        /// Which.
        image: ImageKey,
        /// Why.
        why: NotFiled,
    },
    /// A person with the right to delete images has discarded it, and that is in the audit trail.
    Discarded {
        /// Which.
        image: ImageKey,
    },
    /// The note is in the audit trail.
    Noted {
        /// Which.
        note: NoteKey,
    },
}

/// From the helper to the web server.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum FromHelper {
    /// The answer to the server's `hello`.
    Hello {
        /// The versions the helper speaks.
        versions: Vec<u16>,
        /// The helper's own version, as shown to people.
        program: String,
        /// Its number, from the pairing.
        helper: u64,
        /// [`crate::proof`], signed with the helper's key: ECDSA with P-256 and SHA-256, the two numbers of 32 bytes one after the other.
        #[serde(with = "hex_text")]
        signature: Vec<u8>,
    },
    /// The other answer to the server's `hello`: this helper isn't paired yet, and a person at the computer wants it.
    Pair {
        /// The versions the helper speaks.
        versions: Vec<u16>,
        /// The helper's own version, as shown to people.
        program: String,
        /// The computer's name, as Windows has it.
        computer: String,
        /// The public key it has made: a point of the curve P-256, 65 bytes (SEC 1, uncompressed).
        #[serde(with = "hex_text")]
        key: Vec<u8>,
        /// [`crate::proof_of_key`], signed with that key in the same way.
        #[serde(with = "hex_text")]
        signature: Vec<u8>,
    },
    /// Every 10 seconds.
    Alive,
    /// Where the series is. Sent at each change and at each connection.
    State(State),
    /// The series isn't begun.
    Refused {
        /// Which.
        series: SeriesKey,
        /// Why.
        why: Refused,
    },
    /// An image has arrived and is held here.
    Image(Box<Image>),
    /// Something that may stand for an exposure without an image has happened.
    Note(Note),
    /// At each connection, and for more than [`WAITING_AT_ONCE`] of them several times: everything that is held here.
    Waiting {
        /// The images.
        images: Vec<Image>,
        /// The notes.
        notes: Vec<Note>,
        /// Another `waiting` follows.
        more: bool,
    },
    /// The image the server asked for isn't here.
    Gone {
        /// Which.
        image: ImageKey,
    },
}

/// A series, with all that the helper must know when the connection goes away.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Start {
    /// Its key.
    pub series: SeriesKey,
    /// [`crate::Latest`].
    pub no: u64,
    /// Too late after this, in the server's milliseconds since 1970 (UTC). A start that was held up somewhere must not open a sensor later.
    pub valid_until: i64,
    /// The sensor.
    pub device: Device,
    /// The patient, or none for a test image.
    pub patient: Option<u64>,
    /// The mount, or none for single images.
    pub mount: Option<Mount>,
    /// The most bits of an image without a slot: 8 for a single image or an extra, 16 for a test image.
    pub bits: u8,
    /// The user who takes the images.
    pub user: u64,
    /// The provider they are filed under.
    pub provider: Option<u64>,
    /// What the helper's window shows.
    pub shown: Shown,
}

/// A mount and the slots that are to be taken.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Mount {
    /// The API's `MountNum`.
    pub mount: u64,
    /// How many slots it has, for "3 of 18".
    pub of: u16,
    /// The slots to take, in order.
    pub next: Vec<Slot>,
    /// After the last of them the sensor stays ready, and each further image is an extra: without a slot, beside the mount. A helper from before
    /// passes it over, and its [`State::extras`] says so.
    #[serde(default)]
    pub extras: bool,
}

/// A place in a mount.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Slot {
    /// The API's `MountItemNum`.
    pub item: u64,
    /// Its number as people see it.
    pub number: u16,
    /// The most bits that its image may have: 16, or 8 if a file with more can't be made for this slot, as it has no teeth or no side.
    pub bits: u8,
}

/// A sensor of the practice's list, as set up on this computer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Device {
    /// The API's `ImagingDeviceNum`.
    pub device: u64,
    /// Its driver exists for 32 bit only.
    pub is_32_bit: bool,
    /// The source's name and what is set for it.
    pub settings: pipe::Device,
    /// The test image that has passed. Without one a patient's images have 8 bits; the series that takes one has none either.
    pub tested: Option<Tested>,
}

/// What a test image has shown. It holds only for the same driver.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Tested {
    /// The source's version then.
    pub version: String,
    /// The text to it.
    pub version_text: String,
    /// The depth it passed at.
    pub bits: u8,
}

/// What the helper's window shows, and nothing else of the patient. It is never stored and never logged; `{:?}` doesn't write it either.
#[derive(Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Shown {
    /// The patient's name.
    pub patient: String,
    /// The birth date, as the practice writes dates.
    pub birth_date: String,
    /// The mount's name.
    pub mount: String,
}

impl fmt::Debug for Shown {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Shown(..)")
    }
}

/// How it goes on after a failure.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Again {
    /// "Ask for the image again": the source hands over the images of its last session, without an exposure. Only while [`Is::Failed`] says that it
    /// can.
    SameImage,
    /// "Try again", "Go on without it": make the sensor ready for the slot that has no image yet. What the source may still hold is gone after that.
    GoOn,
    /// "End it; an image it holds may be lost": end the sensor part, as the sensor's software doesn't answer.
    EndPart,
}

/// Why a series ends.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Stop {
    /// Somebody pressed End.
    End,
    /// The person was signed out.
    SignedOut,
    /// The page was closed, or shows another patient.
    PageLeft,
    /// Nobody has taken an image for 30 minutes.
    Unused,
    /// The server doesn't know this series, as after a new start.
    Unknown,
}

/// Why an image wasn't filed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum NotFiled {
    /// The API couldn't be reached. It is tried again.
    Later,
    /// A person must look: nobody is signed in who took it, or the API refused it.
    Person,
    /// What came isn't what was announced: cut off, or another SHA-256.
    Damaged,
}

/// Why a series isn't begun.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Refused {
    /// Another series is running.
    Busy,
    /// It came too late.
    TooLate,
    /// Too little room on the disk.
    DiskFull,
}

/// Where a series is.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct State {
    /// Which series, or none.
    pub series: Option<SeriesKey>,
    /// [`crate::Latest`].
    pub no: u64,
    /// Counts each time the sensor is made ready.
    pub take: u64,
    /// The slot of that take.
    pub slot: Option<Slot>,
    /// The slots after it, in order.
    pub next: Vec<Slot>,
    /// What is going on.
    pub is: Is,
    /// The sensor's driver is another than the one of the test image. Until the next one, images are taken with 8 bits.
    pub is_test_due: bool,
    /// It goes on after the last slot, as [`Mount::extras`] asks. Without it the sensor isn't ready any more then.
    #[serde(default)]
    pub extras: bool,
}

/// What is going on in a series.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Is {
    /// No series.
    Idle,
    /// The sensor's software is being started, or made ready.
    Opening,
    /// The source waits for an exposure.
    Ready {
        /// The source itself says that its sensor is ready. Without it nobody is told "ready", only "waiting for the exposure".
        says_so: bool,
    },
    /// An image is coming.
    Receiving,
    /// It is being written to the disk.
    Storing,
    /// Each slot has been taken, and no extras were asked for. Waiting for a retake or the end.
    AllTaken,
    /// The series is over, and the source is still enabled: disabling it could lose an exposure that it is reading out, so that is left to a person.
    /// "Do not expose."
    EndWaits {
        /// Somebody has pressed End. "If an exposure was just taken, wait until it appears." The next time it is disabled.
        asked: bool,
    },
    /// The source is being closed in the right order.
    Stopping,
    /// Something went wrong, and somebody must look.
    Failed {
        /// What.
        why: Failure,
        /// The source's or the TWAIN manager's own number for it.
        code: Option<i32>,
        /// There may have been an exposure. Then the first words are "Do not expose again".
        may_be_exposed: bool,
        /// The sensor's software may still hold an image. "Do not expose until you have checked it."
        may_hold: bool,
        /// The source can be asked for it once more.
        can_ask_again: bool,
    },
}

/// What went wrong.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Failure {
    /// The source says that its sensor isn't there.
    NoSensor,
    /// Another program uses it.
    InUse,
    /// There is no such source on this computer.
    NoDriver,
    /// The source couldn't be opened or made ready.
    NotOpened,
    /// The source didn't take the settings of the sensor's own software. Somebody must look at them in Setup.
    SettingsRefused,
    /// The source ended without an image.
    NoImage,
    /// A person closed the source's window. No alarm.
    Closed,
    /// The image was under way and didn't arrive.
    Broken,
    /// The image is here, with rows missing, and the source may still hold the whole one. Without that the series goes on.
    Incomplete,
    /// An image was offered that can't be read with certainty. The next ones are asked for with 8 bits.
    Unreadable,
    /// The sensor part or the source is gone.
    Crashed,
    /// The sensor's software doesn't answer. It isn't ended by itself, as it may hold an image.
    Silent,
    /// The source has handed earlier images over again. Somebody must say where they belong; they may be another patient's.
    HandedOver,
    /// The source has nothing to hand over again.
    NothingToGive,
    /// The image is here and couldn't be written to the disk. It is only in memory.
    NotStored,
    /// The disk can't be written to, so no exposure is begun.
    DiskFull,
}

/// Something that may stand for an exposure without an image. The web server writes it into the practice's audit trail (the API's `logCaptureEvent`).
/// It is kept like an image until that is done.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Note {
    /// Its key.
    pub note: NoteKey,
    /// What happened.
    pub what: What,
    /// The source's number for it.
    pub code: Option<i32>,
    /// When, in milliseconds since 1970 (UTC).
    pub at: i64,
    /// The time was compared with the server's.
    pub is_time_sure: bool,
    /// Which series.
    pub series: SeriesKey,
    /// Which take of it.
    pub take: u64,
    /// The patient.
    pub patient: Option<u64>,
    /// The mount.
    pub mount: Option<u64>,
    /// The slot the sensor was ready for.
    pub slot: Option<Slot>,
    /// The user of the series.
    pub user: u64,
    /// The device.
    pub device: u64,
}

/// What a [`Note`] is about.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum What {
    /// The sensor was made ready. It is written to the disk before that and taken away when the image is there. It is never sent: one that is found
    /// at the start becomes [`What::HelperEnded`].
    Enabled,
    /// The helper was ended, or the computer went off, while the sensor was ready or an image was under way.
    HelperEnded,
    /// The source ended without an image.
    NoImage,
    /// An image was under way and didn't arrive whole.
    Broken,
    /// The sensor part crashed or hung while the sensor was ready or an image was under way.
    PartEnded,
    /// The source was disabled while it may have held an image.
    Stopped,
    /// An image was here, couldn't be written to the disk, and somebody gave it up.
    GivenUp,
}

/// An image that is held here.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Image {
    /// Its key.
    pub image: ImageKey,
    /// Which series.
    pub series: Option<SeriesKey>,
    /// Which take of it.
    pub take: u64,
    /// What it came for. Not called `kind`, as that is the message's own.
    pub came: ImageKind,
    /// The patient it was taken for.
    pub patient: Option<u64>,
    /// The mount.
    pub mount: Option<u64>,
    /// The slot it was taken for. None with a mount, and not unassigned: an extra, which goes beside the mount ([`Mount::extras`]).
    pub slot: Option<Slot>,
    /// It came after the end, or more came than were asked for, or it was handed over again. Somebody must look; it never goes into a slot by
    /// itself. One with rows missing isn't among them: it goes into its slot, named as incomplete. The page says at once that an image for the slot waits, else the slot looks empty and is exposed again.
    pub is_unassigned: bool,
    /// The user who took it.
    pub user: Option<u64>,
    /// The provider.
    pub provider: Option<u64>,
    /// The device.
    pub device: Option<u64>,
    /// When, in milliseconds since 1970 (UTC).
    pub taken_at: i64,
    /// The time was compared with the server's.
    pub is_time_sure: bool,
    /// Its samples.
    pub samples: Samples,
    /// The picture, and what the source gave beside it.
    pub files: Vec<File>,
}

/// How the samples of a picture lie ([`pipe::Image`]). They are as the source gave them; the web server makes the file for the chart from them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Samples {
    /// Points in a row.
    pub width: u32,
    /// Rows, as the source announced them; none if it never said.
    pub height: Option<u32>,
    /// The rows that came. Only as many as were announced make a whole image.
    pub rows: u32,
    /// Where rows are missing in the middle, filled with 0: the first and how many.
    pub gaps: Vec<[u32; 2]>,
    /// The bits that are used of a sample.
    pub bits_per_sample: u8,
    /// The bits of a point.
    pub bits_per_point: u8,
    /// Which end of the values is black.
    pub black: Black,
    /// How samples of two bytes lie.
    pub byte_order: ByteOrder,
    /// Points in a meter, across and down.
    pub per_meter: Option<[u32; 2]>,
    /// The size of the source's own picture for display, if it gave one.
    pub display: Option<[u32; 2]>,
}

impl Samples {
    /// So many rows never came: 0 of a whole image. None: nobody knows, as the sensor never said how many there are.
    pub fn missing(&self) -> Option<u32> {
        self.height.map(|height| height.saturating_sub(self.rows))
    }
}

/// A file of an image, as it is given over: each time the same bytes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct File {
    /// What it is.
    pub role: Role,
    /// Its length.
    pub bytes: u64,
    /// Its SHA-256.
    #[serde(with = "hex")]
    pub sha256: [u8; 32],
}

/// What a file of an image is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    /// The picture's samples.
    Picture,
    /// The source's own picture for display: gray, a byte for each point.
    Display,
    /// What the source said about the image, in its own words.
    Description,
}

/// Why a message wasn't read. It never says what was in it, as that may be a name.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NotRead {
    /// Longer than [`MAX_MESSAGE`].
    TooLong,
    /// Well formed, but of a kind this version doesn't know. It may be passed over.
    Foreign,
    /// Not one of the messages. The connection is closed.
    Broken,
    /// One of the messages, with something in it that can't be. The connection is closed.
    OutOfBounds(&'static str),
}

impl fmt::Display for NotRead {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::TooLong => f.write_str("the message is too long"),
            Self::Foreign => f.write_str("the message is of an unknown kind"),
            Self::Broken => f.write_str("the message is broken"),
            Self::OutOfBounds(what) => write!(f, "the message is out of bounds: {what}"),
        }
    }
}
impl std::error::Error for NotRead {}

const SERVERS: &[&str] = &[
    "hello",
    "welcome",
    "not_known",
    "code",
    "paired",
    "alive",
    "start",
    "target",
    "again",
    "stop",
    "send",
    "filed",
    "not_filed",
    "discarded",
    "noted",
];
const HELPERS: &[&str] = &["hello", "pair", "alive", "state", "refused", "image", "note", "waiting", "gone"];

fn read<T: DeserializeOwned>(text: &str, kinds: &[&str]) -> Result<T, NotRead> {
    if text.len() > MAX_MESSAGE {
        return Err(NotRead::TooLong);
    }
    #[derive(Deserialize)]
    struct Kind {
        kind: String,
    }
    serde_json::from_str(text).map_err(|_| match serde_json::from_str::<Kind>(text) {
        Ok(of) if !kinds.contains(&of.kind.as_str()) => NotRead::Foreign,
        _ => NotRead::Broken,
    })
}

fn write<T: Serialize>(message: &T) -> String {
    // It can't fail: no map with other keys than text, and no type of ours refuses.
    serde_json::to_string(message).unwrap_or_default()
}

/// `Ok` if it holds.
fn must(holds: bool, what: &'static str) -> Result<(), NotRead> {
    if holds { Ok(()) } else { Err(NotRead::OutOfBounds(what)) }
}

fn is_text(text: &str) -> bool {
    text.chars().count() <= MAX_TEXT && !text.chars().any(char::is_control)
}

fn slots(next: &[Slot]) -> Result<(), NotRead> {
    must(next.len() <= MAX_SLOTS, "slots")?;
    must(next.iter().all(|s| is_depth(s.bits)), "depth")
}

fn is_depth(bits: u8) -> bool {
    matches!(bits, 8 | 14 | 16)
}

impl FromServer {
    /// Reads and checks a message.
    pub fn read(text: &str) -> Result<Self, NotRead> {
        let message: Self = read(text, SERVERS)?;
        match &message {
            Self::Start(start) => {
                let Shown { patient, birth_date, mount } = &start.shown;
                must([patient, birth_date, mount].into_iter().all(|t| is_text(t)), "text")?;
                must(start.device.settings.is_right(), "the sensor's settings")?;
                let tested = start.device.tested.iter();
                must(tested.clone().all(|t| is_text(&t.version) && is_depth(t.bits)) && is_depth(start.bits), "depth")?;
                let mut depths = start.mount.iter().flat_map(|m| &m.next).map(|s| s.bits).chain([start.bits]);
                let is_sure = tested.count() == 1 || start.patient.is_none() || depths.all(|bits| bits == 8);
                must(is_sure, "more than 8 bits without a test image")?;
                must(start.patient.is_some() || start.mount.is_none(), "a mount without a patient")?;
                slots(start.mount.as_ref().map_or(&[], |m| &m.next))?;
            }
            Self::Target { next, .. } => slots(next)?,
            Self::Filed { document, .. } => must(*document > 0, "document")?,
            Self::Code { code, .. } => must(code.len() == CODE_LENGTH && code.chars().all(|c| CODE_SIGNS.contains(c)), "code")?,
            _ => {}
        }
        Ok(message)
    }

    /// As it is sent.
    pub fn write(&self) -> String {
        write(self)
    }
}

impl FromHelper {
    /// Reads and checks a message.
    pub fn read(text: &str) -> Result<Self, NotRead> {
        let message: Self = read(text, HELPERS)?;
        match &message {
            Self::Hello { program, signature, .. } => must(is_text(program) && signature.len() <= 1024, "hello")?,
            Self::Pair { program, computer, key, signature, .. } => {
                must(is_text(program) && is_text(computer) && key.len() == 65 && signature.len() <= 1024, "pair")?;
            }
            Self::State(state) => slots(&state.next)?,
            Self::Image(image) => image.check()?,
            Self::Waiting { images, notes, .. } => {
                must(images.len() + notes.len() <= WAITING_AT_ONCE, "waiting")?;
                images.iter().try_for_each(Image::check)?;
            }
            _ => {}
        }
        Ok(message)
    }

    /// As it is sent.
    pub fn write(&self) -> String {
        write(self)
    }
}

impl Image {
    fn check(&self) -> Result<(), NotRead> {
        let all = [Role::Picture, Role::Display, Role::Description];
        let mut roles = all.iter();
        // In this order, each at most once, and the picture always.
        let is_order = self.files.iter().all(|f| roles.any(|r| *r == f.role)) && self.files.first().is_some_and(|f| f.role == Role::Picture);
        must(is_order, "files of the image")?;
        let length = |role| self.files.iter().find(|f| f.role == role).map(|f| f.bytes);
        must(length(Role::Display).is_some() == self.samples.display.is_some(), "files of the image")?;
        must(length(Role::Description).is_none_or(|n| (1..=pipe::MAX_DESCRIPTION as u64).contains(&n)), "length of a file")?;
        // The picture's rules are the pipe's.
        let Samples { width, height, rows, gaps, bits_per_sample, bits_per_point, black, byte_order, per_meter, display } = self.samples.clone();
        let display = display.map(|[width, height]| pipe::Display { width, height, length: length(Role::Display).unwrap_or(0) });
        let length = length(Role::Picture).unwrap_or(0);
        let (image, kind, description, sha256) = (1, self.came, None, [0; 32]);
        let head = pipe::Image {
            image,
            kind,
            width,
            height,
            rows,
            gaps,
            bits_per_sample,
            bits_per_point,
            black,
            byte_order,
            per_meter,
            description,
            length,
            display,
            sha256,
        };
        head.check().map_err(|what| NotRead::OutOfBounds(what.0))
    }
}

/// 32 bytes as 64 hexadecimal digits.
mod hex {
    use super::hex_text;
    use serde::{Deserializer, Serializer, de::Error};

    pub fn serialize<S: Serializer>(bytes: &[u8; 32], serializer: S) -> Result<S::Ok, S::Error> {
        hex_text::serialize(bytes, serializer)
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(deserializer: D) -> Result<[u8; 32], D::Error> {
        hex_text::deserialize(deserializer)?.try_into().map_err(|_| D::Error::custom("not 32 bytes"))
    }
}

/// Bytes as hexadecimal digits.
mod hex_text {
    use serde::{Deserialize, Deserializer, Serializer, de::Error};
    use std::fmt::Write;

    pub fn serialize<S: Serializer>(bytes: &[u8], serializer: S) -> Result<S::Ok, S::Error> {
        let mut text = String::with_capacity(bytes.len() * 2);
        for byte in bytes {
            // Writing into a text can't fail.
            let _ = write!(text, "{byte:02x}");
        }
        serializer.serialize_str(&text)
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Vec<u8>, D::Error> {
        let text = String::deserialize(deserializer)?;
        let digits: Option<Vec<u8>> = text.chars().map(|c| c.to_digit(16).map(|d| d as u8)).collect();
        match digits {
            Some(digits) if digits.len() % 2 == 0 => Ok(digits.chunks_exact(2).map(|pair| pair[0] * 16 + pair[1]).collect()),
            _ => Err(D::Error::custom("not bytes in hexadecimal digits")),
        }
    }
}

#[cfg(test)]
mod tests;
