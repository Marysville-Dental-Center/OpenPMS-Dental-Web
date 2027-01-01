// SPDX-License-Identifier: AGPL-3.0-or-later
//! The sensor part against the helper's own side of the pipe (`helper::part`), and against the list of everything that a part can do wrong
//! (`helper::stand_in`).
use helper::{
    part::{Do, Part, Wish},
    series::Sensor,
    stand_in::Taking,
};
use helper_protocol::{
    ImageKey,
    pipe::{Beat, Device, Ended, FromPart, ImageKind, State, StopWhy, Take, Times, ToPart, WhyEnded, WhyNotStored},
};
use helper_sensor::{
    sim::{After, Bench, Habits, Shot, Step, World, device, play, play_once, secs},
    twain::{ImageInfo, Rc, cap, condition, device_event},
};
use std::{cell::RefCell, rc::Rc as Shared, time::Duration};

const SAFE: u16 = 0x8001;
const AGAIN: u16 = 0x8002;
const FINISHING: u16 = 0x8500;

// -------------------------------------------------------------------- the ways of the stand-in

fn shot(change: impl FnOnce(&mut Shot)) -> Vec<Shot> {
    let mut shot = Shot::default();
    change(&mut shot);
    vec![shot]
}

fn plan(happens: Vec<(Duration, After)>) -> Habits {
    Habits { enables: [happens].into(), ..Habits::default() }
}

fn exposed(after: u64) -> (Duration, After) {
    (secs(after), After::Device(device_event::CAPTURED))
}

/// The same way as a source goes it, and whether somebody stops. `None`: a source can't do that to a part that lives; what can is said at each.
fn as_source(taking: Taking) -> Option<(Habits, bool)> {
    let image = |shots| plan(vec![exposed(1), (secs(2), After::Image(shots))]);
    let way = match taking {
        Taking::Well => image(vec![Shot::default()]),
        Taking::Nothing(WhyEnded::ClosedByPerson) => plan(vec![(secs(2), After::Close(condition::SUCCESS))]),
        Taking::Nothing(WhyEnded::ClosedWithReason) => plan(vec![(secs(2), After::Close(condition::OPERATION_ERROR))]),
        Taking::Nothing(WhyEnded::NotConnected) => Habits { holds: vec![(cap::DEVICE_ONLINE, 0)], ..Habits::default() },
        Taking::Nothing(WhyEnded::EnableRefused) => Habits { enable: (Rc::FAILURE, condition::OPERATION_ERROR), ..Habits::default() },
        Taking::Lost(WhyEnded::TransferFailed) => image(shot(|s| s.fails_at = Some((0, condition::OPERATION_ERROR)))),
        Taking::Lost(WhyEnded::LayoutUnusable) => {
            let info = ImageInfo { width: 10, height: 9, samples: 1, bits_per_sample: 12, bits_per_pixel: 12, pixel_type: 1, ..ImageInfo::default() };
            image(shot(|s| s.info = Some(info)))
        }
        Taking::Lost(WhyEnded::SourceGone) => plan(vec![exposed(1), (secs(2), After::Broken(condition::BAD_DESTINATION))]),
        Taking::Short => image(shot(|s| s.last_written = Some(0))),
        Taking::Gap => image(shot(|s| s.skips = vec![1])),
        Taking::Extra => image(vec![Shot::default(); 2]),
        Taking::Away => plan(vec![
            (secs(1), After::Device(device_event::REMOVED)),
            (secs(2), After::Device(device_event::READY)),
            exposed(3),
            (secs(4), After::Image(vec![Shot::default()])),
        ]),
        Taking::OneOfTwo => plan(vec![exposed(1), exposed(1), (secs(2), After::Image(vec![Shot::default()]))]),
        // Storing takes until the seventh second.
        Taking::WhileStored => {
            plan(vec![exposed(1), (secs(2), After::Image(vec![Shot::default()])), exposed(4), (secs(8), After::Image(vec![Shot::default()]))])
        }
        Taking::Late | Taking::Finishing => {
            let refusals = [(FINISHING, vec![(secs(4), After::Image(vec![Shot::default()]))])].into();
            return Some((Habits { refusals, ..Habits::default() }, true));
        }
        // No way of the part leads to them.
        Taking::Nothing(_) | Taking::Lost(_) => return None,
        // The pipe's own faults, and a program that dies: tests/program.rs, and the helper's tests.
        Taking::Damaged | Taking::Raves => return None,
        Taking::DiesInExtra | Taking::DiesReady | Taking::DiesExposed | Taking::DiesInImage | Taking::DiesUnanswered | Taking::DiesAnswered => {
            return None;
        }
        // A driver that is stuck in its call, and time that only the thread of the beats sees: src/win/tests.rs.
        Taking::Hangs | Taking::DriverHangs | Taking::Stalls | Taking::NeverStops => return None,
    };
    Some((way, false))
}

