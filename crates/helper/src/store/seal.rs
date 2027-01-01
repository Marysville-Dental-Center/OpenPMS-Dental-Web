// SPDX-License-Identifier: AGPL-3.0-or-later
//! How a file is locked.
//!
//! ```text
//! "OPH1" | length 2 | the file's own key, locked with the computer's | SHA-256 of all before | length 4 | head, locked | pieces of the files,
//! locked, 1 MiB each
//! ```
//!
//! Lengths are little-endian. Head and pieces are locked with AES-256-GCM under a key that is made for this one writing, so a counter is enough for
//! the numbers that must never come twice. The checksum protects nothing: it tells a damaged file from one whose key can't be unlocked today. Each is
//! bound to the image's key, its place and whether it is the last one: none can be left out, moved, or put into another file.
use aes_gcm::{Aes256Gcm, Nonce, aead::AeadInOut, aead::KeyInit};
use sha2::{Digest, Sha256};
use std::io;
use zeroize::Zeroizing;

const MAGIC: &[u8; 4] = b"OPH1";
/// The bytes of a piece before it is locked.
pub const PIECE: usize = 1 << 20;
/// What locking adds to a piece.
pub const TAG: usize = 16;
/// The longest locked key, and the longest head.
const MAX_LOCKED: usize = 4 << 10;
const MAX_HEAD: usize = 64 << 10;
/// Where the pieces begin at the latest.
pub const MAX_START: usize = 4 + 2 + MAX_LOCKED + 32 + 4 + MAX_HEAD + TAG;

/// Locks a file's key with the one that belongs to this computer: on Windows its own protection of data, for the computer and not for a user (DPAPI).
pub trait Keeper {
    /// Locks it.
    fn lock(&self, key: &[u8; 32]) -> io::Result<Vec<u8>>;
    /// Unlocks it.
    fn unlock(&self, locked: &[u8]) -> io::Result<Zeroizing<[u8; 32]>>;
}

/// Why something can't be locked or unlocked.
#[derive(Debug)]
pub enum Bad {
    /// The computer's key, or its random numbers.
    Keeper(io::Error),
    /// It isn't what was locked, or not whole.
    Seal,
}

/// A file that is being locked or unlocked, piece after piece.
pub struct Sealed {
    cipher: Aes256Gcm,
    bound: [u8; 20],
    at: u32,
    /// How many pieces there are behind the head.
    pieces: u32,
}

impl Sealed {
    /// For a file with this head and so many bytes behind it. Gives what the file begins with.
    pub fn new(keeper: &impl Keeper, image: &[u8; 16], head: &[u8], bytes: usize) -> Result<(Self, Vec<u8>), Bad> {
        let mut key = Zeroizing::new([0; 32]);
        getrandom::fill(&mut *key).map_err(|e| Bad::Keeper(io::Error::other(e.to_string())))?;
        let locked = keeper.lock(&key).map_err(Bad::Keeper)?;
        let pieces = u32::try_from(bytes.div_ceil(PIECE)).map_err(|_| Bad::Seal)?;
        if locked.len() > MAX_LOCKED || head.len() > MAX_HEAD {
            return Err(Bad::Seal);
        }
        let mut sealed = Self::with(&key, image, pieces);
        let mut head = head.to_vec();
        sealed.close(&mut head)?;
        let mut start = [&MAGIC[..], &(locked.len() as u16).to_le_bytes(), &locked].concat();
        start.extend_from_slice(&Sha256::digest(&start));
        start.extend_from_slice(&(head.len() as u32).to_le_bytes());
        start.extend_from_slice(&head);
        Ok((sealed, start))
    }

    /// From what a file of this length begins with: also its head, and where the pieces begin.
    pub fn open(keeper: &impl Keeper, image: &[u8; 16], start: &[u8], length: u64) -> Result<(Self, Vec<u8>, usize), Bad> {
        let mut at = 0_usize;
        let mut take = |n: usize| {
            let part = start.get(at..at.checked_add(n)?)?;
            at += n;
            Some(part)
        };
        if take(4) != Some(MAGIC) {
            return Err(Bad::Seal);
        }
        let n = take(2).and_then(|b| b.try_into().ok()).map(u16::from_le_bytes).filter(|n| usize::from(*n) <= MAX_LOCKED).ok_or(Bad::Seal)?;
        let locked = take(n.into()).ok_or(Bad::Seal)?;
        let mark = take(32).ok_or(Bad::Seal)?;
        if Sha256::digest(&start[..6 + locked.len()])[..] != *mark {
            return Err(Bad::Seal);
        }
        let n = take(4).and_then(|b| b.try_into().ok()).map(u32::from_le_bytes).filter(|n| *n as usize <= MAX_HEAD + TAG).ok_or(Bad::Seal)?;
        let head = take(n as usize).ok_or(Bad::Seal)?;
        let rest = length.checked_sub(at as u64).ok_or(Bad::Seal)?;
        let pieces = u32::try_from(rest.div_ceil((PIECE + TAG) as u64)).map_err(|_| Bad::Seal)?;
        let key = keeper.unlock(locked).map_err(Bad::Keeper)?;
        let mut sealed = Self::with(&key, image, pieces);
        let head = sealed.next(head)?;
        Ok((sealed, head, at))
    }

    fn with(key: &[u8; 32], image: &[u8; 16], pieces: u32) -> Self {
        let mut bound = [0; 20];
        bound[..4].copy_from_slice(MAGIC);
        bound[4..].copy_from_slice(image);
        Self { cipher: Aes256Gcm::new(key.into()), bound, at: 0, pieces }
    }

    /// The number of the next one, in which the last is another than it would be if more followed.
    fn number(&mut self) -> Result<Nonce<aes_gcm::aead::consts::U12>, Bad> {
        if self.at > self.pieces {
            return Err(Bad::Seal);
        }
        let mut number = [0; 12];
        number[..4].copy_from_slice(&self.at.to_be_bytes());
        number[11] = u8::from(self.at == self.pieces);
        self.at += 1;
        Ok(number.into())
    }

    /// Locks the next piece in its place.
    pub fn close<'a>(&mut self, piece: &'a mut Vec<u8>) -> Result<&'a [u8], Bad> {
        let number = self.number()?;
        self.cipher.encrypt_in_place(&number, &self.bound, piece).map_err(|_| Bad::Seal)?;
        Ok(piece)
    }

    /// Unlocks the next piece.
    pub fn next(&mut self, piece: &[u8]) -> Result<Vec<u8>, Bad> {
        let number = self.number()?;
        let mut piece = piece.to_vec();
        self.cipher.decrypt_in_place(&number, &self.bound, &mut piece).map_err(|_| Bad::Seal)?;
        Ok(piece)
    }
}
