// SPDX-License-Identifier: AGPL-3.0-or-later
//! One sensor part as the helper sees it: between its pipe ([`Talk`]) and the states of the series ([`Sensor`]), without a pipe, a process and a clock
//! inside (docs/helper.md, "The pipe to the sensor part").
//!
//! What holds always:
//! - Each take that the part was told has exactly one end, also if the part dies, breaks off or says something that can't be.
//! - What came of an image before that is kept, as incomplete, and told before the end.
//! - The part is ended by force only while nothing is enabled, or by a person, or when its pipe is gone: then no image can come from it any more.

use crate::series::{Arrived, Sensor};
use helper_protocol::{
    Failure, File, ImageKey, Role, Samples,
    pipe::{self, CannotOpen, Device, Ended, FromPart, NotStored, Said, State, StopWhy, Talk, Times, ToPart, Wait, Whole, WhyEnded, WhyNotStored},
};
use sha2::{Digest, Sha256};
use std::time::Duration;

/// If nobody called for so long, the computer slept, or this program did. Then the part slept too, and isn't late.
const SLEPT: Duration = Duration::from_secs(5);

/// What the helper wants of the part.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Wish {
    /// Enable the source: the number of the take in the series, and how.
    Take(u64, pipe::Take),
    /// Disable it in the right order.
    Stop(u64, StopWhy),
    /// Close the source and end.
    Close,
    /// End the program at once. Only a person's word.
    Kill,
    /// The image is safe.
    GotIt(ImageKey),
    /// It isn't, and why.
    NotYet(ImageKey, WhyNotStored),
    /// A person gave it up.
    LetGo(ImageKey),
}

/// What is to be done.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Do {
    /// Write this to the pipe.
    Write(u32, ToPart),
    /// The states are to know this.
    Tell(Sensor),
    /// An image is here; these are its files, in the order of [`Arrived::files`]. They stay in memory until the image is safe.
    Image(u64, Arrived, Vec<Vec<u8>>),
    /// Close this end of the pipe. What still comes is thrown away.
    HangUp,
    /// End the program by force.
    Kill,
    /// For the log. Nothing in it is from a driver, except in [`Do::Said`].
    Log(&'static str),
    /// A line of the part's own for the log.
    Said(String),
}

/// One sensor part, from its start to its end.
#[derive(Debug)]
pub struct Part {
    device: Device,
    /// What its first words must say: its process, and 64 or 32.
    process: Option<u32>,
    bits: u8,
    times: Times,
    talk: Talk,
    stage: Stage,
    /// The number of the last take on the pipe, and its number in the series while it runs.
    last: u32,
    take: Option<u64>,
    /// The image that has no last word yet, and its number in the take.
    waits: Option<(ImageKey, u32)>,
    /// What is waited for, and since when.
    wait: Option<(Wait, Duration)>,
    has_told_long: bool,
    /// The last beat.
    beat: Duration,
    /// The last that it said of its take was that the sensor is away.
    is_away: bool,
    /// When it was last told that it doesn't answer.
    silent: Option<Duration>,
    /// The last call.
    seen: Duration,
    /// The pipe is gone, or given up.
    is_cut: bool,
    /// Without its pipe the program is ended by force at this time, if it is still there.
    until: Option<Duration>,
    /// It was ended by force. What it had said before is still heard.
    is_killed: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Stage {
    Opening,
    Open,
    /// It is to end: the source isn't there, or the helper doesn't want it any more.
    Ending,
}

impl Part {
    /// For a program that was just started, with its process as the system knows it.
    pub fn new(device: Device, is_32_bit: bool, process: Option<u32>, times: Times, at: Duration) -> Self {
        let bits = if is_32_bit { 32 } else { 64 };
        let (talk, stage, wait) = (Talk::of_helper(), Stage::Opening, Some((Wait::Hello, at)));
        Self {
            device,
            process,
            bits,
            times,
            talk,
            stage,
            last: 0,
            take: None,
            waits: None,
            wait,
            has_told_long: false,
            beat: at,
            is_away: false,
            silent: None,
            seen: at,
            is_cut: false,
            until: None,
            is_killed: false,
        }
    }

