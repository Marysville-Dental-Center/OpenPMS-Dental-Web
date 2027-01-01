// SPDX-License-Identifier: AGPL-3.0-or-later
//! What the made-up source does.
use super::{bitmap, world::World};
use crate::{
    capability::{Container, item_type},
    twain::{BufferSizes, Call, Identity, ImageInfo, ItemValue, Native, Rc, Strip, cap, condition, item, msg},
};
use helper_protocol::pipe::{FromPart, State};
use std::{collections::VecDeque, time::Duration};

/// One image of the made-up source.
#[derive(Clone, Debug)]
pub struct Shot {
    /// Points in a row.
    pub width: u32,
    /// Rows.
    pub height: u32,
    /// The height it announces before the image, if it isn't the right one. -1: unknown.
    pub announced: Option<i32>,
    /// It announces this instead of what fits.
    pub info: Option<ImageInfo>,
    /// Rows in a piece.
    pub strip: u32,
    /// Pieces are tiles of so many points.
    pub tile: Option<u32>,
    /// Bytes added to each row.
    pub padding: u32,
    /// Pieces that it leaves out, from 0.
    pub skips: Vec<u32>,
    /// The last piece announces all its rows, and only so many are written.
    pub last_written: Option<u32>,
    /// It fails at this piece with this code.
    pub fails_at: Option<(u32, u16)>,
    /// It says "done" and hands over nothing.
    pub is_empty: bool,
    /// Bytes of the bitmap that can be read.
    pub cut: Option<usize>,
    /// Its description, as bytes.
    pub words: Option<Vec<u8>>,
    /// Which end is black, in the description.
    pub flavor: Option<i32>,
    /// Its picture for display, as a bitmap.
    pub display: Option<Vec<u8>>,
}

impl Default for Shot {
    fn default() -> Self {
        Shot {
            width: 10,
            height: 9,
            announced: None,
            info: None,
            strip: 4,
            tile: None,
            padding: 0,
            skips: vec![],
            last_written: None,
            fails_at: None,
            is_empty: false,
            cut: None,
            words: None,
            flavor: None,
            display: None,
        }
    }
}

impl Shot {
    /// The bytes of a point: never 0, so that what is missing shows.
    pub fn point(x: u32, y: u32, is_deep: bool) -> Vec<u8> {
        let low = (1 + (x * 7 + y * 13) % 250) as u8;
        if is_deep { vec![low, 1 + (y % 60) as u8] } else { vec![low] }
    }

    /// All its bytes, row after row.
    pub fn bytes(&self, is_deep: bool) -> Vec<u8> {
        (0..self.height).flat_map(|y| (0..self.width).flat_map(move |x| Self::point(x, y, is_deep))).collect()
    }
}

/// What the source does some time after it was enabled, or after it refused to be disabled.
#[derive(Clone, Debug)]
pub enum After {
    /// An X-ray was taken: so many images are ready.
    Image(Vec<Shot>),
    /// It wants to close, with this condition code.
    Close(u16),
    /// It reports something about its device.
    Device(u32),
    /// It says that an image is ready, and none is.
    FalseReady,
    /// A message for somebody else's window.
    Foreign,
    /// Windows wants the program to end.
    Quit,
    /// From now on every message is answered with a failure and this code.
    Broken(u16),
}

