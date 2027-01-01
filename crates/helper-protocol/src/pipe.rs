// SPDX-License-Identifier: AGPL-3.0-or-later
//! What the helper and its sensor part say to each other (docs/helper.md, "Talking to the sensor" and "The pipe to the sensor part").
//!
//! The sensor part is a program of its own, in 64 or 32 bit, started by the helper. It is told no patient, no slot and no series, only "take one".
//! Between the two is one pipe with a random name, for this user only, and each end checks the other's process number. Never the standard output: a
//! driver may print there. Either side may speak at any time.
//!
//! **A frame** is the length of its body (4 bytes), its kind (1 byte), the number of the take (4 bytes, 0 if it is about none) and the body: JSON,
//! except for [`FromPart::Data`]. Numbers are little endian. The length is checked before memory is taken.
//!
//! **The helper treats all that comes as foreign**, as the maker's driver runs in that process. [`Talk`] knows what may be said when. An unknown
//! kind, a wrong length, a take nobody asked for or a message out of its turn ends the pipe; nothing is repaired.
//!
//! | The helper says | |
//! |---|---|
//! | [`List`](ToPart::List) | Which sources are there? Only while none is open. Answer: `sources` |
//! | [`Open`](ToPart::Open) | Once in the part's life. Answer: `opened` |
//! | [`Take`](ToPart::Take) | Enable the source for one image. One take at a time, numbers rise |
//! | [`Stored`](ToPart::Stored) | This image is on the disk. **Only now may the part end the transfer**, which is what tells the source "got it" |
//! | [`NotStored`](ToPart::NotStored) | It isn't. The part keeps the image and doesn't end the transfer, until `stored` comes after all or a person gave up (`given_up`) |
//! | [`Stop`](ToPart::Stop) | End the take in the right order, after an image that still waits for `stored` |
//! | [`Close`](ToPart::Close) | Close the source and end the program. Only when no take runs |
//!
//! | The part says | |
//! |---|---|
//! | [`Hello`](FromPart::Hello) | First of all |
//! | [`Sources`](FromPart::Sources), [`Opened`](FromPart::Opened) | The answers, or why not |
//! | [`State`](FromPart::State) | Where the take is |
//! | [`Image`](FromPart::Image), then [`Data`](FromPart::Data) | The image's head, then its bytes in order: the picture, and behind it the source's own one for display. The next image comes only after the answer to this one |
//! | [`Ended`](FromPart::Ended) | **Exactly one for each take**, whatever happens; the source is disabled. If the pipe breaks or the part dies, the helper makes it itself ([`Talk::gone`]), so no take stays open |
//! | [`Beat`](FromPart::Beat) | Every second, from the thread of the pipe: whether the thread of the source answers, and in which call it is |
//! | [`Log`](FromPart::Log) | One line for the log, numbers and codes only |
//!
//! Messages can cross. So a `stop`, a `stored` or a `not_stored` for a take that has just ended is right, and has no effect.

mod frame;
mod said;
mod talk;
mod time;

pub use frame::Error;
pub use said::{
    Beat, Black, ByteOrder, CannotOpen, Data, Device, Display, Ended, FromPart, Hello, Image, ImageKind, Inside, Manager, NotStored, Opened, Reason,
    Said, Source, State, StopWhy, Take, ToPart, WhyEnded, WhyNotStored, clean, description,
};
pub use talk::{Gone, Misfit, Talk, Whole};
pub use time::{Times, Wait};

/// The version of the pipe. Both programs come from one setup, so there is only one; the helper ends a part that says another.
pub const VERSION: u16 = 1;

/// The longest body of any frame but [`FromPart::Data`], in bytes.
pub const MAX_BODY: usize = 128 << 10;
/// The most bytes of an image in one frame. Small, so that `stop` and `beat` don't wait long behind it.
pub const MAX_DATA: usize = 1 << 20;
/// The longest side of a picture, in points.
pub const MAX_SIDE: u32 = 8192;
/// The most bytes of a picture.
pub const MAX_PICTURE: u64 = 128 << 20;
/// The most bytes of a picture for display.
pub const MAX_DISPLAY: u64 = 64 << 20;
/// The longest description of an image, in bytes as it stands in the message. A longer one is left out and logged; the image is kept.
pub const MAX_DESCRIPTION: usize = 64 << 10;
/// The longest name of a source, of its maker and of its version, in characters, as TWAIN has them.
pub const MAX_NAME: usize = 32;
/// The longest of all other texts, in characters.
pub const MAX_TEXT: usize = 1000;
/// The most sources in a list.
pub const MAX_SOURCES: usize = 200;
/// The most numbers in a list of a device's settings or abilities.
pub const MAX_ITEMS: usize = 1024;
/// The most settings of a sensor's own software.
pub const MAX_OWN: usize = 200;
/// The longest name of one of them, in characters.
pub const MAX_OWN_NAME: usize = 32;
/// The longest text that a source takes with all of them, in bytes of UTF-8.
pub const MAX_OWN_TEXT: usize = 1025;
/// The most places where rows of a picture may be missing. With more the image is given up.
pub const MAX_GAPS: usize = 64;
/// The most images of one take. Then it ends, and the source may hold more.
pub const MAX_IMAGES: u32 = 500;

#[cfg(test)]
mod tests;
