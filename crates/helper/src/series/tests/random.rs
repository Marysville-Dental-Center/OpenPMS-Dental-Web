// SPDX-License-Identifier: AGPL-3.0-or-later
//! Long random orders of events, in a made-up world whose sensor, disk, server and people do everything that they can do wrong.
use super::*;
use std::collections::{BTreeMap, BTreeSet};

/// Repeatable random numbers (xorshift): a failure names its seed.
struct Random(u64);

impl Random {
    fn below(&mut self, n: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 16) % n
    }
    fn is_one_in(&mut self, n: u64) -> bool {
        self.below(n) == 0
    }
    fn key<T>(&mut self) -> Key<T> {
        let mut bytes = [0; 16];
        bytes.iter_mut().for_each(|b| *b = self.below(256) as u8);
        Key::from_random(bytes)
    }
}

/// What a sensor part is doing.
#[derive(Default)]
struct Part {
    take: Option<u64>,
    is_again: bool,
    is_ready: bool,
    is_safe: bool,
    is_stopped: bool,
    is_closing: bool,
    is_hanging: bool,
    images: u32,
    /// Somebody pressed the button, the helper was told, and the image hasn't come over yet.
    is_exposed: bool,
    /// The image that it hasn't been told "got it" for. It gives no other one, and doesn't end the take, before that.
    given: Option<ImageKey>,
}

/// Names the seed of a test that fails.
struct Seed(u64);

impl Drop for Seed {
    fn drop(&mut self) {
        if std::thread::panicking() {
            eprintln!("seed {}", self.0);
        }
    }
}

struct World {
    machine: Machine,
    random: Random,
    parts: BTreeMap<u64, Part>,
    /// Whose sensor each part is.
    patients: BTreeMap<u64, u64>,
    /// Each image that arrived, and the part it came from.
    arrived: BTreeMap<ImageKey, u64>,
    /// The take in whose time each image was exposed. None for those that were handed over once more.
    exposed: BTreeMap<ImageKey, u64>,
    /// The takes of which an exposure is nowhere.
    lost: BTreeSet<u64>,
    /// The takes of which the audit trail has a note.
    audited: BTreeSet<u64>,
    writing: BTreeSet<ImageKey>,
    disk: BTreeSet<ImageKey>,
    /// Filed, discarded or given up.
    released: BTreeSet<ImageKey>,
    /// The image that each take has for its slot.
    filled: BTreeMap<u64, ImageKey>,
    /// The slots of this series that have their image. None of them is exposed again unless the server orders it.
    taken: BTreeSet<u16>,
    /// What the server was told of.
    known: BTreeSet<ImageKey>,
    /// Notes that the disk hasn't answered for, and those on it.
    notes_writing: BTreeMap<NoteKey, Note>,
    notes: BTreeMap<NoteKey, Note>,
    series: Option<SeriesKey>,
    patient: u64,
    no: u64,
    /// A person has looked since the last failure.
    has_looked: bool,
    /// What happens now is a person's doing, or Windows'.
    is_wished: bool,
    is_kind: bool,
    /// How often what was tried: takes after a failure, images asked for again, sources left enabled, parts ended by a person, power cuts,
    /// images with rows missing in their slot.
    seen: [u32; 6],
}

impl World {
    fn new(seed: u64) -> Self {
        Self {
            machine: Machine::new(vec![], vec![]),
            random: Random(seed * 2 + 1),
            parts: BTreeMap::new(),
            patients: BTreeMap::new(),
            arrived: BTreeMap::new(),
            exposed: BTreeMap::new(),
            lost: BTreeSet::new(),
            audited: BTreeSet::new(),
            writing: BTreeSet::new(),
            disk: BTreeSet::new(),
            released: BTreeSet::new(),
            filled: BTreeMap::new(),
            taken: BTreeSet::new(),
            known: BTreeSet::new(),
            notes_writing: BTreeMap::new(),
            notes: BTreeMap::new(),
            series: None,
            patient: 0,
            no: 0,
            has_looked: true,
            is_wished: false,
            is_kind: false,
            seen: [0; 6],
        }
    }

    fn is_failed(&self) -> bool {
        matches!(self.machine.state().is, Is::Failed { .. })
    }