    /// The part said this. `key` is a new random number, for an image if one is whole now.
    pub fn heard(&mut self, take: u32, said: FromPart, key: ImageKey, at: Duration) -> Vec<Do> {
        self.awake(at);
        if self.is_cut {
            return vec![];
        }
        let mut todo = vec![];
        // The bytes of an image aren't copied for it.
        let copy = if matches!(said, FromPart::Data(_)) { None } else { Some(said.clone()) };
        match self.talk.from_part(take, said) {
            Ok(None) => {}
            Ok(Some(whole)) => {
                self.waits = Some((key, whole.image.image));
                todo.extend(self.take.map(|take| image(take, whole, key)));
            }
            Err(_) => return self.cut("what the sensor part says can't be", key, at),
        }
        let is_data = copy.is_none();
        match copy {
            Some(FromPart::Hello(hello)) => {
                if hello.bits != self.bits || self.process.is_some_and(|process| process != hello.process) {
                    todo.push(Do::Log("the sensor part is another program than the one that was started"));
                    todo.extend(self.not_opened(Failure::NotOpened, None));
                    todo.extend(self.kill());
                    return todo;
                }
                if hello.manager.is_none() {
                    todo.push(Do::Log("there is no TWAIN manager of this bitness"));
                }
                todo.extend(self.write(0, ToPart::Open(self.device.clone())));
            }
            Some(FromPart::Opened(answer)) => match answer {
                // Nobody waits for it any more.
                _ if self.stage != Stage::Opening => {}
                Ok(opened) if opened.source.name == self.device.source => {
                    self.stage = Stage::Open;
                    todo.push(Do::Tell(Sensor::Opened(opened)));
                }
                Ok(_) => {
                    todo.push(Do::Log("the sensor part opened another source than the one it was told"));
                    todo.extend(self.not_opened(Failure::NoDriver, None));
                }
                Err(reason) => {
                    let why = match reason.why {
                        CannotOpen::NoManager | CannotOpen::NoSource => Failure::NoDriver,
                        CannotOpen::InUse => Failure::InUse,
                        CannotOpen::ManagerFailed | CannotOpen::SourceFailed => Failure::NotOpened,
                        CannotOpen::SettingsRefused => Failure::SettingsRefused,
                    };
                    todo.extend(self.not_opened(why, reason.said.code.map(i32::from)));
                }
            },
            Some(FromPart::State(state)) => {
                self.is_away = state == State::SensorAway;
                todo.extend(self.take.map(|take| Do::Tell(Sensor::State(take, state))));
            }
            Some(FromPart::Ended(ended)) => {
                self.silent = None;
                todo.extend(self.take.take().map(|take| Do::Tell(Sensor::Ended(take, ended))));
            }
            Some(FromPart::Beat(_)) => self.beat = at,
            Some(FromPart::Log(line)) => todo.push(Do::Said(line)),
            Some(FromPart::Sources(_) | FromPart::Image(_) | FromPart::Data(_)) | None => {}
        }
        self.look(is_data, at);
        todo.extend(self.answers_again(at));
        todo
    }

    /// The helper wants this.
    pub fn wish(&mut self, wish: Wish, at: Duration) -> Vec<Do> {
        self.awake(at);
        let todo = match wish {
            Wish::Take(take, how) => {
                if self.stage != Stage::Open || self.is_cut || self.is_killed {
                    // The source never heard of it, so there is no exposure. The end of the part follows.
                    let ended =
                        Ended { why: WhyEnded::EnableRefused, said: Said::default(), images: 0, may_hold: false, bits: None, lower: String::new() };
                    return vec![Do::Tell(Sensor::Ended(take, ended))];
                }
                self.last += 1;
                (self.take, self.waits, self.has_told_long, self.is_away) = (Some(take), None, false, false);
                self.write(self.last, ToPart::Take(how))
            }
            Wish::Stop(take, why) if self.take == Some(take) => {
                // Somebody knows that it doesn't answer, and wants to wait.
                self.silent = self.silent.map(|_| at);
                self.write(self.last, ToPart::Stop(why))
            }
            Wish::Stop(..) => vec![],
            Wish::Close => {
                self.stage = Stage::Ending;
                match self.talk.waits_for() {
                    // It has opened nothing and may not even have begun to read.
                    Some(Wait::Hello) => self.kill(),
                    Some(Wait::End) => vec![],
                    _ => self.write(0, ToPart::Close),
                }
            }
            Wish::Kill => self.kill(),
            Wish::GotIt(key) => self.answer(key, true, ToPart::Stored),
            Wish::NotYet(key, why) => self.answer(key, false, |image| ToPart::NotStored(NotStored { image, why, given_up: false })),
            Wish::LetGo(key) => self.answer(key, true, |image| ToPart::NotStored(NotStored { image, why: WhyNotStored::Failed, given_up: true })),
        };
        self.look(false, at);
        todo
    }

