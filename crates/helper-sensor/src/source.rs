// SPDX-License-Identifier: AGPL-3.0-or-later
//! One source and its states, as TWAIN numbers them: 3 the manager is open, 4 the source is open, 5 it is enabled, 6 an image is ready, 7 an image
//! is being handed over or has been, and the source waits to hear "got it".
//!
//! Nothing here knows the helper. What to do with an image, and when to stop, is decided in [`crate::part`]. The order of the calls and the
//! tolerance for what sources do wrong are carried over from the Windows app (see NOTICE).
use crate::{
    capability::{Container, Values, item_type},
    desk::{Desk, Woke},
    picture::{DisplayPicture, Picture, Rows, display, from_native, per_meter, size_problem},
    twain::{BufferSizes, Call, Identity, ImageInfo, Item, ItemValue, Native, Rc, Strip, cap, condition, device_event, item, msg},
};
use helper_protocol::pipe::{Black, ByteOrder, Device, MAX_DESCRIPTION, MAX_TEXT, Said, clean, description};
use std::{collections::VecDeque, time::Duration};

/// So many answers in a row of "not open", and the source is gone.
const MOST_REFUSED_EVENTS: u32 = 50;
/// The buffer for an image's pieces, in bytes, if the source has no wish, and the most it gets.
const BUFFER: (u32, u32) = (64 << 10, 4 << 20);

/// What happened while the messages ran.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Happened {
    /// The source offers an image.
    Ready,
    /// The source wants to close. Its reason has been read: [`Source::reason`].
    WantsToClose,
    /// The source reported something about its device: [`device_event`].
    Device(u32),
    /// The helper said something.
    Order,
    /// Windows wants the program to end. [`Source::quit_again`] says it once more when all is done.
    Quit,
    /// The time is over.
    Time,
    /// The source says over and over that it isn't open.
    SourceGone,
}

/// What the source took before an enable.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Agreed {
    /// The depth that holds: 16, 14 or 8.
    pub bits: u8,
    /// Why it is lower than the one wanted; empty if it isn't.
    pub lower: String,
}

/// An image from the source, which still waits to hear "got it".
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Received {
    /// The picture.
    pub picture: Picture,
    /// The source's words about it.
    pub description: Option<String>,
    /// Its own picture for display.
    pub display: Option<DisplayPicture>,
    /// The source failed before it had sent everything. The picture holds what came.
    pub broke: Option<Failed>,
}

/// An image that was offered and didn't come, or not all of it.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Failed {
    /// The source's own code and words, or ours.
    pub said: Said,
    /// It came in a layout that can't be read with certainty.
    pub is_layout: bool,
}

impl Failed {
    fn ours(text: impl AsRef<str>) -> Failed {
        Failed { said: Said { code: None, text: clean(text.as_ref(), MAX_TEXT) }, is_layout: false }
    }
}

/// An image that the source offers, before anything of it was taken.
#[derive(Debug)]
pub struct Offer(Result<ImageInfo, Failed>);

/// The manager and, once it is open, the source.
#[derive(Debug)]
pub struct Source<D: Desk> {
    /// The computer.
    pub desk: D,
    device: Option<Device>,
    identity: Identity,
    is_manager_open: bool,
    state: u8,
    /// The condition code of the last call that failed. Each is asked for at once, as the next question would clear it.
    last: u16,
    last_data: u16,
    /// Why the source wanted to close.
    reason: Option<Said>,
    is_safe: bool,
    window: bool,
    /// It refused to the last to be disabled, and only counts as it.
    has_refused: bool,
    /// More than 8 bits were set and not yet taken back.
    is_deep: bool,
    bits: u8,
    is_memory: bool,
    /// 0 is white, unless an image says otherwise itself.
    is_vanilla: bool,
    items: Vec<u16>,
    display_item: Option<u16>,
    refused_events: u32,
    reported: VecDeque<u32>,
    notice: Option<Happened>,
    quit: Option<i32>,
    log: Vec<String>,
}

impl<D: Desk> Source<D> {
    /// Nothing is open yet.
    pub fn new(desk: D) -> Self {
        Self {
            desk,
            device: None,
            identity: Identity::default(),
            is_manager_open: false,
            state: 2,
            last: condition::SUCCESS,
            last_data: 0,
            reason: None,
            is_safe: false,
            window: true,
            has_refused: false,
            is_deep: false,
            bits: 8,
            is_memory: false,
            is_vanilla: false,
            items: Vec::new(),
            display_item: None,
            refused_events: 0,
            reported: VecDeque::new(),
            notice: None,
            quit: None,
            log: Vec::new(),
        }
    }

