// SPDX-License-Identifier: AGPL-3.0-or-later
//! One pass over a DICOM file up to its first frame, by the rules of `DicomImageReader.Parser` (PS3.5, PS3.10): the encoding
//! as the file says, or as its bytes show where writers broke the standard. The attributes of the image are kept, everything else
//! is skipped, and nothing after the first frame is looked at.

use std::borrow::Cow;

use super::frames::{self, Packing};
use super::pixels::{Attributes, Layout};
use super::source::Source;
use super::{ITEM, ITEM_END, LONG_VRS, MAX_SEQUENCE_DEPTH, NotRead, Raw, SEQUENCE_END, UNDEFINED, VRS, damaged, refused, trimmed};

/// What a deflated data set may inflate to: before its pixels, and in all. The Windows app takes 1 GB in all; a server that
/// makes several pictures at a time takes less, which is still more than twice an X-ray's raw pixels.
const MAX_INFLATED_BEFORE_PIXELS: u64 = 64 * 1024 * 1024;
const MAX_INFLATED: u64 = 256 * 1024 * 1024;
/// Elements, items and fragments of one file: this bounds the time that a file of millions of empty ones takes.
const MAX_HEADERS: u32 = 1_000_000;
/// Elements with blanks for their VR whose form only shows behind their value.
const MAX_LOOKS: u32 = 10_000;
const MAX_KEPT_VALUE: u32 = 256 * 1024;
const MAX_PACKED_FRAME: u64 = 256 * 1024 * 1024;
const MAX_FRAGMENTS: usize = 65_536;

/// How far apart rows and columns are at the sensor (Imager Pixel Spacing).
const SPACING: u32 = 0x0018_1164;
const PIXELS: u32 = 0x7FE0_0010;
const OFFSETS: u32 = 0x7FE0_0001;
const OFFSET_LENGTHS: u32 = 0x7FE0_0002;

const BLANK: [u8; 2] = *b"  ";

/// How a transfer syntax writes the data set (PS3.6 table A-1).
#[derive(Clone, Copy, PartialEq)]
enum Syntax {
    Implicit,
    Explicit,
    BigEndian,
    Deflated,
    Packed(Packing),
}

impl Syntax {
    fn of(uid: &[u8]) -> Result<Self, NotRead> {
        let Some(rest) = uid.strip_prefix(b"1.2.840.10008.1.") else {
            return refused("a DICOM file in a format that the standard does not have");
        };
        refused(match rest {
            // The second is Papyrus 3.
            b"2" | b"20" => return Ok(Self::Implicit),
            b"2.1" => return Ok(Self::Explicit),
            b"2.2" => return Ok(Self::BigEndian),
            b"2.1.99" => return Ok(Self::Deflated),
            b"2.1.98" => return Ok(Self::Packed(Packing::None)),
            b"2.4.50" => return Ok(Self::Packed(Packing::Jpeg)),
            b"2.5" => return Ok(Self::Packed(Packing::Rle)),
            b"2.4.57" | b"2.4.58" | b"2.4.65" | b"2.4.66" | b"2.4.70" => "a DICOM file compressed as JPEG Lossless, which is not read here",
            b"2.4.51" | b"2.4.52" | b"2.4.53" | b"2.4.54" | b"2.4.55" | b"2.4.56" | b"2.4.59" | b"2.4.60" | b"2.4.61" | b"2.4.62" | b"2.4.63"
            | b"2.4.64" => "a DICOM file compressed as another kind of JPEG than the usual one, which is not read here",
            b"2.4.80" | b"2.4.81" => "a DICOM file compressed as JPEG-LS, which is not read here",
            b"2.4.90" | b"2.4.91" | b"2.4.92" | b"2.4.93" | b"2.4.201" | b"2.4.202" | b"2.4.203" => {
                "a DICOM file compressed as JPEG 2000, which is not read here"
            }
            b"2.4.110" | b"2.4.111" | b"2.4.112" => "a DICOM file compressed as JPEG XL, which is not read here",
            b"2.8.1" => "a DICOM file with deflated frames, which is not read here",
            b"2.4.94" | b"2.4.95" | b"2.4.204" | b"2.4.205" | b"2.6.1" | b"2.6.2" | b"2.7.1" | b"2.7.2" | b"2.7.3" => {
                "a DICOM file that does not hold its picture itself"
            }
            _ if rest.starts_with(b"2.4.10") => "a DICOM file with a video",
            _ => "a DICOM file in a format that the standard does not have",
        })
    }
}

