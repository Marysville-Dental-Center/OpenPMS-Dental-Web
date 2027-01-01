// SPDX-License-Identifier: AGPL-3.0-or-later
//! The Windows program beside an X-ray sensor (docs/helper.md).

pub mod link;
pub mod net;
pub mod part;
pub mod run;
pub mod series;
#[cfg(any(test, feature = "stand-in"))]
pub mod stand_in;
pub mod store;
