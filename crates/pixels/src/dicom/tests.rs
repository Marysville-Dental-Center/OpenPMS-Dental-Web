// SPDX-License-Identifier: AGPL-3.0-or-later
//! A file of every kind, made here, and what the Windows app's rules make of it.

use std::io::Write;

use image::codecs::jpeg::JpegEncoder;
use image::{ExtendedColorType, ImageEncoder};

use super::*;

const MAX: u64 = 50_000_000;
const IMPLICIT: &str = "1.2.840.10008.1.2";
const EXPLICIT: &str = "1.2.840.10008.1.2.1";
const BIG: &str = "1.2.840.10008.1.2.2";
const DEFLATED: &str = "1.2.840.10008.1.2.1.99";
const UNPACKED: &str = "1.2.840.10008.1.2.1.98";
const JPEG: &str = "1.2.840.10008.1.2.4.50";
const RLE: &str = "1.2.840.10008.1.2.5";
const DAMAGED: NotRead = NotRead::Unreadable("a DICOM file that is damaged");

#[derive(Clone)]
enum Value {
    Numbers(Vec<u16>),
    Bytes(Vec<u8>),
}

fn text(t: &str) -> Value {
    Value::Bytes(t.as_bytes().to_vec())
}

fn put16(out: &mut Vec<u8>, v: u16, big: bool) {
    out.extend(if big { v.to_be_bytes() } else { v.to_le_bytes() });
}

fn put32(out: &mut Vec<u8>, v: u32, big: bool) {
    out.extend(if big { v.to_be_bytes() } else { v.to_le_bytes() });
}

/// A data set that a test changes, and the ways to write it.
#[derive(Clone)]
struct Set {
    elements: Vec<(u32, [u8; 2], Value)>,
    implicit: bool,
    big: bool,
}

impl Set {
    fn new(rows: u16, columns: u16, allocated: u16, stored: u16, pixels: Vec<u8>) -> Self {
        let us = |tag, v| (tag, *b"US", Value::Numbers(vec![v]));
        let elements = vec![
            (0x0008_0060, *b"CS", text("IO")),
            us(0x0028_0002, 1),
            (0x0028_0004, *b"CS", text("MONOCHROME2 ")),
            us(0x0028_0010, rows),
            us(0x0028_0011, columns),
            us(0x0028_0100, allocated),
            us(0x0028_0101, stored),
            us(0x0028_0102, stored - 1),
            us(0x0028_0103, 0),
            (0x7FE0_0010, *b"OW", Value::Bytes(pixels)),
        ];
        Self { elements, implicit: false, big: false }
    }

    /// 2 rows of 3 pixels with 12 bits.
    fn gray() -> Self {
        Self::new(2, 3, 16, 12, GRAY.iter().flat_map(|v| v.to_le_bytes()).collect())
    }

    /// 2 rows of 2 colors with 8 bits.
    fn color(photometric: &str, pixels: &[u8]) -> Self {
        Self::new(2, 2, 8, 8, pixels.to_vec()).with(0x0028_0002, 3).says(0x0028_0004, photometric)
    }

    fn put(mut self, tag: u32, vr: &[u8; 2], v: Value) -> Self {
        self.elements.retain(|(t, ..)| *t != tag);
        self.elements.push((tag, *vr, v));
        self.elements.sort_by_key(|(t, ..)| *t);
        self
    }

    fn with(self, tag: u32, v: u16) -> Self {
        self.put(tag, b"US", Value::Numbers(vec![v]))
    }

    fn says(self, tag: u32, v: &str) -> Self {
        self.put(tag, if tag == 0x0028_0008 { b"IS" } else { b"CS" }, text(v))
    }

    fn pixels(self, vr: &[u8; 2], b: &[u8]) -> Self {
        self.put(0x7FE0_0010, vr, Value::Bytes(b.to_vec()))
    }

    fn without(mut self, tag: u32) -> Self {
        self.elements.retain(|(t, ..)| *t != tag);
        self
    }

    fn element(&self, out: &mut Vec<u8>, tag: u32, vr: [u8; 2], v: &[u8]) {
        put16(out, (tag >> 16) as u16, self.big);
        put16(out, tag as u16, self.big);
        if self.implicit {
            put32(out, v.len() as u32, self.big);
        } else if LONG_VRS.contains(&&vr) {
            out.extend(vr);
            out.extend([0, 0]);
            put32(out, v.len() as u32, self.big);
        } else {
            out.extend(vr);
            put16(out, v.len() as u16, self.big);
        }
        out.extend(v);
    }

    fn bytes(&self) -> Vec<u8> {
        let mut out = Vec::new();
        for (tag, vr, v) in &self.elements {
            let v = match v {
                Value::Bytes(b) => b.clone(),
                Value::Numbers(n) => {
                    let mut b = Vec::new();
                    n.iter().for_each(|n| put16(&mut b, *n, self.big));
                    b
                }
            };
            self.element(&mut out, *tag, *vr, &v);
        }
        out
    }

