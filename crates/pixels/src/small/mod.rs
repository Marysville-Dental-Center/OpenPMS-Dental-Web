// SPDX-License-Identifier: AGPL-3.0-or-later
//! The whole image smaller, for a mount, a list or a page that isn't the viewer: with the brightness, contrast and filters that are saved for it, but
//! not turned, flipped or cropped (docs/web-server.md, "Pictures").
//!
//! In the order of the Windows app (`ImageAdjust`, `ApplyColorSettings`): everything is done to the image in its full size, and only then is it made
//! smaller. So a small picture shows what the large one shows.

mod filter;
mod shrink;
#[cfg(test)]
mod tests;

use image::ExtendedColorType;
use image::codecs::jpeg::JpegEncoder;

use crate::read::{MAX_POINTS, Raw, raw};
use crate::{Black, ByteOrder, Kind, NotRead, Samples, Values};
use filter::{Plane, blur_away, contrast, each, half_to_even, median};

/// The longest side that is made.
pub const MAX_LONGEST: u32 = 4096;
const QUALITY: u8 = 90;

/// How an image is shown: what is saved with its document, and in the row of its filters if it has one. [`Look::default`] changes nothing.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Look {
    /// The darkest gray shown (`WindowingMin`), 0 to 255 whatever the image's depth.
    pub window_min: i32,
    /// The brightest (`WindowingMax`). 0 is "not set".
    pub window_max: i32,
    /// 1 changes nothing; above it the middle grays are brighter.
    pub gamma: f64,
    /// 0 to 100.
    pub sharpen: i32,
    /// Against noise.
    pub smooth: Smooth,
    /// Stretches the contrast of each part by itself.
    pub is_auto_contrast: bool,
    /// Black and white change places.
    pub is_inverted: bool,
}

/// How strongly noise is taken away: each point becomes the middle one of those around it.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum Smooth {
    /// Not at all.
    #[default]
    Off,
    /// Of 3 by 3 points.
    Low,
    /// Of 5 by 5 points.
    High,
}

/// The small picture.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Small {
    /// JPEG, or PNG if the image is partly see-through.
    pub bytes: Vec<u8>,
    /// `image/jpeg` or `image/png`.
    pub mime: &'static str,
    /// Points in a row of the real image.
    pub width: u32,
    /// Its rows.
    pub height: u32,
}

impl Look {
    /// Whether an image of 8 bits that isn't DICOM looks as it is stored.
    pub fn is_as_stored(&self) -> bool {
        let has_window = self.window_max != 0 && (self.window_min > 0 || self.window_max < 255);
        let has_gamma = self.gamma > 0.0 && (self.gamma - 1.0).abs() >= 0.005;
        !(has_window || has_gamma || self.sharpen > 0 || self.smooth != Smooth::Off || self.is_auto_contrast || self.is_inverted)
    }
}

impl Default for Look {
    fn default() -> Self {
        Self { window_min: 0, window_max: 0, gamma: 1.0, sharpen: 0, smooth: Smooth::Off, is_auto_contrast: false, is_inverted: false }
    }
}

/// Makes the small picture of a stored file, in gray or in color. Its longer side has `longest` points, but never more than the image itself, nor
/// more than [`MAX_LONGEST`].
pub fn small(bytes: &[u8], longest: u32, look: &Look) -> Result<Small, NotRead> {
    // As in `read`.
    std::panic::catch_unwind(|| make(bytes, longest.min(MAX_LONGEST), look)).unwrap_or(Err(NotRead::Unreadable("a file that a library failed at")))
}

/// The same with every point of the image, for a file that leaves the program. It takes up to eight bytes of memory for each point.
pub fn whole(bytes: &[u8], look: &Look) -> Result<Small, NotRead> {
    std::panic::catch_unwind(|| make(bytes, u32::MAX, look)).unwrap_or(Err(NotRead::Unreadable("a file that a library failed at")))
}