    /// Gives it an event, does what it says, and looks whether what must always hold does.
    fn on(&mut self, event: Event) {
        let was_wished = self.is_wished;
        // These end by themselves: the sensor's software answers after all or the sensor is plugged in again, and the image is filed from memory.
        let runs = self.machine.run.as_ref().and_then(|r| r.take.as_ref()).is_some_and(|t| t.is_open);
        let may_pass = runs || matches!(self.machine.state().is, Is::Failed { why: Failure::NotStored, .. });
        match &event {
            Event::Person(Person::Again(_) | Person::End) | Event::Heard(FromServer::Again { .. } | FromServer::Stop { why: Stop::End, .. }) => {
                self.has_looked = true;
                self.is_wished = true;
            }
            Event::WindowsEnds => self.is_wished = true,
            Event::Heard(FromServer::Target { at_once, next, .. }) => {
                self.is_wished |= at_once;
                self.taken.retain(|slot| !next.iter().any(|n| n.number == *slot));
            }
            Event::Start(..) if self.machine.run.is_none() => self.taken.clear(),
            Event::Heard(FromServer::Filed { image, .. } | FromServer::Discarded { image }) => drop(self.released.insert(*image)),
            Event::Person(Person::GiveUp) => {
                let lost = self.machine.images.iter().filter(|(_, h)| h.at == At::Memory).map(|(k, _)| *k);
                if self.machine.run.is_some() {
                    let lost: Vec<ImageKey> = lost.collect();
                    self.lost.extend(lost.iter().filter_map(|k| self.exposed.get(k)));
                    self.released.extend(lost);
                }
            }
            Event::Heard(FromServer::Noted { note }) => {
                let note = self.machine.notes.get(note).filter(|h| h.what.what != What::Enabled);
                self.audited.extend(note.map(|h| h.what.take));
            }
            _ => {}
        }
        let now = Now { at: 1, is_sure: true, notes: [self.random.key(), self.random.key()] };
        for action in self.machine.on(event, &now) {
            self.act(action);
        }
        self.is_wished = was_wished;
        self.has_looked = !self.is_failed() && (self.has_looked || may_pass);
        self.seen[2] += u32::from(matches!(self.machine.state().is, Is::EndWaits { asked: false }));
        for (image, part) in &self.arrived {
            if self.released.contains(image) {
                continue;
            }
            let held = self.machine.images.get(image).expect("no image is lost");
            assert!(!held.is_done);
            assert_eq!(held.what.patient, Some(self.patients[part]), "an image stays with the patient it was taken of");
        }
        for take in &self.lost {
            let is_noted = self.audited.contains(take) || self.machine.notes.values().any(|h| h.what.take == *take && !h.is_done);
            assert!(is_noted, "an exposure of take {take} is nowhere, and nobody knows of it");
        }
    }