    /// The state, 2 to 7.
    pub fn state(&self) -> u8 {
        self.state
    }

    /// Whether the source took "disabling is safe" for this enable.
    pub fn is_safe(&self) -> bool {
        self.is_safe
    }

    /// Why the source wanted to close. Read once.
    pub fn reason(&mut self) -> Option<Said> {
        self.reason.take()
    }

    /// Lines for the log that have come together. They hold numbers and codes, never a source's words.
    pub fn log(&mut self) -> Vec<String> {
        std::mem::take(&mut self.log)
    }

    fn note(&mut self, line: impl Into<String>) {
        self.log.push(line.into());
    }

    /// Every call to the source. After a failure its code is read before anything else can clear it.
    fn call(&mut self, call: Call<'_>) -> Rc {
        let name = call.name();
        let rc = self.desk.call(call);
        if rc == Rc::FAILURE {
            self.ask_why();
            // Most of them are everyday answers ("no such capability"); the others are worth a line.
            if !matches!(name, "capability" | "pending") {
                let line = format!("{name}: refused, condition code {}", self.last);
                self.note(line);
            }
        }
        rc
    }

    fn ask_why(&mut self) {
        let (mut code, mut data) = (condition::BUMMER, 0);
        let rc = self.desk.call(Call::Status { of_source: self.state >= 4, code: &mut code, data: &mut data });
        (self.last, self.last_data) = if rc == Rc::SUCCESS { (code, data) } else { (condition::BUMMER, 0) };
    }

    /// The code of the last failed call with the source's words to it.
    fn said(&mut self) -> Said {
        let (code, data) = (self.last, self.last_data);
        let mut text = Vec::new();
        let rc = self.desk.call(Call::StatusText { code, data, text: &mut text });
        let text = if rc == Rc::SUCCESS { String::from_utf8_lossy(&text).into_owned() } else { String::new() };
        Said { code: Some(code), text: clean(text.trim(), MAX_TEXT) }
    }

    // ---------------------------------------------------------------- the manager and its list

    /// Opens the manager if it isn't.
    pub fn open_manager(&mut self) -> Result<(), Said> {
        if !self.is_manager_open {
            if self.call(Call::OpenManager) != Rc::SUCCESS {
                return Err(Said { code: Some(self.last), text: String::new() });
            }
            self.is_manager_open = true;
            self.state = 3;
        }
        Ok(())
    }

    /// The sources that the manager knows, at most `most`.
    pub fn list(&mut self, most: usize) -> Vec<Identity> {
        let mut all = Vec::new();
        let mut identity = Identity::default();
        let mut rc = self.call(Call::FirstSource(&mut identity));
        while rc == Rc::SUCCESS && all.len() < most {
            all.push(std::mem::take(&mut identity));
            rc = self.call(Call::NextSource(&mut identity));
        }
        all
    }

    /// Opens this source of the list.
    pub fn open(&mut self, identity: Identity, device: Device) -> Result<(), Said> {
        self.identity = identity;
        let mut identity = self.identity.clone();
        if self.call(Call::OpenSource(&mut identity)) != Rc::SUCCESS {
            return Err(Said { code: Some(self.last), text: String::new() });
        }
        self.identity = identity;
        self.device = Some(device);
        self.state = 4;
        Ok(())
    }

    /// Who the open source is.
    pub fn identity(&self) -> &Identity {
        &self.identity
    }

    /// Closes what is open, from the source to the manager. An image that the source still waits for an answer to stays its own: nothing is closed then.
    pub fn close(&mut self) {
        if self.state > 4 {
            self.note(format!("not closed: the source is in state {}", self.state));
            return;
        }
        if self.state == 4 {
            self.call(Call::CloseSource);
            self.state = 3;
        }
        if self.is_manager_open {
            self.call(Call::CloseManager);
            self.is_manager_open = false;
            self.state = 2;
        }
    }

    // ---------------------------------------------------------------- capabilities

    fn get(&mut self, message: u16, number: u16) -> Option<Values> {
        let mut container = Container::default();
        (self.call(Call::Capability { message, number, container: &mut container }) == Rc::SUCCESS).then(|| container.read())?
    }