struct Header {
    tag: u32,
    /// `UN` where the file does not say and the reader need not know.
    vr: [u8; 2],
    length: u32,
}

/// How the elements of a data set, or of a part of it, are written.
#[derive(Clone, Copy)]
struct Form {
    implicit: bool,
    big: bool,
}

pub(super) struct Parser<'a> {
    source: Source<'a>,
    form: Form,
    packing: Option<Packing>,
    image: Attributes,
    /// The first two entries of the Extended Offset Table.
    offsets: [Option<u64>; 2],
    headers: u32,
    looks: u32,
}

fn u16_of(b: &[u8], big: bool) -> u16 {
    match *b {
        [a, b, ..] if big => u16::from_be_bytes([a, b]),
        [a, b, ..] => u16::from_le_bytes([a, b]),
        _ => 0,
    }
}

fn u32_of(b: &[u8], big: bool) -> u32 {
    match *b {
        [a, b, c, d, ..] if big => u32::from_be_bytes([a, b, c, d]),
        [a, b, c, d, ..] => u32::from_le_bytes([a, b, c, d]),
        _ => 0,
    }
}

/// The group comes first, each half in the byte order of the file.
fn tag_of(b: &[u8], big: bool) -> u32 {
    (u32::from(u16_of(b, big)) << 16) | u32::from(u16_of(b.get(2..).unwrap_or_default(), big))
}

fn is_blank(h: &[u8; 8]) -> bool {
    h[4..6] == BLANK
}

/// Whether the header has its VR in letters, or two blanks in their place.
fn is_explicit(h: &[u8; 8]) -> bool {
    is_blank(h) || VRS.iter().any(|v| v[..] == h[4..6])
}

fn is_long(vr: [u8; 2]) -> bool {
    LONG_VRS.contains(&&vr)
}

/// The VR of an attribute that is kept (PS3.6), for a file that does not say it.
fn known_vr(tag: u32) -> [u8; 2] {
    *match tag {
        SPACING => b"DS",
        0x0028_0004 => b"CS",
        0x0028_0008 => b"IS",
        PIXELS | 0x0028_1201..=0x0028_1203 => b"OW",
        OFFSETS | OFFSET_LENGTHS => b"OV",
        _ if is_kept(tag) => b"US",
        _ => b"UN",
    }
}

fn is_kept(tag: u32) -> bool {
    matches!(
        tag,
        SPACING
            | 0x0028_0002
            | 0x0028_0004
            | 0x0028_0006
            | 0x0028_0008
            | 0x0028_0010
            | 0x0028_0011
            | 0x0028_0100..=0x0028_0103
            | 0x0028_1101..=0x0028_1103
            | 0x0028_1201..=0x0028_1203
            | OFFSETS
            | OFFSET_LENGTHS
    )
}

impl<'a> Parser<'a> {
    pub fn new(bytes: &'a [u8]) -> Self {
        Self {
            source: Source::new(bytes),
            form: Form { implicit: false, big: false },
            packing: None,
            image: Attributes::default(),
            offsets: [None; 2],
            headers: 0,
            looks: 0,
        }
    }

    /// The picture, and what the file says of it.
    pub fn read(mut self, max_pixels: u64) -> Result<(Raw, Attributes), NotRead> {
        self.start()?;
        let raw = self.data_set(max_pixels)?;
        Ok((raw, self.image))
    }

    // -------------------------------------------------------------- the beginning, and how the rest is written

