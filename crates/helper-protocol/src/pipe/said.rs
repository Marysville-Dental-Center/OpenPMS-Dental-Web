// SPDX-License-Identifier: AGPL-3.0-or-later
//! The messages on the pipe.
use super::{
    Error, MAX_BODY, MAX_DATA, MAX_DESCRIPTION, MAX_DISPLAY, MAX_GAPS, MAX_ITEMS, MAX_NAME, MAX_OWN, MAX_OWN_NAME, MAX_OWN_TEXT, MAX_PICTURE,
    MAX_SIDE, MAX_SOURCES, MAX_TEXT, Misfit,
    frame::{self, DATA, DATA_HEAD, Frame},
};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::io::{self, Read, Write};

/// From the helper to the sensor part.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ToPart {
    /// Which sources there are.
    List,
    /// Open this one.
    Open(Device),
    /// Make ready for one image.
    Take(Take),
    /// This image of the take is on the disk.
    Stored(u32),
    /// It isn't.
    NotStored(NotStored),
    /// End the take.
    Stop(StopWhy),
    /// Close the source and end.
    Close,
}

/// A source, and what is set for it. Numbers that are a source's own come only from here, never from the program.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Device {
    /// The whole name (TWAIN's `ProductName`). No other source is opened for it, also not one whose name begins like this.
    pub source: String,
    /// The yes/no capability "disabling is safe", set before each enable.
    pub safe_capability: Option<u16>,
    /// The yes/no capability "hand over the last images again", set right before such an enable and taken back right after it.
    pub again_capability: Option<u16>,
    /// The yes/no capability "don't come to the front", set before each enable.
    pub background_capability: Option<u16>,
    /// The item of the extended image information that holds the source's own picture for display.
    pub display_item: Option<u16>,
    /// The condition codes with which a source refuses to be disabled because it is still finishing.
    pub finishing_codes: Vec<u16>,
    /// The capability that takes the settings of the sensor's own software as one text, [`Device::own_text`]. With settings in [`Device::own`] and
    /// without this number the source isn't opened for a take: nobody is exposed for an image with settings that nobody checked.
    pub own_capability: Option<u16>,
    /// These settings: `Section.Key` and value, in the order of their names without regard to case. What a value means only the source knows.
    pub own: Vec<(String, String)>,
    /// Ask the source to report when its sensor is ready and when it was exposed.
    pub reports: bool,
    /// How samples of 16 bits lie: TWAIN leaves it open.
    pub byte_order: ByteOrder,
    /// Show the source's own window. It is shown also without this, if the source can't do without.
    pub window: bool,
}

/// How a sample of two bytes lies.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ByteOrder {
    /// The low byte first.
    Little,
    /// The high byte first.
    Big,
}

/// One enable.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Take {
    /// The depth wanted: 16, 14 or 8. Decided before, as only the helper knows what the image is for. The part may have to take less, never more.
    pub bits: u8,
    /// No new X-ray: the source hands over its last images once more. If it can't, nothing is enabled and the take ends with `nothing_to_give_again`.
    pub again: bool,
}

/// An image that isn't on the disk.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NotStored {
    /// Which.
    pub image: u32,
    /// Why.
    pub why: WhyNotStored,
    /// A person gave up. Only then is the transfer ended without the image on a disk.
    pub given_up: bool,
}

/// Why an image isn't on the disk.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WhyNotStored {
    /// The disk is full.
    Full,
    /// Writing failed.
    Failed,
    /// Its bytes aren't those that were sent.
    Damaged,
}

/// Why a take is to end.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StopWhy {
    /// A person ended the series.
    Person,
    /// The page is gone, another patient was opened, or the time is over. Only to a source whose disabling is safe.
    Series,
    /// Windows signs out or shuts down.
    Windows,
}