    /// The pipe has ended or broken, and nothing more comes over it. `key` is a new random number, for what came of an image.
    pub fn broken(&mut self, key: ImageKey, at: Duration) -> Vec<Do> {
        self.awake(at);
        if self.is_cut {
            return vec![];
        }
        if self.talk.waits_for() == Some(Wait::End) {
            // As it was told.
            (self.is_cut, self.until) = (true, Some(at + self.times.end));
            return vec![];
        }
        self.cut("the pipe to the sensor part broke", key, at)
    }

    /// The program has ended, and everything that it said was heard. The last word about this part.
    pub fn ended(&mut self, key: ImageKey, at: Duration) -> Vec<Do> {
        let mut todo = self.leave(key);
        (self.is_cut, self.is_killed, self.seen) = (true, true, at);
        todo.push(Do::Tell(Sensor::Gone));
        todo
    }

    /// Time has passed. To be called every second.
    pub fn tick(&mut self, at: Duration) -> Vec<Do> {
        self.awake(at);
        if self.is_killed {
            return vec![];
        }
        if self.is_cut {
            if self.until.is_none_or(|until| at < until) {
                return vec![];
            }
            let mut todo = vec![Do::Log("the sensor part is still there without its pipe, and is ended")];
            todo.extend(self.kill());
            return todo;
        }
        let late = self.wait.filter(|(what, since)| at >= *since + self.times.of(*what)).map(|(what, _)| what);
        let silent = at.saturating_sub(self.beat);
        let mut todo = vec![];
        let is_over = match late {
            Some(Wait::Hello | Wait::Sources | Wait::Opened | Wait::End) => true,
            Some(Wait::Ready) if !self.has_told_long => {
                self.has_told_long = true;
                todo.push(Do::Log("it takes long until the source is ready"));
                false
            }
            _ => false,
        };
        if is_over || self.talk.may_be_ended(silent, &self.times) {
            todo.push(Do::Log("the sensor part doesn't answer and is ended: nothing is enabled"));
            todo.extend(self.not_opened(Failure::NotOpened, None));
            todo.extend(self.kill());
            return todo;
        }
        if !self.is_silent(at) {
            todo.extend(self.answers_again(at));
        } else if self.silent.is_none_or(|told| at >= told + self.times.beat) {
            // Said again and again while it lasts: who wanted to wait is asked anew.
            self.silent = Some(at);
            todo.extend([Do::Log("the sensor's software doesn't answer while a take runs"), Do::Tell(Sensor::Silent)]);
        }
        todo
    }

    /// Whether the take that runs gets no answer: no beat, no end after a stop, or an image that isn't coming.
    fn is_silent(&self, at: Duration) -> bool {
        let is_late = self.wait.is_some_and(|(what, since)| matches!(what, Wait::Data | Wait::Ended) && at >= since + self.times.of(what));
        self.take.is_some() && (is_late || self.talk.hangs(at.saturating_sub(self.beat), &self.times))
    }

    /// The states forget that it was silent as soon as it says where it is. "Enabling" changes nothing else, but that the sensor is away is said anew.
    fn answers_again(&mut self, at: Duration) -> Option<Do> {
        if self.is_silent(at) {
            return None;
        }
        self.silent.take()?;
        let state = if self.is_away { State::SensorAway } else { State::Enabling };
        self.take.map(|take| Do::Tell(Sensor::State(take, state)))
    }

    fn awake(&mut self, at: Duration) {
        let gap = at.saturating_sub(self.seen);
        self.seen = at;
        if gap > SLEPT {
            self.beat += gap;
            if let Some((_, since)) = &mut self.wait {
                *since += gap;
            }
        }
    }

