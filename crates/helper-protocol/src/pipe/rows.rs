// SPDX-License-Identifier: AGPL-3.0-or-later
//! The rows of a picture, put together from the pieces in which a source hands it over.
use super::{MAX_PICTURE, MAX_SIDE, Misfit, said::must};

/// Counts and keeps the rows that really came. What is missing is never filled up: a picture with made-up black rows would look like a good one.
#[derive(Debug)]
pub struct Rows {
    row: usize,
    height: Option<u32>,
    rows: u32,
    bytes: Vec<u8>,
}

impl Rows {
    /// For rows of so many bytes, and so many of them if the source says it before. It takes no memory yet.
    pub fn new(row: usize, height: Option<u32>) -> Result<Self, Misfit> {
        must((1..=MAX_SIDE as usize * 3).contains(&row), "the length of a row")?;
        must(height.is_none_or(|h| (1..=MAX_SIDE).contains(&h)), "the number of rows")?;
        Ok(Self { row, height, rows: 0, bytes: Vec::new() })
    }

    /// The next piece, over the whole width: `rows` of them, each `stride` bytes after the one before. `piece` is the memory that the source has
    /// filled, no more: so a last piece with fewer rows is checked by its own length. The bytes between two rows are left out. If it is refused,
    /// nothing of it is taken.
    pub fn add(&mut self, piece: &[u8], rows: u32, stride: usize) -> Result<(), Misfit> {
        let all = self.rows.checked_add(rows).filter(|n| *n <= self.height.unwrap_or(MAX_SIDE));
        let all = all.ok_or(Misfit("more rows than were announced"))?;
        must(stride >= self.row, "rows that lie over each other")?;
        must(all as u64 * self.row as u64 <= MAX_PICTURE, "the picture's length")?;
        // Behind the last row nothing needs to follow.
        let needed = (rows as usize).checked_sub(1).map_or(Some(0), |n| n.checked_mul(stride)?.checked_add(self.row));
        must(needed.is_some_and(|n| n <= piece.len()), "a piece that is shorter than its rows")?;
        for row in piece.chunks(stride).take(rows as usize) {
            self.bytes.extend_from_slice(&row[..self.row]);
        }
        self.rows = all;
        Ok(())
    }

    /// The bytes so far.
    pub fn held(&self) -> &[u8] {
        &self.bytes
    }

    /// The rows that came, and their bytes without anything between them.
    pub fn finish(self) -> (u32, Vec<u8>) {
        (self.rows, self.bytes)
    }
}