/// From the sensor part to the helper.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FromPart {
    /// Who speaks.
    Hello(Hello),
    /// The sources that this part's TWAIN manager knows.
    Sources(Result<Vec<Source>, Reason>),
    /// The source is open, or isn't.
    Opened(Result<Opened, Reason>),
    /// Where the take is.
    State(State),
    /// An image, as it lies in the part's memory.
    Image(Image),
    /// Some of its bytes.
    Data(Data),
    /// The take's end.
    Ended(Ended),
    /// The part lives.
    Beat(Beat),
    /// A line for the log.
    Log(String),
}

/// The part's first words.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Hello {
    /// [`super::VERSION`].
    pub version: u16,
    /// Its process, to be compared with the one that the helper started.
    pub process: u32,
    /// 64 or 32.
    pub bits: u8,
    /// `None` if there is none of this bitness.
    pub manager: Option<Manager>,
}

/// The TWAIN manager.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Manager {
    /// Its file.
    pub file: String,
    /// The file's version.
    pub version: String,
}

/// A source, as it names itself.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Source {
    /// Its `ProductName`.
    pub name: String,
    /// Its maker.
    pub maker: String,
    /// Its version.
    pub version: String,
}

/// An open source. Name, version and version's text are compared with those of the test image at every open, as nobody is told when a driver is
/// changed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Opened {
    /// What it is.
    pub source: Source,
    /// The text to its version.
    pub version_text: String,
    /// The depths it offers for gray pictures, in bits.
    pub depths: Vec<u8>,
    /// It knows [`Device::safe_capability`]. Whether it holds is said with each [`State::Ready`].
    pub knows_safe: bool,
    /// It knows [`Device::again_capability`].
    pub knows_again: bool,
    /// It took the wish of [`Device::reports`].
    pub reports: bool,
    /// It can do without its own window.
    pub without_window: bool,
}

/// Why it can't be listed or opened.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Reason {
    /// The kind of it.
    pub why: CannotOpen,
    /// What was said about it.
    pub said: Said,
}

/// Why a source can't be opened.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CannotOpen {
    /// There is no TWAIN manager of this bitness.
    NoManager,
    /// The manager doesn't open.
    ManagerFailed,
    /// No source has this name.
    NoSource,
    /// Another program has it.
    InUse,
    /// The source doesn't open.
    SourceFailed,
    /// It didn't take the settings of its own software ([`Device::own`]), or nobody knows how it takes them. It is closed again, and nothing was
    /// enabled.
    SettingsRefused,
}

/// What the source or its manager said after something failed. Asked for at once, as asking clears it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Said {
    /// The condition code.
    pub code: Option<u16>,
    /// The text to it. Many sources have none.
    pub text: String,
}

/// Where a take is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum State {
    /// The source is being enabled.
    Enabling,
    /// It is enabled. That isn't yet "the sensor is ready".
    Ready {
        /// It took "disabling is safe" for this enable. Without it the helper doesn't stop by itself.
        safe: bool,
    },
    /// The source itself reported that its sensor is ready.
    SensorReady,
    /// The source itself reported that its sensor is unplugged or offline. The take goes on; [`State::SensorReady`] says that it is back.
    SensorAway,
    /// The source itself reported an exposure.
    Exposed,
    /// An image is offered.
    Receiving,
    /// A stop has begun.
    Stopping,
    /// The source refused to be disabled, as it is still finishing.
    Finishing,
}

