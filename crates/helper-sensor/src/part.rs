// SPDX-License-Identifier: AGPL-3.0-or-later
//! What the helper orders, and what becomes of it: opening, a take from its enable to its end, and the order in which everything is stopped.
//!
//! Four rules stand above the others. Each exposure and each image is said before anything of it can be lost, as nobody can know what isn't said. An
//! image that the source offers is taken, whatever was asked for meanwhile. "Got it" is said only when the helper has the image on its disk, or a
//! person gave it up. And nothing is ended in a hurry: what the source may hold, it keeps.
use crate::{
    desk::{Desk, Heard, Pipe},
    source::{Failed, Happened, Received, Source},
    twain::{Identity, condition, device_event},
};
use helper_protocol::pipe::{
    CannotOpen, Data, Device, Display, Ended, FromPart, Hello, Image, ImageKind, MAX_DATA, MAX_IMAGES, MAX_NAME, MAX_SOURCES, MAX_TEXT, Opened,
    Reason, Said, State, StopWhy, Take, Talk, ToPart, WhyEnded, clean,
};
use sha2::{Digest, Sha256};
use std::{collections::VecDeque, time::Duration};

/// How long a source that refuses to be disabled, because it is still finishing, gets for its sign. Twice, and from each image anew.
pub const FINISHING: Duration = Duration::from_secs(30);

/// The sensor part.
#[derive(Debug)]
pub struct Part<D: Desk, P: Pipe> {
    source: Source<D>,
    pipe: P,
    talk: Talk,
    hello: Hello,
    /// The helper is gone. Nobody can store an image any more.
    is_gone: bool,
    orders: VecDeque<(u32, ToPart)>,
    take: Running,
    /// The last stop, and the take it is for. It may come before its take has begun here.
    stop: Option<(u32, StopWhy)>,
    /// "Hand over the last images again" was set and not surely taken back.
    is_again_set: bool,
}

/// What came of an offer.
#[derive(Debug, PartialEq, Eq)]
enum Taken {
    /// Images, or at least the try.
    Some,
    /// There was nothing, though the source had said so.
    Nothing,
    /// The helper is gone. The source still waits with its image, and nothing more is to be done.
    Gone,
}

/// The take that runs, or the last one.
#[derive(Debug, Default)]
struct Running {
    number: u32,
    again: bool,
    /// Nothing more is waited for.
    why: Option<WhyEnded>,
    said: Said,
    /// The first image that didn't come, or not whole.
    failed: Option<Failed>,
    images: u32,
    tried: u32,
    may_hold: bool,
    /// Exposures that the source reported and whose images haven't come: TWAIN has one report for each image. So a second one isn't forgotten when
    /// the image of the first arrives.
    exposures: u32,
    /// The source wants to close: then nothing more comes.
    is_closing: bool,
    /// The take was over, and the image of that exposure is waited for until then.
    waits_until: Option<Duration>,
    bits: Option<u8>,
    lower: String,
    /// The image that the helper hasn't answered yet.
    waits: Option<u32>,
}

impl<D: Desk, P: Pipe> Part<D, P> {
    /// With a computer, a pipe and its first words.
    pub fn new(desk: D, pipe: P, hello: Hello) -> Self {
        Self {
            source: Source::new(desk),
            pipe,
            talk: Talk::of_part(),
            hello,
            is_gone: false,
            orders: VecDeque::new(),
            take: Running::default(),
            stop: None,
            is_again_set: false,
        }
    }

    /// Runs until the helper says "close", is gone, or Windows wants the program to end.
    pub fn run(&mut self) {
        self.say(0, FromPart::Hello(self.hello.clone()));
        loop {
            self.hear();
            self.say_log();
            if self.is_gone {
                break;
            }
            match self.orders.pop_front() {
                Some((_, ToPart::List)) => self.list(),
                Some((_, ToPart::Open(device))) => self.open(device),
                Some((number, ToPart::Take(take))) => self.take(number, take),
                Some((_, ToPart::Close)) => break,
                Some(_) => {}
                None if self.source.run(None) == Happened::Quit => break,
                None => {}
            }
        }
        self.source.close();
        self.say_log();
    }

    // ---------------------------------------------------------------- the pipe

    fn say(&mut self, take: u32, said: FromPart) {
        if self.is_gone {
            return;
        }
        if let Err(what) = self.talk.from_part(take, said.clone()) {
            // A fault of this program. The helper would end the talk for it too; nothing that the source holds is touched any more.
            self.pipe.say(0, FromPart::Log(format!("not said: {what}")));
            self.is_gone = true;
            return;
        }
        self.pipe.say(take, said);
    }

