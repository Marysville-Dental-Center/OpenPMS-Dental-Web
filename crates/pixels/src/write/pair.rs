// SPDX-License-Identifier: AGPL-3.0-or-later
//! What is filed of one X-ray: its file alone, or the original with the source's own picture for display beside it.

use std::fmt;

use super::{Capture, Format, NotWritten, Written, png, write};

/// The source's own picture for display: gray, a byte for each point, 0 is black.
#[derive(Debug, Clone, Copy)]
pub struct Display<'a> {
    /// Points in a row.
    pub width: u32,
    /// Its rows.
    pub height: u32,
    /// Row by row from the top left, without anything between the rows.
    pub bytes: &'a [u8],
}

/// The files of one X-ray, each with its role in `fileCapture` of the API.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Files {
    /// One file, which goes to the place.
    Single {
        /// The file.
        file: Written,
        /// Why there is no pair although there is a picture for display. For the log.
        unused: Option<Unused>,
    },
    /// Both or none are filed.
    Pair {
        /// The sensor's own values, in a category of its own.
        original: Written,
        /// What goes to the place.
        display: Written,
    },
}

/// Why a picture for display isn't used. The X-ray is filed without it: no image waits because of it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Unused {
    /// The X-ray has 8 bits itself.
    NotNeeded,
    /// It is scaled, cropped or turned without a word, so both wouldn't show the same.
    OtherSize,
    /// Its bytes don't fit its size, or what the source says about it doesn't, or can't be understood.
    Wrong,
    /// The library didn't make the PNG.
    Failed,
}

impl fmt::Display for Unused {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::NotNeeded => "the X-ray has 8 bits itself",
            Self::OtherSize => "the picture for display has another size than the X-ray",
            Self::Wrong => "the picture for display isn't as its description says",
            Self::Failed => "the PNG of the picture for display couldn't be made",
        })
    }
}

/// Makes the files of an X-ray. An error says that a person must look: nothing is filed, and the helper keeps the image. `display` is the picture for
/// display if the source gave one and the office files pairs, that is, if there is a category for originals.
pub fn files(capture: &Capture, display: Option<&Display>) -> Result<Files, NotWritten> {
    let file = write(capture)?;
    let made = match display {
        None => return Ok(Files::Single { file, unused: None }),
        Some(_) if file.format != Format::Dicom => Err(Unused::NotNeeded),
        Some(display) => shown(capture, display),
    };
    Ok(match made {
        Ok(display) => Files::Pair { original: file, display },
        Err(unused) => Files::Single { file, unused: Some(unused) },
    })
}

/// By the rules of `DisplayDibCheck`.
fn shown(capture: &Capture, display: &Display) -> Result<Written, Unused> {
    let (s, said) = (capture.samples, &capture.source.display);
    let (size, per_meter) = match said.degrees {
        0 | 180 => ([s.width, s.rows], s.per_meter),
        90 | 270 => ([s.rows, s.width], s.per_meter.map(|[across, down]| [down, across])),
        _ => return Err(Unused::Wrong),
    };
    if [display.width, display.height] != size {
        return Err(Unused::OtherSize);
    }
    if said.is_doubtful || said.size.is_some_and(|said| said != size) {
        return Err(Unused::Wrong);
    }
    // It has as many points as the X-ray, whose size was checked.
    if display.bytes.len() as u64 != u64::from(display.width) * u64::from(display.height) {
        return Err(Unused::Wrong);
    }
    let bytes = png::gray(display.width, display.height, per_meter, display.bytes).map_err(|_| Unused::Failed)?;
    Ok(Written { format: Format::Png, bytes, window_min: 0, window_max: 0, is_turned: false })
}