/// An image's head. Its rows follow from the top, from the left, without anything between them, and with the bytes as the source gave them: not
/// turned, not inverted, not scaled, not swapped.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Image {
    /// Its number in the take, from 1.
    pub image: u32,
    /// What it came for.
    pub kind: ImageKind,
    /// Points in a row.
    pub width: u32,
    /// Rows, as the source announced them, before the image or, if it didn't know then, after its last piece. `None` if it never said.
    pub height: Option<u32>,
    /// The rows that came, counted. See [`Image::is_incomplete`].
    pub rows: u32,
    /// Where rows are missing before the last one that came: the first of them, counted from 0, and how many. They lie in the picture all the same,
    /// filled with 0, so that what is below isn't moved up. Rows that are missing at the end aren't in the picture.
    pub gaps: Vec<[u32; 2]>,
    /// The bits that are used of a sample: 1 to 16, the lowest ones.
    pub bits_per_sample: u8,
    /// The bits of a point as it lies here: 8 or 16 for gray, 24 for red, green and blue.
    pub bits_per_point: u8,
    /// Which end of the values is black.
    pub black: Black,
    /// How samples of two bytes lie.
    pub byte_order: ByteOrder,
    /// Points in a meter, across and down, if the source says it.
    pub per_meter: Option<[u32; 2]>,
    /// What the source says about this image, in its own words. It is kept, never shown. See [`description`].
    pub description: Option<String>,
    /// Bytes of the picture: a row times `rows` and those in the gaps.
    pub length: u64,
    /// The source's own picture for display, behind the other.
    pub display: Option<Display>,
    /// Of all the bytes that follow.
    pub sha256: [u8; 32],
}

/// The source's own picture for display: gray, a byte for each point.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Display {
    /// Points in a row.
    pub width: u32,
    /// Rows.
    pub height: u32,
    /// Bytes.
    pub length: u64,
}

/// What an image came for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ImageKind {
    /// The one the take was for. The only kind that goes into a slot by itself.
    Asked,
    /// One more, though the source was asked for one.
    Extra,
    /// It came after the stop.
    Late,
    /// An earlier one, handed over again. It may be another patient's.
    Again,
}

/// Which end of the values is black.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Black {
    /// 0 (TWAIN's "chocolate").
    Lowest,
    /// The highest one (TWAIN's "vanilla").
    Highest,
}

/// Some bytes of an image.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Data {
    /// Which image.
    pub image: u32,
    /// Where they belong: right behind those that came before.
    pub offset: u64,
    /// At least one, at most [`MAX_DATA`].
    pub bytes: Vec<u8>,
}

/// The end of a take.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Ended {
    /// Why.
    pub why: WhyEnded,
    /// What the source said, read before it was disabled.
    pub said: Said,
    /// How many images it gave.
    pub images: u32,
    /// The source may still hold one. "Do not expose until you have checked it."
    pub may_hold: bool,
    /// The depth that was in effect; `None` if nothing was enabled.
    pub bits: Option<u8>,
    /// Why it was lower than the one wanted; empty if it wasn't.
    pub lower: String,
}

/// Why a take ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WhyEnded {
    /// The image is here.
    Delivered,
    /// A person closed the source's window. No alarm.
    ClosedByPerson,
    /// The source wanted to close and gave a reason.
    ClosedWithReason,
    /// The helper asked for it.
    Stopped,
    /// An image was offered and didn't come, or is above a limit; then the text says its size.
    TransferFailed,
    /// An image was offered whose layout can't be read with certainty. From now on the helper asks for 8 bits.
    LayoutUnusable,
    /// The source says that its sensor isn't there. Nothing was enabled.
    NotConnected,
    /// The source didn't let itself be enabled.
    EnableRefused,
    /// It can't hand over its last images again. Nothing was enabled.
    NothingToGiveAgain,
    /// The source or the sensor part is gone.
    SourceGone,
    /// Anything else.
    Error,
}

/// A sign of life.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Beat {
    /// For how many seconds the source's thread hasn't taken an empty message that was sent to it. 0 while it takes them. This, and not the time in a
    /// call, says that the source hangs: some show their window and wait for the exposure inside one call, for many minutes, and answer all the
    /// while. A driver that waits for ever and still takes messages isn't noticed.
    pub unanswered: u32,
    /// For the log: `None` while the part's own loop of messages runs.
    pub inside: Option<Inside>,
}

/// A call of the source or its manager that hasn't come back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Inside {
    /// Which.
    pub call: String,
    /// For how many seconds.
    pub seconds: u32,
}

/// A text of a driver as it may go over the pipe: without control characters, and cut off where it is too long.
pub fn clean(text: &str, longest: usize) -> String {
    text.chars().filter(|c| !c.is_control()).take(longest).collect()
}