fn all_set() -> Device {
    Device { safe_capability: Some(SAFE), again_capability: Some(AGAIN), finishing_codes: vec![FINISHING], reports: true, ..device() }
}

/// The stand-in says how each way ends. A real part with a source that goes it must say the same.
#[test]
fn each_way_of_the_stand_in_ends_as_the_stand_in_says() {
    let mut not_by_a_source = 0;
    for taking in Taking::ALL {
        let Some((habits, is_stopped)) = as_source(taking) else {
            not_by_a_source += 1;
            continue;
        };
        let mut steps = vec![
            Step::Say(0, || ToPart::Open(all_set())),
            Step::Until(|s| matches!(s, FromPart::Opened(_))),
            Step::Say(1, || ToPart::Take(Take { bits: 16, again: false })),
        ];
        if is_stopped {
            steps.extend([Step::Until(|s| matches!(s, FromPart::State(State::Ready { .. }))), Step::Say(1, || ToPart::Stop(StopWhy::Person))]);
        }
        steps.extend([Step::Until(|s| matches!(s, FromPart::Ended(_))), Step::Say(0, || ToPart::Close)]);
        let mut world = World::new(habits, &steps);
        if taking == Taking::WhileStored {
            world.stores_after = Some(secs(5));
        }
        let world = play(world).world;
        assert_eq!(world.faults, Vec::<String>::new(), "{taking:?}");
        // As in `take` of the stand-in.
        let (why, images, may_hold) = match taking {
            Taking::Nothing(why) => (why, 0, false),
            Taking::Lost(why) => (why, 0, true),
            Taking::Late | Taking::Finishing => (WhyEnded::Stopped, 1, false),
            Taking::Extra | Taking::WhileStored => (WhyEnded::Delivered, 2, false),
            Taking::OneOfTwo => (WhyEnded::Delivered, 1, true),
            _ => (WhyEnded::Delivered, 1, false),
        };
        let end = world.ends()[0];
        assert_eq!((end.why, end.images, end.may_hold), (why, images, may_hold), "{taking:?}");
        let kinds: Vec<ImageKind> = world.heads().iter().map(|h| h.kind).collect();
        let first = if let Taking::Late | Taking::Finishing = taking { ImageKind::Late } else { ImageKind::Asked };
        assert_eq!(kinds, [first, ImageKind::Extra][..images as usize], "{taking:?}");
        let says = |state| world.said.iter().filter(|(.., s)| *s == FromPart::State(state)).count();
        let (reported, is_finishing) = (says(State::Exposed), matches!(taking, Taking::Late | Taking::Finishing));
        assert_eq!((says(State::SensorAway), says(State::Finishing) > 0), (usize::from(taking == Taking::Away), is_finishing), "{taking:?}");
        assert!(reported == 2 || !matches!(taking, Taking::OneOfTwo | Taking::WhileStored), "{taking:?}");
        assert_eq!(world.heads().iter().any(|h| h.is_incomplete()), matches!(taking, Taking::Short | Taking::Gap), "{taking:?}");
    }
    assert_eq!(not_by_a_source, 13, "a new way of the stand-in wants a place in `as_source`");
}

// -------------------------------------------------------------------- random orders, with the helper's own side

/// The same numbers each time for the same seed (xorshift).
#[derive(Clone, Debug)]
struct Dice(u64);

impl Dice {
    fn below(&mut self, n: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 11) % n
    }
    fn one_in(&mut self, n: u64) -> bool {
        self.below(n) == 0
    }
    fn of<T: Clone>(&mut self, all: &[T]) -> T {
        all[self.below(all.len() as u64) as usize].clone()
    }
}

/// What the helper knows at the end.
#[derive(Debug, Default)]
struct Known {
    images: u32,
    /// For each take whether an exposure may be missing, as the helper's states decide it for the note.
    ends: Vec<(Ended, bool)>,
    /// What never may be: the pipe given up, the program ended by force, "it doesn't answer".
    wrong: Vec<String>,
}