    /// What holds now. Some sources answer only one of the two questions.
    fn current(&mut self, number: u16) -> Option<i32> {
        self.get(msg::GET_CURRENT, number).and_then(|v| v.current()).or_else(|| self.get(msg::GET, number).and_then(|v| v.current()))
    }

    fn set(&mut self, number: u16, mut container: Container) -> Rc {
        self.call(Call::Capability { message: msg::SET, number, container: &mut container })
    }

    /// Sets a value and makes sure of it: "done, but otherwise" isn't done.
    fn set_sure(&mut self, number: u16, item_type: u16, value: i32) -> bool {
        match self.set(number, Container::one(item_type, value)) {
            Rc::SUCCESS => true,
            Rc::CHECK_STATUS => self.current(number) == Some(value),
            _ => false,
        }
    }

    /// Whether a capability of the source's own can be set. One that doesn't answer this question at all (it is newer than some sources) is asked
    /// for its value.
    pub fn knows(&mut self, number: u16) -> bool {
        match self.get(msg::QUERY_SUPPORT, number).and_then(|v| v.current()) {
            Some(support) => support & cap::CAN_SET != 0,
            None => self.last != condition::CAP_UNSUPPORTED && self.current(number).is_some(),
        }
    }

    /// Sets a yes/no capability of the source's own. A source that doesn't know the question whether it can is simply told.
    fn set_own(&mut self, number: u16, value: bool) -> bool {
        let support = self.get(msg::QUERY_SUPPORT, number).and_then(|v| v.current());
        let can = match support {
            Some(support) => support & cap::CAN_SET != 0,
            None => self.last != condition::CAP_UNSUPPORTED,
        };
        let is_set = can && self.set(number, Container::one(item_type::BOOL, value.into())) == Rc::SUCCESS;
        if !is_set {
            self.note(format!("capability {number:#06x} isn't taken, condition code {}", self.last));
        }
        is_set
    }

    /// Gives the settings of the sensor's own software to the source: once, right after it was opened, as it keeps them until it is closed. An error is
    /// the code: it has no such capability, or didn't take them. "Done, but otherwise" isn't done. What it then reports in effect is compared, and
    /// what differs goes into the log by its names alone.
    pub fn set_software(&mut self, number: u16, settings: &[(String, String)], text: &str) -> Result<(), u16> {
        let support = self.get(msg::QUERY_SUPPORT, number).and_then(|v| v.current());
        let can = support.map_or(self.last != condition::CAP_UNSUPPORTED, |support| support & cap::CAN_SET != 0);
        if !can {
            return Err(condition::CAP_UNSUPPORTED);
        }
        let Some(container) = Container::text(text) else { return Err(condition::BAD_VALUE) };
        match self.set(number, container) {
            Rc::SUCCESS => {}
            Rc::FAILURE => return Err(self.last),
            _ => return Err(condition::BAD_VALUE),
        }
        let mut container = Container::default();
        let rc = self.call(Call::Capability { message: msg::GET, number, container: &mut container });
        let Some(reported) = container.read_text().filter(|_| rc == Rc::SUCCESS) else {
            self.note("the source took its settings and doesn't say what is in effect");
            return Ok(());
        };
        let reported: Vec<(&str, &str)> = reported.split(';').filter_map(|one| one.split_once('=')).collect();
        let in_effect = |name: &str| reported.iter().find(|(other, _)| other.trim().eq_ignore_ascii_case(name)).map(|(_, value)| value.trim());
        let names = |is_it: fn(Option<&str>, &str) -> bool| {
            let names: Vec<&str> = settings.iter().filter(|(name, value)| is_it(in_effect(name), value)).map(|(name, _)| name.as_str()).collect();
            names.join(", ")
        };
        for (what, names) in [
            ("has another value in effect for", names(|now, set| now.is_some_and(|now| now != set.trim()))),
            ("doesn't say what is in effect for", names(|now, _| now.is_none())),
        ] {
            if !names.is_empty() {
                self.note(format!("the source took its settings, and {what}: {names}"));
            }
        }
        Ok(())
    }

    /// The depths for gray pictures.
    pub fn depths(&mut self) -> Vec<u8> {
        let Some(values) = self.get(msg::GET, cap::BIT_DEPTH) else { return Vec::new() };
        (1..=16).filter(|bits| values.contains(*bits)).map(|bits| bits as u8).collect()
    }