    fn say_log(&mut self) {
        for line in self.source.log() {
            self.say(0, FromPart::Log(clean(&line, MAX_TEXT)));
        }
    }

    fn state(&mut self, state: State) {
        self.say_log();
        self.say(self.take.number, FromPart::State(state));
    }

    /// Reads what the helper has said. What is about the take that runs holds at once, everything else waits its turn.
    fn hear(&mut self) {
        while !self.is_gone {
            let (number, order) = match self.pipe.next() {
                Heard::Nothing => return,
                Heard::Gone => {
                    self.is_gone = true;
                    return;
                }
                Heard::Order(number, order) => (number, order),
            };
            if let Err(what) = self.talk.to_part(number, &order) {
                self.pipe.say(0, FromPart::Log(format!("the helper's word can't be: {what}")));
                self.is_gone = true;
                return;
            }
            let is_now = number == self.take.number;
            match order {
                ToPart::Stop(why) => self.stop = Some((number, why)),
                ToPart::Stored(image) if is_now && self.take.waits == Some(image) => self.take.waits = None,
                ToPart::NotStored(not) if is_now && self.take.waits == Some(not.image) && not.given_up => self.take.waits = None,
                // For a take that has ended, or "not yet": nothing changes.
                ToPart::Stored(_) | ToPart::NotStored(_) => {}
                other => self.orders.push_back((number, other)),
            }
        }
    }

    // ---------------------------------------------------------------- listing and opening

    fn manager(&mut self) -> Result<(), Reason> {
        if self.hello.manager.is_none() {
            return Err(Reason { why: CannotOpen::NoManager, said: Said::default() });
        }
        self.source.open_manager().map_err(|said| Reason { why: CannotOpen::ManagerFailed, said })
    }

    fn list(&mut self) {
        let sources = self.manager().map(|()| {
            let all = self.source.list(MAX_SOURCES);
            // So that no driver stays loaded that nobody uses.
            self.source.close();
            all.iter().map(described).filter(|s| !s.name.is_empty()).collect()
        });
        self.say_log();
        self.say(0, FromPart::Sources(sources));
    }

    fn open(&mut self, device: Device) {
        let opened = self.opened(device);
        if opened.is_err() {
            self.source.close();
        }
        self.say_log();
        self.say(0, FromPart::Opened(opened));
    }

    fn opened(&mut self, device: Device) -> Result<Opened, Reason> {
        let no = |why| Reason { why, said: Said::default() };
        if !device.own.is_empty() && device.own_capability.is_none() {
            // Nobody knows how the source takes them, and without them nobody knows what image comes.
            return Err(no(CannotOpen::SettingsRefused));
        }
        self.manager()?;
        // The whole name, and no other that only begins like it.
        let name = device.source.clone();
        let found = self.source.list(MAX_SOURCES).into_iter().find(|s| described(s).name == device.source);
        let identity = found.ok_or(no(CannotOpen::NoSource))?;
        // A source may open twice, and fail only at the exposure.
        if !self.source.desk.lock(&device.source) {
            return Err(no(CannotOpen::InUse));
        }
        // Loading every driver takes its time, and the helper may have changed its mind meanwhile. Once it is being opened, a source can't be stopped.
        self.hear();
        if self.is_gone || self.orders.iter().any(|(_, order)| *order == ToPart::Close) {
            return Err(Reason { why: CannotOpen::SourceFailed, said: Said { code: None, text: "closed before it was opened".to_owned() } });
        }
        let (safe, again, reports) = (device.safe_capability, device.again_capability, device.reports);
        let software = device.own_capability.filter(|_| !device.own.is_empty()).map(|number| (number, device.own.clone(), device.own_text()));
        self.source.open(identity, device).map_err(|said| {
            let why = if said.code == Some(condition::MAX_CONNECTIONS) { CannotOpen::InUse } else { CannotOpen::SourceFailed };
            Reason { why, said }
        })?;
        if let Some((number, settings, text)) = software {
            self.source.set_software(number, &settings, &text).map_err(|code| {
                let said = Said { code: Some(code), text: String::new() };
                Reason { why: CannotOpen::SettingsRefused, said }
            })?;
        }
        // Found by its whole name, so that is its name, whatever it calls itself now.
        let source = helper_protocol::pipe::Source { name, ..described(self.source.identity()) };
        Ok(Opened {
            source,
            version_text: clean(&self.source.identity().version_text, MAX_TEXT),
            depths: self.source.depths(),
            knows_safe: safe.is_some_and(|number| self.source.knows(number)),
            knows_again: again.is_some_and(|number| self.source.knows(number)),
            reports: reports && self.source.ask_reports(),
            without_window: self.source.without_window(),
        })
    }