    fn file(&self, syntax: &str) -> Vec<u8> {
        labelled(syntax, &self.bytes())
    }

    fn read(&self) -> Result<Raw, NotRead> {
        read(&self.file(EXPLICIT), MAX)
    }

    /// The file with its pixels packed: `fragments`, after the Basic Offset Table.
    fn packed(&self, syntax: &str, table: &[u32], fragments: &[&[u8]]) -> Vec<u8> {
        let mut out = self.clone().without(0x7FE0_0010).file(syntax);
        out.extend(b"\xE0\x7F\x10\x00OB\0\0\xFF\xFF\xFF\xFF");
        let table: Vec<u8> = table.iter().flat_map(|o| o.to_le_bytes()).collect();
        for item in std::iter::once(&&table[..]).chain(fragments) {
            out.extend(b"\xFE\xFF\x00\xE0");
            put32(&mut out, item.len() as u32, false);
            out.extend(*item);
        }
        out.extend(b"\xFE\xFF\xDD\xE0\0\0\0\0");
        out
    }
}

const GRAY: [u16; 6] = [0, 1, 0x0234, 0x0800, 0x0ABC, 0x0FFF];

fn gray(values: &[u16]) -> Raw {
    Raw { width: 3, height: 2, bits_allocated: 16, bits_stored: 12, values: values.to_vec() }
}

fn meta(syntax: &str) -> Vec<u8> {
    let set = Set { elements: Vec::new(), implicit: false, big: false };
    let mut uid = syntax.as_bytes().to_vec();
    uid.resize(uid.len().next_multiple_of(2), 0);
    let mut out = Vec::new();
    set.element(&mut out, 0x0002_0010, *b"UI", &uid);
    out
}

fn labelled(syntax: &str, data_set: &[u8]) -> Vec<u8> {
    [&[0; 128][..], b"DICM", &meta(syntax), data_set].concat()
}

fn deflated(b: &[u8]) -> Vec<u8> {
    let mut to = flate2::write::DeflateEncoder::new(Vec::new(), flate2::Compression::best());
    to.write_all(b).unwrap();
    to.finish().unwrap()
}

/// A frame of RLE Lossless, of segments that are written already.
fn rle(segments: &[&[u8]]) -> Vec<u8> {
    let mut head = vec![segments.len() as u32];
    let mut at = 64;
    for s in segments {
        head.push(at);
        at += s.len() as u32;
    }
    head.resize(16, 0);
    let mut out: Vec<u8> = head.iter().flat_map(|w| w.to_le_bytes()).collect();
    segments.iter().for_each(|s| out.extend(*s));
    out
}

fn why(r: Result<Raw, NotRead>) -> &'static str {
    match r {
        Err(NotRead::Unreadable(why)) => why,
        other => panic!("{other:?}"),
    }
}

// ------------------------------------------------------------------ how a file is written

#[test]
fn every_form_of_file_is_read_alike() {
    let set = Set::gray();
    let implicit = Set { implicit: true, ..set.clone() };
    let zeros = [0; 128];
    for (what, file) in [
        ("explicit", set.file(EXPLICIT)),
        ("implicit", implicit.file(IMPLICIT)),
        ("implicit, said to be explicit", implicit.file(EXPLICIT)),
        ("without the mark", set.bytes()),
        ("without the mark, implicit", implicit.bytes()),
        ("an empty preamble", [&zeros[..], &set.bytes()].concat()),
        ("an empty preamble and the file's own group", [&zeros[..], &meta(IMPLICIT), &implicit.bytes()].concat()),
        ("the file's own group first", [meta(EXPLICIT), set.bytes()].concat()),
        ("no transfer syntax", [&zeros[..], b"DICM", &set.bytes()].concat()),
        ("deflated", labelled(DEFLATED, &deflated(&set.bytes()))),
        ("deflated implicit", labelled(DEFLATED, &deflated(&implicit.bytes()))),
        ("tags out of order", {
            let mut set = set.clone();
            set.elements.swap(1, 5);
            set.file(EXPLICIT)
        }),
        ("something behind the pixels", [set.file(EXPLICIT), vec![1, 2, 3]].concat()),
    ] {
        assert_eq!(read(&file, MAX), Ok(gray(&GRAY)), "{what}");
    }
}

#[test]
fn big_endian_words_are_turned_and_bytes_are_not() {
    let big = Set { big: true, ..Set::gray() };
    let words: Vec<u8> = GRAY.iter().flat_map(|v| v.to_be_bytes()).collect();
    let words = big.pixels(b"OW", &words);
    assert_eq!(read(&words.file(BIG), MAX), Ok(gray(&GRAY)));
    assert_eq!(read(&words.bytes(), MAX), Ok(gray(&GRAY)), "without the mark");
    let of_8 = |vr, b: &[u8]| {
        let set = Set { big: true, ..Set::new(1, 4, 8, 8, Vec::new()) }.pixels(vr, b);
        read(&set.file(BIG), MAX).unwrap().values
    };
    assert_eq!(of_8(b"OB", &[1, 2, 3, 4]), [1, 2, 3, 4]);
    assert_eq!(of_8(b"OW", &[1, 2, 3, 4]), [2, 1, 4, 3]);
}

