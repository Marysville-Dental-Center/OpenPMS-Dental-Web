// SPDX-License-Identifier: AGPL-3.0-or-later
//! The clock, the messages of Windows, and the helper.
use super::source::{After, Habits, Inside};
use crate::{
    desk::{Desk, Heard, Pipe, Woke},
    part::Part,
    twain::{Call, Rc, device_event, msg},
};
use helper_protocol::pipe::{ByteOrder, Device, Ended, FromPart, Hello, Image, Manager, Talk, ToPart, VERSION, Whole};
use std::{
    cell::RefCell,
    collections::{BTreeMap, VecDeque},
    rc::Rc as Shared,
    time::Duration,
};

/// So many seconds.
pub const fn secs(seconds: u64) -> Duration {
    Duration::from_secs(seconds)
}

/// What the made-up helper does, one after the other.
#[derive(Clone, Copy, Debug)]
pub enum Step {
    /// Says something.
    Say(u32, fn() -> ToPart),
    /// Waits until the part has said something.
    Until(fn(&FromPart) -> bool),
    /// Waits.
    Pause(Duration),
    /// Is gone.
    Die,
}

/// An order that the helper gives: when, for which take, and which.
pub type Order = (Duration, u32, ToPart);

/// Another helper in the place of the made-up one, such as the real one's states.
pub trait Bench: std::fmt::Debug {
    /// The part has said this.
    fn heard(&mut self, now: Duration, take: u32, said: &FromPart) -> Vec<Order>;
    /// A second has passed.
    fn tick(&mut self, now: Duration) -> Vec<Order>;
}

#[derive(Clone, Debug)]
enum Coming {
    Tick,
    Source(After),
    Order(u32, ToPart),
    Gone,
}

/// Everything around the part.
#[derive(Debug)]
pub struct World {
    /// How the source behaves.
    pub habits: Habits,
    /// What the one who asks did wrong.
    pub faults: Vec<String>,
    /// The names of all calls.
    pub calls: Vec<&'static str>,
    /// What the part said, and when.
    pub said: Vec<(Duration, u32, FromPart)>,
    /// The images that the helper has.
    pub images: Vec<Whole>,
    /// The source that was opened.
    pub opened: Option<String>,
    /// How often it was enabled.
    pub enabled: u32,
    /// The texts with settings of its own software that the source was given.
    pub software: Vec<String>,
    /// Another helper than the made-up one. Then that one does nothing but check.
    pub bench: Option<Box<dyn Bench>>,
    /// Images that the source had ready.
    pub offered: u32,
    /// Of these, those that became ready only after the source had refused to be disabled, and that it forgot with the next disable or its end.
    pub forgotten: u32,
    /// Exposures that the source had reported and forgot, as it was disabled before their images were ready.
    pub lost: u32,
    /// Messages for somebody else's window: sent, and arrived there.
    pub foreign: (u32, u32),
    /// "Quit" that was said again.
    pub quit_again: u32,
    /// Writing an image takes the helper so long. `None`: it never answers by itself.
    pub stores_after: Option<Duration>,
    /// When the part had ended.
    pub ended_at: Duration,
    /// What the source's capabilities hold.
    pub caps: BTreeMap<u16, i32>,
    pub(super) source: Inside,
    pub(super) now: Duration,
    pub(super) listed: usize,
    coming: Vec<(Duration, u32, Coming)>,
    count: u32,
    steps: VecDeque<Step>,
    inbox: VecDeque<(u32, ToPart)>,
    talk: Talk,
    is_gone: bool,
    /// The part was woken for it.
    is_gone_told: bool,
    /// Messages in the queue: true is our own, an empty one with which the source wakes the part.
    queue: VecDeque<bool>,
    quits: u32,
}

impl World {
    /// With this source and these steps of the helper.
    pub fn new(habits: Habits, steps: &[Step]) -> World {
        let caps = habits.holds.iter().copied().collect();
        World {
            habits,
            faults: vec![],
            calls: vec![],
            said: vec![],
            images: vec![],
            opened: None,
            enabled: 0,
            software: vec![],
            bench: None,
            offered: 0,
            forgotten: 0,
            lost: 0,
            foreign: (0, 0),
            quit_again: 0,
            stores_after: Some(Duration::from_millis(20)),
            ended_at: Duration::ZERO,
            caps,
            source: Inside { state: 2, ..Inside::default() },
            now: Duration::ZERO,
            listed: 0,
            coming: vec![],
            count: 0,
            steps: steps.iter().copied().collect(),
            inbox: VecDeque::new(),
            talk: Talk::of_helper(),
            is_gone: false,
            is_gone_told: false,
            queue: VecDeque::new(),
            quits: 0,
        }
    }