    // ---------------------------------------------------------------- a take

    fn take(&mut self, number: u32, take: Take) {
        self.take = Running { number, again: take.again, ..Running::default() };
        self.state(State::Enabling);
        match self.prepare(take) {
            Ok(()) => self.enabled(),
            Err((why, said)) => (self.take.why, self.take.said) = (Some(why), said),
        }
        if self.is_again_set && self.source.state() == 4 {
            // Right away: with it set, the next enable would bring no X-ray.
            self.take_again_back();
        }
        self.say_log();
        let t = std::mem::take(&mut self.take);
        self.take.number = number;
        let (why, said) = match (t.why, t.failed) {
            (Some(WhyEnded::SourceGone), _) => (WhyEnded::SourceGone, t.said),
            (_, Some(failed)) => (if failed.is_layout { WhyEnded::LayoutUnusable } else { WhyEnded::TransferFailed }, failed.said),
            (why, None) => (why.unwrap_or(WhyEnded::Error), t.said),
        };
        // An exposure without its image: the source has it, or nobody.
        let ended = Ended { why, said, images: t.images, may_hold: t.may_hold || t.exposures > 0, bits: t.bits, lower: clean(&t.lower, MAX_TEXT) };
        // If the helper is gone, nobody hears it, and it makes the end itself.
        self.say(number, FromPart::Ended(ended));
        self.source.quit_again();
    }

    fn take_again_back(&mut self) -> bool {
        self.is_again_set = self.source.set_again(false) == Some(false);
        !self.is_again_set
    }

    /// Everything before the enable, and the enable itself. An error: nothing was enabled.
    fn prepare(&mut self, take: Take) -> Result<(), (WhyEnded, Said)> {
        let ours = |why, text: &str| (why, Said { code: None, text: clean(text, MAX_TEXT) });
        self.source.disable_anew();
        if self.is_again_set && !self.take_again_back() {
            return Err(ours(
                WhyEnded::EnableRefused,
                "the source would hand over its last images again and take no X-ray; close it and open it anew",
            ));
        }
        if self.source.is_not_connected() {
            return Err((WhyEnded::NotConnected, Said::default()));
        }
        let agreed = self.source.agree(take.bits).map_err(|why| ours(WhyEnded::EnableRefused, &why))?;
        self.source.agree_own();
        if take.again {
            // Last, right before the enable.
            self.is_again_set = self.source.set_again(true) == Some(true);
            if !self.is_again_set {
                return Err(ours(WhyEnded::NothingToGiveAgain, ""));
            }
        }
        self.hear();
        if self.is_gone || self.is_stopped() {
            return Err(ours(WhyEnded::Stopped, ""));
        }
        self.source.enable().map_err(|said| (WhyEnded::EnableRefused, said))?;
        (self.take.bits, self.take.lower) = (Some(agreed.bits), agreed.lower);
        Ok(())
    }

    /// From the enable until the source is disabled. If the helper is gone while the source offers an image, it stays as it is.
    fn enabled(&mut self) {
        self.state(State::Ready { safe: self.source.is_safe() });
        loop {
            match self.source.state() {
                6 => match self.take_all() {
                    Taken::Gone => return,
                    // It may say so for ever.
                    Taken::Nothing if self.take.why.is_some() => {
                        if !self.comes_after_all() {
                            return self.disable();
                        }
                        self.source.is_offered();
                    }
                    _ => {}
                },
                5 if self.take.why.is_some() => {
                    // Once more, as a disable would throw away an image that is ready.
                    self.source.ask();
                    self.source.take_reported().into_iter().for_each(|code| self.device(code));
                    if !self.source.take_ready() && !self.comes_after_all() {
                        return self.disable();
                    }
                    if self.take.tried >= MAX_IMAGES {
                        self.take.may_hold = true;
                        return self.disable();
                    }
                    self.source.is_offered();
                }
                5 => self.wait_for_image(),
                _ => return,
            }
        }
    }

    /// An exposure was reported, its image isn't here, and the source hasn't said that it wants to close.
    fn is_coming(&self) -> bool {
        self.take.exposures > 0 && !self.take.is_closing && matches!(self.take.why, Some(WhyEnded::Stopped | WhyEnded::Delivered))
    }