    /// What is waited for now, and whether that began just now. `is_data`: some of it came.
    fn look(&mut self, is_data: bool, at: Duration) {
        let waits_for = self.talk.waits_for();
        if is_data || waits_for != self.wait.map(|(what, _)| what) {
            self.wait = waits_for.map(|what| (what, at));
        }
    }

    /// Says it, if the part can still hear it and it fits. Messages cross, so that isn't always so, and then it has no effect any more.
    fn write(&mut self, take: u32, said: ToPart) -> Vec<Do> {
        if self.is_cut || self.is_killed {
            return vec![];
        }
        match self.talk.to_part(take, &said) {
            Ok(()) => vec![Do::Write(take, said)],
            // That is the helper's own fault, and the talk can't go on after it.
            Err(_) => vec![Do::Log("something was to be said to the sensor part out of its turn")],
        }
    }

    fn answer(&mut self, key: ImageKey, is_last_word: bool, said: impl FnOnce(u32) -> ToPart) -> Vec<Do> {
        let Some((_, number)) = self.waits.filter(|(waiting, _)| *waiting == key) else { return vec![] };
        if is_last_word {
            self.waits = None;
        }
        self.write(self.last, said(number))
    }

    /// Once, and only if the states still wait for it.
    fn not_opened(&mut self, why: Failure, code: Option<i32>) -> Option<Do> {
        let was_opening = self.stage == Stage::Opening;
        if was_opening {
            self.stage = Stage::Ending;
        }
        was_opening.then_some(Do::Tell(Sensor::NotOpened(why, code)))
    }

    /// What came of an image, and then the end of the take.
    fn leave(&mut self, key: ImageKey) -> Vec<Do> {
        let (Some(gone), Some(take)) = (self.talk.gone(), self.take.take()) else { return vec![] };
        let rest = gone.rest.map(|whole| image(take, whole, key));
        rest.into_iter().chain([Do::Tell(Sensor::Ended(take, gone.ended))]).collect()
    }

    /// The pipe is given up. A program that had enabled nothing is ended at once; the other gets the time to disable its source.
    fn cut(&mut self, why: &'static str, key: ImageKey, at: Duration) -> Vec<Do> {
        let was_enabled = self.take.is_some();
        let mut todo = vec![Do::Log(why), Do::HangUp];
        todo.extend(self.leave(key));
        // A program that has died already says so next. One that is still there didn't open the source and won't.
        todo.extend(self.not_opened(Failure::Crashed, None));
        self.is_cut = true;
        if was_enabled {
            self.until = Some(at + self.times.ended);
        } else {
            todo.extend(self.kill());
        }
        todo
    }

    fn kill(&mut self) -> Vec<Do> {
        if std::mem::replace(&mut self.is_killed, true) { vec![] } else { vec![Do::Kill] }
    }
}

fn image(take: u64, whole: Whole, key: ImageKey) -> Do {
    let Whole { image, mut bytes, .. } = whole;
    let display = image.display.map(|d| ([d.width, d.height], bytes.split_off((image.length as usize).min(bytes.len()))));
    let mut all = vec![(Role::Picture, bytes)];
    let size = display.map(|(size, bytes)| {
        all.push((Role::Display, bytes));
        size
    });
    all.extend(image.description.filter(|text| !text.is_empty()).map(|text| (Role::Description, text.into_bytes())));
    let samples = Samples {
        width: image.width,
        height: image.height,
        rows: image.rows,
        gaps: image.gaps,
        bits_per_sample: image.bits_per_sample,
        bits_per_point: image.bits_per_point,
        black: image.black,
        byte_order: image.byte_order,
        per_meter: image.per_meter,
        display: size,
    };
    let file = |(role, bytes): &(Role, Vec<u8>)| File { role: *role, bytes: bytes.len() as u64, sha256: Sha256::digest(bytes).into() };
    let files = all.iter().map(file).collect();
    Do::Image(take, Arrived { image: key, kind: image.kind, samples, files }, all.into_iter().map(|(_, bytes)| bytes).collect())
}

#[cfg(test)]
mod tests;
