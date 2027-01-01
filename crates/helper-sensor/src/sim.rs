// SPDX-License-Identifier: AGPL-3.0-or-later
//! A made-up TWAIN manager and source, and a made-up helper at the other end of the pipe, for tests only.
//!
//! The source keeps to the specification, and each of its [`Habits`] is one way in which real sources don't. It writes down what it was asked and
//! every fault of the one who asks ([`World::faults`]): a call in the wrong state, an image thrown away, "got it" before the helper has the image.
//! Time is made up too: nobody waits. The habits are those of the Windows app's test source (see NOTICE).
pub mod bitmap;
mod source;
mod world;

pub use source::{After, Habits, Shot};
pub use world::{Bench, Ending, SimDesk, SimPipe, Step, World, device, play, play_once, secs};