    /// The take is over, but the source has reported an exposure whose image hasn't come. A disable could throw it away while the sensor is still being
    /// read, so it gets its time. Not if the source itself wants to close: then it says that nothing more comes. True if the image is offered.
    fn comes_after_all(&mut self) -> bool {
        if !self.is_coming() {
            return false;
        }
        let until = *self.take.waits_until.get_or_insert(self.source.desk.now() + FINISHING);
        loop {
            match self.source.run(Some(until)) {
                Happened::Ready => return true,
                Happened::Device(code) => self.device(code),
                Happened::Order => self.hear(),
                Happened::Quit => {}
                Happened::WantsToClose => {
                    self.wants_to_close();
                    return false;
                }
                Happened::SourceGone | Happened::Time => return false,
            }
        }
    }

    fn wait_for_image(&mut self) {
        match self.source.run(None) {
            Happened::Ready => self.source.is_offered(),
            Happened::WantsToClose => self.wants_to_close(),
            Happened::Device(code) => self.device(code),
            Happened::Order => self.hear_stop(),
            Happened::Quit => {
                self.take.why = Some(WhyEnded::Stopped);
                self.state(State::Stopping);
            }
            Happened::SourceGone => (self.take.why, self.take.may_hold) = (Some(WhyEnded::SourceGone), true),
            Happened::Time => {}
        }
    }

    fn is_stopped(&self) -> bool {
        self.stop.is_some_and(|(number, _)| number == self.take.number)
    }

    /// Whether the helper wants the take to end.
    fn hear_stop(&mut self) {
        self.hear();
        if self.take.why.is_none() && (self.is_stopped() || self.is_gone) {
            self.take.why = Some(WhyEnded::Stopped);
            self.state(State::Stopping);
        }
    }

    /// Its reason was read before anything disables it. "No error" is a person who closed the window.
    fn wants_to_close(&mut self) {
        let Some(said) = self.source.reason() else { return };
        self.take.is_closing = true;
        if self.take.why.is_none() {
            let is_person = said.code == Some(condition::SUCCESS);
            self.take.why = Some(if is_person { WhyEnded::ClosedByPerson } else { WhyEnded::ClosedWithReason });
            self.take.said = said;
        }
    }

    fn device(&mut self, code: u32) {
        match code {
            device_event::READY => self.state(State::SensorReady),
            device_event::CAPTURED => {
                self.take.exposures += 1;
                self.state(State::Exposed);
            }
            // The take goes on. Some sources never say that it is back.
            device_event::OFFLINE | device_event::REMOVED => self.state(State::SensorAway),
            other => self.say(0, FromPart::Log(format!("the source reports device event {other}"))),
        }
    }

    // ---------------------------------------------------------------- images

    /// Takes every image that is offered.
    fn take_all(&mut self) -> Taken {
        let mut is_any = false;
        while self.source.state() == 6 {
            self.hear_stop();
            if self.is_gone {
                return Taken::Gone;
            }
            if self.take.tried >= MAX_IMAGES {
                self.say(0, FromPart::Log(format!("the source still offers images after {MAX_IMAGES}")));
                self.source.reset();
                self.take.may_hold = true;
                break;
            }
            let Some(offer) = self.source.look() else {
                self.source.is_not_offered();
                break;
            };
            // Each one, before it is touched: if all ends here, the helper knows that there was one more.
            self.state(State::Receiving);
            let received = self.source.transfer(offer);
            is_any = true;
            self.take.tried += 1;
            if let Some(failed) = received.as_ref().map_or_else(|f| Some(f.clone()), |r| r.broke.clone()) {
                self.take.may_hold = true;
                self.take.failed.get_or_insert(failed);
            }
            if let Ok(received) = received {
                self.take.exposures = self.take.exposures.saturating_sub(1);
                if !self.deliver(*received) {
                    return Taken::Gone;
                }
                self.take.waits_until = self.take.waits_until.map(|_| self.source.desk.now() + FINISHING);
            }
            if !self.source.end_transfer() {
                self.take.may_hold = true;
            }
            self.source.take_ready();
        }
        if !is_any {
            return Taken::Nothing;
        }
        self.take.why.get_or_insert(WhyEnded::Delivered);
        Taken::Some
    }

