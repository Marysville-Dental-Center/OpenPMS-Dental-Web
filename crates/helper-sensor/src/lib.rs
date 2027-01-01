// SPDX-License-Identifier: AGPL-3.0-or-later
//! The part of the helper that talks to an X-ray sensor's driver.
pub mod capability;
pub mod desk;
pub mod part;
pub mod picture;
#[cfg(any(test, feature = "sim"))]
pub mod sim;
pub mod source;
pub mod twain;
#[cfg(windows)]
pub mod win;
