// SPDX-License-Identifier: AGPL-3.0-or-later
//! From the bytes of a stored file to its image.

use std::fmt;

use crate::{Image, Kind, Values, bmp, dicom, gif, jpeg, png};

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

/// Reads a stored file: DICOM, of which colors become gray and only the first frame is read, PNG, JPEG, GIF or BMP. The bytes decide what it is,
/// not its name.
pub fn read(bytes: &[u8]) -> Result<Image, NotRead> {
    // The libraries below aren't known to panic. If one does, one image is missing, not the answers to everybody else.
    std::panic::catch_unwind(|| read_kind(bytes)).unwrap_or(Err(NotRead::Unreadable("a file that a library failed at")))
}

/// A picture for a paper.
#[derive(Debug, PartialEq, Eq)]
pub struct Colors {
    /// Width in points.
    pub width: u32,
    /// Height in points.
    pub height: u32,
    /// Row by row: red, green, blue and opacity, a byte each.
    pub points: Vec<u8>,
}

/// Reads a PNG or JPEG with all its colors. What the file says about turning it is left aside, as the Windows app does.
pub fn colors(bytes: &[u8]) -> Result<Colors, NotRead> {
    if !bytes.starts_with(png::SIGNATURE) && !bytes.starts_with(jpeg::START) {
        return Err(NotRead::Unreadable("neither a PNG nor a JPEG"));
    }
    // As in `read`.
    std::panic::catch_unwind(|| read_colors(bytes)).unwrap_or(Err(NotRead::Unreadable("a file that a library failed at")))
}

fn read_colors(bytes: &[u8]) -> Result<Colors, NotRead> {
    let Raw { width, height, samples, values, bits_stored, .. } = raw(bytes)?;
    let values = match values {
        Values::Eight(values) => values,
        Values::Sixteen(values) => values.into_iter().map(|value| (value >> bits_stored.saturating_sub(8)).min(255) as u8).collect(),
    };
    let points: Vec<u8> = match samples {
        1 => values.iter().flat_map(|&gray| [gray, gray, gray, 255]).collect(),
        2 => values.as_chunks::<2>().0.iter().flat_map(|&[gray, opacity]| [gray, gray, gray, opacity]).collect(),
        3 => values.as_chunks::<3>().0.iter().flat_map(|&[red, green, blue]| [red, green, blue, 255]).collect(),
        4 => values,
        _ => return Err(NotRead::Unreadable("a picture of an unknown kind")),
    };
    Ok(Colors { width, height, points })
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
    if bytes.get(128..132) == Some(b"DICM") {
        dicom::raw(bytes)
    } else if bytes.starts_with(png::SIGNATURE) {
        png::read(bytes)
    } else if bytes.starts_with(jpeg::START) {
        jpeg::read(bytes)
    } else if gif::STARTS.iter().any(|s| bytes.starts_with(s)) {
        gif::read(bytes)
    } else if bytes.starts_with(bmp::START) {
        bmp::read(bytes)
    } else {
        // Some writers left the mark out.
        dicom::raw(bytes)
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

#[cfg(test)]
mod tests {
    use super::*;
    use ::png::{BitDepth, ColorType, Encoder};

    fn png(color: ColorType, depth: BitDepth, data: &[u8]) -> Vec<u8> {
        let mut out = Vec::new();
        let mut encoder = Encoder::new(&mut out, 2, 1);
        encoder.set_color(color);
        encoder.set_depth(depth);
        encoder.write_header().and_then(|mut writer| writer.write_image_data(data)).unwrap();
        out
    }

    #[test]
    fn each_kind_of_point_gets_four_values() {
        let points = |file: &[u8]| colors(file).map(|read| (read.width, read.height, read.points));
        let good = |values: &[u8]| Ok((2, 1, values.to_vec()));
        assert_eq!(points(&png(ColorType::Rgb, BitDepth::Eight, &[1, 2, 3, 4, 5, 6])), good(&[1, 2, 3, 255, 4, 5, 6, 255]));
        assert_eq!(points(&png(ColorType::Rgba, BitDepth::Eight, &[1, 2, 3, 0, 4, 5, 6, 9])), good(&[1, 2, 3, 0, 4, 5, 6, 9]));
        assert_eq!(points(&png(ColorType::Grayscale, BitDepth::Eight, &[7, 8])), good(&[7, 7, 7, 255, 8, 8, 8, 255]));
        assert_eq!(points(&png(ColorType::GrayscaleAlpha, BitDepth::Eight, &[7, 50, 8, 60])), good(&[7, 7, 7, 50, 8, 8, 8, 60]));
        assert_eq!(points(&png(ColorType::Grayscale, BitDepth::Sixteen, &[7, 1, 8, 2])), good(&[7, 7, 7, 255, 8, 8, 8, 255]));
    }

    #[test]
    fn other_files_are_no_pictures_for_paper() {
        for bad in [&b"GIF89a"[..], b"", b"BM", b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff"] {
            assert!(matches!(colors(bad), Err(NotRead::Unreadable(_))), "{bad:?}");
        }
    }
}
