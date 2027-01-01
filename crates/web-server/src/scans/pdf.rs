// SPDX-License-Identifier: AGPL-3.0-or-later
//! Puts pictures into one PDF, a page each. Their bytes are taken as they are, so nothing of them is lost and nothing large is unpacked here.
//!
//! The same pictures give the same file, byte for byte: nothing of time or chance is in it.

use axum::body::Bytes;

/// A JPEG that becomes a page.
pub struct Picture {
    pub content: Bytes,
    /// Points for each inch, which give the page its size.
    pub dpi: u32,
    /// Degrees to the right: 0, 90, 180 or 270.
    pub turned: u16,
}

/// What a PDF must say about a JPEG.
#[derive(Debug, PartialEq, Eq)]
struct Head {
    width: u16,
    height: u16,
    color: &'static str,
}

/// Reads the head of a JPEG. None: it has none, or is of a kind that PDF viewers or we don't know.
fn head(jpeg: &[u8]) -> Option<Head> {
    let mut rest = jpeg.strip_prefix(&[0xff, 0xd8])?;
    loop {
        rest = rest.strip_prefix(&[0xff])?;
        while let Some(more) = rest.strip_prefix(&[0xff]) {
            rest = more;
        }
        let (&kind, after) = rest.split_first()?;
        if kind == 0x01 || (0xd0..=0xd7).contains(&kind) {
            // These stand alone.
            rest = after;
            continue;
        }
        let length = usize::from(u16::from_be_bytes(*after.first_chunk()?));
        let part = after.get(2..length)?;
        match kind {
            // Baseline, extended and progressive, with 8 bits.
            0xc0..=0xc2 => {
                let [8, h1, h0, w1, w0, colors, ..] = *part else { return None };
                let (height, width) = (u16::from_be_bytes([h1, h0]), u16::from_be_bytes([w1, w0]));
                let color = match colors {
                    1 => "DeviceGray",
                    3 => "DeviceRGB",
                    _ => return None,
                };
                return (width > 0 && height > 0).then_some(Head { width, height, color });
            }
            // Other ways to write a picture (0xc4, 0xc8 and 0xcc are none), or the picture begins without a head.
            0xc3 | 0xc5..=0xc7 | 0xc9..=0xcb | 0xcd..=0xcf | 0xd8..=0xda => return None,
            _ => rest = after.get(length..)?,
        }
    }
}

/// Whether it can become a page.
pub fn is_readable(jpeg: &[u8]) -> bool {
    head(jpeg).is_some()
}

/// The file in pieces, so that the pictures aren't copied. None: one of them can't be read.
pub fn write(pictures: &[Picture]) -> Option<Vec<Bytes>> {
    let mut file = File { pieces: Vec::new(), length: 0, places: Vec::new() };
    file.add("%PDF-1.4\n%\u{e2}\u{e3}\u{cf}\u{d3}\n".to_owned());
    file.object("<< /Type /Catalog /Pages 2 0 R >>");
    let pages: String = (0..pictures.len()).map(|place| format!("{} 0 R ", 3 + 3 * place)).collect();
    file.object(&format!("<< /Type /Pages /Count {} /Kids [ {pages}] >>", pictures.len()));
    for (place, picture) in pictures.iter().enumerate() {
        let Head { width, height, color } = head(&picture.content)?;
        let size = |points: u16| f64::from(points) * 72.0 / f64::from(picture.dpi.max(1));
        let (wide, high) = (size(width), size(height));
        let (content, image) = (4 + 3 * place, 5 + 3 * place);
        file.object(&format!(
            "<< /Type /Page /Parent 2 0 R /MediaBox [ 0 0 {wide:.2} {high:.2} ] /Rotate {} /Resources << /XObject << /P {image} 0 R >> >> \
             /Contents {content} 0 R >>",
            picture.turned
        ));
        let draw = format!("q {wide:.2} 0 0 {high:.2} 0 0 cm /P Do Q");
        file.object(&format!("<< /Length {} >>\nstream\n{draw}\nendstream", draw.len()));
        file.begin(&format!(
            "<< /Type /XObject /Subtype /Image /Width {width} /Height {height} /ColorSpace /{color} /BitsPerComponent 8 /Filter /DCTDecode \
             /Length {} >>\nstream\n",
            picture.content.len()
        ));
        file.length += picture.content.len();
        file.pieces.push(picture.content.clone());
        file.add("\nendstream\nendobj\n".to_owned());
    }
    let (table, count) = (file.length, file.places.len() + 1);
    let places: String = file.places.iter().map(|place| format!("{place:010} 00000 n \n")).collect();
    file.add(format!("xref\n0 {count}\n0000000000 65535 f \n{places}trailer\n<< /Size {count} /Root 1 0 R >>\nstartxref\n{table}\n%%EOF\n"));
    Some(file.pieces)
}