    /// Gives the image to the helper and waits until it is on the disk. Meanwhile the messages run, and the source waits. False if the helper is gone.
    fn deliver(&mut self, received: Received) -> bool {
        let Received { picture, description, display, .. } = received;
        self.take.images += 1;
        let (number, image) = (self.take.number, self.take.images);
        let kind = match () {
            () if self.take.again => ImageKind::Again,
            () if image > 1 => ImageKind::Extra,
            () if self.is_stopped() => ImageKind::Late,
            () => ImageKind::Asked,
        };
        let mut hash = Sha256::new();
        hash.update(&picture.placed.bytes);
        let mut follows = vec![picture.placed.bytes];
        let length = follows[0].len() as u64;
        let display = display.map(|d| {
            hash.update(&d.bytes);
            let display = Display { width: d.width, height: d.height, length: d.bytes.len() as u64 };
            follows.push(d.bytes);
            display
        });
        self.take.waits = Some(image);
        let head = Image {
            image,
            kind,
            width: picture.width,
            height: picture.height,
            rows: picture.placed.rows,
            gaps: picture.placed.gaps,
            bits_per_sample: picture.bits_per_sample,
            bits_per_point: picture.bits_per_point,
            black: picture.black,
            byte_order: picture.byte_order,
            per_meter: picture.per_meter,
            description,
            length,
            display,
            sha256: hash.finalize().into(),
        };
        self.say_log();
        self.say(number, FromPart::Image(head));
        let mut offset = 0;
        for bytes in follows {
            for piece in bytes.chunks(MAX_DATA) {
                self.say(number, FromPart::Data(Data { image, offset, bytes: piece.to_vec() }));
                offset += piece.len() as u64;
            }
        }
        self.hear();
        while self.take.waits.is_some() && !self.is_gone {
            match self.source.run(None) {
                Happened::Order => self.hear(),
                Happened::WantsToClose => self.wants_to_close(),
                Happened::Device(code) => self.device(code),
                Happened::Quit => {
                    self.take.why.get_or_insert(WhyEnded::Stopped);
                }
                Happened::Ready | Happened::SourceGone | Happened::Time => {}
            }
        }
        self.take.waits.is_none()
    }

    // ---------------------------------------------------------------- disabling

    /// In state 5. Most sources just do it. One that is still finishing refuses, and gives a sign when it is done.
    fn disable(&mut self) {
        if self.take.why == Some(WhyEnded::Delivered) {
            self.state(State::Stopping);
        }
        if self.source.disable() {
            return;
        }
        if self.take.why == Some(WhyEnded::SourceGone) || !self.source.is_finishing() {
            // It is confused. If it has given its image, that is no reason for an alarm each time; else nobody knows what it has.
            self.take.may_hold |= self.take.images == 0;
            return self.source.count_as_disabled();
        }
        self.state(State::Finishing);
        if self.disabled_after_sign() {
            return;
        }
        // It gave none. From here on it may hold an image that nobody has seen.
        self.take.may_hold = true;
        if self.source.state() != 5 || self.source.disable() {
            return;
        }
        // Once more, if the time wasn't spent on waiting for an image already.
        if self.source.is_finishing() && self.take.waits_until.is_none() {
            if self.disabled_after_sign() {
                return;
            }
            if self.source.state() != 5 || self.source.disable() {
                return;
            }
        }
        self.source.count_as_disabled();
    }

    /// Waits for the sign of a source that refused to be disabled, and disables it then. Asking in a loop doesn't help: it refuses until it has sent
    /// it. True if it is disabled, or if there is nothing more to be done as the helper is gone. False if the time is over.
    fn disabled_after_sign(&mut self) -> bool {
        let mut until = self.source.desk.now() + FINISHING;
        loop {
            match self.source.run(Some(until)) {
                Happened::Ready if self.take.tried < MAX_IMAGES => {
                    self.source.is_offered();
                    let images = self.take.images;
                    match self.take_all() {
                        Taken::Gone => return true,
                        Taken::Nothing => continue,
                        // Only an image gives it more time: the helper's own patience, 90 seconds, begins anew with each image and with nothing else.
                        Taken::Some if self.take.images > images => until = self.source.desk.now() + FINISHING,
                        Taken::Some => {}
                    }
                }
                Happened::WantsToClose => self.wants_to_close(),
                Happened::Device(code) => {
                    self.device(code);
                    continue;
                }
                Happened::Order => {
                    self.hear();
                    continue;
                }
                Happened::Ready | Happened::Quit => continue,
                Happened::Time | Happened::SourceGone => return false,
            }
            // Something may have happened while the last image was stored. It comes first, and the image of an exposure that was reported is waited for.
            self.source.ask();
            self.source.take_reported().into_iter().for_each(|code| self.device(code));
            if self.source.has_news() || self.is_coming() {
                continue;
            }
            if self.source.disable() {
                return true;
            }
        }
    }
}

fn described(identity: &Identity) -> helper_protocol::pipe::Source {
    let text = |text: &str| clean(text, MAX_NAME);
    helper_protocol::pipe::Source {
        name: text(&identity.name),
        maker: text(&identity.maker),
        version: format!("{}.{}", identity.version.0, identity.version.1),
    }
}

#[cfg(test)]
mod tests;
