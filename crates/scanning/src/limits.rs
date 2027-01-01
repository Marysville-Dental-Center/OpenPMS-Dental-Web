// SPDX-License-Identifier: AGPL-3.0-or-later
//! How much and how long a scanner may take.

use std::time::Duration;

/// The limits for one scanner. A device in the network may be broken or taken over, so nothing it does is without an end.
///
/// The defaults are chosen for office scanners. What is said here about scanners is not verified and none of it was measured, except where
/// sane-airscan is named.
#[derive(Clone, Debug)]
pub struct Limits {
    /// Until the connection stands, with its handshake. 10 seconds: a sleeping scanner takes a few to wake, and a person waits for it.
    pub connecting: Duration,
    /// For a whole answer that isn't a page. 30 seconds: these are small, but some scanners warm up before they answer.
    pub answer: Duration,
    /// For one page, from asking to its last byte. 2 minutes: a flatbed at 600 dpi in color is slow, and the page comes while it is scanned.
    pub page: Duration,
    /// For a whole job. 20 minutes: a full feeder at a few pages a minute, and no job is left over until the next day.
    pub job: Duration,
    /// Bytes of an answer that isn't a page. 512 KiB: what scanners say about themselves has some ten thousand.
    pub answer_size: usize,
    /// Bytes of one page. 64 MiB: a letter page at 600 dpi in color has 100 MB unpacked and comes packed.
    pub page_size: usize,
    /// Bytes of all pages of a job. 512 MiB: they are in the web server's memory until they are filed.
    pub job_size: usize,
    /// Pages of a job. 200: both sides of a hundred sheets, more than an office feeder holds.
    pub pages: u32,
    /// Between two tries while the scanner says that it isn't ready. 1 second, as in sane-airscan.
    pub pause: Duration,
    /// Tries to ask what it can do and to start a job. 10, as in sane-airscan: with the pause some ten seconds, then a person is told
    /// that it is busy.
    pub tries_to_start: u32,
    /// Tries for one page. 30: sane-airscan knows scanners that say "not yet" that often at high resolution.
    pub tries_for_page: u32,
    /// Tries to end a job. 3: a job that isn't ended blocks the next person, but the scanner gives up by itself at some time
    /// (not verified).
    pub tries_to_end: u32,
    /// Whether a scanner may be on this computer itself. Only tests need that: the web server's own doors must not be reached through an address
    /// that somebody typed.
    pub this_computer_too: bool,
}

impl Default for Limits {
    fn default() -> Self {
        Self {
            connecting: Duration::from_secs(10),
            answer: Duration::from_secs(30),
            page: Duration::from_secs(120),
            job: Duration::from_secs(20 * 60),
            answer_size: 512 * 1024,
            page_size: 64 * 1024 * 1024,
            job_size: 512 * 1024 * 1024,
            pages: 200,
            pause: Duration::from_secs(1),
            tries_to_start: 10,
            tries_for_page: 30,
            tries_to_end: 3,
            this_computer_too: false,
        }
    }
}