    /// It can truly do without its window, and shows its faults all the same. If it says neither, it is shown: that may be the only place where a
    /// fault can be read.
    pub fn without_window(&mut self) -> bool {
        self.current(cap::UI_CONTROLLABLE) == Some(1) && self.current(cap::INDICATORS) == Some(1)
    }

    /// Asks to hear of the sensor's state.
    pub fn ask_reports(&mut self) -> bool {
        let events = [device_event::OFFLINE, device_event::READY, device_event::REMOVED, device_event::CAPTURED].map(|e| e as u16);
        matches!(self.set(cap::DEVICE_EVENT, Container::array16(&events)), Rc::SUCCESS | Rc::CHECK_STATUS)
    }

    /// The source says that its sensor isn't there. Many always say that it is, so the opposite means nothing.
    pub fn is_not_connected(&mut self) -> bool {
        self.current(cap::DEVICE_ONLINE) == Some(0)
    }

    /// In state 4, before each enable: one image, the depth and the way it comes, and the description. An error: it must not be enabled.
    pub fn agree(&mut self, wanted: u8) -> Result<Agreed, String> {
        self.set(cap::TRANSFER_COUNT, Container::one(item_type::INT16, 1));
        let (bits, lower) = self.agree_depth(wanted)?;
        self.bits = bits;
        self.agree_description();
        self.is_vanilla = self.current(cap::PIXEL_FLAVOR) == Some(cap::VANILLA);
        Ok(Agreed { bits, lower })
    }

    /// The pixel type is never set. More than 8 bits are asked for only over memory transfer: in a bitmap 16 bits mean color.
    fn agree_depth(&mut self, wanted: u8) -> Result<(u8, String), String> {
        let mut lower = String::new();
        if wanted > 8 {
            match self.agree_deep(wanted) {
                Ok((bits, why)) => return Ok((bits, why)),
                Err(why) => lower = why,
            }
        }
        // What was set stays set until the source is closed.
        self.is_deep = self.is_deep && !self.set_sure(cap::BIT_DEPTH, item_type::UINT16, 8);
        let rc = self.set(cap::TRANSFER_MECHANISM, Container::one(item_type::UINT16, cap::NATIVE));
        self.is_memory = rc != Rc::SUCCESS && self.current(cap::TRANSFER_MECHANISM) == Some(cap::MEMORY);
        if self.is_deep {
            let depth = self.current(cap::BIT_DEPTH);
            self.is_deep = depth != Some(8);
            if self.is_deep {
                let depth = depth.map_or("can't be read".to_owned(), |d| format!("is {d}"));
                return Err(format!("the depth couldn't be set back to 8 bits, it {depth}"));
            }
        }
        Ok((8, lower))
    }

    fn agree_deep(&mut self, wanted: u8) -> Result<(u8, String), String> {
        match self.current(cap::PIXEL_TYPE) {
            Some(cap::GRAY) => {}
            other => return Err(format!("the pixel type isn't gray ({})", other.map_or("not said".to_owned(), |t| t.to_string()))),
        }
        if !self.set_sure(cap::TRANSFER_MECHANISM, item_type::UINT16, cap::MEMORY) {
            return Err("the source doesn't hand over images through memory".to_owned());
        }
        self.is_memory = true;
        let Some(listed) = self.get(msg::GET, cap::BIT_DEPTH) else { return Err("the source doesn't say which depths it has".to_owned()) };
        let mut whys = Vec::new();
        for bits in [16, 14].into_iter().filter(|bits| *bits <= wanted) {
            if !listed.contains(bits.into()) {
                whys.push(format!("{bits} bits aren't listed ({})", listed.describe()));
                continue;
            }
            // Whatever it answers, it may have set something.
            self.is_deep = true;
            if self.set(cap::BIT_DEPTH, Container::one(item_type::UINT16, bits.into())) == Rc::SUCCESS {
                return Ok((bits, whys.join("; ")));
            }
            whys.push(format!("{bits} bits weren't taken"));
        }
        Err(whys.join("; "))
    }

    fn agree_description(&mut self) {
        self.items.clear();
        self.display_item = None;
        if !self.knows(cap::EXT_IMAGE_INFO) || !self.set_sure(cap::EXT_IMAGE_INFO, item_type::BOOL, 1) {
            return;
        }
        self.items.push(item::PIXEL_FLAVOR);
        let Some(listed) = self.get(msg::GET, cap::SUPPORTED_EXT_IMAGE_INFO) else { return };
        if listed.contains(item::METADATA.into()) {
            self.items.push(item::METADATA);
        }
        self.display_item = self.device.as_ref().and_then(|d| d.display_item).filter(|i| listed.contains((*i).into()));
    }