/// How the source behaves. The default is a good one with 8, 14 and 16 bits.
#[derive(Clone, Debug)]
pub struct Habits {
    /// The manager's list.
    pub names: Vec<String>,
    /// The manager doesn't open.
    pub manager_fails: bool,
    /// The manager takes so long to open, as it loads every driver.
    pub manager_takes: Duration,
    /// And the source so long.
    pub open_takes: Duration,
    /// Once it is open the source calls itself otherwise.
    pub renames: bool,
    /// The source doesn't open, with this code.
    pub open_fails: Option<u16>,
    /// Another program has the lock.
    pub is_locked: bool,
    /// What happens in each enable, one list for each.
    pub enables: VecDeque<Vec<(Duration, After)>>,
    /// The answer to an enable, and the condition code.
    pub enable: (Rc, u16),
    /// The enable comes back only after this time; what happens meanwhile, happens inside it.
    pub enable_takes: Duration,
    /// Its depths.
    pub depths: Vec<u16>,
    /// It says "done, but otherwise" and sets something else: (capability, asked, set).
    pub sets_otherwise: Vec<(u16, i32, i32)>,
    /// It never goes back to 8 bits.
    pub stays_deep: bool,
    /// The pixel type.
    pub pixel_type: i32,
    /// It takes no transfer through memory.
    pub native_only: bool,
    /// The buffer sizes it asks for.
    pub sizes: BufferSizes,
    /// It doesn't know these capabilities.
    pub lacks: Vec<u16>,
    /// It doesn't answer whether a capability can be set.
    pub is_old: bool,
    /// It answers only the question for the current value, or only the other.
    pub answers_only: Option<u16>,
    /// What these capabilities hold from the start.
    pub holds: Vec<(u16, i32)>,
    /// It knows these yes/no capabilities of its own.
    pub own: Vec<u16>,
    /// The capability with which it takes the settings of its own software as one text.
    pub software: Option<u16>,
    /// The answer to that text, and the condition code.
    pub software_answer: (Rc, u16),
    /// What it reports in effect, if that isn't what was set. Empty: it doesn't say.
    pub software_says: Option<String>,
    /// It reports what happened at its device only on a real message, never on an empty one.
    pub reports_late: bool,
    /// It answers each empty message with "an image is ready", though none is.
    pub cries_ready: bool,
    /// It claims the message on which it reports something, whosever it is.
    pub claims: bool,
    /// It refuses to be disabled, each time with a code, and then does this after a while.
    pub refusals: VecDeque<(u16, Vec<(Duration, After)>)>,
    /// It refuses "got it".
    pub end_fails: bool,
    /// It sends one of its images after the other, but says each time that none waits, and then reports the next.
    pub one_by_one: bool,
    /// It answers how many images wait.
    pub counts: bool,
}

impl Default for Habits {
    fn default() -> Self {
        Habits {
            names: vec!["Example Sensor".to_owned()],
            manager_fails: false,
            manager_takes: Duration::ZERO,
            open_takes: Duration::ZERO,
            renames: false,
            open_fails: None,
            is_locked: false,
            enables: VecDeque::new(),
            enable: (Rc::SUCCESS, 0),
            enable_takes: Duration::ZERO,
            depths: vec![8, 14, 16],
            sets_otherwise: vec![],
            stays_deep: false,
            pixel_type: cap::GRAY,
            native_only: false,
            sizes: BufferSizes { min: 1, max: 1 << 20, preferred: 1 << 16 },
            lacks: vec![],
            is_old: false,
            answers_only: None,
            holds: vec![],
            own: vec![],
            software: None,
            software_answer: (Rc::SUCCESS, 0),
            software_says: None,
            reports_late: false,
            cries_ready: false,
            claims: false,
            refusals: VecDeque::new(),
            end_fails: false,
            one_by_one: false,
            counts: true,
        }
    }
}

/// The source while it runs.
#[derive(Debug, Default)]
pub(super) struct Inside {
    pub state: u8,
    pub code: u16,
    /// Images that are ready.
    pub shots: VecDeque<Shot>,
    /// What it wants to report with the next message.
    pub notices: VecDeque<u16>,
    pub devices: VecDeque<u32>,
    pub close_code: u16,
    pub broken: Option<u16>,
    pub piece: u32,
    pub window: bool,
    /// Exposures that it has reported or is about to, and whose images aren't ready yet.
    pub exposures: u32,
    /// It refused the last disable.
    pub has_refused: bool,
}

impl World {
    fn refuse(&mut self, code: u16) -> Rc {
        self.source.code = code;
        Rc::FAILURE
    }

