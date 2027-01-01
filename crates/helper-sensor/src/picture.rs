// SPDX-License-Identifier: AGPL-3.0-or-later
//! A picture, put together from what a source hands over, and what of it is missing.
//!
//! A source may say that an image is done before all of it came. Such a picture is kept, because the patient has been exposed, and never counts as
//! whole: what came stands where it belongs, and the rows where something is missing are known. The rules are carried over from the Windows app's
//! builders (see NOTICE).
use crate::twain::{DONT_CARE32, Strip};
use helper_protocol::pipe::{Black, ByteOrder, MAX_GAPS, MAX_PICTURE, MAX_SIDE};

/// Why a picture of this size isn't taken, or `None`. Asked before memory is taken for it. A height of 0 or less isn't known yet; then the rows are
/// counted while they come.
pub fn size_problem(width: i64, height: i64, bits_per_point: u16) -> Option<String> {
    let most = i64::from(MAX_SIDE);
    // The sides are small where they are multiplied.
    let is_right =
        (1..=most).contains(&width) && height <= most && (width * height.max(1) * i64::from(bits_per_point.max(1)) + 7) / 8 <= MAX_PICTURE as i64;
    (!is_right).then(|| {
        let height = if height <= 0 { "an unknown number of".to_owned() } else { height.to_string() };
        format!("the source announced an image of {width} x {height} points with {bits_per_point} bits each, which is more than any X-ray has")
    })
}

/// Which bytes of a row came, as pieces that don't touch, in order.
#[derive(Clone, Debug, Default)]
struct Came(Vec<(usize, usize)>);

impl Came {
    fn add(&mut self, from: usize, to: usize) {
        let (mut from, mut to) = (from, to);
        self.0.retain(|&(a, b)| {
            let is_apart = b < from || a > to;
            if !is_apart {
                from = from.min(a);
                to = to.max(b);
            }
            is_apart
        });
        let at = self.0.partition_point(|&(a, _)| a < from);
        self.0.insert(at, (from, to));
    }

    fn is_whole(&self, row: usize) -> bool {
        self.0 == [(0, row)]
    }
}

/// The rows of a picture while they come.
#[derive(Debug)]
pub struct Rows {
    row: usize,
    bytes_per_point: usize,
    height: Option<u32>,
    bytes: Vec<u8>,
    came: Vec<Came>,
    is_beyond: bool,
}

/// The rows when all came that will come.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Placed {
    /// From the top to the last row that came, without anything between the rows. What is missing is 0.
    pub bytes: Vec<u8>,
    /// How many rows came whole.
    pub rows: u32,
    /// Where rows are missing or not whole before the last one that came: the first, and how many. A piece of a row stays in the picture.
    pub gaps: Vec<[u32; 2]>,
}

impl Rows {
    /// For rows of so many points. It takes no memory yet. The size was looked at with [`size_problem`] before.
    pub fn new(width: u32, bytes_per_point: usize, height: Option<u32>) -> Rows {
        Rows { row: width as usize * bytes_per_point, bytes_per_point, height, bytes: Vec::new(), came: Vec::new(), is_beyond: false }
    }

    /// The source sent rows behind the last one it announced, or, if it announced none, behind the last one that a picture may have. They are left
    /// out.
    pub fn is_beyond(&self) -> bool {
        self.is_beyond
    }