    /// The yes/no wishes of the device, in state 4, right before an enable. "Disabling is safe" holds only if the source took it now.
    pub fn agree_own(&mut self) {
        let (background, safe, reports) =
            self.device.as_ref().map_or((None, None, false), |d| (d.background_capability, d.safe_capability, d.reports));
        if let Some(number) = background {
            self.set_own(number, true);
        }
        if reports {
            self.ask_reports();
        }
        self.is_safe = safe.is_some_and(|number| self.set_own(number, true));
    }

    /// Sets "hand over the last images again", or takes it back. `None` if the device has no such capability.
    pub fn set_again(&mut self, value: bool) -> Option<bool> {
        let number = self.device.as_ref()?.again_capability?;
        Some(self.set_own(number, value))
    }

    // ---------------------------------------------------------------- enabling and disabling

    /// Enables the source. An error is what it said; then it is still in state 4.
    pub fn enable(&mut self) -> Result<(), Said> {
        self.window = self.device.as_ref().is_none_or(|d| d.window) || !self.without_window();
        (self.reason, self.notice, self.refused_events) = (None, None, 0);
        self.reported.clear();
        match self.call(Call::Enable { window: self.window }) {
            // It shows its window although it was told not to: a yes.
            Rc::SUCCESS | Rc::CHECK_STATUS => {
                self.state = 5;
                Ok(())
            }
            Rc::FAILURE => Err(self.said()),
            rc => Err(Said { code: None, text: format!("the source answered {} when it was enabled", rc.0) }),
        }
    }

    /// Asks it to be disabled, in state 5. False if it refuses; [`Source::is_finishing`] says what that means.
    pub fn disable(&mut self) -> bool {
        let is_done = self.state == 5 && self.call(Call::Disable { window: self.window }) == Rc::SUCCESS;
        if is_done {
            self.state = 4;
        }
        is_done
    }

    /// It refused to be disabled because it is still finishing, and will give a sign: a code set for the device, or any code while "disabling is safe"
    /// holds.
    pub fn is_finishing(&self) -> bool {
        self.is_safe || self.device.as_ref().is_some_and(|d| d.finishing_codes.contains(&self.last))
    }

    /// It refuses to be disabled, and nothing more is to be expected of it. It counts as disabled.
    pub fn count_as_disabled(&mut self) {
        self.note(format!("the source refused to be disabled, condition code {}; it counts as disabled", self.last));
        self.state = 4;
        self.has_refused = true;
    }

    /// Before the next enable: one that only counts as disabled is asked once more, as it would refuse everything else. If it refuses this too, it gets
    /// its chance all the same: some say no and have done it.
    pub fn disable_anew(&mut self) {
        if std::mem::take(&mut self.has_refused) {
            self.call(Call::Disable { window: self.window });
        }
    }

    // ---------------------------------------------------------------- the messages

    /// Runs the messages until something happens. `until` is a time of [`Desk::now`].
    pub fn run(&mut self, until: Option<Duration>) -> Happened {
        loop {
            if let Some(code) = self.reported.pop_front() {
                return Happened::Device(code);
            }
            if let Some(notice) = self.notice.take() {
                return notice;
            }
            let now = self.desk.now();
            if until.is_some_and(|until| now >= until) {
                return Happened::Time;
            }
            match self.desk.take(until.map(|until| until - now)) {
                Woke::Nothing => {}
                Woke::Order => return Happened::Order,
                Woke::Quit(code) => {
                    self.quit = Some(code);
                    return Happened::Quit;
                }
                Woke::Message(message) => {
                    if self.show(&message) {
                        return Happened::SourceGone;
                    }
                }
            }
        }
    }