/// The helper's own side of the pipe, with a person and a disk that do what the dice say.
#[derive(Debug)]
struct Real {
    part: Part,
    dice: Dice,
    known: Shared<RefCell<Known>>,
    takes: u64,
    no: u64,
    keys: u128,
    /// An exposure or an image was announced and hasn't come, as `helper::series` counts it.
    is_coming: bool,
    due: Vec<(Duration, Wish)>,
}

type Orders = Vec<(Duration, u32, ToPart)>;

impl Real {
    fn key(&mut self) -> ImageKey {
        self.keys += 1;
        ImageKey::from_random(self.keys.to_le_bytes())
    }

    fn wish(&mut self, wish: Wish, now: Duration) -> Orders {
        let todo = self.part.wish(wish, now);
        self.act(todo, now)
    }

    fn next(&mut self, now: Duration) -> Orders {
        if self.no == self.takes {
            return self.wish(Wish::Close, now);
        }
        self.no += 1;
        self.is_coming = false;
        let (no, how) = (self.no, Take { bits: self.dice.of(&[8, 14, 16]), again: self.dice.one_in(6) });
        if self.dice.one_in(3) {
            self.due.push((now + Duration::from_millis(self.dice.below(40_000)), Wish::Stop(no, StopWhy::Person)));
        }
        // Somebody always ends it at last.
        self.due.push((now + secs(300), Wish::Stop(no, StopWhy::Series)));
        self.wish(Wish::Take(no, how), now)
    }

    fn act(&mut self, todo: Vec<Do>, now: Duration) -> Orders {
        let mut orders = vec![];
        for one in todo {
            match one {
                Do::Write(take, order) => orders.push((now, take, order)),
                Do::Tell(Sensor::Opened(_)) => orders.extend(self.next(now)),
                Do::Tell(Sensor::State(_, state)) => self.is_coming |= matches!(state, State::Exposed | State::Receiving),
                Do::Tell(Sensor::Ended(_, end)) => {
                    let is_bad = matches!(end.why, WhyEnded::TransferFailed | WhyEnded::LayoutUnusable | WhyEnded::SourceGone | WhyEnded::Error);
                    let is_missing = end.may_hold || self.is_coming || is_bad;
                    self.known.borrow_mut().ends.push((end, is_missing));
                    orders.extend(self.next(now));
                }
                Do::Image(_, arrived, _) => {
                    self.is_coming = false;
                    self.known.borrow_mut().images += 1;
                    let (at, key) = (now + Duration::from_millis(self.dice.below(30_000)), arrived.image);
                    match self.dice.below(6) {
                        0 => self.due.extend([(at, Wish::NotYet(key, WhyNotStored::Full)), (at + secs(200), Wish::LetGo(key))]),
                        1 => self.due.extend([(at, Wish::NotYet(key, WhyNotStored::Full)), (at + secs(200), Wish::GotIt(key))]),
                        _ => self.due.push((at, Wish::GotIt(key))),
                    }
                }
                Do::Log("it takes long until the source is ready") => {}
                Do::Said(_) => {}
                other => self.known.borrow_mut().wrong.push(format!("{now:?}: {other:?}")),
            }
        }
        orders
    }
}

impl Bench for Real {
    fn heard(&mut self, now: Duration, take: u32, said: &FromPart) -> Orders {
        let key = self.key();
        let todo = self.part.heard(take, said.clone(), key, now);
        self.act(todo, now)
    }

    fn tick(&mut self, now: Duration) -> Orders {
        // The sign of life comes from another thread of the real program.
        let mut orders = self.heard(now, 0, &FromPart::Beat(Beat { unanswered: 0, inside: None }));
        let todo = self.part.tick(now);
        orders.extend(self.act(todo, now));
        let (due, later) = std::mem::take(&mut self.due).into_iter().partition(|(when, _)| *when <= now);
        self.due = later;
        let due: Vec<(Duration, Wish)> = due;
        due.into_iter().for_each(|(_, wish)| orders.extend(self.wish(wish, now)));
        orders
    }
}