/// Some writers put two blanks where the VR belongs.
#[test]
fn blanks_for_a_vr_are_understood() {
    let blanks = |long: bool, value: &[u8]| {
        let mut out = b"\x09\x00\x10\x10  ".to_vec();
        if long {
            out.extend([0, 0]);
            put32(&mut out, value.len() as u32, false);
        } else {
            put16(&mut out, value.len() as u16, false);
        }
        out.extend(value);
        out
    };
    let set = Set::gray();
    let mut sequence = b"\x09\x00\x20\x10  \0\0\xFF\xFF\xFF\xFF\xFE\xFF\x00\xE0\xFF\xFF\xFF\xFF".to_vec();
    sequence.extend(Set { implicit: true, ..set.clone() }.bytes());
    sequence.extend(b"\xFE\xFF\x0D\xE0\0\0\0\0\xFE\xFF\xDD\xE0\0\0\0\0");
    for (what, odd) in
        [("short", blanks(false, b"abcd")), ("empty", blanks(false, b"")), ("long", blanks(true, &[7; 70])), ("a sequence in implicit VR", sequence)]
    {
        // Behind the first element, so that the groups ascend.
        let mut data = set.bytes();
        data.splice(10..10, odd);
        assert_eq!(read(&labelled(EXPLICIT, &data), MAX), Ok(gray(&GRAY)), "{what}");
        assert_eq!(read(&labelled(DEFLATED, &deflated(&data)), MAX), Ok(gray(&GRAY)), "{what}, deflated");
    }
    let mut known = set.clone();
    known.elements.iter_mut().for_each(|(_, vr, _)| *vr = *b"  ");
    let mut data = Vec::new();
    for (tag, _, v) in &known.elements {
        let Value::Bytes(v) = v else {
            let Value::Numbers(n) = v else { unreachable!() };
            known.element(&mut data, *tag, *b"  ", &n[0].to_le_bytes());
            continue;
        };
        if *tag == 0x7FE0_0010 {
            data.extend(b"\xE0\x7F\x10\x00  \0\0");
            put32(&mut data, v.len() as u32, false);
            data.extend(v);
        } else {
            known.element(&mut data, *tag, *b"  ", v);
        }
    }
    assert_eq!(read(&labelled(EXPLICIT, &data), MAX), Ok(gray(&GRAY)), "every one");
}

/// Nested without end: refused before the stack is used up.
#[test]
fn sequences_are_skipped_but_not_to_any_depth() {
    let set = Set::gray();
    let nested = |depth: usize| {
        let begin = b"\x08\x00\x40\x11SQ\0\0\xFF\xFF\xFF\xFF\xFE\xFF\x00\xE0\xFF\xFF\xFF\xFF";
        let end = b"\xFE\xFF\x0D\xE0\0\0\0\0\xFE\xFF\xDD\xE0\0\0\0\0";
        read(&labelled(EXPLICIT, &[begin.repeat(depth), end.repeat(depth), set.bytes()].concat()), MAX)
    };
    assert_eq!(nested(MAX_SEQUENCE_DEPTH), Ok(gray(&GRAY)));
    assert_eq!(nested(MAX_SEQUENCE_DEPTH + 1), Err(DAMAGED));
    assert_eq!(nested(100_000), Err(DAMAGED));
}

// ------------------------------------------------------------------ what the page gets

#[test]
fn an_image_keeps_its_depth_and_says_what_it_is() {
    let of = |stored: u16, word: u16| {
        let set = Set::new(1, 1, 16, stored, word.to_le_bytes().to_vec());
        let image = raw(&set.file(EXPLICIT)).unwrap();
        (image.bits_stored, image.values)
    };
    for stored in 9..=16 {
        let highest = u16::MAX >> (16 - stored);
        assert_eq!(of(stored, highest), (stored as u8, Values::Sixteen(vec![highest])));
        assert_eq!(of(stored, 5), (stored as u8, Values::Sixteen(vec![5])));
    }
    assert_eq!(of(8, 200), (8, Values::Sixteen(vec![200])), "8 bits in words of 16 are shown in another way");
    assert_eq!(of(6, 63), (8, Values::Sixteen(vec![252])));
    let small = raw(&Set::new(1, 2, 8, 8, vec![3, 250]).says(0x0028_0004, "MONOCHROME1 ").file(EXPLICIT)).unwrap();
    assert_eq!((small.values, small.is_negative, small.kind), (Values::Eight(vec![3, 250]), true, Kind::Dicom));
    assert!(!raw(&Set::gray().file(EXPLICIT)).unwrap().is_negative);
}

