// SPDX-License-Identifier: AGPL-3.0-or-later
//! Takes pages from scanners in the network that speak eSCL.
//!
//! One [`Scanner`] is one entry of the list in Setup. It is asked what it can do ([`Scanner::capabilities`]) and for pages
//! ([`Scanner::start`], then [`ScanJob::next_page`] until there is none). Nothing else in the network is ever asked: nothing is searched for, no
//! redirect is followed, and of the address a scanner gives a job only the path is used, at the scanner from Setup.
//!
//! **HTTPS.** Scanners make their own certificates. [`certificate_mark`] fetches the mark for Setup to show; afterwards exactly that certificate is
//! accepted. An HTTPS address without a mark is refused.
//!
//! **Pages are patient data.** They are in memory only. No page, name or password is in an error or a `Debug` output, and this crate writes no log.
//!
//! **Where the protocol is known from.** The specification of the Mopria Alliance can be downloaded only by accepting a license, so it was not read
//! for this. What is written here comes from the behavior of sane-airscan (<https://github.com/alexpevzner/sane-airscan>, `airscan-escl.c`), which
//! is tried with many devices. A comment names it where an oddity is known from there. "Not verified" marks what comes from memory and stands on no
//! source that was read. Nothing was tried on a real scanner.

mod address;
mod capabilities;
mod connection;
mod error;
mod job;
mod limits;
mod scanner;
mod settings;
mod status;
mod tls;
mod xml;

pub use capabilities::{Capabilities, Resolutions, SourceCapabilities};
pub use error::{Error, Result};
pub use job::{Page, ScanJob};
pub use limits::Limits;
pub use scanner::{Entry, Scanner, SignIn};
pub use settings::{ColorMode, Format, PageSize, ScanSettings, Source};
pub use status::{FeederState, State, Status};
pub use tls::{CertificateMark, certificate_mark};