    /// Shows the source a message, and dispatches it if it isn't the source's. True if the source is gone.
    fn show(&mut self, message: &D::Message) -> bool {
        if self.state < 5 {
            self.desk.dispatch(message);
            return false;
        }
        // Before a message of somebody else's, the source is asked with an empty one: it reports on whatever comes next, and may claim the message
        // with it. Then the other window would never get it.
        let is_own = self.desk.is_own(message);
        if !is_own {
            self.ask();
        }
        let (rc, reported) = self.desk.event(Some(message));
        if rc == Rc::FAILURE {
            self.ask_why();
            // Some answer with a failure for each message that isn't theirs; only "not open" counts.
            let is_gone = matches!(self.last, condition::BAD_DESTINATION | condition::NO_SOURCE | condition::SEQUENCE_ERROR);
            self.refused_events = if is_gone { self.refused_events + 1 } else { 0 };
        } else {
            self.refused_events = 0;
        }
        // A message of somebody else's that the source reported a device's event on is never lost, whatever it says.
        if rc != Rc::SOURCE_EVENT || (!is_own && reported == msg::DEVICE_EVENT) {
            self.desk.dispatch(message);
        }
        self.note_report(reported);
        self.refused_events >= MOST_REFUSED_EVENTS
    }

    /// Asks the source with an empty message whether it has something to say, until it has nothing more: it may have two things at once, and would say the
    /// second with the next message, whosever that is. What it says comes with the next [`Source::run`].
    pub fn ask(&mut self) {
        for _ in 0..8 {
            let (_, reported) = self.desk.event(None);
            self.note_report(reported);
            if reported == msg::NULL {
                break;
            }
        }
    }

    /// What the source reported about its device and nobody has heard yet.
    pub fn take_reported(&mut self) -> Vec<u32> {
        self.reported.drain(..).collect()
    }

    /// Whether the next [`Source::run`] has something to tell at once.
    pub fn has_news(&self) -> bool {
        self.notice.is_some() || !self.reported.is_empty()
    }

    /// Whether the source has said that an image is ready. Forgets it.
    pub fn take_ready(&mut self) -> bool {
        let is_ready = self.notice == Some(Happened::Ready);
        if is_ready {
            self.notice = None;
        }
        is_ready
    }

    fn note_report(&mut self, reported: u16) {
        match reported {
            msg::TRANSFER_READY => self.notice = Some(Happened::Ready),
            msg::CLOSE_REQUEST => {
                // At once: a disable clears it.
                self.ask_why();
                let said = if self.last == condition::SUCCESS { Said { code: Some(self.last), text: String::new() } } else { self.said() };
                self.reason = Some(said);
                // An image that is ready comes first.
                self.notice = self.notice.or(Some(Happened::WantsToClose));
            }
            msg::DEVICE_EVENT => {
                let mut code = 0;
                if self.call(Call::DeviceEvent(&mut code)) == Rc::SUCCESS {
                    self.reported.push_back(code);
                }
            }
            _ => {}
        }
    }

    /// Says "quit" again if Windows did while the messages ran here.
    pub fn quit_again(&mut self) {
        if let Some(code) = self.quit.take() {
            self.desk.quit_again(code);
        }
    }

    // ---------------------------------------------------------------- an image

    /// How many images wait, if the source says it. -1 is "some".
    fn pending(&mut self) -> Option<i32> {
        let mut count = 0;
        (self.call(Call::Pending(&mut count)) == Rc::SUCCESS).then_some(count)
    }

    /// What the source says about the image that it offers; `None` if there is none, though it had said so. Nothing of the image is touched yet, so that
    /// the helper can be told of it before.
    pub fn look(&mut self) -> Option<Offer> {
        let pending = self.pending();
        let mut info = ImageInfo { width: -1, height: -1, ..ImageInfo::default() };
        if self.call(Call::ImageInfo(&mut info)) != Rc::SUCCESS {
            if pending == Some(0) {
                self.note("an image was announced, and none is there");
                return None;
            }
            return Some(Offer(Err(Failed { said: self.said(), is_layout: false })));
        }
        Some(Offer(Ok(info)))
    }

    /// Takes the image. Afterwards the source waits for [`Source::end_transfer`], whatever came of it. An error: nothing of it is here.
    pub fn transfer(&mut self, offer: Offer) -> Result<Box<Received>, Failed> {
        // From here on it is ended like one that came.
        self.state = 7;
        let info = offer.0?;
        let (picture, broke) = if self.is_memory { self.through_memory(info) } else { self.as_bitmap(info) }?;
        let (description, black, display) = if broke.is_none() { self.describe(&picture) } else { (None, None, None) };
        let picture = Picture { black: black.unwrap_or(picture.black), ..picture };
        Ok(Box::new(Received { picture, description, display, broke }))
    }

