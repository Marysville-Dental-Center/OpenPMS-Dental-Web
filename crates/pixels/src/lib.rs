// SPDX-License-Identifier: AGPL-3.0-or-later
//! The gray images of a chart: [`read`] takes a stored file apart, and [`Image::form`] writes what the image viewer gets
//! (docs/image-viewer.md, "What the web server should send").
//!
//! Bytes in, bytes out: no network, no disk, no clock. Each file is treated as foreign. What is wrong with it is a [`NotRead`] with its reason, and
//! room is made only for what a file of its length can hold.

#![cfg_attr(test, allow(clippy::unwrap_used, reason = "a test may fail so"))]

mod form;
mod jpeg;
mod png;
#[cfg(test)]
mod random;
mod read;

pub use form::{Image, Kind, Packing, Values};
pub use read::{MAX_POINTS, NotRead, read};
