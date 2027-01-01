// SPDX-License-Identifier: AGPL-3.0-or-later
//! PNG.

use std::io::Cursor;

use png::{BitDepth, ColorType, Decoder, Limits, Transformations};

use crate::read::{only_gray, points};
use crate::{Image, Kind, NotRead, Values};

pub(crate) const SIGNATURE: &[u8] = b"\x89PNG\r\n\x1A\n";

/// What the library may take beside the samples.
const MAX_BESIDE: usize = 64 << 20;
/// A byte of deflated data becomes at most this many.
const MOST_INFLATED: u64 = 1032;

/// Of 8 bits or fewer: 8. Of 16 bits: all 16, which the page brings to 8 as the Windows app does.
pub(crate) fn read(bytes: &[u8]) -> Result<Image, NotRead> {
    let mut decoder = Decoder::new_with_limits(Cursor::new(bytes), Limits { bytes: MAX_BESIDE });
    decoder.set_ignore_text_chunk(true);
    decoder.set_ignore_iccp_chunk(true);
    // Gray of 1, 2 and 4 bits to 8, and tables of colors to their colors.
    decoder.set_transformations(Transformations::EXPAND);
    let (width, height) = decoder.read_header_info().map_err(damaged)?.size();
    let count = points(width, height)?;
    let mut reader = decoder.read_info().map_err(damaged)?;
    let (color, depth) = reader.output_color_type();
    if depth == BitDepth::Sixteen && color != ColorType::Grayscale {
        return Err(NotRead::NotGray);
    }
    let length = count * color.samples() * if depth == BitDepth::Sixteen { 2 } else { 1 };
    if reader.info().raw_bytes() as u64 > MOST_INFLATED * bytes.len() as u64 {
        return Err(NotRead::Unreadable("a PNG that is shorter than its picture"));
    }
    let mut out = vec![0; length];
    let frame = reader.next_frame(&mut out).map_err(damaged)?;
    reader.finish().map_err(damaged)?;
    if (frame.width, frame.height) != (width, height) {
        return Err(NotRead::Unreadable("a PNG whose first picture is only a part"));
    }
    let values = match (color, depth) {
        (_, BitDepth::Sixteen) => Values::Sixteen(out.as_chunks().0.iter().map(|b| u16::from_be_bytes(*b)).collect()),
        (ColorType::GrayscaleAlpha, _) => Values::Eight(only_gray(&out, |[_, opacity]| *opacity == 255)?),
        (ColorType::Rgb, _) => Values::Eight(only_gray(&out, |[r, g, b]| r == g && g == b)?),
        (ColorType::Rgba, _) => Values::Eight(only_gray(&out, |[r, g, b, opacity]| r == g && g == b && *opacity == 255)?),
        _ => Values::Eight(out),
    };
    let bits_stored = if depth == BitDepth::Sixteen { 16 } else { 8 };
    // The size of a point that a PNG tells is mostly that of a screen.
    Ok(Image { width, height, values, bits_stored, is_negative: false, kind: Kind::Picture, point_mm: None })
}