    /// The state must be one of these.
    fn must_be(&mut self, name: &str, states: &[u8]) {
        if !states.contains(&self.source.state) {
            self.faults.push(format!("{name} in state {}", self.source.state));
        }
    }

    /// The helper must know of each image before anything of it is touched.
    fn must_be_said(&mut self) {
        let last = self.said.iter().rev().find_map(|(.., said)| match said {
            FromPart::State(State::Receiving) => Some(true),
            FromPart::Image(_) | FromPart::State(State::Ready { .. }) => Some(false),
            _ => None,
        });
        if last != Some(true) {
            self.faults.push("an image is taken that the helper wasn't told of".to_owned());
        }
    }

    fn is_deep(&self) -> bool {
        self.held(cap::BIT_DEPTH) > 8 && self.held(cap::TRANSFER_MECHANISM) == cap::MEMORY
    }

    fn held(&self, number: u16) -> i32 {
        self.caps.get(&number).copied().unwrap_or(match number {
            cap::BIT_DEPTH => 8,
            cap::PIXEL_TYPE => self.habits.pixel_type,
            cap::UI_CONTROLLABLE | cap::INDICATORS | cap::DEVICE_ONLINE => 1,
            _ => 0,
        })
    }

    fn info(&self, shot: &Shot, is_after: bool) -> ImageInfo {
        let bits = if self.is_deep() { self.held(cap::BIT_DEPTH) as i16 } else { 8 };
        let info = shot.info.unwrap_or(ImageInfo {
            dpi: (1270.0, 1270.0),
            width: shot.width as i32,
            height: shot.height as i32,
            samples: 1,
            bits_per_sample: bits,
            bits_per_pixel: if bits > 8 { 16 } else { 8 },
            is_planar: false,
            pixel_type: self.habits.pixel_type as i16,
            compression: 0,
        });
        let announced = shot.announced.filter(|_| !is_after).unwrap_or(info.height);
        ImageInfo { height: announced, ..info }
    }

    /// Answers one call.
    pub(super) fn answer(&mut self, call: Call<'_>) -> Rc {
        match call {
            Call::OpenManager => {
                self.must_be("open manager", &[2]);
                if self.habits.manager_fails {
                    return self.refuse(condition::BUMMER);
                }
                self.source.state = 3;
                self.pass(self.now + self.habits.manager_takes);
                Rc::SUCCESS
            }
            Call::CloseManager => {
                self.must_be("close manager", &[3]);
                self.source.state = 2;
                Rc::SUCCESS
            }
            Call::FirstSource(identity) => {
                self.must_be("list", &[3]);
                self.listed = 0;
                self.next_source(identity)
            }
            Call::NextSource(identity) => self.next_source(identity),
            Call::OpenSource(identity) => {
                self.must_be("open source", &[3]);
                if let Some(code) = self.habits.open_fails {
                    return self.refuse(code);
                }
                self.opened = Some(identity.name.clone());
                self.source.state = 4;
                self.pass(self.now + self.habits.open_takes);
                if self.habits.renames {
                    identity.name.push_str(" (ready)");
                }
                Rc::SUCCESS
            }
            Call::CloseSource => {
                // One that refused to the last to be disabled is closed all the same.
                self.must_be("close source", if self.source.has_refused { &[4, 5, 6] } else { &[4] });
                self.forgotten += self.source.shots.len() as u32;
                self.source.state = 3;
                Rc::SUCCESS
            }
            Call::Status { code, data, .. } => {
                (*code, *data) = (std::mem::take(&mut self.source.code), 0);
                Rc::SUCCESS
            }
            Call::StatusText { code, text, .. } => {
                *text = format!("words to code {code}").into_bytes();
                Rc::SUCCESS
            }
            Call::Capability { message, number, container } => self.capability(message, number, container),
            Call::Enable { window } => self.enable(window),
            Call::Disable { window } => self.disable(window),
            Call::DeviceEvent(code) => match self.source.devices.pop_front() {
                Some(event) => {
                    *code = event;
                    Rc::SUCCESS
                }
                None => self.refuse(condition::SEQUENCE_ERROR),
            },
            Call::Pending(count) => {
                if !self.habits.counts {
                    return self.refuse(condition::BAD_PROTOCOL);
                }
                *count = self.source.shots.len() as i32;
                Rc::SUCCESS
            }
            Call::EndTransfer(left) => self.end_transfer(left),
            Call::ResetTransfers => {
                if self.habits.counts || !self.source.shots.is_empty() {
                    self.must_be("reset", &[6, 7]);
                }
                self.source.shots.clear();
                self.source.state = 5;
                Rc::SUCCESS
            }
            Call::ImageInfo(info) => match self.source.shots.front().cloned() {
                Some(shot) => {
                    self.must_be("image info", &[6, 7]);
                    *info = self.info(&shot, self.source.state == 7);
                    Rc::SUCCESS
                }
                None => self.refuse(condition::SEQUENCE_ERROR),
            },
            Call::BufferSizes(sizes) => {
                self.must_be("buffer sizes", &[4, 5, 6]);
                *sizes = self.habits.sizes;
                Rc::SUCCESS
            }
            Call::MemoryTransfer { buffer, strip } => self.memory_transfer(buffer, strip),
            Call::NativeTransfer(native) => self.native_transfer(native),
            Call::Describe(items) => {
                self.must_be("describe", &[7]);
                let Some(shot) = self.source.shots.front().cloned() else { return self.refuse(condition::SEQUENCE_ERROR) };
                for item in items.iter_mut() {
                    let value = match item.id {
                        item::METADATA => shot.words.clone().map(ItemValue::Bytes),
                        item::PIXEL_FLAVOR => shot.flavor.map(|f| ItemValue::Number(f as u32)),
                        _ => shot.display.clone().map(ItemValue::Bytes),
                    };
                    item.rc = if value.is_some() { Rc::SUCCESS } else { Rc::DATA_NOT_AVAILABLE };
                    item.value = value.unwrap_or(ItemValue::None);
                }
                Rc::SUCCESS
            }
        }
    }