    /// Why a picture in this layout can't be read with certainty. Nothing is ever guessed.
    fn layout_problem(info: &ImageInfo) -> Option<String> {
        let is_gray = i32::from(info.pixel_type) == cap::GRAY;
        let is_color = i32::from(info.pixel_type) == cap::RGB;
        if info.compression != 0 {
            return Some(format!("it is compressed ({})", info.compression));
        }
        match (info.samples, info.bits_per_sample, info.bits_per_pixel) {
            (..=1, ..=8, 8) | (..=1, ..=16, 16) if is_gray => None,
            (3, ..=8, 24) if is_color && !info.is_planar => None,
            (samples, bits, all) => Some(format!(
                "pixel type {}, {samples} samples of {bits} bits in {all}{}",
                info.pixel_type,
                if info.is_planar { ", planar" } else { "" }
            )),
        }
    }

    fn through_memory(&mut self, info: ImageInfo) -> Result<(Picture, Option<Failed>), Failed> {
        if let Some(problem) = Self::layout_problem(&info) {
            return Err(Failed { is_layout: self.bits > 8, ..Failed::ours(format!("the image can't be read: {problem}")) });
        }
        let bits_per_point = info.bits_per_pixel as u8;
        if let Some(problem) = size_problem(info.width.into(), info.height.into(), bits_per_point.into()) {
            return Err(Failed::ours(problem));
        }
        let height = u32::try_from(info.height).ok().filter(|h| *h > 0);
        let width = info.width as u32;
        let bytes_per_point = usize::from(bits_per_point / 8);
        let mut sizes = BufferSizes::default();
        let wished = if self.call(Call::BufferSizes(&mut sizes)) == Rc::SUCCESS { sizes } else { BufferSizes::default() };
        let size = [wished.preferred, wished.max].into_iter().find(|s| (1..u32::MAX).contains(s)).unwrap_or(BUFFER.0);
        let size = size.clamp(wished.min.clamp(1, BUFFER.1), BUFFER.1);
        let mut buffer = vec![0u8; size as usize];
        let mut rows = Rows::new(width, bytes_per_point, height);
        let mut broke = None;
        loop {
            // So that rows which the source announces and doesn't write never repeat those of the piece before.
            buffer.fill(0);
            let mut strip = Strip::UNSAID;
            let rc = self.call(Call::MemoryTransfer { buffer: &mut buffer, strip: &mut strip });
            match rc {
                Rc::SUCCESS | Rc::TRANSFER_DONE => rows.add(&buffer, &strip),
                Rc::FAILURE => broke = Some(Failed { said: self.said(), is_layout: false }),
                rc => broke = Some(Failed::ours(format!("the source ended the image with {}", rc.0))),
            }
            if rc != Rc::SUCCESS || rows.is_beyond() && height.is_none() {
                break;
            }
        }
        if rows.is_beyond() {
            let most = height.unwrap_or(helper_protocol::pipe::MAX_SIDE);
            if height.is_none() {
                return Err(Failed::ours(format!("the source sent more than {most} rows, which is more than any X-ray has")));
            }
            self.note(format!("the source sent more than the {most} rows it announced; they are left out"));
        }
        let Some(placed) = rows.finish() else {
            return Err(broke.unwrap_or_else(|| Failed::ours("the source said the image was done, and not one row of it came")));
        };
        // A source that didn't know the height says it behind the last piece.
        let height = height.or_else(|| {
            let mut info = ImageInfo::default();
            (broke.is_none() && self.call(Call::ImageInfo(&mut info)) == Rc::SUCCESS).then_some(())?;
            let all = placed.rows + placed.gaps.iter().map(|g| g[1]).sum::<u32>();
            u32::try_from(info.height).ok().filter(|h| (all..=helper_protocol::pipe::MAX_SIDE).contains(h))
        });
        let bits_per_sample = match (bits_per_point, info.bits_per_sample) {
            (16, bits @ 9..=16) | (8 | 24, bits @ 1..=8) if bits_per_point != 24 || bits == 8 => bits as u8,
            (16, _) => 16,
            _ => 8,
        };
        let picture = Picture {
            width,
            height,
            placed,
            bits_per_sample,
            bits_per_point,
            black: if self.is_vanilla { Black::Highest } else { Black::Lowest },
            byte_order: self.device.as_ref().map_or(ByteOrder::Little, |d| d.byte_order),
            per_meter: per_meter(info.dpi),
        };
        Ok((picture, broke))
    }

