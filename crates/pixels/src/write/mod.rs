// SPDX-License-Identifier: AGPL-3.0-or-later
//! The file that an X-ray becomes: from the samples, as the source gave them, to a DICOM file, or to a PNG
//! if they have 8 bits.
//!
//! The same input gives the same bytes, so that sending a file again is the same document: each time comes from the caller, and the names inside are
//! made from the keys of the image, its series and its mount. No name and no birth date is in the file.
//!
//! Follows `RadiographSavePlanner` of the Windows app, with its DICOM writer. An image of 8 bits is stored as it came; only if 0 is white in it
//! and the turning is confirmed, each value is taken from 255. [`files`] says what is filed of one X-ray, and [`write()`] makes one file.

mod dicom;
mod pair;
mod place;
mod png;
mod said;
mod set;
mod turn;
mod uid;

use std::fmt;

pub use pair::{Display, Files, Unused, files};
pub use place::{Mount, Place, Slot, view};
pub use said::AboutDisplay;

use crate::read::MAX_POINTS;

/// No clock is further from UTC.
const MAX_MINUTES_AHEAD: u16 = 14 * 60;

/// How the samples of a picture lie, as the source described them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Samples {
    /// Points in a row.
    pub width: u32,
    /// Rows, as the source announced them; none if it never said.
    pub height: Option<u32>,
    /// The rows that came.
    pub rows: u32,
    /// Where rows are missing in the middle: the first and how many.
    pub gaps: Vec<[u32; 2]>,
    /// The bits that are used of a sample.
    pub bits_per_sample: u8,
    /// The bits of a point: 8 or 16 for gray, 24 for red, green and blue.
    pub bits_per_point: u8,
    /// Which end of the values is black.
    pub black: Black,
    /// How samples of two bytes lie.
    pub byte_order: ByteOrder,
    /// Points in a meter, across and down.
    pub per_meter: Option<[u32; 2]>,
}

/// Which end of the values is black.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Black {
    /// 0 is black.
    Lowest,
    /// 0 is white.
    Highest,
}

/// How a sample of two bytes lies.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ByteOrder {
    /// The lower byte first.
    Little,
    /// The upper byte first.
    Big,
}

/// Whether the values are turned round, a setting of the device. Nothing is turned by guess.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum Turning {
    /// Not set.
    #[default]
    Off,
    /// Set, but no test image has confirmed it. Nothing is written.
    Unconfirmed,
    /// Set, and a test image showed that it comes out right.
    Confirmed,
}

/// Date and time as a clock on the wall shows them.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Local {
    /// 1 to 9999.
    pub year: u16,
    /// 1 to 12.
    pub month: u8,
    /// 1 to 31.
    pub day: u8,
    /// 0 to 23.
    pub hour: u8,
    /// 0 to 59.
    pub minute: u8,
    /// 0 to 59.
    pub second: u8,
    /// 0 to 999.
    pub millisecond: u16,
}

/// What the source said about an image ([`Source::read`]). None of it is needed.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Source {
    /// Who made the sensor.
    pub manufacturer: String,
    /// Its model.
    pub model: String,
    /// Its serial number.
    pub serial: String,
    /// What kind it is, as DICOM names them: `DIRECT`, `SCINTILLATOR`, `STORAGE` or `FILM`. Any other word is left out.
    pub detector: String,
    /// The number that the source's own software gave the image.
    pub capture_id: String,
    /// When it took the image: the clock at the sensor, and how many minutes that clock is ahead of UTC.
    pub acquired: Option<(Local, i16)>,
    /// Width and height of a point in millimeters; counts where [`Samples::per_meter`] is missing.
    pub point_mm: Option<[f64; 2]>,
    /// The bits that are really used, 1 to 16; before [`Samples::bits_per_sample`].
    pub effective_bits: Option<u8>,
    /// Whether the values follow the logarithm of the signal.
    pub is_logarithmic: bool,
    /// Whether the image isn't the sensor's original: another rendering, or changed by settings of its program.
    pub is_processed: bool,
    /// Whether the source has turned or flipped the image, or may have. The slot's own turning comes on top, so a person should be told.
    pub is_turned: bool,
    /// What was set at the X-ray unit. Typed in by a person, not measured.
    pub exposure: Exposure,
    /// Of its own picture for display.
    pub display: AboutDisplay,
}

/// The settings of the X-ray unit that are known.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Exposure {
    /// Kilovolts.
    pub kv: Option<f64>,
    /// Milliamperes.
    pub ma: Option<f64>,
    /// Seconds.
    pub seconds: Option<f64>,
    /// Dose times area, in mGy cm².
    pub dap: Option<f64>,
}

/// An image with all that its file says.
#[derive(Debug, Clone, Copy)]
pub struct Capture<'a> {
    /// How the samples lie.
    pub samples: &'a Samples,
    /// The samples, row by row from the top left, without anything between the rows.
    pub bytes: &'a [u8],
    /// Whether the values are turned round.
    pub turning: Turning,
    /// The key of this image. It names the file inside (SOP Instance UID).
    pub image: [u8; 16],
    /// The key of the series it was taken in.
    pub series: [u8; 16],
    /// Where it goes. A DICOM file needs it, as it says which teeth it shows and which way up.
    pub place: Option<&'a Place>,
    /// When the image was taken, or else received, at the practice.
    pub taken: Local,
    /// When the file is made, at the practice. Of a file that is made again, the time of the first.
    pub made: Local,
    /// What the source said.
    pub source: &'a Source,
}