    fn start(&mut self) -> Result<(), NotRead> {
        let (head, n) = self.source.peek::<136>()?;
        let mut has_meta = false;
        if n >= 132 && head[128..132] == *b"DICM" {
            self.source.skip(132)?;
            has_meta = true;
        } else if head.starts_with(b"DICM") {
            return refused("no DICOM file: its beginning is missing");
        } else {
            // An empty preamble without the mark. What follows is looked at as if it stood at the beginning.
            if n == 136 && head[..128].iter().all(|b| *b == 0) {
                self.source.skip(128)?;
            }
            let (first, n) = self.source.peek::<8>()?;
            if n == 8 && u16_of(&first, false) == 2 {
                has_meta = is_explicit(&first) || self.fits_implicit(&first);
            }
        }
        let syntax = if has_meta { self.file_meta()? } else { None };
        let Some(syntax) = syntax else { return self.detect() };
        match syntax {
            Syntax::Implicit => self.form.implicit = true,
            Syntax::BigEndian => self.form.big = true,
            Syntax::Explicit => self.check_label()?,
            Syntax::Packed(p) => {
                self.packing = Some(p);
                self.check_label()?;
            }
            Syntax::Deflated => {
                let held = std::mem::replace(&mut self.source, Source::new(&[]));
                self.source = held.inflated(MAX_INFLATED_BEFORE_PIXELS);
                self.check_label()?;
            }
        }
        Ok(())
    }

    /// Whether the header, taken for one without a VR, has a length that the rest of the file can hold.
    fn fits_implicit(&self, h: &[u8; 8]) -> bool {
        let length = u32_of(&h[4..], false);
        length == UNDEFINED || self.source.left().is_none_or(|left| u64::from(length) + 8 <= left)
    }

    /// Some writers said Explicit VR of a data set in Implicit VR.
    fn check_label(&mut self) -> Result<(), NotRead> {
        let (first, n) = self.source.peek::<8>()?;
        self.form.implicit = n == 8 && !is_explicit(&first) && self.fits_implicit(&first);
        Ok(())
    }

    /// The File Meta Information: the transfer syntax, when it says one.
    fn file_meta(&mut self) -> Result<Option<Syntax>, NotRead> {
        let (first, n) = self.source.peek::<8>()?;
        let form = Form { implicit: n == 8 && u16_of(&first, false) == 2 && !is_explicit(&first), big: false };
        let mut uid = Vec::new();
        loop {
            let (group, n) = self.source.peek::<2>()?;
            if n < 2 || u16_of(&group, false) != 2 {
                break;
            }
            let h = self.header(form, false)?;
            if h.length == UNDEFINED {
                return damaged();
            }
            if h.tag != 0x0002_0010 {
                self.source.skip(h.length.into())?;
                continue;
            }
            if h.length > 256 {
                return damaged();
            }
            uid = trimmed(&self.source.take(h.length.into())?).to_vec();
        }
        if uid.is_empty() { Ok(None) } else { Syntax::of(&uid).map(Some) }
    }

    /// Without a transfer syntax the first element tells. It has to look like the beginning of a data set.
    fn detect(&mut self) -> Result<(), NotRead> {
        let (first, n) = self.source.peek::<8>()?;
        let explicit = is_explicit(&first);
        let (little, big) = (u16_of(&first, false), u16_of(&first, true));
        let is_big = explicit && big < little;
        let group = if is_big { big } else { little };
        let is_start = group == 4 || (8..=0xFF).contains(&group);
        if n < 8 || !is_start || !(explicit || self.fits_implicit(&first)) {
            return refused("a file of a kind that isn't read here");
        }
        self.form = Form { implicit: !explicit, big: is_big };
        Ok(())
    }

    // -------------------------------------------------------------- elements

    fn count_header(&mut self) -> Result<(), NotRead> {
        self.headers += 1;
        if self.headers > MAX_HEADERS {
            return refused("a DICOM file with more elements than the limit");
        }
        Ok(())
    }

    /// `in_item`: inside an item without a length, whose end may follow.
    fn header(&mut self, form: Form, in_item: bool) -> Result<Header, NotRead> {
        self.count_header()?;
        let h = self.source.take_array::<8>()?;
        let tag = tag_of(&h, form.big);
        if form.implicit {
            return Ok(Header { tag, vr: known_vr(tag), length: u32_of(&h[4..], false) });
        }
        let blank = is_blank(&h);
        if !is_explicit(&h) {
            return damaged();
        }
        let mut vr = if blank { known_vr(tag) } else { [h[4], h[5]] };
        let long = if blank && vr == *b"UN" { self.is_blank_long(&h, form.big, in_item)? } else { is_long(vr) };
        if !long {
            return Ok(Header { tag, vr, length: u16_of(&h[6..], form.big).into() });
        }
        let length = u32_of(&self.source.take_array::<4>()?, form.big);
        if blank && vr == *b"UN" && length == UNDEFINED {
            vr = self.blank_sequence()?;
        }
        Ok(Header { tag, vr, length })
    }