/// The small picture of samples of which no file was made yet, as also of an image with missing rows. More than 8 bits are shown from their darkest to their
/// brightest value. `is_turned`: the device's setting turns the values round.
pub fn preview(samples: &Samples, bytes: &[u8], is_turned: bool, longest: u32) -> Result<Small, NotRead> {
    let rows = samples.gaps.iter().fold(samples.rows, |all, [_, missing]| all.saturating_add(*missing));
    let points = u64::from(samples.width) * u64::from(rows);
    if points == 0 || points > MAX_POINTS {
        return Err(NotRead::TooLarge);
    }
    if bytes.len() as u64 != points * u64::from(samples.bits_per_point / 8) {
        return Err(NotRead::Unreadable("samples of another length"));
    }
    let values = match samples.bits_per_point {
        8 | 24 => bytes.to_vec(),
        16 => stretched(bytes, samples.byte_order),
        _ => return Err(NotRead::Unreadable("samples of another depth")),
    };
    let look = Look { is_inverted: is_turned || samples.black == Black::Highest, ..Look::default() };
    let raw = Raw {
        width: samples.width,
        height: rows,
        samples: if samples.bits_per_point == 24 { 3 } else { 1 },
        values: Values::Eight(values),
        bits_stored: 8,
        is_negative: false,
        kind: Kind::Picture,
        point_mm: None,
    };
    std::panic::catch_unwind(|| picture_of(raw, longest.min(MAX_LONGEST), &look))
        .unwrap_or(Err(NotRead::Unreadable("samples that a library failed at")))
}

fn stretched(bytes: &[u8], order: ByteOrder) -> Vec<u8> {
    let of = |[one, two]: [u8; 2]| if order == ByteOrder::Little { u16::from_le_bytes([one, two]) } else { u16::from_be_bytes([one, two]) };
    let values = || bytes.as_chunks().0.iter().map(|pair| u32::from(of(*pair)));
    let (low, high) = values().fold((u32::MAX, 0), |(low, high), v| (low.min(v), high.max(v)));
    let range = high.saturating_sub(low).max(1);
    values().map(|v| u8::try_from((v - low) * 255 / range).unwrap_or(u8::MAX)).collect()
}

fn make(bytes: &[u8], longest: u32, look: &Look) -> Result<Small, NotRead> {
    picture_of(raw(bytes)?, longest, look)
}

fn picture_of(raw: Raw, longest: u32, look: &Look) -> Result<Small, NotRead> {
    let (width, height, samples) = (raw.width, raw.height, raw.samples);
    let shown = shown(raw, look);
    let (points, [w, h]) = shrink::shrink(shown, samples, [width, height], longest.max(1));
    let (bytes, mime) = match samples {
        1 | 3 => (jpeg(&points, samples, w, h), "image/jpeg"),
        _ => (png(&points, samples, w, h), "image/png"),
    };
    Ok(Small { bytes: bytes.ok_or(NotRead::Unreadable("an image whose small picture couldn't be made"))?, mime, width, height })
}

