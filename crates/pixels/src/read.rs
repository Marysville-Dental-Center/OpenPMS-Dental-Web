// SPDX-License-Identifier: AGPL-3.0-or-later
//! From the bytes of a stored file to its image.

use std::fmt;

use crate::{Image, Kind, Values, bmp, gif, jpeg, png};

/// The most points an image may have, 8192 by 8192: as the Windows app's limit for DICOM.
pub const MAX_POINTS: u64 = 1 << 26;

/// Why there is no image. The reasons hold nothing of the file, so they can be logged.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NotRead {
    /// Damaged, or a kind of file that isn't read here.
    Unreadable(&'static str),
    /// More points than [`MAX_POINTS`].
    TooLarge,
    /// A PNG or JPEG in color or partly see-through. The viewer shows gray images only; a browser can show this file itself.
    NotGray,
}

impl fmt::Display for NotRead {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::Unreadable(why) => why,
            Self::TooLarge => "the image has more points than the limit",
            Self::NotGray => "the image isn't gray",
        })
    }
}

impl std::error::Error for NotRead {}

/// Reads a stored file: PNG, JPEG, GIF or BMP. The bytes decide what it is, not its name.
pub fn read(bytes: &[u8]) -> Result<Image, NotRead> {
    // The libraries below aren't known to panic. If one does, one image is missing, not the answers to everybody else.
    std::panic::catch_unwind(|| read_kind(bytes)).unwrap_or(Err(NotRead::Unreadable("a file that a library failed at")))
}

/// What a file holds, in gray or in color.
pub(crate) struct Raw {
    pub width: u32,
    pub height: u32,
    /// For each point: gray, or red, green and blue. With an opacity behind them it is 2 or 4.
    pub samples: u8,
    pub values: Values,
    pub bits_stored: u8,
    pub is_negative: bool,
    pub kind: Kind,
    pub point_mm: Option<[f32; 2]>,
}

fn read_kind(bytes: &[u8]) -> Result<Image, NotRead> {
    let Raw { width, height, samples, values, bits_stored, is_negative, kind, point_mm } = raw(bytes)?;
    let values = match (values, samples) {
        (values, 1) => values,
        (Values::Eight(v), 2) => Values::Eight(only_gray(&v, |[_, opacity]| *opacity == 255)?),
        (Values::Eight(v), 3) => Values::Eight(only_gray(&v, |[r, g, b]| r == g && g == b)?),
        (Values::Eight(v), 4) => Values::Eight(only_gray(&v, |[r, g, b, opacity]| r == g && g == b && *opacity == 255)?),
        _ => return Err(NotRead::NotGray),
    };
    Ok(Image { width, height, values, bits_stored, is_negative, kind, point_mm })
}

pub(crate) fn raw(bytes: &[u8]) -> Result<Raw, NotRead> {
    if bytes.starts_with(png::SIGNATURE) {
        png::read(bytes)
    } else if bytes.starts_with(jpeg::START) {
        jpeg::read(bytes)
    } else if gif::STARTS.iter().any(|s| bytes.starts_with(s)) {
        gif::read(bytes)
    } else if bytes.starts_with(bmp::START) {
        bmp::read(bytes)
    } else {
        Err(NotRead::Unreadable("a file of a kind that isn't read here"))
    }
}

/// How many points, if the limit allows them.
pub(crate) fn points(width: u32, height: u32) -> Result<usize, NotRead> {
    let count = u64::from(width) * u64::from(height);
    if count > MAX_POINTS { Err(NotRead::TooLarge) } else { Ok(count as usize) }
}

/// The gray of points with red, green and blue, and of those with an opacity too, if none has a color and none is see-through.
fn only_gray<const N: usize>(points: &[u8], is_gray: fn(&[u8; N]) -> bool) -> Result<Vec<u8>, NotRead> {
    points.as_chunks::<N>().0.iter().map(|p| if is_gray(p) { Ok(p[0]) } else { Err(NotRead::NotGray) }).collect()
}
