// SPDX-License-Identifier: AGPL-3.0-or-later
//! Random numbers that name a series, an image or a note.

use serde::{Deserialize, Deserializer, Serialize, Serializer, de::Error};
use std::{cmp::Ordering, fmt, hash::Hash, hash::Hasher, marker::PhantomData, str::FromStr};

/// A random number of 128 bits, written as a UUID. `T` only keeps the key of an image apart from that of a series.
pub struct Key<T>([u8; 16], PhantomData<fn() -> T>);

/// What an [`ImageKey`] names.
pub enum OfImage {}
/// What a [`SeriesKey`] names.
pub enum OfSeries {}
/// What a [`NoteKey`] names.
pub enum OfNote {}

/// Made when the image arrives and kept for good: the name of its file in the store, and the API's `CaptureKey`.
pub type ImageKey = Key<OfImage>;
/// Made by the web server for each series. Random, so that it is never the same after the server was started anew.
pub type SeriesKey = Key<OfSeries>;
/// Made by the helper for each [`crate::Note`].
pub type NoteKey = Key<OfNote>;

impl<T> Key<T> {
    /// From 16 bytes of the system's random numbers. Six bits of them say that this is a random UUID (RFC 9562, version 4).
    pub fn from_random(mut bytes: [u8; 16]) -> Self {
        bytes[6] = bytes[6] & 0x0f | 0x40;
        bytes[8] = bytes[8] & 0x3f | 0x80;
        Self(bytes, PhantomData)
    }

    /// Its bytes, which encryption binds a file to.
    pub fn bytes(&self) -> &[u8; 16] {
        &self.0
    }
}

impl<T> Clone for Key<T> {
    fn clone(&self) -> Self {
        *self
    }
}
impl<T> Copy for Key<T> {}
impl<T> PartialEq for Key<T> {
    fn eq(&self, other: &Self) -> bool {
        self.0 == other.0
    }
}
impl<T> Eq for Key<T> {}
impl<T> PartialOrd for Key<T> {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}
impl<T> Ord for Key<T> {
    fn cmp(&self, other: &Self) -> Ordering {
        self.0.cmp(&other.0)
    }
}
impl<T> Hash for Key<T> {
    fn hash<H: Hasher>(&self, state: &mut H) {
        self.0.hash(state);
    }
}

impl<T> fmt::Display for Key<T> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        for (i, byte) in self.0.iter().enumerate() {
            if matches!(i, 4 | 6 | 8 | 10) {
                f.write_str("-")?;
            }
            write!(f, "{byte:02x}")?;
        }
        Ok(())
    }
}
impl<T> fmt::Debug for Key<T> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        fmt::Display::fmt(self, f)
    }
}

/// The text isn't a key as [`Key`] writes it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct NotAKey;

impl fmt::Display for NotAKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("not a key")
    }
}
impl std::error::Error for NotAKey {}

impl<T> FromStr for Key<T> {
    type Err = NotAKey;

    /// Only the one way it is written: a key is also the name of a file, and two names for one image would be two files.
    fn from_str(text: &str) -> Result<Self, NotAKey> {
        let mut bytes = [0; 16];
        let digits: Vec<u8> = text.bytes().filter(|b| *b != b'-').collect();
        if digits.len() != 32 {
            return Err(NotAKey);
        }
        for (byte, pair) in bytes.iter_mut().zip(digits.chunks_exact(2)) {
            let digit = |b: u8| (b as char).to_digit(16).ok_or(NotAKey);
            *byte = (digit(pair[0])? * 16 + digit(pair[1])?) as u8;
        }
        let key = Self::from_random(bytes);
        if key.0 == bytes && key.to_string() == text { Ok(key) } else { Err(NotAKey) }
    }
}

impl<T> Serialize for Key<T> {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(self)
    }
}
impl<'de, T> Deserialize<'de> for Key<T> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        String::deserialize(deserializer)?.parse().map_err(D::Error::custom)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_key_is_written_as_a_uuid_and_read_back() {
        let key = ImageKey::from_random([0xff; 16]);
        assert_eq!(key.to_string(), "ffffffff-ffff-4fff-bfff-ffffffffffff");
        assert_eq!(key.to_string().parse(), Ok(key));
    }

    #[test]
    fn any_other_way_to_write_it_is_refused() {
        for text in [
            "",
            "ffffffff-ffff-4fff-bfff-fffffffffff",
            "ffffffff-ffff-4fff-bfff-fffffffffffff",
            "FFFFFFFF-ffff-4fff-bfff-ffffffffffff",
            "ffffffffffff4fffbfffffffffffffff",
            "ffffffff-ffff-1fff-bfff-ffffffffffff",
            "ffffffff-ffff-4fff-ffff-ffffffffffff",
            "../../../../etc/passwd-4fff-bfff-fff",
            "ffffffff-ffff-4fff-bfff-fffffffffffé",
        ] {
            assert_eq!(text.parse::<ImageKey>(), Err(NotAKey), "{text}");
        }
    }
}