fn some_shot(dice: &mut Dice) -> Shot {
    let mut shot = Shot { strip: 1 + dice.below(9) as u32, padding: dice.below(4) as u32, ..Shot::default() };
    match dice.below(12) {
        0 => shot.skips = vec![dice.below(3) as u32],
        1 => shot.fails_at = Some((dice.below(3) as u32, condition::OPERATION_ERROR)),
        2 => shot.is_empty = true,
        3 => shot.tile = Some(1 + dice.below(9) as u32),
        4 => shot.last_written = Some(0),
        5 => shot.cut = Some(1000 + dice.below(200) as usize),
        6 => shot.announced = Some(-1),
        7 => {
            let info = ImageInfo { width: 10, height: 9, samples: 1, bits_per_sample: 8, bits_per_pixel: 8, pixel_type: 1, ..ImageInfo::default() };
            let odd = [ImageInfo { bits_per_pixel: 12, ..info }, ImageInfo { compression: 4, ..info }, ImageInfo { width: 20_000, ..info }];
            shot.info = Some(dice.of(&odd));
        }
        _ => {}
    }
    shot
}

/// `reports`: the source reports each exposure before its image is ready. One that reports some of them and not others is beyond anybody's count.
fn some_things(dice: &mut Dice, until: u64, reports: bool) -> Vec<(Duration, After)> {
    let mut all = vec![];
    for _ in 0..dice.below(5) {
        let at = Duration::from_millis(dice.below(until * 1000));
        match dice.below(9) {
            0 => all.push((at, After::FalseReady)),
            1 => all.push((at, After::Foreign)),
            2 => all.push((at, After::Close(dice.of(&[condition::SUCCESS, condition::OPERATION_ERROR])))),
            3 => all.push((at, After::Device(dice.of(&[device_event::READY, device_event::OFFLINE, device_event::REMOVED, 3])))),
            _ => {
                let count = 1 + usize::from(dice.one_in(5));
                if reports {
                    all.extend(vec![(at, After::Device(device_event::CAPTURED)); count]);
                }
                let shots = (0..count).map(|_| some_shot(dice)).collect();
                all.push((at + Duration::from_millis(dice.below(20_000)), After::Image(shots)));
            }
        }
    }
    all
}

/// Whatever a source does, in whatever order: the pipe holds, each take has one end, each image that was ready is here or known as missing, and so is
/// each exposure that the source reported.
#[test]
fn in_random_orders_nothing_that_the_source_said_is_lost_without_a_word() {
    // What came up in all of them together: a test that meets nothing shows nothing.
    let mut met = [0; 4];
    for seed in 1..=600u64 {
        let mut dice = Dice(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1);
        let (takes, reports) = (1 + dice.below(4), !dice.one_in(3));
        let habits = Habits {
            enables: (0..takes).map(|_| some_things(&mut dice, 60, reports)).collect(),
            refusals: (0..dice.below(4)).map(|_| (dice.of(&[FINISHING, 1]), some_things(&mut dice, 40, reports))).collect(),
            own: dice.of(&[vec![], vec![SAFE], vec![AGAIN], vec![SAFE, AGAIN]]),
            depths: dice.of(&[vec![8], vec![8, 14], vec![8, 14, 16]]),
            claims: dice.one_in(2),
            one_by_one: dice.one_in(3),
            counts: !dice.one_in(4),
            end_fails: dice.one_in(12),
            is_old: dice.one_in(3),
            ..Habits::default()
        };
        let known = Shared::new(RefCell::new(Known::default()));
        let part = Part::new(all_set(), false, Some(4), Times::default(), Duration::ZERO);
        let (known_too, due) = (known.clone(), vec![]);
        let real = Real { part, dice: dice.clone(), known: known_too, takes, no: 0, keys: 0, is_coming: false, due };
        let mut world = World::new(habits, &[]);
        world.bench = Some(Box::new(real));
        let ending = play_once(world);
        let (world, known) = (ending.world, known.borrow());
        let of = || format!("seed {seed}: {known:#?}\n{:?}", world.said);
        assert_eq!((&world.faults, &known.wrong), (&vec![], &vec![]), "{}", of());
        assert_eq!((ending.state, known.ends.len() as u64, world.foreign.0), (2, takes, world.foreign.1), "{}", of());
        assert_eq!(known.images, world.images.len() as u32, "{}", of());
        let missing = known.ends.iter().filter(|(_, is_missing)| *is_missing).count() as u32;
        assert!(known.images + world.forgotten >= world.offered || missing > 0, "an image that was ready: {}", of());
        assert!(world.lost == 0 || missing > 0, "an exposure that was reported: {}", of());
        let away = world.said.iter().filter(|(.., s)| *s == FromPart::State(State::SensorAway)).count() as u32;
        met.iter_mut().zip([known.images, missing, world.lost, away]).for_each(|(all, one)| *all += one);
    }
    assert!(met.iter().all(|n| *n > 20), "images, missing, lost, away: {met:?}");
}