    fn next_source(&mut self, identity: &mut Identity) -> Rc {
        let Some(name) = self.habits.names.get(self.listed) else { return Rc::END_OF_LIST };
        *identity =
            Identity { id: 7, version: (1, 2), version_text: "1.2 test".into(), maker: "Example".into(), name: name.clone(), ..Identity::default() };
        self.listed += 1;
        Rc::SUCCESS
    }

    fn capability(&mut self, message: u16, number: u16, container: &mut Container) -> Rc {
        let is_own = number >= 0x8000;
        if self.habits.software == Some(number) && message != msg::QUERY_SUPPORT {
            return self.software(message, container);
        }
        if self.habits.lacks.contains(&number) || (is_own && !self.habits.own.contains(&number) && self.habits.software != Some(number)) {
            return self.refuse(condition::CAP_UNSUPPORTED);
        }
        if message == msg::QUERY_SUPPORT {
            if self.habits.is_old {
                return self.refuse(condition::BAD_PROTOCOL);
            }
            *container = Container::one(5, 0xff);
            return Rc::SUCCESS;
        }
        if message != msg::SET {
            if self.habits.answers_only.is_some_and(|only| only != message) {
                return self.refuse(condition::BAD_PROTOCOL);
            }
            *container = match number {
                cap::BIT_DEPTH if message == msg::GET => {
                    let at = self.habits.depths.iter().position(|d| i32::from(*d) == self.held(number)).unwrap_or(99);
                    Container::enumeration16(&self.habits.depths, at)
                }
                cap::SUPPORTED_EXT_IMAGE_INFO => Container::array16(&[item::PIXEL_FLAVOR, item::METADATA, 0x8123]),
                _ => Container::one(item_type::UINT16, self.held(number)),
            };
            return Rc::SUCCESS;
        }
        if self.source.has_refused {
            return self.refuse(condition::SEQUENCE_ERROR);
        }
        self.must_be("set", &[4]);
        if number == cap::DEVICE_EVENT {
            return Rc::SUCCESS;
        }
        let Some(mut value) = container.read().and_then(|v| v.current()) else { return self.refuse(condition::BAD_VALUE) };
        let mut rc = Rc::SUCCESS;
        if let Some((.., set)) = self.habits.sets_otherwise.iter().find(|(of, asked, _)| (*of, *asked) == (number, value)) {
            (value, rc) = (*set, Rc::CHECK_STATUS);
        }
        match number {
            cap::TRANSFER_MECHANISM if self.habits.native_only && value != cap::NATIVE => return self.refuse(condition::BAD_VALUE),
            cap::BIT_DEPTH if !self.habits.depths.iter().any(|d| i32::from(*d) == value) || (self.habits.stays_deep && value == 8) => {
                return self.refuse(condition::BAD_VALUE);
            }
            _ => {}
        }
        self.caps.insert(number, value);
        rc
    }

