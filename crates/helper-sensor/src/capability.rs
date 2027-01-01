// SPDX-License-Identifier: AGPL-3.0-or-later
//! The containers that capabilities travel in, read from bytes that a driver filled: never past their end, never more items than are sensible.
//! Carried over from the Windows app (see NOTICE).

/// The types of an item that are written.
pub mod item_type {
    /// Signed, 16 bit.
    pub const INT16: u16 = 1;
    /// Unsigned, 16 bit.
    pub const UINT16: u16 = 4;
    /// True or false, 16 bit.
    pub const BOOL: u16 = 6;
    /// A text in a place of 1026 bytes, its end included.
    pub const TEXT1024: u16 = 13;

    /// Bytes of a number of this type; `None` for one that isn't read as a number.
    pub fn size(item_type: u16) -> Option<usize> {
        match item_type {
            0 | 3 => Some(1),
            1 | 4 | 6 => Some(2),
            2 | 5 | 7 => Some(4),
            _ => None,
        }
    }
}

/// A list of values.
pub const ARRAY: u16 = 3;
/// A list of possible values, with the current one.
pub const ENUMERATION: u16 = 4;
/// One value.
pub const ONE_VALUE: u16 = 5;
/// From, to, step and the current one.
pub const RANGE: u16 = 6;
/// The place of a [`item_type::TEXT1024`].
const TEXT_PLACE: usize = 1026;
/// The most items that are read of a list.
pub const MAX_ITEMS: usize = 1024;
/// The most bytes that a container is copied with.
pub const MAX_BYTES: usize = 64 << 10;

/// A container as it travels.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Container {
    /// One of the four kinds.
    pub kind: u16,
    /// Its bytes, as TWAIN lays them out: the same for 32 and 64 bit.
    pub bytes: Vec<u8>,
}

/// What a container says.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Values {
    /// The possible values, and which one holds if the container says so.
    List(Vec<i32>, Option<i32>),
    /// From, to, step, current.
    Range(i32, i32, i32, i32),
}

impl Values {
    /// Whether a value is possible.
    pub fn contains(&self, value: i32) -> bool {
        match self {
            Values::List(all, _) => all.contains(&value),
            Values::Range(from, to, step, _) => {
                let (from, to, step, value) = (i64::from(*from), i64::from(*to), i64::from(*step), i64::from(value));
                (from..=to).contains(&value) && (step <= 0 || (value - from) % step == 0)
            }
        }
    }

    /// The one that holds.
    pub fn current(&self) -> Option<i32> {
        match self {
            Values::List(_, current) => *current,
            Values::Range(.., current) => Some(*current),
        }
    }

    /// For the log.
    pub fn describe(&self) -> String {
        match self {
            Values::List(all, _) => all.iter().take(20).map(i32::to_string).collect::<Vec<_>>().join("|"),
            Values::Range(from, to, step, _) => format!("{from} to {to} by {step}"),
        }
    }
}

impl Container {
    /// One value. Signed ones fill all 32 bits, so that a source that reads 16 and one that reads 32 see the same.
    pub fn one(item_type: u16, value: i32) -> Container {
        let mut bytes = item_type.to_le_bytes().to_vec();
        bytes.extend(value.to_le_bytes());
        Container { kind: ONE_VALUE, bytes }
    }

    /// One text, in UTF-8. It is at most 1025 bytes long, or `None`: nothing is ever cut off.
    pub fn text(text: &str) -> Option<Container> {
        if text.len() >= TEXT_PLACE || text.contains('\0') {
            return None;
        }
        let mut bytes = item_type::TEXT1024.to_le_bytes().to_vec();
        bytes.extend(text.as_bytes());
        bytes.resize(2 + TEXT_PLACE, 0);
        Some(Container { kind: ONE_VALUE, bytes })
    }

    /// The text that it holds, if it holds one.
    pub fn read_text(&self) -> Option<String> {
        let (kind, rest) = self.bytes.split_first_chunk::<2>()?;
        if self.kind != ONE_VALUE || u16::from_le_bytes(*kind) != item_type::TEXT1024 {
            return None;
        }
        let place = &rest[..rest.len().min(TEXT_PLACE)];
        let end = place.iter().position(|b| *b == 0).unwrap_or(place.len());
        String::from_utf8(place[..end].to_vec()).ok()
    }

    /// A list of 16-bit numbers.
    pub fn array16(values: &[u16]) -> Container {
        let mut bytes = item_type::UINT16.to_le_bytes().to_vec();
        bytes.extend((values.len() as u32).to_le_bytes());
        values.iter().for_each(|v| bytes.extend(v.to_le_bytes()));
        Container { kind: ARRAY, bytes }
    }

    /// Possible values of 16 bit, and the place of the one that holds.
    pub fn enumeration16(values: &[u16], current: usize) -> Container {
        let mut bytes = item_type::UINT16.to_le_bytes().to_vec();
        for number in [values.len() as u32, current as u32, 0] {
            bytes.extend(number.to_le_bytes());
        }
        values.iter().for_each(|v| bytes.extend(v.to_le_bytes()));
        Container { kind: ENUMERATION, bytes }
    }