    /// Whether an element with two blanks for its VR has the form with a length of 32 bits, which was just before the
    /// position; only the bytes behind it tell.
    fn is_blank_long(&mut self, h: &[u8; 8], big: bool, in_item: bool) -> Result<bool, NotRead> {
        let (next, n) = self.source.peek::<8>()?;
        if h[6..] != [0, 0] || n < 4 {
            return Ok(false);
        }
        let length = u32_of(&next, big);
        if length == UNDEFINED {
            return Ok(true);
        }
        if self.source.left().is_some_and(|left| u64::from(length) + 4 > left) {
            return Ok(false);
        }
        let group = tag_of(h, big) >> 16;
        if n < 8 || !is_likely_next(&next, group, big, in_item) {
            return Ok(true);
        }
        self.looks += 1;
        if self.looks > MAX_LOOKS {
            return refused("a DICOM file with more elements of an unknown kind than the limit");
        }
        Ok(match self.source.peek_at::<8>(4 + u64::from(length))? {
            None => false,
            Some((_, 0)) => true,
            Some((after, n)) => n == 8 && is_likely_next(&after, group, big, in_item),
        })
    }

    /// Whether the items of a sequence with blanks for its VR are in the form of the data set (`SQ`) or in Implicit VR (`UN`):
    /// the first element of the first one tells.
    fn blank_sequence(&mut self) -> Result<[u8; 2], NotRead> {
        let (first, n) = self.source.peek::<16>()?;
        if n < 16 || u32_of(&first[4..], false) != UNDEFINED {
            return Ok(*b"SQ");
        }
        let mut inner = [0; 8];
        inner.copy_from_slice(&first[8..]);
        let is_delimiter = inner.starts_with(&[0xFE, 0xFF]) || inner.starts_with(&[0xFF, 0xFE]);
        Ok(if is_delimiter || is_explicit(&inner) { *b"SQ" } else { *b"UN" })
    }

    fn data_set(&mut self, max_pixels: u64) -> Result<Raw, NotRead> {
        loop {
            let (tag, n) = self.source.peek::<4>()?;
            if n == 0 {
                return refused("a DICOM file without a picture");
            }
            if n < 4 || u16_of(&tag, self.form.big) == 0xFFFE {
                return damaged();
            }
            let h = self.header(self.form, false)?;
            match h.tag {
                PIXELS => return self.pixels(&h, max_pixels),
                0x7FE0_0008 | 0x7FE0_0009 => {
                    return refused("a DICOM file with pixels in floating point, which is not read here");
                }
                _ if h.length == UNDEFINED => self.skip_open(&h, self.form, 1)?,
                0x0028_1221..=0x0028_1223 => {
                    self.image.has_segmented_palette = true;
                    self.source.skip(h.length.into())?;
                }
                _ if h.vr == *b"SQ" || !is_kept(h.tag) => self.source.skip(h.length.into())?,
                _ => self.keep(&h)?,
            }
        }
    }

    /// An element without a length: a sequence, or the pixels of a small picture inside an item.
    fn skip_open(&mut self, h: &Header, form: Form, depth: usize) -> Result<(), NotRead> {
        match &h.vr {
            _ if form.implicit => self.skip_sequence(form, depth),
            b"SQ" => self.skip_sequence(form, depth),
            // PS3.5 6.2.2.
            b"UN" => self.skip_sequence(Form { implicit: true, big: false }, depth),
            b"OB" | b"OW" if depth > 1 => self.skip_sequence(form, depth),
            _ => damaged(),
        }
    }

    fn skip_sequence(&mut self, form: Form, depth: usize) -> Result<(), NotRead> {
        if depth > MAX_SEQUENCE_DEPTH {
            return damaged();
        }
        loop {
            self.count_header()?;
            let item = self.source.take_array::<8>()?;
            let length = u32_of(&item[4..], form.big);
            match tag_of(&item, form.big) {
                SEQUENCE_END => return Ok(()),
                ITEM if length != UNDEFINED => self.source.skip(length.into())?,
                ITEM => self.skip_item(form, depth)?,
                _ => return damaged(),
            }
        }
    }