    fn as_bitmap(&mut self, info: ImageInfo) -> Result<(Picture, Option<Failed>), Failed> {
        if let Some(problem) = size_problem(info.width.into(), info.height.into(), info.bits_per_pixel.unsigned_abs()) {
            return Err(Failed::ours(problem));
        }
        let mut native = None;
        match self.call(Call::NativeTransfer(&mut native)) {
            Rc::TRANSFER_DONE => {}
            Rc::FAILURE => return Err(Failed { said: self.said(), is_layout: false }),
            rc => return Err(Failed::ours(format!("the source ended the image with {}", rc.0))),
        }
        let picture = match native {
            Some(Native::Bytes(bytes)) => from_native(&bytes, i32::from(info.pixel_type) == cap::GRAY, info.dpi),
            Some(Native::TooLarge(width, height, bits)) => Err(size_problem(width, height, bits).unwrap_or_default()),
            Some(Native::Unreadable) => Err("the source's image can't be read from its memory".to_owned()),
            None => Err("the source said the image was done, and there was none".to_owned()),
        };
        picture.map(|p| (p, None)).map_err(Failed::ours)
    }

    /// What the source says about the image, and its own picture for display. Only now, before "got it", does it still know.
    fn describe(&mut self, picture: &Picture) -> (Option<String>, Option<Black>, Option<DisplayPicture>) {
        let (mut text, mut black) = (None, None);
        let mut items: Vec<Item> = self.items.iter().map(|id| Item::asked(*id)).collect();
        if !items.is_empty() && self.call(Call::Describe(&mut items)) == Rc::SUCCESS {
            for item in items.into_iter().filter(|i| i.rc == Rc::SUCCESS) {
                match (item.id, item.value) {
                    (item::PIXEL_FLAVOR, ItemValue::Number(n)) if self.is_memory => {
                        black = Some(if n as i32 & 0xffff == cap::VANILLA { Black::Highest } else { Black::Lowest });
                    }
                    (item::METADATA, ItemValue::Bytes(bytes)) => text = self.words(&bytes),
                    _ => {}
                }
            }
        }
        (text, black, self.display_picture(picture))
    }

    fn words(&mut self, bytes: &[u8]) -> Option<String> {
        let end = bytes.iter().position(|b| *b == 0).unwrap_or(bytes.len());
        let text = std::str::from_utf8(&bytes[..end]).ok().and_then(description);
        if text.is_none() {
            self.note(format!("the description of the image is left out: {end} bytes, at most {MAX_DESCRIPTION} of UTF-8 are taken"));
        }
        text.filter(|t| !t.is_empty())
    }

    fn display_picture(&mut self, picture: &Picture) -> Option<DisplayPicture> {
        // Of an 8-bit image it would be the same once more.
        let item = self.display_item.filter(|_| picture.bits_per_point == 16)?;
        // By itself: if it goes wrong, the rest has been read.
        let mut items = vec![Item::asked(item)];
        let rc = self.call(Call::Describe(&mut items));
        let bytes = match items.pop() {
            Some(Item { rc: Rc::SUCCESS, value: ItemValue::Bytes(bytes), .. }) if rc == Rc::SUCCESS => bytes,
            _ => {
                self.note("the source gave no picture for display");
                return None;
            }
        };
        let height = picture.height.unwrap_or(picture.placed.rows);
        display(&bytes, (picture.width, height)).map_err(|why| self.note(format!("the picture for display is left out: {why}"))).ok()
    }

    /// "Got it": the source may forget the image. Then it is in state 6 if more wait, else in 5. False if it refused: then all that waited was thrown
    /// away, and the source may still hold something.
    pub fn end_transfer(&mut self) -> bool {
        let mut left = 0;
        if self.call(Call::EndTransfer(&mut left)) == Rc::SUCCESS {
            self.state = if left == 0 { 5 } else { 6 };
            return true;
        }
        self.note(format!("the source refused to end the image, condition code {}", self.last));
        self.reset();
        false
    }

    /// Throws away what the source still offers.
    pub fn reset(&mut self) {
        self.call(Call::ResetTransfers);
        self.state = 5;
    }

    /// An image is offered.
    pub fn is_offered(&mut self) {
        self.state = 6;
    }

    /// There was none after all.
    pub fn is_not_offered(&mut self) {
        self.state = 5;
    }
}
