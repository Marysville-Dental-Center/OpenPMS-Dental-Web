// SPDX-License-Identifier: AGPL-3.0-or-later
//! How long the helper waits for its sensor part. All of it are settings; these are the values they begin with.
use std::time::Duration;

/// What the helper waits for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Wait {
    /// `hello`. Then the part is ended: nothing was open.
    Hello,
    /// `sources`. The same; the list of the other bitness is still shown.
    Sources,
    /// `opened`. The same.
    Opened,
    /// `ready` after `take`. Then the helper says that it takes long, and goes on waiting.
    Ready,
    /// The next `data`, since the one before. Then the helper says that the image isn't coming and "do not expose"; the part isn't ended by itself.
    Data,
    /// `ended` after `stop`. Then a person is asked; the part isn't ended by itself.
    Ended,
    /// The part's end after `close`. Then it is ended.
    End,
}

/// The times. There is none for the exposure: a source that waits for it is silent, and that may be for many minutes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Times {
    /// [`Wait::Hello`].
    pub hello: Duration,
    /// [`Wait::Sources`].
    pub sources: Duration,
    /// [`Wait::Opened`]: opening the manager loads every driver there is.
    pub opened: Duration,
    /// [`Wait::Ready`].
    pub ready: Duration,
    /// [`Wait::Data`].
    pub data: Duration,
    /// [`Wait::Ended`]: two refusals of 30 seconds each, and a disable that takes its time.
    pub ended: Duration,
    /// [`Wait::End`].
    pub end: Duration,
    /// `stored`, which the part waits for. Then it keeps the image in its memory and the transfer open; the helper says "do not expose".
    pub stored: Duration,
    /// Without a `beat`. Then it counts as hanging ([`super::Talk::hangs`]).
    pub beat: Duration,
    /// Without an answer of the source's thread ([`super::Beat::unanswered`]). Then it counts as hanging.
    pub unanswered: Duration,
}

impl Default for Times {
    fn default() -> Self {
        let seconds = Duration::from_secs;
        Self {
            hello: seconds(30),
            sources: seconds(60),
            opened: seconds(60 + 45),
            ready: seconds(60),
            data: seconds(30),
            ended: seconds(90),
            end: seconds(10),
            stored: seconds(10),
            beat: seconds(30),
            unanswered: seconds(30),
        }
    }
}

impl Times {
    /// How long the helper waits for it.
    pub fn of(&self, wait: Wait) -> Duration {
        match wait {
            Wait::Hello => self.hello,
            Wait::Sources => self.sources,
            Wait::Opened => self.opened,
            Wait::Ready => self.ready,
            Wait::Data => self.data,
            Wait::Ended => self.ended,
            Wait::End => self.end,
        }
    }
}