fn damaged(e: png::DecodingError) -> NotRead {
    NotRead::Unreadable(match e {
        png::DecodingError::LimitsExceeded => "a PNG that takes more memory than the limit",
        _ => "a PNG that is damaged or cut off",
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::random::Random;
    use crate::read;

    fn png(
        width: u32,
        height: u32,
        color: ColorType,
        depth: BitDepth,
        data: &[u8],
        more: impl FnOnce(&mut png::Encoder<'_, &mut Vec<u8>>),
    ) -> Vec<u8> {
        let mut out = Vec::new();
        let mut encoder = png::Encoder::new(&mut out, width, height);
        encoder.set_color(color);
        encoder.set_depth(depth);
        more(&mut encoder);
        let mut writer = encoder.write_header().unwrap();
        writer.write_image_data(data).unwrap();
        writer.finish().unwrap();
        out
    }

    fn eight(r: Result<Image, NotRead>) -> Vec<u8> {
        match r.unwrap() {
            Image { values: Values::Eight(v), bits_stored: 8, kind: Kind::Picture, is_negative: false, point_mm: None, .. } => v,
            other => panic!("{other:?}"),
        }
    }

    /// Writes the head, one piece of data and the end, whatever they say.
    fn by_hand(head: [u8; 13], deflated: &[u8]) -> Vec<u8> {
        let mut out = SIGNATURE.to_vec();
        for (kind, data) in [(b"IHDR", &head[..]), (b"IDAT", deflated), (b"IEND", &[])] {
            out.extend((data.len() as u32).to_be_bytes());
            let start = out.len();
            out.extend(kind);
            out.extend(data);
            let sum = !out[start..].iter().fold(!0_u32, |c, b| (0..8).fold(c ^ u32::from(*b), |c, _| c >> 1 ^ (0xEDB8_8320 * (c & 1))));
            out.extend(sum.to_be_bytes());
        }
        out
    }

    fn head(width: u32, height: u32, depth: u8, color: u8) -> [u8; 13] {
        let (w, h) = (width.to_be_bytes(), height.to_be_bytes());
        [w[0], w[1], w[2], w[3], h[0], h[1], h[2], h[3], depth, color, 0, 0, 0]
    }

    #[test]
    fn gray_of_every_depth() {
        let of = |depth, data: &[u8]| read(&png(3, 1, ColorType::Grayscale, depth, data, |_| {}));
        assert_eq!(eight(of(BitDepth::One, &[0b1010_0000])), [255, 0, 255]);
        assert_eq!(eight(of(BitDepth::Two, &[0b0001_1000])), [0, 85, 170]);
        assert_eq!(eight(of(BitDepth::Four, &[0x0F, 0x10])), [0, 255, 17]);
        assert_eq!(eight(of(BitDepth::Eight, &[0, 7, 255])), [0, 7, 255]);
        let deep = of(BitDepth::Sixteen, &[0, 1, 0x12, 0x34, 0xFF, 0xFF]).unwrap();
        assert_eq!((deep.values, deep.bits_stored), (Values::Sixteen(vec![1, 0x1234, 0xFFFF]), 16));
    }

    #[test]
    fn colors_that_are_gray_are_read_and_others_are_not() {
        let of = |color, data: &[u8]| read(&png(2, 1, color, BitDepth::Eight, data, |_| {}));
        assert_eq!(eight(of(ColorType::Rgb, &[9, 9, 9, 8, 8, 8])), [9, 8]);
        assert_eq!(eight(of(ColorType::Rgba, &[9, 9, 9, 255, 8, 8, 8, 255])), [9, 8]);
        assert_eq!(eight(of(ColorType::GrayscaleAlpha, &[9, 255, 8, 255])), [9, 8]);
        assert_eq!(of(ColorType::Rgb, &[9, 9, 9, 8, 8, 9]), Err(NotRead::NotGray));
        assert_eq!(of(ColorType::Rgba, &[9, 9, 9, 254, 8, 8, 8, 255]), Err(NotRead::NotGray));
        assert_eq!(of(ColorType::GrayscaleAlpha, &[9, 255, 8, 0]), Err(NotRead::NotGray));
        assert_eq!(read(&png(1, 1, ColorType::Rgb, BitDepth::Sixteen, &[0; 6], |_| {})), Err(NotRead::NotGray));
        let table = |colors: &'static [u8]| read(&png(2, 1, ColorType::Indexed, BitDepth::Eight, &[1, 0], |e| e.set_palette(colors)));
        assert_eq!(eight(table(&[1, 1, 1, 200, 200, 200])), [200, 1]);
        assert_eq!(table(&[1, 1, 1, 200, 0, 0]), Err(NotRead::NotGray));
    }

    #[test]
    fn a_short_file_gets_no_large_room() {
        assert_eq!(read(&by_hand(head(8193, 8192, 8, 0), &[0; 20])), Err(NotRead::TooLarge));
        assert_eq!(read(&by_hand(head(0x7FFF_FFFF, 0x7FFF_FFFF, 16, 6), &[0; 20])), Err(NotRead::TooLarge));
        assert_eq!(read(&by_hand(head(8192, 8192, 8, 0), &[0; 20])), Err(NotRead::Unreadable("a PNG that is shorter than its picture")));
        assert!(matches!(read(&by_hand(head(0, 5, 8, 0), &[0; 20])), Err(NotRead::Unreadable(_))));
    }

    /// Cut anywhere, or any byte changed: an answer. Each piece has its sum, so what is changed is refused or is in a piece that doesn't matter.
    #[test]
    fn damaged_files_get_an_answer() {
        let mut random = Random::new(2);
        let data: Vec<u8> = (0..24 * 16 * 2).map(|_| random.next() as u8).collect();
        let good = png(24, 16, ColorType::Grayscale, BitDepth::Sixteen, &data, |_| {});
        let image = read(&good).unwrap();
        for i in 0..good.len() {
            assert!(read(&good[..i]).is_err(), "cut at {i}");
            for to in [0, 1, 0x7F, 0x80, 0xFF, good[i] ^ 0x55] {
                let mut b = good.clone();
                b[i] = to;
                if let Ok(other) = read(&b) {
                    assert_eq!(other, image, "byte {i} changed to {to}");
                }
            }
        }
    }
}
