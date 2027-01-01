// SPDX-License-Identifier: AGPL-3.0-or-later
//! A frame on the pipe.
use super::{MAX_BODY, MAX_DATA, Misfit};
use std::{
    fmt,
    io::{self, Read, Write},
};

/// The kind of [`super::FromPart::Data`], the only one with a longer body.
pub(super) const DATA: u8 = 70;
/// What stands before the bytes of an image: the image's number and the offset.
pub(super) const DATA_HEAD: usize = 12;

/// Length, kind and take.
const HEAD: usize = 9;

/// Why nothing was read.
#[derive(Debug)]
pub enum Error {
    /// The pipe ended between two frames: the other side has ended.
    Ended,
    /// The pipe broke, also in the middle of a frame.
    Io(io::Error),
    /// What came isn't one of our frames. Nothing after it can be relied on.
    Misfit(Misfit),
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Ended => f.write_str("the pipe has ended"),
            Self::Io(error) => write!(f, "the pipe broke: {error}"),
            Self::Misfit(what) => what.fmt(f),
        }
    }
}
impl std::error::Error for Error {}

impl From<Misfit> for Error {
    fn from(what: Misfit) -> Self {
        Self::Misfit(what)
    }
}

pub(super) struct Frame {
    pub kind: u8,
    pub take: u32,
    pub body: Vec<u8>,
}

fn longest(kind: u8) -> usize {
    if kind == DATA { DATA_HEAD + MAX_DATA } else { MAX_BODY }
}

/// Writes the frame whole, or nothing if it is too long. `body` comes in pieces, so that an image isn't copied for it.
pub(super) fn write(pipe: &mut impl Write, kind: u8, take: u32, body: &[&[u8]]) -> io::Result<()> {
    let length = body.iter().map(|b| b.len()).sum::<usize>();
    if length > longest(kind) {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "the frame is too long"));
    }
    let mut head = [0; HEAD];
    // It fits: at most a megabyte.
    head[..4].copy_from_slice(&(length as u32).to_le_bytes());
    head[4] = kind;
    head[5..].copy_from_slice(&take.to_le_bytes());
    pipe.write_all(&head)?;
    body.iter().try_for_each(|b| pipe.write_all(b))?;
    pipe.flush()
}

pub(super) fn read(pipe: &mut impl Read) -> Result<Frame, Error> {
    let mut head = [0; HEAD];
    // Nothing at all is an end; a part of it is a break.
    loop {
        match pipe.read(&mut head[..1]) {
            Ok(0) => return Err(Error::Ended),
            Ok(_) => break,
            Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
            Err(error) => return Err(Error::Io(error)),
        }
    }
    pipe.read_exact(&mut head[1..]).map_err(Error::Io)?;
    let [a, b, c, d, kind, take @ ..] = head;
    let length = u32::from_le_bytes([a, b, c, d]) as usize;
    if length > longest(kind) {
        return Err(Misfit("a frame that is too long").into());
    }
    let mut body = vec![0; length];
    pipe.read_exact(&mut body).map_err(Error::Io)?;
    Ok(Frame { kind, take: u32::from_le_bytes(take), body })
}