/// A file, ready to be stored.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Written {
    /// What it is.
    pub format: Format,
    /// The file.
    pub bytes: Vec<u8>,
    /// The lower end of the window that is stored with the document (`WindowingMin`), 0 to 255.
    pub window_min: u8,
    /// The upper end (`WindowingMax`). 0 is "not set".
    pub window_max: u8,
    /// Whether the values were turned round.
    pub is_turned: bool,
}

/// The kind of a file.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    /// Of more than 8 bits.
    Dicom,
    /// Of 8 bits, gray or in color.
    Png,
}

impl Format {
    /// For the upload.
    pub fn mime(self) -> &'static str {
        match self {
            Self::Dicom => "application/dicom",
            Self::Png => "image/png",
        }
    }

    /// With its dot.
    pub fn extension(self) -> &'static str {
        match self {
            Self::Dicom => ".dcm",
            Self::Png => ".png",
        }
    }
}

/// Why no file was made. The image stays where it is, and a person decides.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NotWritten {
    /// Not all rows came, or the source never said how many there are.
    Incomplete,
    /// As many bytes as the description says aren't there, or more.
    WrongLength,
    /// No points, or too many.
    WrongSize,
    /// A depth that no file is made of.
    WrongDepth,
    /// 0 is white, and no turning is set for the device.
    ZeroIsWhite,
    /// The turning isn't confirmed by a test image.
    TurningNotConfirmed,
    /// More than 8 bits, but not the sensor's original.
    Processed,
    /// More than 8 bits, and where it goes doesn't say what it shows.
    Place(&'static str),
    /// More than 8 bits, and the size of a point isn't known.
    NoPointSize,
    /// A time that no clock shows.
    WrongTime,
    /// The library didn't make the PNG.
    Failed,
}

impl fmt::Display for NotWritten {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::Incomplete => "the image isn't complete: rows are missing, or nobody said how many there are",
            Self::WrongLength => "the image has another length than its description says",
            Self::WrongSize => "the image has no points, or too many",
            Self::WrongDepth => "the image has a depth that no file is made of",
            Self::ZeroIsWhite => "0 is white in this image, and turning isn't set for the device",
            Self::TurningNotConfirmed => "turning is set for the device, but no test image has confirmed it",
            Self::Processed => "the image has more than 8 bits, but isn't the sensor's original",
            Self::Place(why) => why,
            Self::NoPointSize => "the image has no resolution",
            Self::WrongTime => "a date or time that can't be",
            Self::Failed => "the PNG couldn't be made",
        })
    }
}

impl std::error::Error for NotWritten {}

/// Makes the file: DICOM of gray with more than 8 bits, and PNG of 8 bits, gray or in color.
pub fn write(capture: &Capture) -> Result<Written, NotWritten> {
    let s = capture.samples;
    if !matches!((s.bits_per_sample, s.bits_per_point), (9..=16, 16) | (8, 8 | 24)) {
        return Err(NotWritten::WrongDepth);
    }
    if s.height != Some(s.rows) || !s.gaps.is_empty() {
        return Err(NotWritten::Incomplete);
    }
    let points = u64::from(s.width) * u64::from(s.rows);
    if points == 0 || points > MAX_POINTS || s.width > u16::MAX.into() || s.rows > u16::MAX.into() {
        return Err(NotWritten::WrongSize);
    }
    if capture.bytes.len() as u64 != points * u64::from(s.bits_per_point / 8) {
        return Err(NotWritten::WrongLength);
    }
    match (capture.turning, s.black) {
        // The setting is about images with more than 8 bits. One of 8 in which 0 is black goes its way: until a test image has passed, all are taken
        // so.
        (Turning::Unconfirmed, black) if s.bits_per_sample > 8 || black == Black::Highest => return Err(NotWritten::TurningNotConfirmed),
        (Turning::Off, Black::Highest) => return Err(NotWritten::ZeroIsWhite),
        _ => {}
    }
    if s.bits_per_sample == 8 { png::write(capture) } else { dicom::write(capture) }
}

impl Local {
    /// What a database says for "never".
    const NEVER: Self = Self { year: 1, month: 1, day: 1, hour: 0, minute: 0, second: 0, millisecond: 0 };

    fn is_sound(&self) -> bool {
        let is_leap = self.year.is_multiple_of(4) && (!self.year.is_multiple_of(100) || self.year.is_multiple_of(400));
        let days = match self.month {
            1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
            4 | 6 | 9 | 11 => 30,
            2 => 28 + u8::from(is_leap),
            _ => 0,
        };
        let is_day = (1..=9999).contains(&self.year) && (1..=days).contains(&self.day);
        is_day && self.hour < 24 && self.minute < 60 && self.second < 60 && self.millisecond < 1000
    }

    /// `yyyyMMdd`.
    fn date(&self) -> String {
        format!("{:04}{:02}{:02}", self.year, self.month, self.day)
    }

    /// `HHmmss`.
    fn time(&self) -> String {
        format!("{:02}{:02}{:02}", self.hour, self.minute, self.second)
    }

    /// `HHmmss.fff`.
    fn exact_time(&self) -> String {
        format!("{}.{:03}", self.time(), self.millisecond)
    }
}

#[cfg(test)]
mod elements;
#[cfg(test)]
mod tests;