    /// The next piece. `buffer` was all 0 before the source wrote into it. Rows that don't fit in it didn't come, and neither did those behind the
    /// bytes that the source says it wrote, unless something stands there: some sources write more than they say.
    pub fn add(&mut self, buffer: &[u8], strip: &Strip) {
        let said = |value: u32, unsaid: usize| if value == DONT_CARE32 { unsaid } else { value as usize };
        let (x, y) = (said(strip.x, 0).saturating_mul(self.bytes_per_point), said(strip.y, 0));
        if x >= self.row || strip.rows == DONT_CARE32 {
            return;
        }
        let length = said(strip.columns, usize::MAX).saturating_mul(self.bytes_per_point).min(self.row - x);
        let stride = said(strip.bytes_per_row, length).max(length);
        let written = match strip.written {
            DONT_CARE32 => buffer.len(),
            // Some never fill it in. Nothing but 0 in the whole piece means that it is true.
            0 if buffer.iter().any(|b| *b != 0) => buffer.len(),
            written => (written as usize).min(buffer.len()),
        };
        let highest = self.height.unwrap_or(MAX_SIDE).min((MAX_PICTURE / self.row.max(1) as u64) as u32) as usize;
        for r in 0..strip.rows as usize {
            let (from, y) = (r.saturating_mul(stride), y.saturating_add(r));
            if length == 0 || from >= buffer.len() {
                break;
            }
            let piece = &buffer[from..buffer.len().min(from + length)];
            let sure = written.saturating_sub(from).min(piece.len());
            let count = if piece[sure..].iter().any(|b| *b != 0) { piece.len() } else { sure };
            // Only whole points.
            let count = count - count % self.bytes_per_point;
            if count == 0 {
                continue;
            }
            if y >= highest {
                self.is_beyond = true;
                break;
            }
            if self.came.len() <= y {
                self.came.resize(y + 1, Came::default());
                self.bytes.resize((y + 1) * self.row, 0);
            }
            let at = y * self.row + x;
            self.bytes[at..at + count].copy_from_slice(&piece[..count]);
            self.came[y].add(x, x + count);
        }
    }

    /// What came, or `None` if nothing did.
    pub fn finish(mut self) -> Option<Placed> {
        let row = self.row;
        let is_whole = |came: &Came| came.is_whole(row);
        // The picture ends with a row that came. If nothing but pieces came behind the last whole one, the last of them ends it, as what came is kept;
        // then the gap before it says that the picture isn't whole. A single one would pass for a whole row, so it is left out.
        let whole = self.came.iter().rposition(is_whole).map_or(0, |last| last + 1);
        let mut all = self.came.len();
        if all == whole + 1 {
            all = whole;
        }
        if all == 0 {
            return None;
        }
        self.bytes.truncate(all * row);
        let mut gaps: Vec<[u32; 2]> = Vec::new();
        for (y, _) in self.came[..all - 1].iter().enumerate().filter(|(_, came)| !is_whole(came)) {
            match gaps.last_mut() {
                Some([first, count]) if *first + *count == y as u32 => *count += 1,
                _ => gaps.push([y as u32, 1]),
            }
        }
        // More gaps than can be told: those with the fewest rows between them become one. Their rows stay in the picture.
        while gaps.len() > MAX_GAPS {
            let between = |i: &usize| gaps[i + 1][0] - gaps[*i][0] - gaps[*i][1];
            let Some(i) = (0..gaps.len() - 1).min_by_key(between) else { break };
            let [first, count] = gaps.remove(i + 1);
            gaps[i][1] = first + count - gaps[i][0];
        }
        let rows = all as u32 - gaps.iter().map(|[_, count]| count).sum::<u32>();
        Some(Placed { bytes: self.bytes, rows, gaps })
    }
}

/// A picture as it goes to the helper.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Picture {
    /// Points in a row.
    pub width: u32,
    /// Rows as they were announced.
    pub height: Option<u32>,
    /// What came.
    pub placed: Placed,
    /// Used bits of a sample.
    pub bits_per_sample: u8,
    /// 8 or 16 for gray, 24 for color.
    pub bits_per_point: u8,
    /// Which end is black.
    pub black: Black,
    /// Only for 16 bits.
    pub byte_order: ByteOrder,
    /// Points in a meter.
    pub per_meter: Option<[u32; 2]>,
}

