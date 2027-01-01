// SPDX-License-Identifier: AGPL-3.0-or-later
//! From the bytes of a frame to gray values (`DicomImageReader.CheckLayout`, `ToBitmapDicom`; PS3.3 C.7.6.3). No rescale and no
//! window of the file is applied, and MONOCHROME1 is not turned round: as in the Windows app, whose window is the document's.

use super::{NotRead, Raw, damaged, refused};

/// 8192 by 8192, whatever limit the caller has.
const MAX_FRAME_PIXELS: u64 = 1 << 26;

/// What the file says of its picture. An element without a value is one that is not there.
#[derive(Default)]
pub(super) struct Attributes {
    /// Width and height of a point in millimeters.
    pub spacing: Option<[f32; 2]>,
    pub samples: Option<u16>,
    pub photometric: Vec<u8>,
    pub planar: Option<u16>,
    pub frames: Option<i32>,
    pub rows: Option<u16>,
    pub columns: Option<u16>,
    pub allocated: Option<u16>,
    pub stored: Option<u16>,
    pub high: Option<u16>,
    pub signed: Option<u16>,
    /// How many entries, the first value, bits of an entry: of red, green and blue.
    pub descriptors: [Option<[u16; 3]>; 3],
    pub tables: [Option<Vec<u8>>; 3],
    pub has_segmented_palette: bool,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) enum Photometric {
    Gray,
    Palette,
    Rgb,
    Ybr,
    Ybr422,
    /// Said of compressed pixels alone; what unpacks them gives RGB.
    YbrPacked,
}

/// How a frame is written: the file's words, or those of what unpacked it.
#[derive(Debug, Clone, Copy)]
pub(super) struct Info {
    pub rows: u16,
    pub columns: u16,
    pub samples: u16,
    pub photometric: Photometric,
    pub planar: u16,
    pub allocated: u16,
    pub stored: u16,
    pub high: u16,
    pub signed: u16,
}

/// A frame's checked form.
pub(super) struct Layout {
    info: Info,
    count: usize,
    bytes: usize,
}

impl Attributes {
    pub fn info(&self) -> Result<Info, NotRead> {
        let (Some(rows), Some(columns), Some(allocated), Some(stored)) = (self.rows, self.columns, self.allocated, self.stored) else {
            return damaged();
        };
        if self.photometric.is_empty() || self.frames.is_some_and(|n| n < 1) {
            return damaged();
        }
        let photometric = match &self.photometric[..] {
            b"MONOCHROME1" | b"MONOCHROME2" => Photometric::Gray,
            b"PALETTE COLOR" => Photometric::Palette,
            b"RGB" => Photometric::Rgb,
            b"YBR_FULL" => Photometric::Ybr,
            b"YBR_FULL_422" => Photometric::Ybr422,
            b"YBR_PARTIAL_422" | b"YBR_PARTIAL_420" | b"YBR_ICT" | b"YBR_RCT" => Photometric::YbrPacked,
            _ => return refused("a DICOM file with colors of a kind that is not read here"),
        };
        Ok(Info {
            rows,
            columns,
            samples: self.samples.unwrap_or(if photometric.is_color() { 3 } else { 1 }),
            photometric,
            planar: self.planar.unwrap_or(0),
            allocated,
            stored,
            high: self.high.unwrap_or(stored.saturating_sub(1)),
            signed: self.signed.unwrap_or(0),
        })
    }

    pub fn raw(&self, bytes: &[u8], layout: &Layout) -> Result<Raw, NotRead> {
        let info = &layout.info;
        let (bits_allocated, bits_stored, values) = match info.photometric {
            Photometric::Gray => {
                let shown = gray_bits(info);
                (info.allocated, shown, grays(bytes, layout, shown))
            }
            Photometric::Palette => (8, 8, self.palette_grays(bytes, layout)?),
            Photometric::Ybr422 => (8, 8, ybr_422_grays(bytes, layout)),
            _ => (8, 8, color_grays(bytes, layout)),
        };
        Ok(Raw { width: info.columns.into(), height: info.rows.into(), bits_allocated, bits_stored, values })
    }

    /// Each entry of the three tables at 8 bits, and the value that the first stands for.
    fn palette(&self) -> Result<(u16, [Vec<u8>; 3]), NotRead> {
        if self.has_segmented_palette && self.tables.iter().any(Option::is_none) {
            return refused("a DICOM file with a color table in segments, which is not read here");
        }
        let mut first = None;
        let mut out = [Vec::new(), Vec::new(), Vec::new()];
        for ((descriptor, table), out) in self.descriptors.iter().zip(&self.tables).zip(&mut out) {
            let (Some([entries, begins, bits]), Some(table)) = (*descriptor, table) else { return damaged() };
            if *first.get_or_insert(begins) != begins {
                return damaged();
            }
            let entries = if entries == 0 { 65_536 } else { usize::from(entries) };
            let words = table.chunks_exact(2).take(entries);
            *out = match bits {
                // The upper byte of each.
                16 if table.len() >= 2 * entries => words.map(|w| w[1]).collect(),
                // Some writers put each entry of 8 bits into a word.
                8 if table.len() >= 2 * entries && table.len() > entries + 1 => words.map(|w| if w[1] == 0 { w[0] } else { w[1] }).collect(),
                8 if table.len() >= entries => table[..entries].to_vec(),
                _ => return damaged(),
            };
        }
        Ok((first.unwrap_or(0), out))
    }

