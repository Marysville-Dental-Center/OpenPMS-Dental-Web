// SPDX-License-Identifier: AGPL-3.0-or-later
//! JPEG.

use zune_jpeg::JpegDecoder;
use zune_jpeg::zune_core::bytestream::ZCursor;
use zune_jpeg::zune_core::colorspace::ColorSpace;
use zune_jpeg::zune_core::options::DecoderOptions;

use crate::read::{only_gray, points};
use crate::{Image, Kind, NotRead, Values};

pub(crate) const START: &[u8] = &[0xFF, 0xD8, 0xFF];

/// Each goes over the whole picture, and a few bytes can stand for one.
const MAX_SCANS: u32 = 32;
/// An area of 8 by 8 points takes at least one bit.
const MOST_POINTS_IN_A_BYTE: u64 = 512;

const DAMAGED: NotRead = NotRead::Unreadable("a JPEG that is damaged or cut off");
const FOREIGN: NotRead = NotRead::Unreadable("a kind of JPEG that isn't read here");

/// What a stream says before any point is made.
#[derive(Debug, PartialEq)]
struct Stream {
    width: u16,
    height: u16,
    samples: u8,
    /// Where it ends. A file may go on behind it.
    end: usize,
}

/// A turn that a camera noted isn't followed, as in the Windows app.
pub(crate) fn read(bytes: &[u8]) -> Result<Image, NotRead> {
    let stream = check(bytes)?;
    let (width, height) = (stream.width.into(), stream.height.into());
    let count = points(width, height)?;
    let bytes = &bytes[..stream.end];
    if count as u64 > MOST_POINTS_IN_A_BYTE * bytes.len() as u64 {
        return Err(NotRead::Unreadable("a JPEG that is shorter than its picture"));
    }
    let mut out = decode(bytes, stream.width, stream.height, stream.samples).ok_or(DAMAGED)?;
    if stream.samples == 3 {
        out = only_gray(&out, |[r, g, b]| r == g && g == b)?;
    }
    Ok(Image { width, height, values: Values::Eight(out), bits_stored: 8, is_negative: false, kind: Kind::Picture, point_mm: None })
}

/// The points, each with one gray value or with red, green and blue. The size and the samples were read from the stream itself. In its strict way the
/// library doesn't fill up with gray what it can't make out. It notices data that can't be; data that was changed into other data that can be is a
/// wrong picture to everybody, as a JPEG has no check sum.
pub(crate) fn decode(bytes: &[u8], width: u16, height: u16, samples: u8) -> Option<Vec<u8>> {
    let (width, height) = (usize::from(width), usize::from(height));
    let (color, samples) = if samples == 1 { (ColorSpace::Luma, 1) } else { (ColorSpace::RGB, 3) };
    let options = DecoderOptions::default().set_strict_mode(true).set_max_width(width).set_max_height(height).jpeg_set_out_colorspace(color);
    let mut decoder = JpegDecoder::new_with_options(ZCursor::new(bytes), options);
    decoder.decode_headers().ok()?;
    if decoder.dimensions() != Some((width, height)) || decoder.info()?.components != samples as u8 {
        return None;
    }
    decoder.decode().ok().filter(|out| out.len() == width * height * samples)
}

/// Goes over the markers (ITU-T T.81 B.1 and B.2) before any point is made: one picture with a size, Huffman coding with 8 bits, not too many scans,
/// and an end.
fn check(b: &[u8]) -> Result<Stream, NotRead> {
    let (mut at, mut size, mut scans) = (2, None, 0);
    loop {
        let (marker, body) = next_marker(b, at).ok_or(DAMAGED)?;
        at = body;
        // Those that a decoder passes by, whatever they hold.
        let is_passed = matches!(marker, 0xE0..=0xEF | 0xFE | 0xDC);
        match marker {
            0xD9 => break,
            0x01 => continue,
            0xC0..=0xCF | 0xDA | 0xDB | 0xDD => {}
            _ if is_passed => {}
            0xDE.. => return Err(FOREIGN),
            _ => return Err(DAMAGED),
        }
        let length = b.get(at..at + 2).map(|l| usize::from(u16::from_be_bytes([l[0], l[1]]))).ok_or(DAMAGED)?;
        if length < 2 {
            if is_passed {
                at += 2;
                continue;
            }
            return Err(DAMAGED);
        }
        let segment = b.get(at + 2..at + length).ok_or(DAMAGED)?;
        at += length;
        match (marker, segment) {
            (0xC4 | 0xCC, _) => {}
            (0xC0..=0xC2, [bits, h1, h0, w1, w0, samples, ..]) => {
                let (height, width) = (u16::from_be_bytes([*h1, *h0]), u16::from_be_bytes([*w1, *w0]));
                // A height of 0 is one that comes behind the picture.
                if size.is_some() || width == 0 || height == 0 {
                    return Err(DAMAGED);
                }
                match (bits, samples) {
                    (8, 1 | 3) => {}
                    (8, 4) => return Err(NotRead::NotGray),
                    _ => return Err(FOREIGN),
                }
                size = Some((width, height, *samples));
            }
            (0xC0..=0xC2, _) => return Err(DAMAGED),
            // Lossless, arithmetic coding, or in steps of size.
            (0xC3..=0xCF, _) => return Err(FOREIGN),
            (0xDA, _) => {
                scans += 1;
                if size.is_none() {
                    return Err(DAMAGED);
                }
                if scans > MAX_SCANS {
                    return Err(NotRead::Unreadable("a JPEG with too many scans"));
                }
            }
            _ => {}
        }
    }
    match size {
        Some((width, height, samples)) if scans > 0 => Ok(Stream { width, height, samples, end: at }),
        _ => Err(DAMAGED),
    }
}