/// A source's description of an image as it may go over the pipe, or `None` if it is too long. Then the part logs that and sends the image without
/// it.
pub fn description(text: &str) -> Option<String> {
    is_description(text).then(|| text.to_owned())
}

fn is_description(text: &str) -> bool {
    // As it stands in the message: control characters, quotes and backslashes become longer there.
    text.len() <= MAX_DESCRIPTION && serde_json::to_string(text).is_ok_and(|t| t.len() - 2 <= MAX_DESCRIPTION)
}

impl ToPart {
    /// Is it about a take?
    pub(super) fn is_about_a_take(&self) -> bool {
        !matches!(self, Self::List | Self::Open(_) | Self::Close)
    }

    /// Writes it. `take` is 0 if it is about none.
    pub fn write(&self, take: u32, pipe: &mut impl Write) -> io::Result<()> {
        wrong(self.check(take))?;
        match self {
            Self::List => frame::write(pipe, 1, take, &[]),
            Self::Open(device) => json(pipe, 2, take, device),
            Self::Take(t) => json(pipe, 3, take, t),
            Self::Stored(image) => json(pipe, 4, take, image),
            Self::NotStored(why) => json(pipe, 5, take, why),
            Self::Stop(why) => json(pipe, 6, take, why),
            Self::Close => frame::write(pipe, 7, take, &[]),
        }
    }

    /// Reads the next one, and the number of its take.
    pub fn read(pipe: &mut impl Read) -> Result<(u32, Self), Error> {
        let Frame { kind, take, body } = frame::read(pipe)?;
        let said = match kind {
            1 => nothing(&body, Self::List)?,
            2 => Self::Open(parse(&body)?),
            3 => Self::Take(parse(&body)?),
            4 => Self::Stored(parse(&body)?),
            5 => Self::NotStored(parse(&body)?),
            6 => Self::Stop(parse(&body)?),
            7 => nothing(&body, Self::Close)?,
            _ => return Err(Misfit("a kind that the sensor part doesn't know").into()),
        };
        said.check(take)?;
        Ok((take, said))
    }

    fn check(&self, take: u32) -> Result<(), Misfit> {
        must(self.is_about_a_take() == (take != 0), "a take's number where none belongs, or none where one does")?;
        match self {
            Self::Open(device) => must(device.is_right(), "the source's name or its settings"),
            Self::Take(t) => must(matches!(t.bits, 8 | 14 | 16), "the depth wanted"),
            _ => Ok(()),
        }
    }
}

impl FromPart {
    /// Is it about a take?
    pub(super) fn is_about_a_take(&self) -> bool {
        matches!(self, Self::State(_) | Self::Image(_) | Self::Data(_) | Self::Ended(_))
    }

    /// Writes it. `take` is 0 if it is about none.
    pub fn write(&self, take: u32, pipe: &mut impl Write) -> io::Result<()> {
        wrong(self.check(take))?;
        match self {
            Self::Hello(hello) => json(pipe, 65, take, hello),
            Self::Sources(sources) => json(pipe, 66, take, sources),
            Self::Opened(opened) => json(pipe, 67, take, opened),
            Self::State(state) => json(pipe, 68, take, state),
            Self::Image(image) => json(pipe, 69, take, image),
            Self::Data(data) => frame::write(pipe, DATA, take, &[&data.image.to_le_bytes(), &data.offset.to_le_bytes(), &data.bytes]),
            Self::Ended(ended) => json(pipe, 71, take, ended),
            Self::Beat(beat) => json(pipe, 72, take, beat),
            Self::Log(line) => json(pipe, 73, take, line),
        }
    }