#[test]
fn the_size_of_a_point_is_that_of_the_file_or_not_known() {
    let of = |v: &str| raw(&Set::gray().put(0x0018_1164, b"DS", text(v)).file(EXPLICIT)).unwrap().point_mm;
    assert_eq!(of("0.05\\0.025 "), Some([0.025, 0.05]), "rows come first in the file");
    for wrong in ["", "0.05", "0\\1 ", "-1\\1", "a\\b ", "NaN\\1 ", "inf\\1 ", "1\\1\\1 ", "1e99\\1"] {
        assert_eq!(of(wrong), None, "{wrong}");
    }
}

// ------------------------------------------------------------------ gray values

#[test]
fn values_come_from_the_high_bit_down_and_move_up_to_a_known_depth() {
    let one = |allocated: u16, stored: u16, high: u16, signed: u16, word: u16| {
        let bytes = word.to_le_bytes()[..usize::from(allocated / 8)].to_vec();
        let set = Set::new(1, 1, allocated, stored, bytes).with(0x0028_0102, high).with(0x0028_0103, signed);
        let raw = set.read().unwrap();
        (raw.bits_allocated, raw.bits_stored, raw.values[0])
    };
    assert_eq!(one(16, 12, 11, 0, 0xF123), (16, 12, 0x0123), "what is above the high bit is no part of it");
    assert_eq!(one(16, 12, 15, 0, 0x123F), (16, 12, 0x0123));
    assert_eq!(one(16, 10, 9, 0, 0x03FF), (16, 12, 0x0FFC));
    assert_eq!(one(16, 14, 13, 0, 0x3FFF), (16, 16, 0xFFFC));
    assert_eq!(one(16, 16, 15, 0, 0xABCD), (16, 16, 0xABCD));
    assert_eq!(one(16, 8, 7, 0, 0x0080), (16, 8, 0x80));
    assert_eq!(one(16, 7, 6, 0, 0x007F), (16, 8, 0xFE));
    assert_eq!(one(8, 6, 5, 0, 0x003F), (8, 8, 0xFC));
    // Signed: the least value is black, 0 is in the middle.
    assert_eq!(one(16, 12, 11, 1, 0x0800), (16, 12, 0));
    assert_eq!(one(16, 12, 11, 1, 0xF800), (16, 12, 0), "extended to 16 bits");
    assert_eq!(one(16, 12, 11, 1, 0), (16, 12, 0x0800));
    assert_eq!(one(16, 16, 15, 1, 0x7FFF), (16, 16, 0xFFFF));
    assert_eq!(one(8, 8, 7, 1, 0x80), (8, 8, 0));
}

#[test]
fn nothing_else_of_the_file_changes_the_values() {
    let set = Set::gray();
    for (what, set) in [
        ("MONOCHROME1 is not turned round", set.clone().says(0x0028_0004, "MONOCHROME1 ")),
        ("no rescale", set.clone().put(0x0028_1053, b"DS", text("2 ")).put(0x0028_1052, b"DS", text("-1000 "))),
        ("no window", set.clone().put(0x0028_1050, b"DS", text("40")).put(0x0028_1051, b"DS", text("80"))),
        ("attributes that may be missing", set.clone().without(0x0028_0002).without(0x0028_0102).without(0x0028_0103)),
        ("one without a value", set.clone().put(0x0028_0103, b"US", Value::Numbers(Vec::new()))),
        ("frames without a value", set.clone().says(0x0028_0008, "")),
    ] {
        assert_eq!(set.read(), Ok(gray(&GRAY)), "{what}");
    }
}

/// The two classes of the Windows app's own capture files: nothing looks at the class, and one frame is one.
#[test]
fn the_windows_apps_capture_files_are_read() {
    for class in ["1.2.840.10008.5.1.4.1.1.1.3\0", "1.2.840.10008.5.1.4.1.1.7.3\0"] {
        let set = Set::gray().put(0x0008_0016, b"UI", text(class)).says(0x0028_0008, "1 ");
        assert_eq!(set.read(), Ok(gray(&GRAY)), "{class}");
    }
}

#[test]
fn of_more_frames_the_first_is_read() {
    let two: Vec<u8> = GRAY.iter().chain(&[9; 6]).flat_map(|v| v.to_le_bytes()).collect();
    let set = Set::gray().says(0x0028_0008, "2 ").pixels(b"OW", &two);
    assert_eq!(set.read(), Ok(gray(&GRAY)));
    assert_eq!(read(&labelled(DEFLATED, &deflated(&set.bytes())), MAX), Ok(gray(&GRAY)));
    for frames in ["0 ", "-1", "2.5 ", "x "] {
        assert_eq!(set.clone().says(0x0028_0008, frames).read(), Err(DAMAGED), "{frames}");
    }
}

// ------------------------------------------------------------------ colors