    fn u32_at(&self, at: usize) -> Option<u32> {
        let (four, _) = self.bytes.get(at..)?.split_first_chunk::<4>()?;
        Some(u32::from_le_bytes(*four))
    }

    fn item_at(&self, at: usize, item_type: u16, size: usize) -> Option<i32> {
        Some(match *self.bytes.get(at..at.checked_add(size)?)? {
            [a] if item_type == 0 => i32::from(a as i8),
            [a] => i32::from(a),
            [a, b] if item_type == item_type::INT16 => i32::from(i16::from_le_bytes([a, b])),
            [a, b] => i32::from(u16::from_le_bytes([a, b])),
            [a, b, c, d] => i32::from_le_bytes([a, b, c, d]),
            _ => return None,
        })
    }

    /// What it says, or `None` if it is cut off or of a kind that isn't read.
    pub fn read(&self) -> Option<Values> {
        let (kind, _) = self.bytes.split_first_chunk::<2>()?;
        let item_type = u16::from_le_bytes(*kind);
        let size = item_type::size(item_type)?;
        let list = |from: usize, count: u32| -> Vec<i32> {
            (0..(count as usize).min(MAX_ITEMS)).map_while(|i| self.item_at(from + i * size, item_type, size)).collect()
        };
        match self.kind {
            ONE_VALUE => {
                let value = self.item_at(2, item_type, size)?;
                Some(Values::List(vec![value], Some(value)))
            }
            ARRAY => Some(Values::List(list(6, self.u32_at(2)?), None)),
            ENUMERATION => {
                let all = list(14, self.u32_at(2)?);
                let current = all.get(self.u32_at(6)? as usize).copied();
                Some(Values::List(all, current))
            }
            RANGE => Some(Values::Range(self.u32_at(2)? as i32, self.u32_at(6)? as i32, self.u32_at(10)? as i32, self.u32_at(18)? as i32)),
            _ => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_kind_is_read_back() {
        assert_eq!(Container::one(item_type::INT16, -1).read(), Some(Values::List(vec![-1], Some(-1))));
        assert_eq!(Container::one(item_type::BOOL, 1).read().and_then(|v| v.current()), Some(1));
        let depths = Container::enumeration16(&[8, 14, 16], 2).read().expect("a list");
        assert_eq!((depths.contains(14), depths.contains(12), depths.current()), (true, false, Some(16)));
        let items = Container::array16(&[0x123f, 0x124b]).read().expect("a list");
        assert!(items.contains(0x124b) && items.current().is_none());
        let mut range = Container { kind: RANGE, bytes: item_type::UINT16.to_le_bytes().to_vec() };
        for n in [8u32, 16, 2, 8, 12] {
            range.bytes.extend(n.to_le_bytes());
        }
        let range = range.read().expect("a range");
        assert_eq!((range.contains(14), range.contains(15), range.contains(18), range.current()), (true, false, false, Some(12)));
    }

    #[test]
    fn a_text_goes_whole_or_not_at_all() {
        let longest = "é".repeat(512) + "x";
        assert_eq!((longest.len(), Container::text(&longest).and_then(|c| c.read_text())), (1025, Some(longest.clone())));
        assert_eq!((Container::text(&(longest + "y")), Container::text("a\0b")), (None, None));
        let mut text = Container::text("Exam.Kind=1").expect("short");
        assert_eq!((text.bytes.len(), text.read()), (1028, None), "no number");
        for cut in 0..14 {
            let _ = Container { kind: ONE_VALUE, bytes: text.bytes[..cut].to_vec() }.read_text();
        }
        text.bytes[3] = 0xff;
        assert_eq!(text.read_text(), None, "not UTF-8");
    }

    /// A driver that announces more than it gives, or cuts a container off anywhere, makes nobody read past the end.
    #[test]
    fn a_container_cut_off_at_every_byte_is_harmless() {
        let whole = [Container::one(item_type::UINT16, 8), Container::array16(&[1, 2, 3]), Container::enumeration16(&[8, 16], 1)];
        for container in whole {
            for cut in 0..container.bytes.len() {
                let _ = Container { kind: container.kind, bytes: container.bytes[..cut].to_vec() }.read();
            }
        }
        let mut lying = Container::array16(&[1, 2]);
        lying.bytes[2..6].copy_from_slice(&u32::MAX.to_le_bytes());
        assert_eq!(lying.read(), Some(Values::List(vec![1, 2], None)));
        let mut index = Container::enumeration16(&[8, 16], 1);
        index.bytes[6..10].copy_from_slice(&900u32.to_le_bytes());
        assert_eq!(index.read().and_then(|v| v.current()), None, "the current one isn't in the list");
        let long = Container::array16(&vec![7; 3000]);
        assert!(matches!(long.read(), Some(Values::List(all, _)) if all.len() == MAX_ITEMS));
        assert_eq!(Container { kind: ONE_VALUE, bytes: vec![9, 0, 1, 2, 3] }.read(), None, "a text isn't a number");
    }
}
