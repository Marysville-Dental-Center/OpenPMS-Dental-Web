// SPDX-License-Identifier: AGPL-3.0-or-later
//! Reads back what this crate writes, for its tests only: a file in Explicit VR Little Endian with lengths everywhere. It knows nothing of the writer
//! and stops a test at anything that isn't well formed. Translated from `TestDicomReader`.

pub struct Element {
    pub tag: u32,
    pub vr: String,
    pub value: Vec<u8>,
    /// Of a sequence.
    pub items: Vec<Vec<Element>>,
}

pub struct File {
    pub meta: Vec<Element>,
    pub set: Vec<Element>,
}

impl Element {
    /// Without what fills it up.
    pub fn text(&self) -> String {
        let text = String::from_utf8(self.value.clone()).unwrap();
        text.trim_end_matches(if self.vr == "UI" { '\0' } else { ' ' }).into()
    }

    pub fn number(&self) -> u16 {
        assert_eq!((self.vr.as_str(), self.value.len()), ("US", 2));
        u16::from_le_bytes([self.value[0], self.value[1]])
    }
}

pub fn find(elements: &[Element], tag: u32) -> Option<&Element> {
    elements.iter().find(|e| e.tag == tag)
}

impl File {
    pub fn read(bytes: &[u8]) -> Self {
        assert!(bytes[..128].iter().all(|b| *b == 0) && bytes[128..132] == *b"DICM");
        let length = u32::from_le_bytes(bytes[140..144].try_into().unwrap()) as usize;
        let (first, rest) = bytes[132..].split_at(12);
        let (meta, set) = rest.split_at(length);
        let meta = elements(&[first, meta].concat());
        assert!(meta[0].tag == 0x0002_0000 && meta.iter().all(|e| e.tag >> 16 == 2));
        Self { meta, set: elements(set) }
    }

    pub fn get(&self, tag: u32) -> &Element {
        find(&self.set, tag).unwrap_or_else(|| panic!("no {tag:08X}"))
    }

    pub fn text(&self, tag: u32) -> String {
        self.get(tag).text()
    }
}

fn elements(mut b: &[u8]) -> Vec<Element> {
    let mut out: Vec<Element> = Vec::new();
    while !b.is_empty() {
        let half = |at: usize| u16::from_le_bytes([b[at], b[at + 1]]);
        let tag = u32::from(half(0)) << 16 | u32::from(half(2));
        let vr = String::from_utf8(b[4..6].to_vec()).unwrap();
        let is_long = ["OB", "OW", "SQ"].contains(&&*vr);
        assert!(is_long || ["CS", "DA", "TM", "UI", "DT", "SH", "LO", "PN", "DS", "IS", "LT", "US", "SS", "UL"].contains(&&*vr), "{vr}");
        let (length, start) = if is_long {
            assert_eq!(half(6), 0);
            (u32::from_le_bytes(b[8..12].try_into().unwrap()) as usize, 12)
        } else {
            (usize::from(half(6)), 8)
        };
        assert!(length.is_multiple_of(2), "an odd length");
        let value = b[start..start + length].to_vec();
        assert!(out.last().is_none_or(|e| e.tag < tag), "tags ascend");
        let items = if vr == "SQ" { items(&value) } else { Vec::new() };
        out.push(Element { tag, vr, value, items });
        b = &b[start + length..];
    }
    out
}

fn items(mut b: &[u8]) -> Vec<Vec<Element>> {
    let mut out = Vec::new();
    while !b.is_empty() {
        assert_eq!(b[..4], [0xFE, 0xFF, 0x00, 0xE0]);
        let end = 8 + u32::from_le_bytes(b[4..8].try_into().unwrap()) as usize;
        out.push(elements(&b[8..end]));
        b = &b[end..];
    }
    out
}