#[test]
fn colors_become_the_average_of_their_red_green_and_blue() {
    let values = |set: &Set| {
        let raw = set.read().unwrap();
        assert_eq!((raw.bits_allocated, raw.bits_stored), (8, 8));
        raw.values
    };
    let by_pixel = [255, 0, 0, 10, 20, 31, 0, 0, 0, 255, 255, 255];
    let rgb = Set::color("RGB ", &by_pixel);
    assert_eq!(values(&rgb), [85, 20, 0, 255]);
    let by_color = [255, 10, 0, 255, 0, 20, 0, 255, 0, 31, 0, 255];
    assert_eq!(values(&Set::color("RGB ", &by_color).with(0x0028_0006, 1)), [85, 20, 0, 255]);
    // Pure red is Y 76, Cb 85, Cr 255 (rounded): back to 254, 0, 0.
    let ybr = Set::color("YBR_FULL", &[76, 85, 255, 100, 128, 128, 0, 128, 128, 255, 128, 128]);
    assert_eq!(values(&ybr), [84, 100, 0, 255]);
    let halved = Set::color("YBR_FULL_422", &[100, 200, 128, 128, 76, 76, 85, 255]);
    assert_eq!(values(&halved), [100, 200, 84, 84]);
    let words: Vec<u8> = by_pixel.iter().flat_map(|v| [0, *v]).collect();
    let deep = Set::color("RGB ", &words).with(0x0028_0100, 16).with(0x0028_0101, 16).with(0x0028_0102, 15);
    assert_eq!(values(&deep), [85, 20, 0, 255], "16 bits: the upper 8");
}

#[test]
fn a_palette_gives_each_value_its_color() {
    let table = |set: Set, n: u32, descriptor: [u16; 3], data: &[u8]| {
        set.put(0x0028_1101 + n, b"US", Value::Numbers(descriptor.to_vec())).put(0x0028_1201 + n, b"OW", Value::Bytes(data.to_vec()))
    };
    let palette = |descriptor: [u16; 3], data: [&[u8]; 3]| {
        let set = Set::new(1, 4, 8, 8, vec![0, 10, 11, 200]).says(0x0028_0004, "PALETTE COLOR ");
        (0..3).fold(set, |set, n| table(set, n, descriptor, data[n as usize]))
    };
    // Two entries from 10 on; what is outside takes the nearer one.
    let red = [0xFF, 30, 0xFF, 90];
    let none = [0xFF, 0, 0xFF, 0];
    let deep = palette([2, 10, 16], [&red, &none, &none]);
    assert_eq!(deep.read().unwrap().values, [10, 10, 30, 30]);
    let packed = palette([2, 10, 8], [&[30, 90], &[0, 0], &[0, 0]]);
    assert_eq!(packed.read().unwrap().values, [10, 10, 30, 30]);
    let in_words = palette([2, 10, 8], [&[30, 0, 90, 0], &[0; 4], &[0; 4]]);
    assert_eq!(in_words.read().unwrap().values, [10, 10, 30, 30]);
    for (what, set) in [
        ("another beginning", table(deep.clone(), 1, [2, 11, 16], &none)),
        ("a short table", table(deep.clone(), 1, [3, 10, 16], &none)),
        ("12 bits", table(deep.clone(), 1, [2, 10, 12], &none)),
        ("no table", deep.clone().without(0x0028_1203)),
        ("no descriptor", deep.clone().without(0x0028_1103)),
    ] {
        assert_eq!(set.read(), Err(DAMAGED), "{what}");
    }
    let segments = deep.without(0x0028_1203).put(0x0028_1223, b"OW", Value::Bytes(vec![0; 4]));
    assert_eq!(why(segments.read()), "a DICOM file with a color table in segments, which is not read here");
}

// ------------------------------------------------------------------ packed pixels

#[test]
fn rle_is_unpacked() {
    // The upper bytes 0, 0, 2, 8, 10, 15, then the lower ones; with a run, an empty step, and padding.
    let upper = [0xFF, 0, 0x80, 3, 2, 8, 10, 15, 0];
    let lower = [5, 0, 1, 0x34, 0, 0xBC, 0xFF, 0];
    let frame = rle(&[&upper, &lower]);
    let set = Set::gray();
    let ours = Ok(gray(&GRAY));
    assert_eq!(read(&set.packed(RLE, &[0], &[&frame]), MAX), ours);
    assert_eq!(read(&set.packed(RLE, &[], &[&frame]), MAX), ours, "an empty table");
    let (a, b) = frame.split_at(70);
    assert_eq!(read(&set.packed(RLE, &[], &[a, b]), MAX), ours, "one frame in two fragments");
    let other = rle(&[&[0xFB, 1], &[0xFB, 1]]);
    let two = set.clone().says(0x0028_0008, "2 ");
    assert_eq!(read(&two.packed(RLE, &[], &[&frame, &other]), MAX), ours, "of two, without a table");
    let second = frame.len() as u32 + 8;
    assert_eq!(read(&two.packed(RLE, &[0, second], &[&frame, &other]), MAX), ours, "of two, by the table");
    assert_eq!(read(&two.packed(RLE, &[second, second + 76], &[&other, &frame]), MAX), Err(DAMAGED), "the table points at no fragment's beginning");
    // Colors: a segment for each.
    let color = Set::color("RGB ", &[]).with(0x0028_0006, 1);
    let frame = rle(&[&[3, 255, 10, 0, 255], &[3, 0, 20, 0, 255], &[3, 0, 31, 0, 255]]);
    assert_eq!(read(&color.packed(RLE, &[], &[&frame]), MAX).unwrap().values, [85, 20, 0, 255]);

    for (what, frame) in [
        ("a segment too few", rle(&[&lower])),
        ("a segment that ends early", rle(&[&upper, &[4, 0, 1, 0x34, 0, 0xBC]])),
        ("a run past its segment", rle(&[&[9, 0, 0, 2, 8, 10, 15], &lower])),
        ("a run without its byte", rle(&[&upper, &[4, 0, 1, 0x34, 0, 0xBC, 0xFF]])),
        ("no header", vec![2, 0, 0, 0]),
        ("a segment inside the header", {
            let mut f = rle(&[&upper, &lower]);
            f[4] = 60;
            f
        }),
    ] {
        assert_eq!(read(&set.packed(RLE, &[], &[&frame]), MAX), Err(DAMAGED), "{what}");
    }
}

