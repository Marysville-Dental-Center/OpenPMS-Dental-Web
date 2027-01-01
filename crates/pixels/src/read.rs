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

/// Reads a PNG, JPEG, GIF (its first picture) or BMP with all its colors. What the file says about turning it is left aside, as the Windows app does.
pub fn colors(bytes: &[u8]) -> Result<Colors, NotRead> {
    if !is_picture(bytes) {
        return Err(NotRead::Unreadable("neither a PNG, a JPEG, a GIF nor a BMP"));
    }
    // As in `read`.
    std::panic::catch_unwind(|| read_colors(bytes)).unwrap_or(Err(NotRead::Unreadable("a file that a library failed at")))
}

fn is_picture(bytes: &[u8]) -> bool {
    let starts = [png::SIGNATURE, jpeg::START, bmp::START].into_iter().chain(gif::STARTS);
    starts.into_iter().any(|start| bytes.starts_with(start))
}

/// How many points the file counts to an inch, to the right and down: what makes its size on paper. 96 where it says nothing, as for the Windows app.
/// None: not a picture, or a JPEG that says it in a camera's way, which isn't read here.
pub fn per_inch(bytes: &[u8]) -> Option<[f32; 2]> {
    const SCREEN: [f32; 2] = [96.0; 2];
    /// An inch in meters.
    const INCH: f32 = 0.0254;
    let of = |two: [f32; 2]| if two.iter().all(|one| *one > 0.0) { two } else { SCREEN };
    if bytes.starts_with(png::SIGNATURE) {
        let mut at = png::SIGNATURE.len();
        loop {
            let length = u32::from_be_bytes(*bytes.get(at..)?.first_chunk()?) as usize;
            let kind = bytes.get(at + 4..at + 8)?;
            if kind == b"pHYs" {
                let side = |from: usize| Some(u32::from_be_bytes(*bytes.get(at + from..)?.first_chunk()?) as f32 * INCH);
                // Any other unit only says how the sides of a point go together.
                return Some(if *bytes.get(at + 16)? == 1 { of([side(8)?, side(12)?]) } else { SCREEN });
            }
            if kind == b"IDAT" {
                return Some(SCREEN);
            }
            at = at.checked_add(length)?.checked_add(12)?;
        }
    }
    if bytes.starts_with(jpeg::START) {
        let mut at = 2;
        loop {
            let &[0xFF, kind, high, low] = bytes.get(at..)?.first_chunk()? else { return None };
            let data = bytes.get(at + 4..)?;
            match kind {
                0xE0 if data.starts_with(b"JFIF\0") => {
                    let side = |from: usize| Some(f32::from(u16::from_be_bytes(*data.get(from..)?.first_chunk()?)));
                    let two = [side(8)?, side(10)?];
                    return Some(match data.get(7)? {
                        1 => of(two),
                        2 => of(two.map(|one| one * 2.54)),
                        _ => SCREEN,
                    });
                }
                0xE1 if data.starts_with(b"Exif\0") => return None,
                0xC0..=0xDA if kind != 0xC4 && kind != 0xC8 && kind != 0xCC => return Some(SCREEN),
                _ => at += 2 + usize::from(u16::from_be_bytes([high, low])),
            }
        }
    }
    if bytes.starts_with(bmp::START) {
        let side = |from: usize| Some(i32::from_le_bytes(*bytes.get(from..)?.first_chunk()?) as f32 * INCH);
        return Some(of([side(38)?, side(42)?]));
    }
    gif::STARTS.iter().any(|start| bytes.starts_with(start)).then_some(SCREEN)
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
    fn a_file_says_how_large_it_is_on_paper() {
        type Chunk<'a> = (&'a [u8], &'a [u8]);
        let png = |chunks: &[Chunk]| {
            let chunk = |(kind, data): &Chunk| [&(data.len() as u32).to_be_bytes(), *kind, *data, &[0; 4]].concat();
            [png::SIGNATURE, &chunks.iter().flat_map(chunk).collect::<Vec<_>>()].concat()
        };
        let (head, end): (Chunk, Chunk) = ((b"IHDR", &[0; 13]), (b"IDAT", b""));
        // 11811 points to a meter are 300 to an inch.
        let meter = [&11_811_u32.to_be_bytes()[..], &7_874_u32.to_be_bytes(), &[1]].concat();
        let near = |bytes: &[u8]| per_inch(bytes).map(|two| two.map(f32::round));
        assert_eq!(near(&png(&[head, (b"pHYs", &meter), end])), Some([300.0, 200.0]));
        let ratio = [&meter[..8], &[0]].concat();
        for file in [png(&[head, end]), png(&[head, (b"pHYs", &ratio), end]), png(&[head, (b"pHYs", &[0, 0, 0, 0, 0, 0, 0, 0, 1]), end])] {
            assert_eq!(per_inch(&file), Some([96.0; 2]));
        }
        let jfif = |unit: u8| [&b"\xFF\xD8\xFF\xFE\0\x04hi\xFF\xE0\0\x10JFIF\0\x01\x02"[..], &[unit, 0, 200, 0, 100, 0, 0]].concat();
        assert_eq!(per_inch(&jfif(1)), Some([200.0, 100.0]));
        assert_eq!(per_inch(&jfif(2)), Some([508.0, 254.0]));
        assert_eq!(per_inch(&jfif(0)), Some([96.0; 2]));
        assert_eq!(per_inch(b"\xFF\xD8\xFF\xC0\0\x0B"), Some([96.0; 2]));
        assert_eq!(per_inch(b"\xFF\xD8\xFF\xE1\0\x10Exif\0\0"), None, "a camera's way");
        let mut bmp = [0; 54];
        bmp[..2].copy_from_slice(b"BM");
        assert_eq!(per_inch(&bmp), Some([96.0; 2]));
        bmp[38..42].copy_from_slice(&3_937_i32.to_le_bytes());
        bmp[42..46].copy_from_slice(&3_937_i32.to_le_bytes());
        assert_eq!(near(&bmp), Some([100.0; 2]));
        assert_eq!(per_inch(b"GIF89a"), Some([96.0; 2]));
        for bad in [&b""[..], b"text", png::SIGNATURE, b"\xFF\xD8\xFF", b"BM"] {
            assert_eq!(per_inch(bad), None, "{bad:?}");
        }
    }

    #[test]
    fn other_files_are_no_pictures_for_paper() {
        for bad in [&b"GIF89a"[..], b"", b"BM", b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff"] {
            assert!(matches!(colors(bad), Err(NotRead::Unreadable(_))), "{bad:?}");
        }
    }
}