    fn at(&mut self, when: Duration, what: Coming) {
        self.count += 1;
        self.coming.push((when, self.count, what));
    }

    pub(super) fn plan(&mut self, happens: Vec<(Duration, After)>) {
        for (after, what) in happens {
            self.at(self.now + after, Coming::Source(what));
        }
    }

    /// A disabled source does nothing more. What isn't its own still comes.
    pub(super) fn forget_plan(&mut self) {
        self.coming.retain(|(.., what)| !matches!(what, Coming::Source(a) if !matches!(a, After::Foreign | After::Quit)));
    }

    /// Time passes, and everything that is due happens.
    pub(super) fn pass(&mut self, until: Duration) {
        while let Some(i) = self.next_due().filter(|i| self.coming[*i].0 <= until) {
            let (when, _, what) = self.coming.remove(i);
            self.now = self.now.max(when);
            self.happen(what);
        }
        self.now = self.now.max(until);
    }

    fn next_due(&self) -> Option<usize> {
        (0..self.coming.len()).min_by_key(|i| (self.coming[*i].0, self.coming[*i].1))
    }

    fn happen(&mut self, what: Coming) {
        let after = match what {
            Coming::Order(take, order) => return self.inbox.push_back((take, order)),
            Coming::Tick => {
                assert!(self.now < secs(100_000), "it never ends: {:#?}", self.said);
                self.at(self.now + secs(1), Coming::Tick);
                return self.ask(|bench, now| bench.tick(now));
            }
            Coming::Gone => {
                self.is_gone = true;
                return;
            }
            Coming::Source(after) => after,
        };
        match after {
            After::Image(shots) => {
                self.source.exposures = self.source.exposures.saturating_sub(shots.len() as u32);
                self.offered += shots.len() as u32;
                self.source.shots.extend(shots);
                self.source.notices.push_back(msg::TRANSFER_READY);
                // The manager says so too, in real life.
                if self.source.state == 5 {
                    self.source.state = 6;
                }
            }
            After::Close(code) => {
                self.source.close_code = code;
                self.source.notices.push_back(msg::CLOSE_REQUEST);
            }
            After::Device(code) => {
                self.source.exposures += u32::from(code == device_event::CAPTURED);
                self.source.devices.push_back(code);
                self.source.notices.push_back(msg::DEVICE_EVENT);
            }
            After::FalseReady => self.source.notices.push_back(msg::TRANSFER_READY),
            After::Foreign => {
                self.foreign.0 += 1;
                return self.queue.push_back(false);
            }
            After::Quit => {
                self.quits += 1;
                return;
            }
            After::Broken(code) => {
                self.source.broken = Some(code);
                // Messages keep coming.
                self.queue.extend([true; 80]);
                return;
            }
        }
        self.queue.push_back(true);
    }

    pub(super) fn is_unanswered(&self) -> bool {
        self.talk.unanswered().is_some()
    }

    /// The helper hears something, and goes on with its steps.
    fn hear(&mut self, take: u32, said: FromPart) {
        // Over the pipe as it really is, with its checks.
        let mut bytes = Vec::new();
        if let Err(why) = said.write(take, &mut bytes) {
            self.faults.push(format!("the part's word can't be written: {why}"));
            return;
        }
        match FromPart::read(&mut bytes.as_slice()) {
            Ok(read) if read == (take, said.clone()) => {}
            other => self.faults.push(format!("the part's word is read as {other:?}")),
        }
        match self.talk.from_part(take, said.clone()) {
            Ok(None) => {}
            Ok(Some(whole)) => {
                if let Some(after) = self.stores_after {
                    self.at(self.now + after, Coming::Order(take, ToPart::Stored(whole.image.image)));
                }
                self.images.push(whole);
            }
            Err(why) => self.faults.push(format!("the part's word doesn't fit: {why}")),
        }
        if let Some(Step::Until(is_it)) = self.steps.front()
            && is_it(&said)
        {
            self.steps.pop_front();
            self.walk();
        }
        self.ask(|bench, now| bench.heard(now, take, &said));
        self.said.push((self.now, take, said));
    }