    fn act(&mut self, action: Action) {
        let is_safe = |world: &Self, k: &ImageKey| world.disk.contains(k) || world.released.contains(k);
        match action {
            Action::Open(part, _) => {
                assert!(self.parts.is_empty(), "one part at a time");
                self.parts.insert(part, Part::default());
                self.patients.insert(part, self.patient);
            }
            Action::Take(part, take, how) => {
                assert!(self.has_looked, "nothing is made ready after a failure until somebody has looked");
                assert!(self.arrived.keys().all(|k| is_safe(self, k)), "no exposure while an image is only in memory");
                let has_record = self.notes.values().any(|n| n.what == What::Enabled && n.take == take);
                assert!(how.again || has_record, "no exposure without a record on the disk");
                let slot = self.machine.run.as_ref().and_then(|r| r.take.as_ref()).and_then(|t| t.slot);
                assert!(how.again || slot.is_none_or(|slot| !self.taken.contains(&slot.number)), "no second exposure for an image that is here");
                self.seen[1] += u32::from(how.again);
                let now = self.parts.get_mut(&part).expect("a part that runs");
                assert!(now.take.is_none() && !now.is_closing, "one take at a time");
                let is_safe = self.random.is_one_in(3);
                *now = Part { take: Some(take), is_again: how.again, is_safe, ..Part::default() };
            }
            Action::Stop(part, take, _) => {
                let Some(now) = self.parts.get_mut(&part) else { return };
                if now.take == Some(take) {
                    assert!(self.is_wished || (now.is_safe && now.is_ready), "nobody else disables a source that may lose an exposure by it");
                    now.is_stopped = true;
                }
            }
            Action::Close(part) => {
                if let Some(now) = self.parts.get_mut(&part) {
                    assert!(now.take.is_none(), "closed only when no take runs");
                    now.is_closing = true;
                }
            }
            Action::Kill(part) => {
                assert!(self.is_wished, "what it may hold is lost, so a person decides");
                self.seen[3] += 1;
                self.dies(part);
            }
            Action::GotIt(image) => {
                assert!(is_safe(self, &image), "the source may forget only what is safe");
                self.parts.values_mut().filter(|p| p.given == Some(image)).for_each(|p| p.given = None);
            }
            Action::LetGo(image) => {
                assert!(self.released.contains(&image), "only a person gives an image up");
                self.parts.values_mut().filter(|p| p.given == Some(image)).for_each(|p| p.given = None);
            }
            Action::Store(image) => {
                if !image.is_unassigned {
                    // It may come twice, when the first writing failed.
                    assert_eq!(*self.filled.entry(image.take).or_insert(image.image), image.image, "one image for a take");
                    // Also with rows missing it has its slot, which then is taken as any other's.
                    self.seen[5] += u32::from(image.samples.missing() != Some(0));
                    // Ordered once more already, before its image came.
                    let is_next = |slot: &Slot| self.machine.run.as_ref().is_some_and(|r| r.next.contains(slot));
                    self.taken.extend(image.slot.filter(|slot| !is_next(slot)).map(|slot| slot.number));
                }
                self.writing.insert(image.image);
            }
            Action::Delete(image) => {
                assert!(self.released.contains(&image), "only what is filed or discarded is deleted");
                self.disk.remove(&image);
            }
            Action::Upload(image, _) => assert!(self.arrived.contains_key(&image)),
            Action::Say(FromHelper::Image(image)) => drop(self.known.insert(image.image)),
            Action::Say(FromHelper::Waiting { images, notes, .. }) => {
                self.known.extend(images.iter().map(|i| i.image));
                assert!(notes.iter().all(|n| n.what != What::Enabled));
            }
            Action::Say(FromHelper::Note(note)) => assert_ne!(note.what, What::Enabled),
            Action::StoreNote(note) => drop(self.notes_writing.insert(note.note, note)),
            Action::DeleteNote(note) => {
                self.notes.remove(&note);
                self.on(Event::Store(Store::NoteDeleted(note)));
            }
            Action::NotYet(_) | Action::Say(_) | Action::RestartClock => {}
        }
    }

    fn step(&mut self) {
        match self.random.below(20) {
            0..10 => self.sensor(),
            10..16 => self.disk(),
            16 | 17 => self.server(),
            18 => self.person(),
            _ if self.random.is_one_in(40) && !self.is_kind => self.power_cut(),
            _ => {}
        }
    }

    /// The program of the part is gone. What the pipe's talk makes of it: the end of the take, and then the part's.
    fn dies(&mut self, part: u64) {
        let Some(now) = self.parts.remove(&part) else { return };
        if let Some(take) = now.take {
            // A part of the image may have come over. Else it is nowhere.
            let has_rest = self.random.is_one_in(4);
            self.lost.extend((now.is_exposed && !has_rest).then_some(take));
            if has_rest {
                // A part of an image was on its way.
                let samples = Samples { rows: 3, ..arrived(0).samples };
                let arrived = Arrived { samples, ..self.image(if now.is_again { ImageKind::Again } else { ImageKind::Asked }) };
                self.arrived.insert(arrived.image, part);
                self.exposed.extend((!now.is_again).then_some((arrived.image, take)));
                self.on(Event::Sensor(part, Sensor::Image(take, arrived)));
            }
            self.on(Event::Sensor(part, Sensor::Ended(take, ended(WhyEnded::SourceGone, now.images, true))));
        }
        self.on(Event::Sensor(part, Sensor::Gone));
    }