    fn software(&mut self, message: u16, container: &mut Container) -> Rc {
        self.must_be("the settings of its own software", &[4]);
        if message != msg::SET {
            let says = self.habits.software_says.clone().or_else(|| self.software.last().cloned()).unwrap_or_default();
            return match Container::text(&says) {
                Some(text) if !says.is_empty() => {
                    *container = text;
                    Rc::SUCCESS
                }
                _ => self.refuse(condition::BAD_PROTOCOL),
            };
        }
        if self.enabled > 0 {
            self.faults.push("settings after an enable".to_owned());
        }
        self.software.extend(container.read_text());
        let (rc, code) = self.habits.software_answer;
        if rc == Rc::FAILURE { self.refuse(code) } else { rc }
    }

    fn enable(&mut self, window: bool) -> Rc {
        if self.source.has_refused {
            return self.refuse(condition::SEQUENCE_ERROR);
        }
        self.must_be("enable", &[4]);
        if self.held(cap::TRANSFER_COUNT) != 1 {
            self.faults.push("enabled without asking for one image".to_owned());
        }
        let (rc, code) = self.habits.enable;
        if rc != Rc::SUCCESS && rc != Rc::CHECK_STATUS {
            return if rc == Rc::FAILURE { self.refuse(code) } else { rc };
        }
        self.source.state = 5;
        self.source.exposures = 0;
        self.source.window = window;
        self.enabled += 1;
        let happens = self.habits.enables.pop_front().unwrap_or_default();
        self.plan(happens);
        let until = self.now + self.habits.enable_takes;
        self.pass(until);
        rc
    }

    fn disable(&mut self, window: bool) -> Rc {
        let was_refused = std::mem::replace(&mut self.source.has_refused, true);
        if self.source.broken.is_some() {
            return self.refuse(condition::SEQUENCE_ERROR);
        }
        self.must_be("disable", if was_refused { &[5, 6] } else { &[5] });
        if window != self.source.window {
            self.faults.push("disabled with another window than enabled".to_owned());
        }
        if let Some((code, happens)) = self.habits.refusals.pop_front() {
            self.plan(happens);
            return self.refuse(code);
        }
        if was_refused {
            self.forgotten += self.source.shots.len() as u32;
            self.source.shots.clear();
        }
        if !self.source.shots.is_empty() {
            self.faults.push("disabled while an image was ready".to_owned());
            self.source.shots.clear();
        }
        // A disabled source forgets the exposures that it was still reading.
        self.lost += std::mem::take(&mut self.source.exposures);
        self.source.state = 4;
        self.source.has_refused = false;
        self.source.notices.clear();
        self.forget_plan();
        Rc::SUCCESS
    }