struct File {
    pieces: Vec<Bytes>,
    length: usize,
    /// Where each object begins.
    places: Vec<usize>,
}

impl File {
    fn add(&mut self, text: String) {
        self.length += text.len();
        self.pieces.push(text.into());
    }

    fn begin(&mut self, text: &str) {
        self.places.push(self.length);
        self.add(format!("{} 0 obj\n{text}", self.places.len()));
    }

    fn object(&mut self, text: &str) {
        self.begin(&format!("{text}\nendobj\n"));
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use lopdf::{Document, Object};

    /// The beginning of a JPEG: a head for this size, and then nothing that could be drawn.
    pub fn jpeg(width: u16, height: u16, colors: u8) -> Vec<u8> {
        let mut jpeg = vec![0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xff, 0xc0, 0, 8 + 3 * colors, 8];
        jpeg.extend(height.to_be_bytes());
        jpeg.extend(width.to_be_bytes());
        jpeg.push(colors);
        jpeg.extend((1..=colors).flat_map(|color| [color, 0x11, 0]));
        jpeg.extend([0xff, 0xd9]);
        jpeg
    }

    #[test]
    fn a_head_is_read_and_nonsense_is_not() {
        assert_eq!(head(&jpeg(2550, 3300, 1)), Some(Head { width: 2550, height: 3300, color: "DeviceGray" }));
        assert_eq!(head(&jpeg(10, 20, 3)).map(|head| head.color), Some("DeviceRGB"));
        let good = jpeg(10, 20, 3);
        for bad in
            [&b""[..], b"\xff\xd8", b"\xff\xd8\xff", b"\xff\xd8\xff\xe0invented", b"\xff\xd8\xff\xe0\0\0", b"\xff\xd8\xff\xe0\0\x01", b"GIF89a"]
        {
            assert_eq!(head(bad), None, "{bad:?}");
        }
        for end in 0..good.len() - 11 {
            assert_eq!(head(&good[..end]), None, "cut off at {end}");
        }
        for bad in [jpeg(0, 20, 1), jpeg(10, 0, 1), jpeg(10, 20, 4), jpeg(10, 20, 2)] {
            assert_eq!(head(&bad), None);
        }
    }

    #[test]
    fn each_picture_is_a_page_with_its_own_bytes() {
        let pictures = [(2550, 3300, 1, 300, 0), (100, 50, 3, 100, 90)].map(|(width, height, colors, dpi, turned)| Picture {
            content: jpeg(width, height, colors).into(),
            dpi,
            turned,
        });
        let file = write(&pictures).expect("good pictures").concat();
        assert_eq!(file, write(&pictures).expect("good pictures").concat(), "the same each time");
        let read = Document::load_mem(&file).expect("a PDF");
        let pages: Vec<_> = read.get_pages().into_values().collect();
        assert_eq!(pages.len(), 2);
        for ((page, picture), (wide, high)) in pages.iter().zip(&pictures).zip([(612.0, 792.0), (72.0, 36.0)]) {
            let dictionary = read.get_dictionary(*page).expect("a page");
            assert_eq!(dictionary.get(b"Rotate").and_then(Object::as_i64).expect("a turn"), i64::from(picture.turned));
            let size: Vec<_> =
                dictionary.get(b"MediaBox").and_then(Object::as_array).expect("a size").iter().map(|n| n.as_float().expect("a number")).collect();
            assert_eq!(size, [0.0, 0.0, wide, high]);
            let images = read.get_page_images(*page).expect("its images");
            assert_eq!(images.len(), 1);
            assert_eq!(images[0].content, &picture.content[..]);
        }
        assert!(write(&[Picture { content: Bytes::from_static(b"nothing"), dpi: 300, turned: 0 }]).is_none());
    }
}