    fn palette_grays(&self, bytes: &[u8], layout: &Layout) -> Result<Vec<u16>, NotRead> {
        let (first, tables) = self.palette()?;
        let sample = samples(bytes, &layout.info);
        Ok((0..layout.count)
            .map(|p| {
                // Below the first and past the last entry, that one.
                let at = usize::from(sample(p).saturating_sub(first));
                average(tables.each_ref().map(|t| t.get(at).or(t.last()).copied().unwrap_or(0)))
            })
            .collect())
    }
}

impl Photometric {
    pub fn is_color(self) -> bool {
        !matches!(self, Self::Gray | Self::Palette)
    }
}

impl Layout {
    /// `is_native`: of pixels as they are shown; else of those still packed, of which only their number, bits and samples count.
    /// Nothing is made room for before the picture is known to be within the limit.
    pub fn of(info: &Info, is_native: bool, max_pixels: u64) -> Result<Self, NotRead> {
        let i = *info;
        let is_color = i.photometric.is_color();
        if is_native && i.photometric == Photometric::YbrPacked {
            return refused("a DICOM file with colors of a kind that is not read here");
        }
        if i.samples != if is_color { 3 } else { 1 } || i.rows == 0 || i.columns == 0 {
            return damaged();
        }
        let count = u64::from(i.rows) * u64::from(i.columns);
        if count > max_pixels.min(MAX_FRAME_PIXELS) {
            return Err(NotRead::TooLarge);
        }
        let count = count as usize;
        if !matches!(i.allocated, 8 | 16) {
            return refused("a DICOM file whose pixels have other than 8 or 16 bits, which is not read here");
        }
        let has_sound_bits = (1..=i.allocated).contains(&i.stored) && (i.stored - 1..i.allocated).contains(&i.high);
        if !has_sound_bits || i.signed > 1 || (is_color && i.planar > 1) {
            return damaged();
        }
        if is_native && i.signed == 1 && i.photometric != Photometric::Gray {
            return refused("a DICOM file with signed colors, which is not read here");
        }
        let mut bytes = count * usize::from(i.samples) * usize::from(i.allocated / 8);
        if is_native && i.photometric == Photometric::Ybr422 {
            if i.allocated != 8 {
                return refused("a DICOM file with colors of a kind that is not read here");
            }
            if !i.columns.is_multiple_of(2) {
                return damaged();
            }
            bytes = count * 2;
        }
        Ok(Self { info: i, count, bytes })
    }

    /// How many the frame has.
    pub fn bytes(&self) -> usize {
        self.bytes
    }
}

/// 8, 12 or 16: the depths that the window knows. A value of another depth is moved up to the next.
fn gray_bits(i: &Info) -> u16 {
    match i.stored {
        _ if i.allocated == 8 => 8,
        ..=8 => 8,
        9..=12 => 12,
        _ => 16,
    }
}

/// The stored value of a sample: from the high bit down, the other bits cleared.
fn samples<'a>(bytes: &'a [u8], i: &Info) -> impl Fn(usize) -> u16 + 'a {
    let wide = i.allocated == 16;
    let shift = i.high + 1 - i.stored;
    let mask = u16::MAX >> (16 - i.stored);
    move |at| {
        let word = if wide {
            bytes.get(2 * at..2 * at + 2).map_or(0, |b| u16::from_le_bytes([b[0], b[1]]))
        } else {
            bytes.get(at).copied().map_or(0, u16::from)
        };
        (word >> shift) & mask
    }
}

fn grays(bytes: &[u8], layout: &Layout, shown: u16) -> Vec<u16> {
    let i = &layout.info;
    let sample = samples(bytes, i);
    // Two's complement, moved up by half the range: the least value becomes 0.
    let sign = if i.signed == 1 { 1 << (i.stored - 1) } else { 0 };
    let up = shown - i.stored;
    (0..layout.count).map(|p| (sample(p) ^ sign) << up).collect()
}

/// The gray of a color is the average of red, green and blue.
fn average(rgb: [u8; 3]) -> u16 {
    rgb.iter().map(|c| u16::from(*c)).sum::<u16>() / 3
}

fn color_grays(bytes: &[u8], layout: &Layout) -> Vec<u16> {
    let i = &layout.info;
    let sample = samples(bytes, i);
    let to_8 = |v: u16| if i.stored > 8 { v >> (i.stored - 8) } else { v << (8 - i.stored) } as u8;
    (0..layout.count)
        .map(|p| {
            let at = |c: usize| if i.planar == 0 { 3 * p + c } else { c * layout.count + p };
            let c = [0, 1, 2].map(|c| to_8(sample(at(c))));
            average(if i.photometric == Photometric::Ybr { rgb(c) } else { c })
        })
        .collect()
}

/// Of each two pixels: Y, Y, Cb, Cr.
fn ybr_422_grays(bytes: &[u8], layout: &Layout) -> Vec<u16> {
    bytes[..layout.bytes].chunks_exact(4).flat_map(|b| [average(rgb([b[0], b[2], b[3]])), average(rgb([b[1], b[2], b[3]]))]).collect()
}

/// `YbrToRgb` (PS3.3 C.7.6.3.1.2).
fn rgb([y, cb, cr]: [u8; 3]) -> [u8; 3] {
    let (y, cb, cr) = (f64::from(y), f64::from(cb) - 128.0, f64::from(cr) - 128.0);
    [y + 1.402 * cr, y - 0.344136 * cb - 0.714136 * cr, y + 1.772 * cb].map(|v| v.round() as u8)
}