fn jpeg(b: &[u8], w: u32, h: u32, color: ExtendedColorType) -> Vec<u8> {
    let mut out = Vec::new();
    JpegEncoder::new_with_quality(&mut out, 100).write_image(b, w, h, color).unwrap();
    out
}

#[test]
fn a_jpeg_is_unpacked() {
    let of = |x: u32, y: u32| (x * 9 + y * 3) as u8;
    let all = || (0..16).flat_map(|y| (0..24).map(move |x| (x, y)));
    let grays: Vec<u8> = all().map(|(x, y)| of(x, y)).collect();
    let colors: Vec<u8> = all().flat_map(|(x, y)| [of(x, y), 200, of(y, x)]).collect();
    let near = |r: Result<Raw, NotRead>, to: &dyn Fn(usize) -> i32| {
        let raw = r.unwrap();
        assert_eq!((raw.width, raw.height, raw.bits_allocated, raw.bits_stored), (24, 16, 8, 8));
        for (i, v) in raw.values.iter().enumerate() {
            assert!((i32::from(*v) - to(i)).abs() <= 2, "pixel {i}: {v} for {}", to(i));
        }
    };
    let set = Set::new(16, 24, 8, 8, Vec::new());
    let stream = jpeg(&grays, 24, 16, ExtendedColorType::L8);
    near(read(&set.packed(JPEG, &[], &[&stream]), MAX), &|i| grays[i].into());
    let two = set.clone().says(0x0028_0008, "2 ");
    let (a, b) = stream.split_at(100);
    near(read(&two.packed(JPEG, &[], &[a, b, &[1, 2]]), MAX), &|i| grays[i].into());

    let color = set.clone().with(0x0028_0002, 3);
    let color_stream = jpeg(&colors, 24, 16, ExtendedColorType::Rgb8);
    let average = |i: usize| colors[3 * i..3 * i + 3].iter().map(|c| i32::from(*c)).sum::<i32>() / 3;
    for photometric in ["YBR_FULL_422", "YBR_FULL", "RGB ", "YBR_PARTIAL_422 "] {
        let set = color.clone().says(0x0028_0004, photometric);
        near(read(&set.packed(JPEG, &[], &[&color_stream]), MAX), &average);
    }

    let refused = |set: &Set, stream: &[u8]| read(&set.packed(JPEG, &[], &[stream]), MAX);
    assert_eq!(refused(&color.says(0x0028_0004, "RGB "), &stream), Err(DAMAGED), "one sample for three");
    assert_eq!(refused(&set, &color_stream), Err(DAMAGED), "three samples for one");
    assert_eq!(refused(&set.clone().with(0x0028_0010, 15), &stream), Err(DAMAGED), "another size");
    assert_eq!(refused(&set, &stream[..stream.len() - 2]), Err(DAMAGED), "no end");
    let palette = set.clone().says(0x0028_0004, "PALETTE COLOR ");
    assert_eq!(why(refused(&palette, &stream)), "a DICOM file with a color table over a JPEG, which is not read here");
    // A scan of a few bytes goes over the whole picture.
    let scan = stream.windows(2).position(|w| w == [0xFF, 0xDA]).unwrap();
    let end = stream.len() - 2;
    let scans = [&stream[..end], &stream[scan..end].repeat(32), &[0xFF, 0xD9]].concat();
    assert_eq!(why(refused(&set, &scans)), "a DICOM file whose JPEG has too many scans");
    let mut lossless = stream.clone();
    let header = stream.windows(2).position(|w| w == [0xFF, 0xC0]).unwrap();
    lossless[header + 1] = 0xC3;
    assert_eq!(refused(&set, &lossless), Err(DAMAGED));
    // Changed or cut anywhere: an answer, never a panic.
    for i in 0..stream.len() {
        let mut b = stream.clone();
        b[i] ^= 0x55;
        let _ = refused(&set, &b);
        assert!(refused(&set, &stream[..i]).is_err(), "cut at {i}");
    }
}