    fn end_transfer(&mut self, left: &mut i32) -> Rc {
        if !self.habits.counts && self.source.shots.is_empty() {
            // It said "ready" and won't say that nothing is there. Nobody can know better.
            return self.refuse(condition::SEQUENCE_ERROR);
        }
        self.must_be("end transfer", &[6, 7]);
        if self.is_unanswered() {
            self.faults.push("\"got it\" before the helper has the image".to_owned());
        }
        if self.habits.end_fails {
            return self.refuse(condition::SEQUENCE_ERROR);
        }
        self.source.piece = 0;
        self.source.shots.pop_front();
        let waiting = self.source.shots.len() as i32;
        if self.habits.one_by_one && waiting > 0 {
            *left = 0;
            self.source.state = 5;
            self.source.notices.push_back(msg::TRANSFER_READY);
            return Rc::SUCCESS;
        }
        *left = waiting;
        self.source.state = if waiting > 0 { 6 } else { 5 };
        Rc::SUCCESS
    }

    fn memory_transfer(&mut self, buffer: &mut [u8], strip: &mut Strip) -> Rc {
        self.must_be("memory transfer", &[6, 7]);
        if self.held(cap::TRANSFER_MECHANISM) != cap::MEMORY {
            self.faults.push("memory transfer that wasn't agreed".to_owned());
        }
        if buffer.iter().any(|b| *b != 0) {
            self.faults.push("the buffer wasn't cleared".to_owned());
        }
        let Some(shot) = self.source.shots.front().cloned() else { return self.refuse(condition::SEQUENCE_ERROR) };
        if self.source.state == 6 {
            self.must_be_said();
        }
        self.source.state = 7;
        if shot.is_empty {
            return Rc::TRANSFER_DONE;
        }
        let is_deep = self.is_deep();
        let point = if is_deep { 2 } else { 1 };
        let tile = shot.tile.unwrap_or(shot.width);
        let across = shot.width.div_ceil(tile);
        let pieces = across * shot.height.div_ceil(shot.strip);
        while shot.skips.contains(&self.source.piece) {
            self.source.piece += 1;
        }
        let piece = self.source.piece;
        if let Some((_, code)) = shot.fails_at.filter(|(at, _)| *at == piece) {
            return self.refuse(code);
        }
        if piece >= pieces {
            return Rc::TRANSFER_DONE;
        }
        let (x, y) = (piece % across * tile, piece / across * shot.strip);
        let (columns, rows) = (tile.min(shot.width - x), shot.strip.min(shot.height - y));
        let stride = columns * point + shot.padding;
        let is_last = (piece + 1..pieces).all(|p| shot.skips.contains(&p));
        let written = if is_last { shot.last_written.unwrap_or(rows) } else { rows };
        for r in 0..written {
            let bytes: Vec<u8> = (x..x + columns).flat_map(|x| Shot::point(x, y + r, is_deep)).collect();
            let at = (r * stride) as usize;
            let Some(place) = buffer.get_mut(at..at + bytes.len()) else {
                self.faults.push("the buffer is too small for a piece".to_owned());
                return self.refuse(condition::BAD_VALUE);
            };
            place.copy_from_slice(&bytes);
        }
        *strip = Strip { compression: 0, bytes_per_row: stride, columns, rows, x, y, written: written * stride };
        self.source.piece += 1;
        if is_last && shot.fails_at.is_none() { Rc::TRANSFER_DONE } else { Rc::SUCCESS }
    }

    fn native_transfer(&mut self, native: &mut Option<Native>) -> Rc {
        self.must_be("native transfer", &[6]);
        self.must_be_said();
        let Some(shot) = self.source.shots.front().cloned() else { return self.refuse(condition::SEQUENCE_ERROR) };
        if self.held(cap::BIT_DEPTH) > 8 {
            self.faults.push("a bitmap of more than 8 bits".to_owned());
        }
        if let Some((_, code)) = shot.fails_at {
            return self.refuse(code);
        }
        self.source.state = 7;
        if !shot.is_empty {
            let mut bytes = bitmap::gray8(shot.width as usize, shot.height as usize, &shot.bytes(false), 1270.0);
            bytes.truncate(shot.cut.unwrap_or(bytes.len()));
            *native = Some(Native::Bytes(bytes));
        }
        Rc::TRANSFER_DONE
    }
}
