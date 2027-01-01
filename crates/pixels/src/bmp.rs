// SPDX-License-Identifier: AGPL-3.0-or-later
//! BMP, as scanners and the clipboard of Windows make it.

use std::io::Cursor;

use image::codecs::bmp::BmpDecoder;
use image::{ColorType, ImageDecoder};

use crate::read::{Raw, points};
use crate::{Kind, NotRead, Values};

pub(crate) const START: &[u8] = b"BM";

const DAMAGED: NotRead = NotRead::Unreadable("a BMP that is damaged or cut off");
/// Runs of two bytes for 255 points of 4 bits; whole lines can be left out besides, but not in an image worth showing.
const MOST_POINTS_IN_A_BYTE: usize = 128;

pub(crate) fn read(bytes: &[u8]) -> Result<Raw, NotRead> {
    let decoder = BmpDecoder::new(Cursor::new(bytes)).map_err(|_| DAMAGED)?;
    let (width, height) = decoder.dimensions();
    let count = points(width, height)?;
    let samples = match decoder.color_type() {
        ColorType::Rgb8 => 3,
        ColorType::Rgba8 => 4,
        _ => return Err(NotRead::Unreadable("a kind of BMP that isn't read here")),
    };
    if count == 0 || count > MOST_POINTS_IN_A_BYTE * bytes.len() {
        return Err(DAMAGED);
    }
    let mut out = vec![0; count * usize::from(samples)];
    decoder.read_image(&mut out).map_err(|_| DAMAGED)?;
    Ok(Raw { width, height, samples, values: Values::Eight(out), bits_stored: 8, is_negative: false, kind: Kind::Picture, point_mm: None })
}

#[cfg(test)]
mod tests {
    use image::ExtendedColorType;
    use image::codecs::bmp::BmpEncoder;

    use super::*;
    use crate::read::raw;

    #[test]
    fn colors_are_read_and_a_damaged_file_is_not() {
        let colors: Vec<u8> = (0..5 * 3 * 3).map(|i| (i * 5) as u8).collect();
        let mut file = Vec::new();
        BmpEncoder::new(&mut file).encode(&colors, 5, 3, ExtendedColorType::Rgb8).unwrap();
        let read = raw(&file).unwrap();
        assert_eq!((read.width, read.height, read.samples, read.values), (5, 3, 3, Values::Eight(colors)));
        for i in 0..file.len() {
            assert!(raw(&file[..i]).is_err(), "cut at {i}");
            for to in [0, 1, 0x7F, 0x80, 0xFF] {
                let mut b = file.clone();
                b[i] = to;
                let _ = raw(&b);
            }
        }
        // 20,000 by 20,000 points in a few bytes.
        file[18..26].copy_from_slice(&[0x20, 0x4E, 0, 0, 0x20, 0x4E, 0, 0]);
        assert_eq!(raw(&file).err(), Some(NotRead::TooLarge));
        file[18..26].copy_from_slice(&[0, 0x20, 0, 0, 0, 0x20, 0, 0]);
        assert_eq!(raw(&file).err(), Some(DAMAGED));
    }
}
