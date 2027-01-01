// SPDX-License-Identifier: AGPL-3.0-or-later
//! From the bytes of a stored file to its image.

use std::fmt;

use crate::{Image, jpeg, png};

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

/// Reads a stored file: PNG or JPEG. The bytes decide what it is, not its name.
pub fn read(bytes: &[u8]) -> Result<Image, NotRead> {
    // The libraries below aren't known to panic. If one does, one image is missing, not the answers to everybody else.
    std::panic::catch_unwind(|| read_kind(bytes)).unwrap_or(Err(NotRead::Unreadable("a file that a library failed at")))
}

fn read_kind(bytes: &[u8]) -> Result<Image, NotRead> {
    if bytes.starts_with(png::SIGNATURE) {
        png::read(bytes)
    } else if bytes.starts_with(jpeg::START) {
        jpeg::read(bytes)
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
pub(crate) fn only_gray<const N: usize>(points: &[u8], is_gray: fn(&[u8; N]) -> bool) -> Result<Vec<u8>, NotRead> {
    points.as_chunks::<N>().0.iter().map(|p| if is_gray(p) { Ok(p[0]) } else { Err(NotRead::NotGray) }).collect()
}