#[test]
fn frames_that_are_only_in_fragments_are_read() {
    let set = Set::gray();
    let bytes: Vec<u8> = GRAY.iter().flat_map(|v| v.to_le_bytes()).collect();
    assert_eq!(read(&set.packed(UNPACKED, &[], &[&bytes]), MAX), Ok(gray(&GRAY)));
    assert_eq!(read(&set.packed(UNPACKED, &[], &[&bytes[..4], &bytes[4..]]), MAX), Ok(gray(&GRAY)));
    let two = set.clone().says(0x0028_0008, "2 ");
    assert_eq!(read(&two.packed(UNPACKED, &[0, 20], &[&bytes, &[7; 12]]), MAX), Ok(gray(&GRAY)));
    assert_eq!(read(&two.packed(UNPACKED, &[], &[&bytes, &[7; 12]]), MAX), Ok(gray(&GRAY)));
    // The table of 64 bits: the first frame is the first two fragments.
    let offsets: Vec<u8> = [0_u64, 28].iter().flat_map(|o| o.to_le_bytes()).collect();
    let mut wide = two.packed(UNPACKED, &[], &[&bytes[..4], &bytes[4..], &[7; 12]]);
    let at = wide.windows(4).position(|w| w == b"\xE0\x7F\x10\x00").unwrap();
    let mut table = Vec::new();
    set.element(&mut table, 0x7FE0_0001, *b"OV", &offsets);
    wide.splice(at..at, table);
    assert_eq!(read(&wide, MAX), Ok(gray(&GRAY)));

    assert_eq!(read(&set.packed(UNPACKED, &[], &[&bytes[..10]]), MAX), Err(DAMAGED), "too few pixels");
    assert_eq!(read(&set.packed(UNPACKED, &[], &[]), MAX), Err(DAMAGED), "no fragment");
    assert_eq!(read(&set.file(UNPACKED), MAX), Err(DAMAGED), "not in fragments");
    assert_eq!(read(&set.packed(EXPLICIT, &[], &[&bytes]), MAX), Err(DAMAGED), "nothing says what packed them");
}

// ------------------------------------------------------------------ what is refused

#[test]
fn what_the_windows_app_refuses_is_refused_with_its_reason() {
    let set = Set::gray();
    for (syntax, reason) in [
        ("1.2.840.10008.1.2.4.51", "a DICOM file compressed as another kind of JPEG than the usual one, which is not read here"),
        ("1.2.840.10008.1.2.4.57", "a DICOM file compressed as JPEG Lossless, which is not read here"),
        ("1.2.840.10008.1.2.4.70", "a DICOM file compressed as JPEG Lossless, which is not read here"),
        ("1.2.840.10008.1.2.4.80", "a DICOM file compressed as JPEG-LS, which is not read here"),
        ("1.2.840.10008.1.2.4.90", "a DICOM file compressed as JPEG 2000, which is not read here"),
        ("1.2.840.10008.1.2.4.201", "a DICOM file compressed as JPEG 2000, which is not read here"),
        ("1.2.840.10008.1.2.4.100", "a DICOM file with a video"),
        ("1.2.840.10008.1.2.4.102", "a DICOM file with a video"),
        ("1.2.840.10008.1.2.4.94", "a DICOM file that does not hold its picture itself"),
        ("1.2.3.4", "a DICOM file in a format that the standard does not have"),
    ] {
        assert_eq!(why(read(&set.packed(syntax, &[], &[&[0; 12]]), MAX)), reason, "{syntax}");
    }
    let deep = "a DICOM file whose pixels have other than 8 or 16 bits, which is not read here";
    for (what, set, reason) in [
        ("32 bits", set.clone().with(0x0028_0100, 32), deep),
        ("1 bit", set.clone().with(0x0028_0100, 1).with(0x0028_0101, 1).with(0x0028_0102, 0), deep),
        (
            "floating point",
            set.clone().put(0x7FE0_0008, b"OF", Value::Bytes(vec![0; 24])),
            "a DICOM file with pixels in floating point, which is not read here",
        ),
        ("no pixels", set.clone().without(0x7FE0_0010), "a DICOM file without a picture"),
        ("signed colors", Set::color("RGB ", &[0; 12]).with(0x0028_0103, 1), "a DICOM file with signed colors, which is not read here"),
        ("colors that only a JPEG has", Set::color("YBR_PARTIAL_422 ", &[0; 12]), "a DICOM file with colors of a kind that is not read here"),
    ] {
        assert_eq!(why(set.read()), reason, "{what}");
    }
    assert_eq!(why(read(b"%PDF-1.7, and long enough", MAX)), "a file of a kind that isn't read here");
    assert_eq!(why(read(b"", MAX)), "a file of a kind that isn't read here");
}

