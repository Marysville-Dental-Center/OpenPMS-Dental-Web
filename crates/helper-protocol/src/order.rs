// SPDX-License-Identifier: AGPL-3.0-or-later
//! What comes twice or too late.

/// The highest number seen of the messages of one series in one direction. Each message has a higher number than the one before. One that comes
/// twice, or after a later one, is not new and changes nothing.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Latest(u64);

impl Latest {
    /// Whether a message with this number is new. It is remembered if it is.
    pub fn is_new(&mut self, no: u64) -> bool {
        let is_new = no > self.0;
        self.0 = self.0.max(no);
        is_new
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_higher_number_is_new() {
        let mut latest = Latest::default();
        let heard: Vec<u64> = [0, 1, 1, 3, 2, 3, 4].into_iter().filter(|no| latest.is_new(*no)).collect();
        assert_eq!(heard, [1, 3, 4]);
    }
}