/// From points per inch.
pub fn per_meter(dpi: (f64, f64)) -> Option<[u32; 2]> {
    let one = |dpi: f64| (dpi.is_finite() && dpi > 0.0 && dpi < 1e6).then(|| (dpi / 0.0254).round() as u32);
    Some([one(dpi.0)?, one(if dpi.1 > 0.0 { dpi.1 } else { dpi.0 })?])
}

/// What a bitmap's header says.
struct Header {
    width: i64,
    height: i64,
    is_top_down: bool,
    bits: u16,
    compression: u32,
    per_meter: [i32; 2],
    table: usize,
    pixels: usize,
}

/// Bytes of the smallest header that is read.
pub const BITMAP_HEADER: usize = 40;

/// The size that a bitmap's first 40 bytes announce: width, height, bits of a point, and the bytes of the whole if they can be counted. `None` if it
/// isn't a header. The Windows layer asks this before it copies anything.
pub fn bitmap_size(header: &[u8]) -> Option<(i64, i64, u16, Option<usize>)> {
    let h = Header::read(header)?;
    let whole = size_problem(h.width, h.height, h.bits).is_none().then(|| h.pixels + h.stride() * h.height as usize);
    Some((h.width, h.height, h.bits, whole))
}

impl Header {
    fn read(bytes: &[u8]) -> Option<Header> {
        let i32_at = |at: usize| bytes.get(at..)?.split_first_chunk::<4>().map(|(b, _)| i32::from_le_bytes(*b));
        let size = usize::try_from(i32_at(0)?).ok().filter(|size| (BITMAP_HEADER..=4096).contains(size))?;
        let (width, height) = (i64::from(i32_at(4)?), i64::from(i32_at(8)?));
        let bits = (i32_at(12)? as u32 >> 16) as u16;
        let compression = i32_at(16)? as u32;
        let used = usize::try_from(i32_at(32)?).ok().filter(|used| *used <= 256)?;
        let colors = match bits {
            _ if used > 0 => used,
            1 | 4 | 8 => 1 << bits,
            _ => 0,
        };
        let table = size + if size == BITMAP_HEADER && compression == 3 { 12 } else { 0 };
        let per_meter = [i32_at(24)?, i32_at(28)?];
        (width > 0 && height != 0 && matches!(bits, 1 | 4 | 8 | 16 | 24 | 32)).then_some(Header {
            width,
            height: height.abs(),
            is_top_down: height < 0,
            bits,
            compression,
            per_meter,
            table,
            pixels: table + colors * 4,
        })
    }

    fn stride(&self) -> usize {
        (self.width as usize * usize::from(self.bits)).div_ceil(32) * 4
    }
}