/// A few bytes that say a large picture, or inflate to one: refused before there is room for it.
#[test]
fn small_files_do_not_become_large() {
    let large = |rows, columns| Set::new(rows, columns, 16, 16, vec![0; 8]);
    assert_eq!(large(8000, 8000).read(), Err(NotRead::TooLarge));
    assert_eq!(read(&large(9000, 8000).file(EXPLICIT), u64::MAX), Err(NotRead::TooLarge), "the Windows app's own limit");
    assert_eq!(large(7000, 7000).read(), Err(DAMAGED));
    let set = Set::gray();
    assert_eq!(read(&set.file(EXPLICIT), 5), Err(NotRead::TooLarge));
    assert!(read(&set.file(EXPLICIT), 6).is_ok());
    let run = rle(&[&[0x81, 0], &[0x81, 0]]);
    assert_eq!(read(&large(7000, 7000).packed(RLE, &[], &[&run]), MAX), Err(DAMAGED));
    assert_eq!(read(&large(8000, 8000).packed(RLE, &[], &[&run]), MAX), Err(NotRead::TooLarge));

    // Deflated: an element of 70 MB before the pixels, and one that is said to be long and is not there.
    let private = |said: u32, there: usize| {
        let mut b = b"\x09\x00\x10\x10UN\0\0".to_vec();
        put32(&mut b, said, false);
        b.extend(vec![0; there]);
        b.extend(set.bytes());
        labelled(DEFLATED, &deflated(&b))
    };
    assert_eq!(read(&private(1 << 20, 1 << 20), MAX), Ok(gray(&GRAY)));
    let long = private(70 << 20, 70 << 20);
    assert!(long.len() < 1 << 20);
    assert_eq!(why(read(&long, MAX)), "a DICOM file that inflates to more than the limit");
    assert_eq!(read(&private(60 << 20, 0), MAX), Err(DAMAGED));
    // More frames than may be inflated: refused by the length that is said, before any of them is read.
    let frames = |said: u32| {
        let mut b = set.clone().says(0x0028_0008, "2 ").bytes();
        let at = b.len() - 2 * GRAY.len() - 4;
        b[at..at + 4].copy_from_slice(&said.to_le_bytes());
        read(&labelled(DEFLATED, &deflated(&b)), MAX)
    };
    assert_eq!(why(frames(256 << 20)), "a DICOM file that inflates to more than the limit");
    assert_eq!(frames(255 << 20), Err(DAMAGED), "within the limit, and not there");
    let pixels = labelled(DEFLATED, &deflated(&large(7000, 7000).bytes()));
    assert_eq!(read(&pixels, MAX), Err(DAMAGED));
}

#[test]
fn a_file_of_millions_of_nothings_ends() {
    let empty = b"\x09\x00\x10\x10LO\0\0".repeat(1_000_001);
    assert_eq!(why(read(&labelled(EXPLICIT, &empty), MAX)), "a DICOM file with more elements than the limit");
    let items = [&b"\x09\x00\x10\x10SQ\0\0\xFF\xFF\xFF\xFF"[..], &b"\xFE\xFF\x00\xE0\0\0\0\0".repeat(1_000_001)];
    assert_eq!(why(read(&labelled(EXPLICIT, &items.concat()), MAX)), "a DICOM file with more elements than the limit");
}

/// Any byte changed, or the file cut anywhere: an answer, never a panic.
#[test]
fn damaged_files_of_every_kind_get_an_answer() {
    let set = Set::gray();
    let upper = [0xFF, 0, 0x80, 3, 2, 8, 10, 15, 0];
    let frame = rle(&[&upper, &[5, 0, 1, 0x34, 0, 0xBC, 0xFF, 0]]);
    let two = set.clone().says(0x0028_0008, "2 ");
    let sequence = b"\x09\x00\x20\x10  \0\0\xFF\xFF\xFF\xFF\xFE\xFF\x00\xE0\xFF\xFF\xFF\xFF\x10\x00\x10\x00\0\0\0\0\
                     \xFE\xFF\x0D\xE0\0\0\0\0\xFE\xFF\xDD\xE0\0\0\0\0";
    for file in [
        set.file(EXPLICIT),
        Set { implicit: true, ..set.clone() }.file(IMPLICIT),
        Set { big: true, ..set.clone() }.file(BIG),
        set.bytes(),
        labelled(DEFLATED, &deflated(&set.bytes())),
        labelled(EXPLICIT, &[&sequence[..], &set.bytes()].concat()),
        two.packed(RLE, &[0, frame.len() as u32 + 8], &[&frame, &frame]),
        two.packed(UNPACKED, &[], &[&[1; 12], &[2; 12]]),
        Set::color("YBR_FULL_422", &[9; 8]).file(EXPLICIT),
    ] {
        assert!(read(&file, MAX).is_ok());
        for i in 0..file.len() {
            let _ = read(&file[..i], MAX);
            for to in [0, 1, 0x7F, 0x80, 0xFE, 0xFF] {
                let mut b = file.clone();
                b[i] = to;
                let _ = read(&b, MAX);
            }
        }
    }
}