/// The points as they are on the screen, a byte for each sample.
fn shown(raw: Raw, look: &Look) -> Vec<u8> {
    let Raw { width, samples, mut values, bits_stored, kind, .. } = raw;
    let (width, samples) = (width as usize, samples as usize);
    let strength = f64::from(look.sharpen.min(100)) / 100.0 * 1.5;
    let radius = match look.smooth {
        Smooth::Off => 0,
        Smooth::Low => 1,
        Smooth::High => 2,
    };
    // Noise and edges of a DICOM image are seen to at its full depth, before the window.
    let mut is_cleaned = false;
    if kind == Kind::Dicom {
        is_cleaned = true;
        match &mut values {
            Values::Eight(v) => clean(&mut Plane { values: v, width, samples }, radius, strength, 255.0),
            Values::Sixteen(v) => {
                // The Windows app's reader moves 9 to 11 bits up to 12, and 13 to 15 to 16.
                let up = if bits_stored <= 12 { 12 } else { 16 } - u32::from(bits_stored);
                v.iter_mut().for_each(|v| *v <<= up);
                clean(&mut Plane { values: v, width, samples }, radius, strength, if bits_stored <= 12 { 4095.0 } else { 65535.0 });
            }
        }
    }
    let mut points = match (values, kind) {
        (Values::Eight(mut v), _) => {
            let table: Vec<u8> = (0..256).map(|v| if kind == Kind::Dicom { cut(v, look) } else { picture(v, look) }).collect();
            each(&mut Plane { values: &mut v, width, samples }, |v| table[usize::from(v)]);
            v
        }
        (Values::Sixteen(v), Kind::Dicom) => {
            let table: Vec<u8> = (0..1 << 16).map(|v| dicom(v, if bits_stored <= 12 { 16 } else { 256 }, look)).collect();
            v.iter().map(|v| table[usize::from(*v)]).collect()
        }
        // A picture of 16 bits is opened at 8.
        (Values::Sixteen(v), Kind::Picture) => v.iter().map(|v| picture((i64::from(*v) + 128) / 257, look)).collect(),
    };
    let mut plane = Plane { values: &mut points, width, samples };
    if !is_cleaned {
        median(&mut plane, radius);
    }
    if look.is_auto_contrast {
        contrast(&mut plane);
    }
    if !is_cleaned {
        blur_away(&mut plane, strength, 255.0);
    }
    let has_gamma = look.gamma > 0.0 && (look.gamma - 1.0).abs() >= 0.005;
    if has_gamma || look.is_inverted {
        let gamma = if has_gamma { look.gamma.clamp(0.1, 10.0) } else { 1.0 };
        let table: Vec<u8> = (0..256)
            .map(|v| {
                let value = 255.0 * (f64::from(v) / 255.0).powf(1.0 / gamma);
                filter::byte(if look.is_inverted { 255.0 - value } else { value })
            })
            .collect();
        each(&mut plane, |v| table[usize::from(v)]);
    }
    points
}

fn clean<T: filter::Sample>(plane: &mut Plane<T>, radius: usize, strength: f64, most: f64) {
    median(plane, radius);
    blur_away(plane, strength, most);
}

/// The window of a DICOM image. What is stored above 255 was stored on the older scale of 0 to 4095. An upper end of 0 was never set.
fn ends(look: &Look) -> [i64; 2] {
    let [min, max] = [look.window_min, look.window_max].map(|v| i64::from(if v > 255 { v / 16 } else { v }.clamp(0, 255)));
    if max == 0 { [0, 255] } else { [min, max] }
}

/// Eight bits are only cut at the window (`ApplyWindowing`).
fn cut(v: i64, look: &Look) -> u8 {
    let [min, max] = ends(look);
    if v < min {
        0
    } else if v > max {
        255
    } else {
        v as u8
    }
}

/// `v` is on the scale of 12 or 16 bits, with so many values to a step of the window.
fn dicom(v: i64, step: i64, look: &Look) -> u8 {
    let [min, max] = ends(look);
    if v < min * step {
        0
    } else if v > max * step || min == max {
        255
    } else {
        half_to_even(255 * (v - min * step), (max - min) * step)
    }
}

/// Of a PNG or JPEG (`ApplyColorSettings`): what is above 255 counts as 255, and the two ends of the window are black and white themselves.
fn picture(v: i64, look: &Look) -> u8 {
    let [min, max] = [look.window_min, look.window_max].map(|v| i64::from(v.clamp(0, 255)));
    if look.window_max == 0 || (min, max) == (0, 255) {
        v as u8
    } else if v <= min {
        0
    } else if v >= max {
        255
    } else {
        half_to_even(255 * (v - min), max - min)
    }
}

fn jpeg(points: &[u8], samples: u8, width: u32, height: u32) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    let color = if samples == 1 { ExtendedColorType::L8 } else { ExtendedColorType::Rgb8 };
    JpegEncoder::new_with_quality(&mut out, QUALITY).encode(points, width, height, color).ok()?;
    Some(out)
}

fn png(points: &[u8], samples: u8, width: u32, height: u32) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    let mut encoder = png::Encoder::new(&mut out, width, height);
    encoder.set_color(if samples == 2 { png::ColorType::GrayscaleAlpha } else { png::ColorType::Rgba });
    encoder.set_depth(png::BitDepth::Eight);
    let mut writer = encoder.write_header().ok()?;
    writer.write_image_data(points).ok()?;
    writer.finish().ok()?;
    Some(out)
}