    fn ask(&mut self, what: impl FnOnce(&mut dyn Bench, Duration) -> Vec<Order>) {
        let now = self.now;
        let orders = self.bench.as_deref_mut().map(|bench| what(bench, now)).unwrap_or_default();
        orders.into_iter().for_each(|(when, take, order)| self.at(when, Coming::Order(take, order)));
    }

    /// The steps up to the next one that waits for a word.
    pub(super) fn walk(&mut self) {
        let mut when = self.now;
        while let Some(step) = self.steps.front().copied() {
            match step {
                Step::Until(_) => return,
                Step::Pause(time) => when += time,
                Step::Say(take, order) => self.at(when, Coming::Order(take, order())),
                Step::Die => self.at(when, Coming::Gone),
            }
            self.steps.pop_front();
        }
    }

    /// The images' heads.
    pub fn heads(&self) -> Vec<&Image> {
        self.images.iter().map(|w| &w.image).collect()
    }

    /// The ends of the takes.
    pub fn ends(&self) -> Vec<&Ended> {
        self.said.iter().filter_map(|(.., said)| if let FromPart::Ended(ended) = said { Some(ended) } else { None }).collect()
    }

    /// The lines of the log.
    pub fn log(&self) -> Vec<&str> {
        self.said.iter().filter_map(|(.., said)| if let FromPart::Log(line) = said { Some(line.as_str()) } else { None }).collect()
    }

    /// How often this was called.
    pub fn called(&self, name: &str) -> usize {
        self.calls.iter().filter(|c| **c == name).count()
    }
}

/// The computer's side.
#[derive(Debug)]
pub struct SimDesk(pub Shared<RefCell<World>>);

/// The helper's side.
#[derive(Debug)]
pub struct SimPipe(pub Shared<RefCell<World>>);

impl Desk for SimDesk {
    /// Whether it is our own.
    type Message = bool;

    fn call(&mut self, call: Call<'_>) -> Rc {
        let mut world = self.0.borrow_mut();
        world.calls.push(call.name());
        world.answer(call)
    }

    fn event(&mut self, message: Option<&bool>) -> (Rc, u16) {
        let mut world = self.0.borrow_mut();
        if world.source.state < 5 {
            world.faults.push("an event before the enable".to_owned());
        }
        if let Some(code) = world.source.broken {
            world.source.code = code;
            return (Rc::FAILURE, msg::NULL);
        }
        if message.is_none() && world.habits.reports_late && world.source.notices.front() == Some(&msg::DEVICE_EVENT) {
            return (Rc::NOT_SOURCE_EVENT, msg::NULL);
        }
        if message.is_none() && world.habits.cries_ready && world.source.notices.is_empty() {
            return (Rc::SOURCE_EVENT, msg::TRANSFER_READY);
        }
        let Some(notice) = world.source.notices.pop_front() else { return (Rc::NOT_SOURCE_EVENT, msg::NULL) };
        if notice == msg::CLOSE_REQUEST {
            world.source.code = world.source.close_code;
        }
        if notice == msg::TRANSFER_READY && !world.source.shots.is_empty() {
            world.source.state = 6;
        }
        let is_claimed = world.habits.claims || message.is_none_or(|is_own| *is_own);
        (if is_claimed { Rc::SOURCE_EVENT } else { Rc::NOT_SOURCE_EVENT }, notice)
    }

    fn take(&mut self, wait: Option<Duration>) -> Woke<bool> {
        let mut world = self.0.borrow_mut();
        let until = wait.map(|wait| world.now + wait);
        loop {
            if !world.inbox.is_empty() || (world.is_gone && !std::mem::replace(&mut world.is_gone_told, true)) {
                return Woke::Order;
            }
            if world.quits > 0 {
                world.quits -= 1;
                return Woke::Quit(7);
            }
            if let Some(is_own) = world.queue.pop_front() {
                return Woke::Message(is_own);
            }
            let Some(next) = world.next_due().map(|i| world.coming[i].0) else {
                let Some(until) = until else {
                    drop(world);
                    panic!("nothing will ever wake the part: {:#?}", self.0.borrow().said);
                };
                world.now = until;
                return Woke::Nothing;
            };
            if until.is_some_and(|until| next > until) {
                world.now = until.unwrap_or_default();
                return Woke::Nothing;
            }
            world.pass(next);
        }
    }