    fn skip_item(&mut self, form: Form, depth: usize) -> Result<(), NotRead> {
        loop {
            let (tag, n) = self.source.peek::<4>()?;
            let tag = tag_of(&tag, form.big);
            if n == 4 && tag == ITEM_END {
                self.count_header()?;
                return self.source.skip(8);
            }
            if n < 4 || tag >> 16 == 0xFFFE {
                return damaged();
            }
            let h = self.header(form, true)?;
            if h.length == UNDEFINED {
                self.skip_open(&h, form, depth + 1)?;
            } else {
                self.source.skip(h.length.into())?;
            }
        }
    }

    fn keep(&mut self, h: &Header) -> Result<(), NotRead> {
        if matches!(h.tag, OFFSETS | OFFSET_LENGTHS) {
            // Only where the second frame begins matters.
            let table = self.source.take(h.length.min(16).into())?;
            if h.tag == OFFSETS {
                let entry = |i: usize| Some(u64::from_le_bytes(*table.get(8 * i..)?.first_chunk()?));
                self.offsets = [entry(0), entry(1)];
            }
            return self.source.skip(u64::from(h.length) - table.len() as u64);
        }
        if h.length > MAX_KEPT_VALUE {
            return damaged();
        }
        let v = self.source.take(h.length.into())?;
        let big = self.form.big;
        let number = || match v.len() {
            0 => Ok(None),
            n if n % 2 != 0 => damaged(),
            _ => Ok(Some(u16_of(&v, big))),
        };
        let image = &mut self.image;
        match h.tag {
            SPACING => image.spacing = spacing(trimmed(&v)),
            0x0028_0002 => image.samples = number()?,
            0x0028_0004 => image.photometric = trimmed(&v).to_vec(),
            0x0028_0006 => image.planar = number()?,
            0x0028_0008 => image.frames = whole_number(trimmed(&v))?,
            0x0028_0010 => image.rows = number()?,
            0x0028_0011 => image.columns = number()?,
            0x0028_0100 => image.allocated = number()?,
            0x0028_0101 => image.stored = number()?,
            0x0028_0102 => image.high = number()?,
            0x0028_0103 => image.signed = number()?,
            0x0028_1101..=0x0028_1103 => {
                if v.len() != 6 {
                    return damaged();
                }
                let of = |i: usize| u16_of(&v[2 * i..], big);
                image.descriptors[(h.tag - 0x0028_1101) as usize] = Some([of(0), of(1), of(2)]);
            }
            0x0028_1201..=0x0028_1203 => {
                let v = if big { swapped(&v) } else { v.into_owned() };
                image.tables[(h.tag - 0x0028_1201) as usize] = Some(v);
            }
            _ => {}
        }
        Ok(())
    }

    // -------------------------------------------------------------- pixels

    fn pixels(&mut self, h: &Header, max_pixels: u64) -> Result<Raw, NotRead> {
        self.source.allow(MAX_INFLATED);
        let info = self.image.info()?;
        let Some(packing) = self.packing else {
            // Packed pixels without the name of what packed them.
            if h.length == UNDEFINED {
                return damaged();
            }
            let layout = Layout::of(&info, true, max_pixels)?;
            let length = u64::from(h.length);
            let frame = layout.bytes() as u64;
            if length < frame || self.source.left().is_some_and(|left| length > left) {
                return damaged();
            }
            let mut bytes = self.source.take(frame)?;
            if self.source.left().is_none() {
                self.source.skip(length - frame)?;
            }
            // PS3.5 7.3: words of 16 bits, whatever the samples are.
            if self.form.big && h.vr == *b"OW" {
                bytes = Cow::Owned(swapped(&bytes));
            }
            return self.image.raw(&bytes, &layout);
        };
        if h.length != UNDEFINED {
            return damaged();
        }
        Layout::of(&info, false, max_pixels)?;
        let packed = self.first_frame(packing)?;
        let (bytes, info) = frames::unpack(packing, packed, &info)?;
        let layout = Layout::of(&info, true, max_pixels)?;
        if bytes.len() < layout.bytes() {
            return damaged();
        }
        self.image.raw(&bytes, &layout)
    }

