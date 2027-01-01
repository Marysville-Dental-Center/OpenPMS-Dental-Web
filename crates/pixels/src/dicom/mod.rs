// SPDX-License-Identifier: AGPL-3.0-or-later
//! DICOM files, read as the Windows app opens them: the gray values of the first frame. Taken over from the OpenPMS API's reader, which was written
//! after `DicomImageReader` and `DicomFrameDecoders` and the standard (NEMA PS3.3, PS3.5, PS3.6, PS3.10). Every length is checked against the bytes that
//! are there, and the size of the picture against the limit before there is room made for it.

use crate::{Kind, MAX_POINTS, NotRead, Values};

mod frames;
mod parser;
mod pixels;
mod source;
#[cfg(test)]
mod tests;

const MAX_SEQUENCE_DEPTH: usize = 16;
const UNDEFINED: u32 = 0xFFFF_FFFF;
const ITEM: u32 = 0xFFFE_E000;
const ITEM_END: u32 = 0xFFFE_E00D;
const SEQUENCE_END: u32 = 0xFFFE_E0DD;

/// Every VR of PS3.5 table 6.2-1.
const VRS: [&[u8; 2]; 34] = [
    b"AE", b"AS", b"AT", b"CS", b"DA", b"DS", b"DT", b"FL", b"FD", b"IS", b"LO", b"LT", b"OB", b"OD", b"OF", b"OL", b"OV", b"OW", b"PN", b"SH",
    b"SL", b"SQ", b"SS", b"ST", b"SV", b"TM", b"UC", b"UI", b"UL", b"UN", b"UR", b"US", b"UT", b"UV",
];
/// Those with two reserved bytes and a length of 32 bits.
const LONG_VRS: [&[u8; 2]; 13] = [b"OB", b"OD", b"OF", b"OL", b"OV", b"OW", b"SQ", b"SV", b"UC", b"UN", b"UR", b"UT", b"UV"];

/// The gray values (`BitmapDicom`). MONOCHROME1 is not inverted, as there. `bits_stored` is 8, 12 or 16: values of another depth
/// are moved up to the next.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Raw {
    pub width: u32,
    pub height: u32,
    pub bits_allocated: u16,
    pub bits_stored: u16,
    pub values: Vec<u16>,
}

/// The first frame of the file, in the depth that the file says; fewer than 8 bits are moved up to 8.
pub(crate) fn raw(bytes: &[u8]) -> Result<crate::read::Raw, NotRead> {
    let (raw, said) = parser::Parser::new(bytes).read(MAX_POINTS)?;
    let up = match said.stored {
        Some(stored @ 9..=16) if raw.bits_allocated == 16 => raw.bits_stored.saturating_sub(stored),
        _ => 0,
    };
    let values = if raw.bits_allocated == 16 {
        Values::Sixteen(raw.values.into_iter().map(|v| v >> up).collect())
    } else {
        Values::Eight(raw.values.into_iter().map(|v| v as u8).collect())
    };
    Ok(crate::read::Raw {
        width: raw.width,
        height: raw.height,
        samples: 1,
        values,
        bits_stored: (raw.bits_stored - up) as u8,
        is_negative: said.photometric == b"MONOCHROME1",
        kind: Kind::Dicom,
        point_mm: said.spacing,
    })
}

/// The gray values alone, of no more than `max_pixels`.
#[cfg(test)]
fn read(bytes: &[u8], max_pixels: u64) -> Result<Raw, NotRead> {
    parser::Parser::new(bytes).read(max_pixels).map(|(raw, _)| raw)
}

fn refused<T>(why: &'static str) -> Result<T, NotRead> {
    Err(NotRead::Unreadable(why))
}

/// Among others: a length past the end of the file.
fn damaged<T>() -> Result<T, NotRead> {
    refused("a DICOM file that is damaged")
}

/// Without the padding: spaces, or a NUL.
fn trimmed(mut b: &[u8]) -> &[u8] {
    while let [b' ' | 0, rest @ ..] = b {
        b = rest;
    }
    while let [rest @ .., b' ' | 0] = b {
        b = rest;
    }
    b
}