/// A source's native image. It lies from the bottom up and filled up to 4 bytes, with a table of grays or colors; here it becomes rows from the top.
/// A table of grays that runs from white to black says which end is black, and the bytes stay as they are. Any other table is looked up. `bytes` may
/// end early: then rows are missing. `is_gray`: what the source said about the image; 16 bits mean color in a bitmap, unless it says gray.
pub fn from_native(bytes: &[u8], is_gray: bool, dpi: (f64, f64)) -> Result<Picture, String> {
    let header = Header::read(bytes).ok_or("the native image has no usable header")?;
    if let Some(problem) = size_problem(header.width, header.height, header.bits) {
        return Err(problem);
    }
    if !matches!(header.compression, 0 | 3) || (header.compression == 3 && header.bits != 32) || (header.bits == 16 && !is_gray) {
        return Err(format!("the native image has {} bits and compression {}, which isn't read", header.bits, header.compression));
    }
    let (width, height) = (header.width as usize, header.height as usize);
    let (stride, points) = (header.stride(), bytes.get(header.pixels..).unwrap_or_default());
    let whole = (points.len() / stride).min(height);
    if whole == 0 {
        return Err("not one row of the native image came".to_owned());
    }
    // In the table: blue, green, red and nothing.
    let table: Vec<[u8; 3]> = bytes[header.table..header.pixels].as_chunks::<4>().0.iter().map(|c| [c[2], c[1], c[0]]).collect();
    let is_gray_table = table.iter().all(|[r, g, b]| r == g && g == b);
    let is_ramp = |is_from_white: bool| {
        is_gray_table && table.len() == 256 && table.iter().enumerate().all(|(i, c)| usize::from(c[0]) == if is_from_white { 255 - i } else { i })
    };
    let is_reversed = header.bits == 8 && is_ramp(true);
    let is_as_it_is = header.bits == 16 || (header.bits == 8 && (is_reversed || is_ramp(false)));
    let bytes_per_point = match header.bits {
        16 => 2,
        1..=8 if is_gray_table => 1,
        _ => 3,
    };
    let point = |row: &[u8], x: usize, out: &mut Vec<u8>| match header.bits {
        24 | 32 => {
            let at = x * usize::from(header.bits / 8);
            out.extend([row[at + 2], row[at + 1], row[at]]);
        }
        bits => {
            let (bits, at) = (usize::from(bits), x * usize::from(bits));
            let value = usize::from(row[at / 8] >> (8 - bits - at % 8)) & ((1 << bits) - 1);
            out.extend(&table.get(value).copied().unwrap_or_default()[..bytes_per_point]);
        }
    };
    let mut rows = Rows::new(width as u32, bytes_per_point, Some(height as u32));
    let mut out = Vec::with_capacity(width * bytes_per_point);
    for (i, row) in points.chunks_exact(stride).take(whole).enumerate() {
        out.clear();
        if is_as_it_is {
            out.extend(&row[..width * bytes_per_point]);
        } else {
            (0..width).for_each(|x| point(row, x, &mut out));
        }
        let y = if header.is_top_down { i } else { height - 1 - i };
        rows.add(&out, &Strip { rows: 1, y: y as u32, ..Strip::UNSAID });
    }
    let own = header.per_meter.map(|n| u32::try_from(n).unwrap_or(0));
    Ok(Picture {
        width: width as u32,
        height: Some(height as u32),
        placed: rows.finish().ok_or("not one row of the native image came")?,
        bits_per_sample: if header.bits == 16 { 16 } else { 8 },
        bits_per_point: (bytes_per_point * 8) as u8,
        black: if is_reversed { Black::Highest } else { Black::Lowest },
        byte_order: ByteOrder::Little,
        per_meter: per_meter(dpi).or((!own.contains(&0)).then_some(own)),
    })
}

/// The source's own picture for display: gray, a byte for each point, rows from the top.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DisplayPicture {
    /// Points in a row.
    pub width: u32,
    /// Rows.
    pub height: u32,
    /// The points.
    pub bytes: Vec<u8>,
}

/// Reads the picture for display that came beside an X-ray of `size`. Only one layout is accepted: 8 bits, not compressed, a table from black to
/// white, whole, and of the same size or turned by a quarter. Anything else refuses it as a whole; the X-ray is kept without it.
pub fn display(bytes: &[u8], size: (u32, u32)) -> Result<DisplayPicture, String> {
    let picture = from_native(bytes, true, (0.0, 0.0))?;
    let header = Header::read(bytes).ok_or("it has no usable header")?;
    let table = &bytes[header.table..header.pixels];
    let is_ramp = table.len() == 1024 && table.as_chunks::<4>().0.iter().enumerate().all(|(i, c)| c[..3].iter().all(|v| usize::from(*v) == i));
    if header.bits != 8 || !is_ramp {
        return Err("the picture for display isn't 8 bits with a table of 256 grays from black to white".to_owned());
    }
    let (width, height) = (picture.width, picture.placed.rows);
    if picture.height != Some(height) {
        return Err("rows of the picture for display are missing".to_owned());
    }
    if (width, height) != size && (height, width) != size {
        return Err(format!("the picture for display has {width} x {height} points, the X-ray {} x {}", size.0, size.1));
    }
    Ok(DisplayPicture { width, height, bytes: picture.placed.bytes })
}

#[cfg(test)]
mod tests;
