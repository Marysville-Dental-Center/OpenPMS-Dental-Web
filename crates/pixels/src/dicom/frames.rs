// SPDX-License-Identifier: AGPL-3.0-or-later
//! What packed frames hold (`DicomFrameDecoders.cs`): RLE Lossless (PS3.5 annex G), JPEG, and frames that are
//! only put into fragments.

use std::borrow::Cow;

use super::pixels::{Info, Photometric};
use super::{NotRead, damaged, refused};
use crate::jpeg::{MOST_POINTS_IN_A_BYTE, decode, next_marker};

/// Of a JPEG. Each goes over the whole picture, and a few bytes can stand for one.
const MAX_SCANS: u32 = 32;
const RLE_HEADER: usize = 64;

#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) enum Packing {
    Rle,
    Jpeg,
    /// Encapsulated Uncompressed.
    None,
}

/// The pixels as an uncompressed file would have them, and how they are written. `info` was checked, its size against the limit too.
pub(super) fn unpack<'a>(packing: Packing, frame: Cow<'a, [u8]>, info: &Info) -> Result<(Cow<'a, [u8]>, Info), NotRead> {
    match packing {
        Packing::None => Ok((frame, *info)),
        Packing::Rle => Ok((rle(&frame, info)?.into(), Info { planar: 0, ..*info })),
        Packing::Jpeg => jpeg(&frame, info).map(|(b, i)| (b.into(), i)),
    }
}

/// One segment for each byte of a sample, the upper one first, and in it that byte of every pixel.
fn rle(frame: &[u8], info: &Info) -> Result<Vec<u8>, NotRead> {
    if matches!(info.photometric, Photometric::Ybr422 | Photometric::YbrPacked) {
        return refused("a DICOM file with colors of a kind that is not read here");
    }
    let per_sample = usize::from(info.allocated / 8);
    let segments = usize::from(info.samples) * per_sample;
    let count = usize::from(info.rows) * usize::from(info.columns);
    let word = |i: usize| frame.get(4 * i..4 * i + 4).map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]) as usize);
    if frame.len() < RLE_HEADER || word(0) != Some(segments) {
        return damaged();
    }
    let mut parts = Vec::with_capacity(segments);
    for i in 1..=segments {
        let end = if i == segments { Some(frame.len()) } else { word(i + 1) };
        let part = word(i).zip(end).filter(|(from, to)| *from >= RLE_HEADER && from < to);
        let Some(part) = part.and_then(|(from, to)| frame.get(from..to)) else { return damaged() };
        // Two bytes are 128 pixels at most: so a small file is refused before there is room for a large picture.
        if part.len() < 2 * count.div_ceil(128) {
            return damaged();
        }
        parts.push(part);
    }
    let mut out = vec![0; count * segments];
    for (i, part) in parts.into_iter().enumerate() {
        let start = i - i % per_sample + (per_sample - 1 - i % per_sample);
        unpack_segment(part, out.iter_mut().skip(start).step_by(segments))?;
    }
    Ok(out)
}

/// Runs (PS3.5 G.3.2) until every pixel has its byte; what comes after them is padding.
fn unpack_segment<'a>(mut runs: &[u8], mut to: impl ExactSizeIterator<Item = &'a mut u8>) -> Result<(), NotRead> {
    while to.len() > 0 {
        let Some((n, rest)) = runs.split_first() else { return damaged() };
        runs = rest;
        match *n {
            n @ 0..=127 => {
                let Some((these, rest)) = runs.split_at_checked(usize::from(n) + 1) else { return damaged() };
                // The bytes first: what is taken from `to` and has none would be lost.
                these.iter().zip(&mut to).for_each(|(b, to)| *to = *b);
                runs = rest;
            }
            128 => {}
            n => {
                let Some((b, rest)) = runs.split_first() else { return damaged() };
                (&mut to).take(257 - usize::from(n)).for_each(|to| *to = *b);
                runs = rest;
            }
        }
    }
    Ok(())
}

/// The stream's own colors are turned into RGB, whatever the file calls them.
fn jpeg(frame: &[u8], info: &Info) -> Result<(Vec<u8>, Info), NotRead> {
    if info.photometric == Photometric::Palette {
        return refused("a DICOM file with a color table over a JPEG, which is not read here");
    }
    check_jpeg(frame, info)?;
    let count = usize::from(info.rows) * usize::from(info.columns);
    if count > MOST_POINTS_IN_A_BYTE * frame.len() {
        return damaged();
    }
    // It fits: 1 or 3.
    let out = decode(frame, info.columns, info.rows, info.samples as u8).ok_or(NotRead::Unreadable("a DICOM file whose JPEG cannot be read"))?;
    let photometric = if info.samples == 3 { Photometric::Rgb } else { info.photometric };
    Ok((out, Info { photometric, planar: 0, allocated: 8, stored: 8, high: 7, signed: 0, ..*info }))
}

/// The markers of the stream (ITU-T T.81 B.1 and B.2) before any pixel is made: the size and samples that the file says,
/// Huffman coding with 8 bits, not too many scans, and an end.
fn check_jpeg(b: &[u8], info: &Info) -> Result<(), NotRead> {
    if !b.starts_with(&[0xFF, 0xD8]) {
        return damaged();
    }
    let (mut at, mut has_frame, mut scans) = (2, false, 0);
    loop {
        let Some((marker, body)) = next_marker(b, at) else { return damaged() };
        at = body;
        // Those that a decoder passes by, whatever they hold.
        let is_passed = matches!(marker, 0xE0..=0xEF | 0xFE | 0xDC);
        match marker {
            0xD9 => break,
            0x01 => continue,
            0xC0..=0xCF | 0xDA | 0xDB | 0xDD => {}
            _ if is_passed => {}
            0xDE.. => return refused("a DICOM file with a kind of JPEG that is not read here"),
            _ => return damaged(),
        }
        let Some(length) = b.get(at..at + 2).map(|l| usize::from(u16::from_be_bytes([l[0], l[1]]))) else {
            return damaged();
        };
        if length < 2 {
            if is_passed {
                at += 2;
                continue;
            }
            return damaged();
        }
        let Some(segment) = b.get(at + 2..at + length) else { return damaged() };
        at += length;
        match marker {
            0xC4 | 0xCC => {}
            0xC0..=0xCF => {
                let expected = [&[8][..], &info.rows.to_be_bytes(), &info.columns.to_be_bytes()].concat();
                let fits = segment.starts_with(&expected) && segment.get(5).is_some_and(|n| u16::from(*n) == info.samples);
                if has_frame || !matches!(marker, 0xC0..=0xC2) || !fits {
                    return damaged();
                }
                has_frame = true;
            }
            0xDA => {
                scans += 1;
                if !has_frame {
                    return damaged();
                }
                if scans > MAX_SCANS {
                    return refused("a DICOM file whose JPEG has too many scans");
                }
            }
            _ => {}
        }
    }
    if has_frame && scans > 0 { Ok(()) } else { damaged() }
}