    /// Reads the next one, and the number of its take.
    pub fn read(pipe: &mut impl Read) -> Result<(u32, Self), Error> {
        let Frame { kind, take, mut body } = frame::read(pipe)?;
        let said = match kind {
            65 => Self::Hello(parse(&body)?),
            66 => Self::Sources(parse(&body)?),
            67 => Self::Opened(parse(&body)?),
            68 => Self::State(parse(&body)?),
            69 => Self::Image(parse(&body)?),
            DATA => {
                let Some((&[a, b, c, d, ref offset @ ..], _)) = body.split_first_chunk::<DATA_HEAD>() else {
                    return Err(Misfit("bytes without their place").into());
                };
                let (image, offset) = (u32::from_le_bytes([a, b, c, d]), u64::from_le_bytes(*offset));
                Self::Data(Data { image, offset, bytes: body.split_off(DATA_HEAD) })
            }
            71 => Self::Ended(parse(&body)?),
            72 => Self::Beat(parse(&body)?),
            73 => Self::Log(parse(&body)?),
            _ => return Err(Misfit("a kind that the helper doesn't know").into()),
        };
        said.check(take)?;
        Ok((take, said))
    }

    fn check(&self, take: u32) -> Result<(), Misfit> {
        must(self.is_about_a_take() == (take != 0), "a take's number where none belongs, or none where one does")?;
        match self {
            Self::Hello(hello) => {
                must(hello.version == super::VERSION, "another version of the pipe")?;
                must(matches!(hello.bits, 32 | 64), "the part's bitness")?;
                must(hello.manager.as_ref().is_none_or(|m| is_text(&m.file, MAX_TEXT) && is_text(&m.version, MAX_TEXT)), "the manager's file")
            }
            Self::Sources(Ok(sources)) => {
                must(sources.len() <= MAX_SOURCES, "the number of sources")?;
                sources.iter().try_for_each(Source::check)
            }
            Self::Opened(Ok(opened)) => {
                opened.source.check()?;
                must(is_text(&opened.version_text, MAX_TEXT), "the version's text")?;
                must(opened.depths.len() <= MAX_ITEMS, "the list of depths")
            }
            Self::Sources(Err(reason)) | Self::Opened(Err(reason)) => reason.said.check(),
            Self::State(_) => Ok(()),
            Self::Image(image) => image.check(),
            Self::Data(data) => must((1..=MAX_DATA).contains(&data.bytes.len()), "the number of bytes"),
            Self::Ended(ended) => {
                ended.said.check()?;
                must(is_text(&ended.lower, MAX_TEXT), "the reason for the lower depth")
            }
            Self::Beat(beat) => must(beat.inside.as_ref().is_none_or(|i| is_text(&i.call, MAX_TEXT)), "the call's name"),
            Self::Log(line) => must(is_text(line, MAX_TEXT), "a line for the log"),
        }
    }
}

impl Device {
    pub(crate) fn is_right(&self) -> bool {
        let is_named = !self.source.is_empty() && is_text(&self.source, MAX_NAME);
        is_named && self.finishing_codes.len() <= MAX_ITEMS && self.is_own_right()
    }

    /// A value that had a `;` or a `=` in it would be read as another setting.
    fn is_own_right(&self) -> bool {
        let is_part = |part: &str| part.starts_with(|c: char| c.is_ascii_alphabetic()) && part.chars().all(|c| c.is_ascii_alphanumeric());
        let is_name = |name: &str| name.len() <= MAX_OWN_NAME && name.split_once('.').is_some_and(|(section, key)| is_part(section) && is_part(key));
        let is_value = |value: &str| !value.is_empty() && !value.chars().any(|c| c.is_control() || c == ';' || c == '=');
        self.own.len() <= MAX_OWN
            && self.own.iter().all(|(name, value)| is_name(name) && is_value(value))
            && self.own.is_sorted_by(|(one, _), (next, _)| one.to_ascii_lowercase() < next.to_ascii_lowercase())
            && self.own_text().len() <= MAX_OWN_TEXT
    }

    /// The settings of the sensor's own software as the source takes them: `Section.Key=value;Section.Key=value`.
    pub fn own_text(&self) -> String {
        self.own.iter().map(|(name, value)| format!("{name}={value}")).collect::<Vec<_>>().join(";")
    }
}