    /// The fragments of the first frame (PS3.5 A.4). It ends where a table of offsets says; without one, with its fragment
    /// where each frame is one, else with the first that ends as a JPEG does.
    fn first_frame(&mut self, packing: Packing) -> Result<Cow<'a, [u8]>, NotRead> {
        self.count_header()?;
        let item = self.source.take_array::<8>()?;
        let length = u32_of(&item[4..], false);
        if tag_of(&item, false) != ITEM || length == UNDEFINED || !length.is_multiple_of(4) {
            return damaged();
        }
        let table = self.source.take(length.min(8).into())?;
        self.source.skip(u64::from(length) - table.len() as u64)?;
        let many = self.image.frames.is_some_and(|n| n > 1);
        let entry = |i: usize| table.get(4 * i..4 * i + 4).map(|b| u64::from(u32_of(b, false)));
        let [first, second] = if length >= 4 { [entry(0), entry(1)] } else { self.offsets };
        let start = first.unwrap_or(0);
        let end = second.filter(|_| many).unwrap_or(u64::MAX);
        if end <= start {
            return damaged();
        }
        let unmarked = many && first.is_none();
        let (mut frame, mut count, mut offset) = (Cow::Borrowed(&[][..]), 0, 0_u64);
        while offset < end || count == 0 {
            self.count_header()?;
            let item = self.source.take_array::<8>()?;
            let length = u32_of(&item[4..], false);
            match tag_of(&item, false) {
                SEQUENCE_END => break,
                ITEM if length != UNDEFINED => {}
                _ => return damaged(),
            }
            let at = offset;
            offset += 8 + u64::from(length);
            if at < start {
                self.source.skip(length.into())?;
                continue;
            }
            if frame.len() as u64 + u64::from(length) > MAX_PACKED_FRAME {
                return Err(NotRead::TooLarge);
            }
            if count == MAX_FRAGMENTS {
                return damaged();
            }
            let fragment = self.source.take(length.into())?;
            let is_last = unmarked
                && match packing {
                    Packing::Jpeg => fragment.ends_with(&[0xFF, 0xD9]) || fragment.ends_with(&[0xFF, 0xD9, 0]),
                    Packing::Rle | Packing::None => true,
                };
            if count == 0 {
                frame = fragment;
            } else {
                frame.to_mut().extend_from_slice(&fragment);
            }
            count += 1;
            if is_last {
                break;
            }
        }
        if count == 0 { damaged() } else { Ok(frame) }
    }
}

/// Whether the header can follow an element of `group`: one of the same or a later group with a VR, or the end of the item.
fn is_likely_next(h: &[u8; 8], group: u32, big: bool, in_item: bool) -> bool {
    let tag = tag_of(h, big);
    if tag >> 16 == 0xFFFE {
        return in_item && tag == ITEM_END && h[4..] == [0; 4];
    }
    tag >> 16 >= group && is_explicit(h) && (is_blank(h) || !is_long([h[4], h[5]]) || h[6..] == [0, 0])
}

/// Two decimal strings (`DS`), of the rows and then of the columns; here the width comes first. What can't be a size is one that isn't known.
fn spacing(v: &[u8]) -> Option<[f32; 2]> {
    let mut sizes = std::str::from_utf8(v).ok()?.split('\\').map(|n| n.trim().parse::<f32>().ok().filter(|n| *n > 0.0 && n.is_finite()));
    match (sizes.next(), sizes.next(), sizes.next()) {
        (Some(Some(y)), Some(Some(x)), None) => Some([x, y]),
        _ => None,
    }
}

/// An integer string (`IS`).
fn whole_number(v: &[u8]) -> Result<Option<i32>, NotRead> {
    if v.is_empty() {
        return Ok(None);
    }
    let text = std::str::from_utf8(v).unwrap_or("?");
    let text = text.trim_matches(|c| matches!(c, '\t'..='\r' | ' '));
    text.parse().map(Some).or_else(|_| damaged())
}

fn swapped(b: &[u8]) -> Vec<u8> {
    let mut out = b.to_vec();
    out.chunks_exact_mut(2).for_each(|w| w.swap(0, 1));
    out
}
