// SPDX-License-Identifier: AGPL-3.0-or-later
//! Everything that touches Windows and the TWAIN manager's memory: the only place in this repository that calls a driver, and so the only one with
//! `unsafe`. It decides nothing. What a driver says about sizes, handles and counts is checked here against the memory that is really there.
//!
//! The functions of Windows are declared by hand, as they are few; that saves a library.
#![allow(unsafe_code)]
mod desk;
#[cfg(any(test, feature = "sim"))]
pub mod fake;
mod layout;
mod link;
mod manager;
mod memory;
mod sys;

pub use desk::WinDesk;
pub use link::{Link, connect};
pub use manager::{Entry, Manager, load};

use crate::part::Part;
use helper_protocol::pipe::{Hello, VERSION};

/// Runs the sensor part: `helper-sensor <name of the pipe> <process number of the helper>`. Gives the program's exit code.
pub fn run(args: &[String]) -> i32 {
    let [name, helper] = args else { return 2 };
    let Ok(helper) = helper.parse() else { return 2 };
    desk::prepare();
    let Some(window) = desk::Window::new() else { return 3 };
    let Ok(link) = connect(name, helper, window.handle()) else { return 4 };
    let loaded = load();
    let manager = loaded.as_ref().map(|l| l.manager.clone());
    let hello = Hello { version: VERSION, process: std::process::id(), bits: usize::BITS as u8, manager };
    let ending = link.ending();
    let desk = WinDesk::new(window, loaded.map(|l| l.entry), &link);
    Part::new(desk, link, hello).run();
    // What was said last still goes out.
    ending.wait();
    0
}

#[cfg(test)]
mod tests;
