// SPDX-License-Identifier: AGPL-3.0-or-later
//! Writes the elements of a DICOM data set in Explicit VR Little Endian (PS3.5 7.1.2), in the order in which they are given: by ascending tag.
//! Translated from `DicomDatasetBuilder` and `DicomText`.

/// Elements that are written already.
#[derive(Default)]
pub(super) struct Set(pub Vec<u8>);

impl Set {
    /// Words of the default character set; empty is there without a value. The caller keeps to what the kind of the element allows.
    pub fn text(&mut self, tag: u32, vr: &[u8; 2], value: &str) {
        let mut value = value.as_bytes().to_vec();
        if value.len() % 2 == 1 {
            value.push(if vr == b"UI" { 0 } else { b' ' });
        }
        debug_assert!(value.is_ascii() && value.len() < 0xFFFF);
        self.short(tag, vr, &value);
    }

    /// An element if there is something to say.
    pub fn text_if_any(&mut self, tag: u32, vr: &[u8; 2], value: &str) {
        if !value.is_empty() {
            self.text(tag, vr, value);
        }
    }

    pub fn number(&mut self, tag: u32, value: u16) {
        self.short(tag, b"US", &value.to_le_bytes());
    }

    /// An element of a kind whose length has 16 bits.
    pub fn short(&mut self, tag: u32, vr: &[u8; 2], value: &[u8]) {
        self.head(tag, vr);
        self.0.extend((value.len() as u16).to_le_bytes());
        self.0.extend(value);
    }

    /// One whose length has 32 bits; its value, of `length` bytes, comes next.
    pub fn long(&mut self, tag: u32, vr: &[u8; 2], length: usize) {
        self.head(tag, vr);
        self.0.extend([0, 0]);
        self.0.extend((length as u32).to_le_bytes());
    }

    pub fn sequence(&mut self, tag: u32, items: &[Set]) {
        self.long(tag, b"SQ", items.iter().map(|i| 8 + i.0.len()).sum());
        for item in items {
            self.0.extend([0xFE, 0xFF, 0x00, 0xE0]);
            self.0.extend((item.0.len() as u32).to_le_bytes());
            self.0.extend(&item.0);
        }
    }

    fn head(&mut self, tag: u32, vr: &[u8; 2]) {
        self.0.extend(((tag >> 16) as u16).to_le_bytes());
        self.0.extend((tag as u16).to_le_bytes());
        self.0.extend(vr);
    }
}

/// Words of a source for an element of at most `most` letters: what isn't printable ASCII becomes `?`, and `\`, which parts values, `/`.
pub(super) fn clean(words: &str, most: usize) -> String {
    let all: String = words
        .chars()
        .map(|c| match c {
            '\\' => '/',
            ' '..='~' => c,
            _ => '?',
        })
        .collect();
    let all = all.trim();
    all[..all.len().min(most)].trim_end().into()
}

/// With as many of `digits` behind the point as it needs.
pub(super) fn decimal(value: f64, digits: usize) -> String {
    let text = format!("{value:.digits$}");
    if text.contains('.') { text.trim_end_matches('0').trim_end_matches('.').into() } else { text }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn words_are_cleaned() {
        assert_eq!(clean("Exämple\\Imaging", 64), "Ex?mple/Imaging");
        assert_eq!(clean("  a\tb😀 ", 64), "a?b?");
        assert_eq!(clean("abcd efgh", 5), "abcd");
        assert_eq!(clean("", 5), "");
    }

    #[test]
    fn numbers_are_as_short_as_they_can_be() {
        for (value, digits, text) in
            [(0.02, 10, "0.02"), (25.4 / 600.0, 10, "0.0423333333"), (500.5, 10, "500.5"), (70.0, 6, "70"), (100.0, 0, "100"), (0.125, 6, "0.125")]
        {
            assert_eq!(decimal(value, digits), text);
        }
    }
}