/// The next marker from `at` on and where it ends, past the data of a scan and what is filled in between.
fn next_marker(b: &[u8], mut at: usize) -> Option<(u8, usize)> {
    loop {
        match *b.get(at..at + 2)? {
            [0xFF, 0x00 | 0xD0..=0xD7] => at += 2,
            [0xFF, 0xFF] => at += 1,
            [0xFF, marker] => return Some((marker, at + 2)),
            _ => at += 1,
        }
    }
}

#[cfg(test)]
mod tests {
    use image::codecs::jpeg::JpegEncoder;
    use image::{ExtendedColorType, ImageEncoder};

    use super::*;
    use crate::read;

    const WIDTH: u32 = 24;
    const HEIGHT: u32 = 16;

    fn jpeg(points: &[u8], color: ExtendedColorType) -> Vec<u8> {
        let mut out = Vec::new();
        JpegEncoder::new_with_quality(&mut out, 100).write_image(points, WIDTH, HEIGHT, color).unwrap();
        out
    }

    fn slope() -> Vec<u8> {
        (0..HEIGHT).flat_map(|y| (0..WIDTH).map(move |x| (x * 9 + y * 3) as u8)).collect()
    }

    fn find(b: &[u8], marker: u8) -> usize {
        b.windows(2).position(|w| w == [0xFF, marker]).unwrap()
    }

    fn assert_near(image: &Image, to: &[u8]) {
        let Values::Eight(v) = &image.values else { panic!("16 bits") };
        assert_eq!((image.width, image.height, v.len()), (WIDTH, HEIGHT, to.len()));
        assert!(v.iter().zip(to).all(|(a, b)| a.abs_diff(*b) <= 2));
    }

    #[test]
    fn gray_is_read_and_color_is_not() {
        let gray = slope();
        let stream = jpeg(&gray, ExtendedColorType::L8);
        assert_near(&read(&stream).unwrap(), &gray);
        assert_near(&read(&[&stream[..], b"and more"].concat()).unwrap(), &gray);
        let in_three: Vec<u8> = gray.iter().flat_map(|v| [*v; 3]).collect();
        assert_near(&read(&jpeg(&in_three, ExtendedColorType::Rgb8)).unwrap(), &gray);
        let colors: Vec<u8> = gray.iter().flat_map(|v| [*v, 200, 20]).collect();
        assert_eq!(read(&jpeg(&colors, ExtendedColorType::Rgb8)), Err(NotRead::NotGray));
    }

    #[test]
    fn other_kinds_are_refused() {
        let stream = jpeg(&slope(), ExtendedColorType::L8);
        let head = find(&stream, 0xC0);
        let with = |at: usize, to: &[u8]| {
            let mut b = stream.clone();
            b[at..at + to.len()].copy_from_slice(to);
            read(&b)
        };
        assert_eq!(with(head + 1, &[0xC3]), Err(FOREIGN), "lossless");
        assert_eq!(with(head + 1, &[0xC9]), Err(FOREIGN), "arithmetic");
        assert_eq!(with(head + 4, &[12]), Err(FOREIGN), "12 bits");
        assert_eq!(with(head + 9, &[4]), Err(NotRead::NotGray), "four inks");
        assert_eq!(with(head + 5, &[0, 0]), Err(DAMAGED), "a height that comes later");
        assert_eq!(with(head + 5, &[0xFF; 4]), Err(NotRead::TooLarge));
        assert_eq!(with(head + 5, &[0x20, 0, 0x20, 0]), Err(NotRead::Unreadable("a JPEG that is shorter than its picture")));
        let (scan, end) = (find(&stream, 0xDA), stream.len() - 2);
        let scans = [&stream[..end], &stream[scan..end].repeat(32), &[0xFF, 0xD9]].concat();
        assert_eq!(read(&scans), Err(NotRead::Unreadable("a JPEG with too many scans")));
        let twice = [&stream[..end], &stream[head..]].concat();
        assert_eq!(read(&twice), Err(DAMAGED), "two pictures in one");
    }

    #[test]
    fn damaged_files_get_an_answer() {
        let stream = jpeg(&slope(), ExtendedColorType::L8);
        for i in 0..stream.len() {
            assert!(read(&stream[..i]).is_err(), "cut at {i}");
            for to in [0, 1, 0x7F, 0x80, 0xFE, 0xFF] {
                let mut b = stream.clone();
                b[i] = to;
                let _ = read(&b);
            }
        }
    }

    /// The data of a scan from which bytes are missing, or that no code stands for, is no picture.
    #[test]
    fn a_damaged_scan_is_refused_and_not_filled_up() {
        let stream = jpeg(&slope(), ExtendedColorType::L8);
        let scan = find(&stream, 0xDA) + 10;
        let end = stream.len() - 2;
        for cut in [scan + 1, usize::midpoint(scan, end), end - 4] {
            assert_eq!(read(&[&stream[..cut], &[0xFF, 0xD9]].concat()), Err(DAMAGED), "cut at {cut}");
        }
        let ones = [&stream[..scan + 20], &[0xFF, 0x00].repeat(20), &stream[scan + 20..]].concat();
        assert_eq!(read(&ones), Err(DAMAGED));
    }
}