impl Source {
    fn check(&self) -> Result<(), Misfit> {
        must([&self.name, &self.maker, &self.version].into_iter().all(|t| is_text(t, MAX_NAME)), "a source's names")
    }
}

impl Said {
    fn check(&self) -> Result<(), Misfit> {
        must(is_text(&self.text, MAX_TEXT), "the source's words")
    }
}

impl Image {
    /// Bytes of a row.
    pub fn row(&self) -> u64 {
        u64::from(self.width) * u64::from(self.bits_per_point / 8)
    }

    /// All the bytes that follow the head.
    pub fn follows(&self) -> u64 {
        // Both are checked to be small; a head made by hand may hold anything.
        self.length.saturating_add(self.display.map_or(0, |d| d.length))
    }

    /// Not as many rows came as were announced, or nobody knows how many there should be. Such an image is kept and shown as incomplete, and never
    /// fills a slot by itself.
    pub fn is_incomplete(&self) -> bool {
        // With gaps there are fewer rows than announced, or they don't pass the check.
        self.height != Some(self.rows)
    }

    /// The rows of the picture, with those in the gaps.
    pub fn all_rows(&self) -> u32 {
        self.gaps.iter().fold(self.rows, |sum, [_, n]| sum.saturating_add(*n))
    }

    pub(crate) fn check(&self) -> Result<(), Misfit> {
        let is_side = |side: u32| (1..=MAX_SIDE).contains(&side);
        let all = self.all_rows();
        must(self.image != 0, "the image's number")?;
        must(is_side(self.width) && self.rows > 0 && is_side(all) && self.height.is_none_or(|h| is_side(h) && all <= h), "the picture's size")?;
        // In order, with a row that came between two of them and behind the last.
        let mut next = 0;
        let mut is_next = |[first, n]: &[u32; 2]| {
            let is_right = *n > 0 && (*first > next || (next, *first) == (0, 0));
            next = first.saturating_add(*n);
            is_right && next < all
        };
        must(self.gaps.len() <= MAX_GAPS && self.gaps.iter().all(&mut is_next), "the picture's gaps")?;
        must(matches!((self.bits_per_point, self.bits_per_sample), (8, 1..=8) | (16, 9..=16) | (24, 8)), "the picture's depth")?;
        must(self.length <= MAX_PICTURE && self.length == u64::from(all) * self.row(), "the picture's length")?;
        must(self.description.as_deref().is_none_or(is_description), "the picture's description")?;
        let Some(d) = self.display else { return Ok(()) };
        let (size, height) = ((d.width, d.height), self.height.unwrap_or(all));
        must(size == (self.width, height) || size == (height, self.width), "the size of the picture for display")?;
        must(d.length <= MAX_DISPLAY && d.length == u64::from(d.width) * u64::from(d.height), "the length of the picture for display")
    }
}

fn is_text(text: &str, longest: usize) -> bool {
    text.chars().count() <= longest && !text.chars().any(char::is_control)
}

pub(super) fn must(holds: bool, what: &'static str) -> Result<(), Misfit> {
    if holds { Ok(()) } else { Err(Misfit(what)) }
}

/// What may not be read isn't written either: then the fault shows where it is made.
fn wrong(check: Result<(), Misfit>) -> io::Result<()> {
    check.map_err(|what| io::Error::new(io::ErrorKind::InvalidInput, what))
}

fn json(pipe: &mut impl Write, kind: u8, take: u32, body: &impl Serialize) -> io::Result<()> {
    let text = serde_json::to_vec(body)?;
    debug_assert!(text.len() <= MAX_BODY, "the limits of the parts are too wide for a frame");
    frame::write(pipe, kind, take, &[&text])
}

fn parse<T: DeserializeOwned>(body: &[u8]) -> Result<T, Misfit> {
    serde_json::from_slice(body).map_err(|_| Misfit("a body that can't be read"))
}

fn nothing<T>(body: &[u8], said: T) -> Result<T, Misfit> {
    must(body.is_empty(), "a body where none belongs").map(|()| said)
}