    fn is_own(&self, message: &bool) -> bool {
        *message
    }

    fn dispatch(&mut self, message: &bool) {
        self.0.borrow_mut().foreign.1 += u32::from(!message);
    }

    fn quit_again(&mut self, code: i32) {
        let mut world = self.0.borrow_mut();
        assert_eq!(code, 7);
        world.quit_again += 1;
        world.quits += 1;
    }

    fn now(&self) -> Duration {
        self.0.borrow().now
    }

    fn lock(&mut self, _source: &str) -> bool {
        !self.0.borrow().habits.is_locked
    }
}

impl Pipe for SimPipe {
    fn next(&mut self) -> Heard {
        let mut world = self.0.borrow_mut();
        // The pipe is read by another thread, which never waits for this one.
        let now = world.now;
        world.pass(now);
        if world.is_gone {
            return Heard::Gone;
        }
        let Some((take, order)) = world.inbox.pop_front() else { return Heard::Nothing };
        if let Err(why) = world.talk.to_part(take, &order) {
            world.faults.push(format!("the test's helper says what can't be: {why}"));
        }
        Heard::Order(take, order)
    }

    fn say(&mut self, take: u32, said: FromPart) {
        let mut world = self.0.borrow_mut();
        if !world.is_gone {
            world.hear(take, said);
        }
    }
}

/// How a play ended.
#[derive(Debug)]
pub struct Ending {
    /// Everything around the part, as it is then.
    pub world: World,
    /// The state that the source was left in.
    pub state: u8,
}

/// The settings of the made-up source's device.
pub fn device() -> Device {
    Device {
        source: "Example Sensor".to_owned(),
        safe_capability: None,
        again_capability: None,
        background_capability: None,
        display_item: None,
        finishing_codes: vec![],
        own_capability: None,
        own: vec![],
        reports: false,
        byte_order: ByteOrder::Little,
        window: true,
    }
}

/// Lets a part run in this world until it ends. On Windows it runs there three times, and must do the same each time: as it is, and through the real
/// structures and handles of a manager, with Windows' memory and with the manager's own.
pub fn play(world: World) -> Ending {
    #[cfg(windows)]
    let raw = [false, true].map(|has_own_memory| {
        use crate::win::fake::RawDesk;
        let steps: Vec<Step> = world.steps.iter().copied().collect();
        let copy = World { stores_after: world.stores_after, ..World::new(world.habits.clone(), &steps) };
        let ending = play_on(copy, |sim| RawDesk::new(sim, has_own_memory));
        assert_eq!(RawDesk::end(), (vec![], 0), "through the real structures");
        ending
    });
    let ending = play_on(world, |sim| sim);
    #[cfg(windows)]
    for raw in raw {
        assert_eq!((&raw.world.said, &raw.world.calls), (&ending.world.said, &ending.world.calls), "through the real structures");
        assert_eq!((&raw.world.images, &raw.world.faults, raw.state), (&ending.world.images, &ending.world.faults, ending.state));
    }
    ending
}

/// The same, once, as it is: for a world with a [`Bench`], which can't be had twice.
pub fn play_once(mut world: World) -> Ending {
    if world.bench.is_some() {
        world.stores_after = None;
        world.at(secs(1), Coming::Tick);
    }
    play_on(world, |sim| sim)
}

fn play_on<D: Desk>(world: World, desk: impl FnOnce(SimDesk) -> D) -> Ending {
    let world = Shared::new(RefCell::new(world));
    world.borrow_mut().walk();
    let manager = Some(Manager { file: "made up".to_owned(), version: "1".to_owned() });
    let hello = Hello { version: VERSION, process: 4, bits: 64, manager };
    Part::new(desk(SimDesk(world.clone())), SimPipe(world.clone()), hello).run();
    let mut world = world.replace(World::new(Habits::default(), &[]));
    world.ended_at = world.now;
    // What still waited when the program ended gets nobody.
    world.foreign.0 -= world.queue.iter().filter(|is_own| !**is_own).count() as u32;
    let state = world.source.state;
    Ending { world, state }
}
