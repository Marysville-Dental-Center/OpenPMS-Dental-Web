// SPDX-License-Identifier: AGPL-3.0-or-later
//! The bytes of a DICOM file from front to back: as they are, or inflated as they are asked for, so that a small file cannot
//! fill the memory (`DicomImageReader.ByteSource`).

use std::borrow::Cow;
use std::io::Read;

use flate2::bufread::DeflateDecoder;

use super::{NotRead, damaged, refused};

/// How far a deflated data set is looked ahead into.
const MAX_LOOK_AHEAD: u64 = 64 * 1024;
const PIECE: usize = 64 * 1024;

pub(super) enum Source<'a> {
    Held { bytes: &'a [u8], at: usize },
    Inflated(Box<Inflated<'a>>),
}

pub(super) struct Inflated<'a> {
    from: DeflateDecoder<&'a [u8]>,
    /// Inflated and not taken yet, from `at` on.
    ahead: Vec<u8>,
    at: usize,
    taken: u64,
    most: u64,
}

impl Inflated<'_> {
    fn read(&mut self, to: &mut [u8]) -> Result<usize, NotRead> {
        self.from.read(to).or_else(|_| damaged())
    }

    /// Looks ahead until `count` bytes are there, or the data ends.
    fn fill(&mut self, count: usize) -> Result<(), NotRead> {
        if self.ahead.len() - self.at >= count {
            return Ok(());
        }
        self.ahead.drain(..self.at);
        self.at = 0;
        let mut have = self.ahead.len();
        self.ahead.resize(count, 0);
        while have < count {
            let n = self.from.read(&mut self.ahead[have..]).or_else(|_| damaged())?;
            if n == 0 {
                break;
            }
            have += n;
        }
        self.ahead.truncate(have);
        Ok(())
    }

    /// Counts what is about to be taken, before any of it is read.
    fn count(&mut self, count: u64) -> Result<(), NotRead> {
        self.taken = self.taken.saturating_add(count);
        if self.taken > self.most {
            return refused("a DICOM file that inflates to more than the limit");
        }
        Ok(())
    }

    fn take_ahead(&mut self, count: u64) -> &[u8] {
        let n = (self.ahead.len() - self.at).min(usize::try_from(count).unwrap_or(usize::MAX));
        self.at += n;
        &self.ahead[self.at - n..self.at]
    }
}

impl<'a> Source<'a> {
    pub fn new(bytes: &'a [u8]) -> Self {
        Self::Held { bytes, at: 0 }
    }

    /// What is left, inflated, of which at most `most` bytes are taken.
    pub fn inflated(self, most: u64) -> Self {
        let Self::Held { bytes, at } = self else { return self };
        let from = DeflateDecoder::new(bytes.get(at..).unwrap_or_default());
        Self::Inflated(Box::new(Inflated { from, ahead: Vec::new(), at: 0, taken: 0, most }))
    }

    /// From now on, `most` bytes in all; nothing changes for a file that is not deflated.
    pub fn allow(&mut self, most: u64) {
        if let Self::Inflated(i) = self {
            i.most = most;
        }
    }

    /// How many bytes are left; `None` where only inflating them would tell.
    pub fn left(&self) -> Option<u64> {
        match self {
            Self::Held { bytes, at } => Some((bytes.len() - at) as u64),
            Self::Inflated(_) => None,
        }
    }

    /// The next `N` bytes without taking them, and how many of them are there; zeros after the end.
    pub fn peek<const N: usize>(&mut self) -> Result<([u8; N], usize), NotRead> {
        Ok(self.peek_at(0)?.unwrap_or(([0; N], 0)))
    }

    /// [`Self::peek`] from `ahead` bytes on; `None`: too far in a deflated data set.
    pub fn peek_at<const N: usize>(&mut self, ahead: u64) -> Result<Option<([u8; N], usize)>, NotRead> {
        let (there, from) = match self {
            Self::Held { bytes, at } => (*bytes, (*at as u64).saturating_add(ahead)),
            Self::Inflated(i) => {
                let end = ahead.saturating_add(N as u64);
                if end > MAX_LOOK_AHEAD {
                    return Ok(None);
                }
                i.fill(end as usize)?;
                (&i.ahead[..], i.at as u64 + ahead)
            }
        };
        let rest = usize::try_from(from).ok().and_then(|f| there.get(f..)).unwrap_or_default();
        let n = rest.len().min(N);
        let mut out = [0; N];
        out[..n].copy_from_slice(&rest[..n]);
        Ok(Some((out, n)))
    }

    pub fn take_array<const N: usize>(&mut self) -> Result<[u8; N], NotRead> {
        let (out, n) = self.peek()?;
        if n < N {
            return damaged();
        }
        self.skip(N as u64)?;
        Ok(out)
    }

    /// The next `count` bytes. Of a deflated data set the memory grows with what is really there, not with `count`.
    pub fn take(&mut self, count: u64) -> Result<Cow<'a, [u8]>, NotRead> {
        match self {
            Self::Held { bytes, at } => {
                let end = usize::try_from(count).ok().and_then(|n| at.checked_add(n));
                let Some(taken) = end.and_then(|end| bytes.get(*at..end)) else { return damaged() };
                *at += taken.len();
                Ok(Cow::Borrowed(taken))
            }
            Self::Inflated(i) => {
                i.count(count)?;
                let mut out = i.take_ahead(count).to_vec();
                let rest = count - out.len() as u64;
                (&mut i.from).take(rest).read_to_end(&mut out).or_else(|_| damaged())?;
                if out.len() as u64 == count { Ok(Cow::Owned(out)) } else { damaged() }
            }
        }
    }

    pub fn skip(&mut self, count: u64) -> Result<(), NotRead> {
        match self {
            Self::Held { bytes, at } => {
                let end = usize::try_from(count).ok().and_then(|n| at.checked_add(n));
                let Some(end) = end.filter(|end| *end <= bytes.len()) else { return damaged() };
                *at = end;
            }
            Self::Inflated(i) => {
                i.count(count)?;
                let mut rest = count - i.take_ahead(count).len() as u64;
                let mut piece = vec![0; PIECE.min(usize::try_from(rest).unwrap_or(PIECE))];
                while rest > 0 {
                    let want = piece.len().min(usize::try_from(rest).unwrap_or(PIECE));
                    let n = i.read(&mut piece[..want])?;
                    if n == 0 {
                        return damaged();
                    }
                    rest -= n as u64;
                }
            }
        }
        Ok(())
    }
}