    /// Something that the sensor part may say in the state it is in.
    fn sensor(&mut self) {
        let Some((&part, _)) = self.parts.iter().next() else { return };
        if !self.is_kind && self.random.is_one_in(40) {
            return self.dies(part);
        }
        let is_opened = self.machine.part.as_ref().is_some_and(|p| p.is_open);
        let (chance, is_bad) = (self.random.below(12), !self.is_kind && self.random.is_one_in(6));
        let now = self.parts.get_mut(&part).expect("it is there");
        if now.is_hanging {
            // It comes back sometimes.
            now.is_hanging = !(self.is_kind || chance == 0);
            return self.on(Event::Sensor(part, Sensor::Silent));
        }
        let Some(take) = now.take else {
            if now.is_closing {
                return self.dies(part);
            }
            if !is_opened {
                let says = if is_bad { Sensor::NotOpened(Failure::NoSensor, None) } else { Sensor::Opened(opened()) };
                self.on(Event::Sensor(part, says));
            }
            return;
        };
        let says = match chance {
            0 if is_bad => {
                now.is_hanging = true;
                Sensor::Silent
            }
            0..3 => {
                now.is_ready = true;
                Sensor::State(take, pipe::State::Ready { safe: now.is_safe })
            }
            3 if is_bad => Sensor::State(take, pipe::State::SensorAway),
            3 => {
                now.is_exposed |= !now.is_again && now.given.is_none() && now.images < 3;
                Sensor::State(take, pipe::State::Receiving)
            }
            // Nonsense: about a take that is long over, or never was.
            4 if is_bad => Sensor::State(self.random.below(50) + self.machine.takes + 1, pipe::State::Receiving),
            4..8 if now.given.is_none() && now.images < 3 => {
                now.images += 1;
                now.is_exposed = false;
                let kind = match now {
                    Part { is_again: true, .. } => ImageKind::Again,
                    Part { is_stopped: true, .. } => ImageKind::Late,
                    Part { images: 1, .. } => ImageKind::Asked,
                    _ => ImageKind::Extra,
                };
                let mut image = self.image(kind);
                if is_bad {
                    image.samples.rows -= 1;
                }
                self.parts.get_mut(&part).expect("it is there").given = Some(image.image);
                self.arrived.insert(image.image, part);
                self.exposed.extend((kind != ImageKind::Again).then_some((image.image, take)));
                Sensor::Image(take, image)
            }
            8..12 if now.given.is_none() && (now.images > 0 || now.is_stopped || is_bad || now.is_again) => {
                let why = match (now.is_stopped, now.images, now.is_again) {
                    _ if is_bad => {
                        [WhyEnded::TransferFailed, WhyEnded::LayoutUnusable, WhyEnded::ClosedByPerson, WhyEnded::Error, WhyEnded::NotConnected]
                            [self.random.below(5) as usize]
                    }
                    (true, ..) => WhyEnded::Stopped,
                    (_, 0, true) => WhyEnded::NothingToGiveAgain,
                    _ => WhyEnded::Delivered,
                };
                let images = now.images;
                self.lost.extend(now.is_exposed.then_some(take));
                *now = Part { is_closing: now.is_closing, ..Part::default() };
                let may_hold = is_bad && self.random.is_one_in(2);
                Sensor::Ended(take, ended(why, images, may_hold))
            }
            _ => return,
        };
        self.on(Event::Sensor(part, says));
    }

    fn image(&mut self, kind: ImageKind) -> Arrived {
        Arrived { image: self.random.key(), kind, ..arrived(0) }
    }

    fn disk(&mut self) {
        while let Some((key, note)) = self.notes_writing.pop_first() {
            if !self.is_kind && self.random.is_one_in(8) {
                self.on(Event::Store(Store::NoteNotStored(key)));
            } else {
                self.notes.insert(key, note);
                self.on(Event::Store(Store::NoteStored(key)));
            }
        }
        let Some(image) = self.writing.pop_first() else { return };
        if !self.is_kind && self.random.is_one_in(5) {
            self.on(Event::Store(Store::NotStored(image)));
        } else {
            self.disk.insert(image);
            self.on(Event::Store(Store::Stored(image)));
        }
    }

    fn server(&mut self) {
        self.no += 1;
        let no = self.no;
        let series = self.series.unwrap_or(key(0));
        let known = self.known.iter().nth(self.random.below(1 + self.known.len() as u64) as usize).copied();
        let event = match (self.random.below(12), known) {
            (0..3, _) => return self.begin(),
            (3, _) => Event::Disconnected,
            (4, _) => Event::Connected,
            (5 | 6, Some(image)) => Event::Heard(FromServer::Filed { image, document: 1 }),
            (7, Some(image)) => Event::Heard(FromServer::Send { image, ticket: [5; 32] }),
            (8, _) => Event::Heard(FromServer::Again { series, no, how: self.how() }),
            (9, _) => Event::Heard(FromServer::Stop { series, no, why: if self.random.is_one_in(3) { Stop::End } else { Stop::PageLeft } }),
            (10, _) => match self.machine.notes.keys().next() {
                Some(note) => Event::Heard(FromServer::Noted { note: *note }),
                None => return,
            },
            _ => {
                let take = self.machine.takes - self.random.below(2).min(self.machine.takes);
                let next = (0..self.random.below(4)).map(|n| slot(n as u16 + 1)).collect();
                Event::Heard(FromServer::Target { series, no, take, next, at_once: self.random.is_one_in(2) })
            }
        };
        self.on(event);
    }

