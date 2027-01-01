// SPDX-License-Identifier: AGPL-3.0-or-later
//! The images of a chart: [`read`] takes a stored file apart, and [`Image::form`] writes what the image viewer gets
//! (docs/image-viewer.md, "What the web server should send"). [`small()`] makes the picture for a mount or a list, and
//! [`files`] what an X-ray is filed as (docs/helper.md, "Taking X-rays").
//!
//! Bytes in, bytes out: no network, no disk, no clock. Each file is treated as foreign. What is wrong with it is a [`NotRead`] or [`NotWritten`] with
//! its reason, and room is made only for what a file of its length can hold.

#![cfg_attr(test, allow(clippy::unwrap_used, reason = "a test may fail so"))]

mod bmp;
mod dicom;
mod form;
mod gif;
mod jpeg;
mod png;
#[cfg(test)]
mod random;
mod read;
mod small;
mod write;

pub use form::{Image, Kind, Packing, Values};
pub use read::{Colors, MAX_POINTS, NotRead, colors, per_inch, read};
pub use small::{Look, MAX_LONGEST, Small, Smooth, preview, small, whole};
pub use write::{
    AboutDisplay, Black, ByteOrder, Capture, Display, Exposure, Files, Format, Local, Mount, NotWritten, Place, Samples, Slot, Source, Turning,
    Unused, Written, files, view, write,
};
