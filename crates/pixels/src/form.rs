// SPDX-License-Identifier: AGPL-3.0-or-later
//! A gray image, and the form in which it goes to the page (docs/image-viewer.md, "What the web server should send").

/// The length of what stands before the samples.
const HEAD: usize = 32;

/// A gray image as a file holds it. Nothing of the patient is in it.
#[derive(Debug, Clone, PartialEq)]
pub struct Image {
    /// Points in a row.
    pub width: u32,
    /// Rows.
    pub height: u32,
    /// The points, row by row from the top left.
    pub values: Values,
    /// The bits that are used of a value: 8 to 16.
    pub bits_stored: u8,
    /// Whether the file says that its lowest value is white (MONOCHROME1). The values are as they are stored.
    pub is_negative: bool,
    /// What the file is, as a window works differently for each.
    pub kind: Kind,
    /// Width and height of a point in millimeters, at the sensor.
    pub point_mm: Option<[f32; 2]>,
}

/// The points of an image.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Values {
    /// A byte for each.
    Eight(Vec<u8>),
    /// Two bytes for each.
    Sixteen(Vec<u16>),
}

/// What a file is.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    /// A DICOM file.
    Dicom,
    /// PNG or JPEG.
    Picture,
}

/// How the samples lie in the form.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Packing {
    /// As they are.
    Plain,
    /// Each less the one left of it; of 16 bits first all lower bytes, then all upper ones. It compresses better.
    Packed,
}

impl Image {
    /// The form `OPX1`, not compressed.
    pub fn form(&self, packing: Packing) -> Vec<u8> {
        let (bits, length) = match &self.values {
            Values::Eight(v) => (8, v.len()),
            Values::Sixteen(v) => (16, 2 * v.len()),
        };
        let mut out = Vec::with_capacity(HEAD + length);
        out.extend(b"OPX1");
        out.extend(self.width.to_le_bytes());
        out.extend(self.height.to_le_bytes());
        out.extend([bits, self.bits_stored, if self.is_negative { 1 } else { 2 }, u8::from(self.kind == Kind::Picture)]);
        out.extend([u8::from(packing == Packing::Packed), 0, 0, 0]);
        out.extend(self.point_mm.unwrap_or_default().into_iter().flat_map(f32::to_le_bytes));
        out.extend([0; 4]);
        let row = (self.width as usize).max(1);
        match (&self.values, packing) {
            (Values::Eight(v), Packing::Plain) => out.extend(v),
            (Values::Sixteen(v), Packing::Plain) => out.extend(v.iter().flat_map(|v| v.to_le_bytes())),
            (Values::Eight(v), Packing::Packed) => out.extend(v.chunks(row).flat_map(|r| less_left(r, u8::wrapping_sub))),
            (Values::Sixteen(v), Packing::Packed) => {
                let steps = || v.chunks(row).flat_map(|r| less_left(r, u16::wrapping_sub));
                out.extend(steps().map(|s| s.to_le_bytes()[0]));
                out.extend(steps().map(|s| s.to_le_bytes()[1]));
            }
        }
        out
    }
}

/// Each value of a row less the one left of it; the first as it is.
fn less_left<T: Copy + Default>(row: &[T], less: fn(T, T) -> T) -> impl Iterator<Item = T> {
    row.iter().scan(T::default(), move |left, v| Some(less(*v, std::mem::replace(left, *v))))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn image(width: u32, height: u32, values: Values) -> Image {
        Image { width, height, values, bits_stored: 8, is_negative: false, kind: Kind::Dicom, point_mm: None }
    }

    /// What `pixelForm.ts` does with a packed form.
    fn unpacked(form: &[u8], width: usize) -> Vec<u16> {
        let (is_wide, body) = (form[12] == 16, &form[HEAD..]);
        let count = if is_wide { body.len() / 2 } else { body.len() };
        let mut out = Vec::new();
        for at in 0..count {
            let left: u16 = if at % width == 0 { 0 } else { out[at - 1] };
            let step = u16::from(body[at]) | if is_wide { u16::from(body[at + count]) << 8 } else { 0 };
            let sum = left.wrapping_add(step);
            out.push(if is_wide { sum } else { sum & 0xFF });
        }
        out
    }

    #[test]
    fn the_head_says_what_the_page_reads() {
        let image = Image {
            bits_stored: 12,
            is_negative: true,
            kind: Kind::Picture,
            point_mm: Some([0.5, 2.0]),
            ..image(3, 2, Values::Sixteen(vec![1, 2, 3, 0x0102, 5, 6]))
        };
        let form = image.form(Packing::Plain);
        assert_eq!(form[..20], *b"OPX1\x03\0\0\0\x02\0\0\0\x10\x0C\x01\x01\0\0\0\0");
        assert_eq!(form[20..32], [0, 0, 0, 0x3F, 0, 0, 0, 0x40, 0, 0, 0, 0]);
        assert_eq!(form[32..], [1, 0, 2, 0, 3, 0, 2, 1, 5, 0, 6, 0]);
        let plain = Image { kind: Kind::Dicom, is_negative: false, point_mm: None, ..image };
        assert_eq!(plain.form(Packing::Packed)[12..32], [16, 12, 2, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    }

    #[test]
    fn packing_takes_the_left_neighbor_off_and_wraps() {
        let eight = image(3, 2, Values::Eight(vec![5, 3, 255, 7, 7, 0]));
        assert_eq!(eight.form(Packing::Packed)[32..], [5, 254, 252, 7, 0, 249]);
        let sixteen = image(2, 2, Values::Sixteen(vec![0x0102, 0x0001, 0xFFFF, 0x0001]));
        assert_eq!(sixteen.form(Packing::Packed)[32..], [0x02, 0xFF, 0xFF, 0x02, 0x01, 0xFE, 0xFF, 0x00]);
    }

    #[test]
    fn what_is_packed_comes_back() {
        let mut random = crate::random::Random::new(1);
        for _ in 0..200 {
            let (width, height) = (random.below(40) + 1, random.below(20) + 1);
            let values: Vec<u16> = (0..width * height).map(|_| random.next() as u16).collect();
            let wide = image(width, height, Values::Sixteen(values.clone())).form(Packing::Packed);
            assert_eq!(unpacked(&wide, width as usize), values);
            let small = image(width, height, Values::Eight(values.iter().map(|v| *v as u8).collect())).form(Packing::Packed);
            assert_eq!(unpacked(&small, width as usize), values.iter().map(|v| v & 0xFF).collect::<Vec<_>>());
        }
    }
}