    fn how(&mut self) -> Again {
        [Again::GoOn, Again::GoOn, Again::SameImage, Again::EndPart][self.random.below(4) as usize]
    }

    fn begin(&mut self) {
        if self.machine.run.is_some() || self.machine.part.is_some() {
            return;
        }
        let series = self.random.key();
        self.patient += 1;
        self.has_looked = true;
        let mut start = Start { series, no: self.no, ..start(1, self.patient, self.random.below(5) as u16) };
        let extras = self.random.is_one_in(2);
        start.mount.iter_mut().for_each(|mount| mount.extras = extras);
        self.series = Some(series);
        self.on(Event::Start(Box::new(start), MIN_FREE));
    }

    fn person(&mut self) {
        let was_failed = self.is_failed();
        let event = match self.random.below(8) {
            0..5 => Event::Person(Person::Again(self.how())),
            5 if self.random.is_one_in(4) => Event::Person(Person::GiveUp),
            6 if self.random.is_one_in(4) => Event::Person(Person::End),
            7 if self.random.is_one_in(20) => Event::WindowsEnds,
            _ => Event::Unused,
        };
        self.on(event);
        self.seen[0] += u32::from(was_failed && !self.is_failed());
    }

    /// Everything that isn't on the disk is gone. What was under way then is known from the records.
    fn power_cut(&mut self) {
        self.seen[4] += 1;
        let open: Vec<u64> = self.parts.values().filter(|p| p.take.is_some() && !p.is_again && p.images == 0).filter_map(|p| p.take).collect();
        self.lost.extend(self.parts.values().filter(|p| p.is_exposed).filter_map(|p| p.take));
        self.parts.clear();
        self.writing.clear();
        self.notes_writing.clear();
        let (disk, released) = (&self.disk, &self.released);
        let is_here = |k: &ImageKey| disk.contains(k) || released.contains(k);
        self.lost.extend(self.arrived.keys().filter(|k| !is_here(k)).filter_map(|k| self.exposed.get(k)));
        self.arrived.retain(|k, _| is_here(k));
        let held = |k: &ImageKey| disk.contains(k) && !released.contains(k);
        let images: Vec<Image> = self.machine.images.iter().filter(|(k, _)| held(k)).map(|(_, h)| h.what.clone()).collect();
        let notes: Vec<Note> = self.notes.values().cloned().collect();
        for take in open {
            assert!(notes.iter().any(|n| n.take == take), "an exposure may have been under way, and there is a trace of it");
        }
        let (takes, parts) = (self.machine.takes, self.machine.parts);
        // The numbers go on, so that this world's own lists stay right.
        self.machine = Machine { takes, parts, ..Machine::new(images, notes) };
        self.series = None;
        self.has_looked = true;
        self.on(Event::Connected);
    }
}

#[test]
fn no_order_of_events_loses_an_image_or_gives_it_to_another() {
    let (mut images, mut released, mut lost, mut seen) = (0, 0, 0, [0; 6]);
    let seeds = std::env::var("HELPER_ORDERS").ok().and_then(|n| n.parse().ok()).unwrap_or(4000);
    for seed in 0..seeds {
        let _named = Seed(seed);
        let mut world = World::new(seed);
        for _ in 0..400 {
            world.step();
        }
        images += world.arrived.len();
        released += world.released.len();
        lost += world.lost.len();
        seen.iter_mut().zip(world.seen).for_each(|(all, n)| *all += n);
        // When everything works again, the end is reached from wherever it was.
        world.is_kind = true;
        for n in 0..4000 {
            if world.machine.may_end() {
                break;
            }
            world.sensor();
            world.disk();
            if world.is_failed() {
                world.on(Event::Person(Person::Again(Again::GoOn)));
            } else if n % 10 == 0 {
                world.on(Event::Person(Person::End));
            }
            if world.machine.run.is_none() {
                world.on(Event::Connected);
            }
        }
        assert!(world.machine.may_end(), "seed {seed}: {:?}", world.machine);
        assert!(world.arrived.keys().all(|k| world.disk.contains(k) || world.released.contains(k)), "seed {seed}");
    }
    // It tried what it is for.
    let counts = format!("{images} images, {released} released, {lost} lost, {seen:?}");
    println!("{counts}");
    assert!(images > 20_000 && released > 2_000 && lost > 1_000 && seen.iter().all(|n| *n > 200), "{counts}");
}
