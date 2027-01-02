// SPDX-License-Identifier: AGPL-3.0-or-later
//! Each line of docs/helper.md, "When something fails", that the states decide; and in `random` long random orders of events.
use super::*;
use helper_protocol::{
    Key, Role, Tested,
    pipe::{Black, ByteOrder, Opened, Said, Source},
};

mod random;

fn key<T>(n: u8) -> Key<T> {
    Key::from_random([n; 16])
}

fn slot(number: u16) -> Slot {
    Slot { item: 100 + u64::from(number), number, bits: 16 }
}

fn device() -> Device {
    let settings = pipe::Device {
        source: "Made-up Sensor".into(),
        safe_capability: Some(0x8001),
        again_capability: Some(0x8002),
        background_capability: None,
        display_item: None,
        finishing_codes: vec![],
        own_capability: None,
        own: vec![],
        reports: false,
        byte_order: ByteOrder::Little,
        window: true,
    };
    let tested = Some(Tested { version: "1.0".into(), version_text: String::new(), bits: 16 });
    Device { device: 4, is_32_bit: false, settings, tested }
}

/// A series for this patient over so many slots; 0 is a series of single images.
fn start(series: u8, patient: u64, slots: u16) -> Start {
    let mount = (slots > 0).then(|| Mount { mount: 55, of: slots, next: (1..=slots).map(slot).collect(), extras: false });
    Start {
        series: key(series),
        no: 1,
        valid_until: 1000,
        device: device(),
        patient: Some(patient),
        mount,
        bits: 8,
        user: 3,
        provider: None,
        shown: Shown { patient: "Anna Sample".into(), ..Shown::default() },
    }
}

fn arrived(image: u8) -> Arrived {
    let samples = Samples {
        width: 10,
        height: Some(10),
        rows: 10,
        gaps: vec![],
        bits_per_sample: 16,
        bits_per_point: 16,
        black: Black::Lowest,
        byte_order: ByteOrder::Little,
        per_meter: None,
        display: None,
    };
    Arrived { image: key(image), kind: ImageKind::Asked, samples, files: vec![File { role: Role::Picture, bytes: 200, sha256: [1; 32] }] }
}

fn opened() -> Opened {
    let source = Source { name: "Made-up Sensor".into(), maker: "Nobody".into(), version: "1.0".into() };
    let (version_text, depths) = (String::new(), vec![8, 16]);
    Opened { source, version_text, depths, knows_safe: true, knows_again: true, reports: false, without_window: false }
}

fn ended(why: WhyEnded, images: u32, may_hold: bool) -> Ended {
    Ended { why, said: Said { code: Some(7), text: String::new() }, images, may_hold, bits: None, lower: String::new() }
}

/// A machine, and the numbers that count on by themselves.
struct Bench {
    machine: Machine,
    notes: u8,
    no: u64,
}

impl Bench {
    fn new() -> Self {
        let mut bench = Self { machine: Machine::default(), notes: 100, no: 1 };
        bench.on(Event::Connected);
        bench
    }

    /// The disk writes every note at once; what comes of that is among the actions.
    fn on(&mut self, event: Event) -> Vec<Action> {
        let mut actions = self.only(event);
        for i in 0.. {
            match actions.get(i) {
                Some(Action::StoreNote(note)) => {
                    let more = self.only(Event::Store(Store::NoteStored(note.note)));
                    actions.extend(more);
                }
                Some(Action::DeleteNote(note)) => {
                    let more = self.only(Event::Store(Store::NoteDeleted(*note)));
                    actions.extend(more);
                }
                Some(_) => {}
                None => break,
            }
        }
        actions
    }

    fn only(&mut self, event: Event) -> Vec<Action> {
        self.notes += 2;
        self.machine.on(event, &Now { at: 500, is_sure: true, notes: [key(self.notes), key(self.notes + 1)] })
    }

    fn sensor(&mut self, says: Sensor) -> Vec<Action> {
        self.on(Event::Sensor(self.machine.parts, says))
    }

    fn state_of(&mut self, take: u64, state: pipe::State) -> Vec<Action> {
        self.sensor(Sensor::State(take, state))
    }

    fn image(&mut self, take: u64, image: u8) -> Vec<Action> {
        self.sensor(Sensor::Image(take, arrived(image)))
    }

    fn ended(&mut self, take: u64, why: WhyEnded, images: u32, may_hold: bool) -> Vec<Action> {
        self.sensor(Sensor::Ended(take, ended(why, images, may_hold)))
    }

    fn stored(&mut self, image: u8) -> Vec<Action> {
        self.on(Event::Store(Store::Stored(key(image))))
    }

    fn target(&mut self, take: u64, next: &[u16], at_once: bool) -> Vec<Action> {
        self.no += 1;
        let next = next.iter().map(|n| slot(*n)).collect();
        self.on(Event::Heard(FromServer::Target { series: key(1), no: self.no, take, next, at_once }))
    }

    fn stop(&mut self, why: Stop) -> Vec<Action> {
        self.no += 1;
        self.on(Event::Heard(FromServer::Stop { series: key(1), no: self.no, why }))
    }

    fn again(&mut self, how: Again) -> Vec<Action> {
        self.on(Event::Person(Person::Again(how)))
    }

    /// The first series, with the source enabled for its first slot.
    fn ready(slots: u16, safe: bool) -> Self {
        let mut bench = Self::new();
        assert!(bench.on(Event::Start(Box::new(start(1, 912, slots)), MIN_FREE)).contains(&Action::Open(1, device())));
        assert!(takes(&bench.sensor(Sensor::Opened(opened()))) == [1]);
        assert_eq!(bench.is(), Is::Opening);
        bench.state_of(1, pipe::State::Ready { safe });
        assert_eq!(bench.is(), Is::Ready { says_so: false });
        bench
    }

    /// The same, and it goes on beside the mount after the last slot.
    fn with_extras(slots: u16, safe: bool) -> Self {
        let mut bench = Self::new();
        let mut start = start(1, 912, slots);
        start.mount.as_mut().expect("a mount").extras = true;
        bench.on(Event::Start(Box::new(start), MIN_FREE));
        bench.sensor(Sensor::Opened(opened()));
        bench.state_of(1, pipe::State::Ready { safe });
        bench
    }

    /// An exposure for this take, until the image is on the disk and the source is done.
    fn expose(&mut self, take: u64, image: u8) -> Vec<Action> {
        self.state_of(take, pipe::State::Ready { safe: false });
        self.state_of(take, pipe::State::Receiving);
        assert_eq!(self.is(), Is::Receiving);
        self.image(take, image);
        assert_eq!(self.is(), Is::Storing);
        let mut actions = self.stored(image);
        assert!(actions.contains(&Action::GotIt(key(image))));
        actions.extend(self.ended(take, WhyEnded::Delivered, 1, false));
        actions
    }

    fn is(&self) -> Is {
        self.machine.state().is
    }

    fn slot(&self) -> Option<u16> {
        self.machine.state().slot.map(|s| s.number)
    }

    /// The image as it is held.
    fn held(&self, image: u8) -> &Image {
        &self.machine.images[&key(image)].what
    }

    /// The notes for the audit trail, without the record of a take that runs.
    fn noted(&self) -> Vec<What> {
        self.machine.notes.values().map(|h| h.what.what).filter(|w| *w != What::Enabled).collect()
    }

    fn records(&self) -> usize {
        self.machine.notes.values().filter(|h| h.what.what == What::Enabled && !h.is_done).count()
    }
}

/// The takes among these actions.
fn takes(actions: &[Action]) -> Vec<u64> {
    actions.iter().filter_map(|a| if let Action::Take(_, take, _) = a { Some(*take) } else { None }).collect()
}

/// Why it failed, and "may be exposed", "may hold an image", "can be asked again".
fn failed(is: Is) -> (Failure, [bool; 3]) {
    match is {
        Is::Failed { why, may_be_exposed, may_hold, can_ask_again, .. } => (why, [may_be_exposed, may_hold, can_ask_again]),
        other => panic!("{other:?} is no failure"),
    }
}

#[test]
fn a_series_from_start_to_end() {
    let mut b = Bench::ready(2, false);
    assert_eq!(b.slot(), Some(1));
    let actions = b.expose(1, 1);
    assert!(actions.iter().any(|a| matches!(a, Action::Say(FromHelper::Image(i)) if i.slot == Some(slot(1)) && !i.is_unassigned)));
    assert_eq!(takes(&actions), [2]);
    b.expose(2, 2);
    assert_eq!(b.is(), Is::AllTaken);
    assert!(b.stop(Stop::End).contains(&Action::Close(1)), "nothing is enabled, so nobody is asked twice");
    assert_eq!(b.is(), Is::Stopping);
    b.sensor(Sensor::Gone);
    assert_eq!(b.is(), Is::Idle);
    assert!(b.machine.shown().is_none() && b.machine.may_end() && b.machine.notes.is_empty());
    assert_eq!(b.machine.waiting(), 2, "nobody has filed them");
    let actions = b.on(Event::Heard(FromServer::Filed { image: key(1), document: 8001 }));
    assert!(actions.contains(&Action::Delete(key(1))));
    assert_eq!(b.machine.waiting(), 1);
}

#[test]
fn single_images_go_on_until_the_end() {
    let mut b = Bench::ready(0, false);
    for n in 1..=5 {
        assert_eq!(takes(&b.expose(n, n as u8)), [n + 1]);
        assert_eq!((b.held(n as u8).slot, b.held(n as u8).is_unassigned), (None, false));
    }
}

#[test]
fn no_source_is_enabled_before_its_record_is_on_the_disk() {
    let mut b = Bench::new();
    b.on(Event::Start(Box::new(start(1, 912, 2)), MIN_FREE));
    let actions = b.only(Event::Sensor(1, Sensor::Opened(opened())));
    let record = actions.iter().find_map(|a| if let Action::StoreNote(n) = a { Some(n.clone()) } else { None }).expect("a record");
    assert_eq!((record.what, record.take, record.slot, record.patient), (What::Enabled, 1, Some(slot(1)), Some(912)));
    assert!(takes(&actions).is_empty() && !actions.iter().any(|a| matches!(a, Action::Say(FromHelper::Note(_)))), "nobody is told of it");
    // The disk is full: no exposure.
    let mut full = b.only(Event::Store(Store::NoteNotStored(record.note)));
    assert!(takes(&full).is_empty());
    assert_eq!(failed(b.is()), (Failure::DiskFull, [false, false, true]));
    full = b.again(Again::GoOn);
    assert_eq!((takes(&full), b.slot()), (vec![2], Some(1)));
    assert_eq!(b.records(), 1);
    // With the image on the disk it isn't needed any more, and there is always one while the source is enabled.
    b.image(2, 1);
    assert_eq!(b.records(), 1);
    b.stored(1);
    assert_eq!(b.records(), 1, "a second one may be on its way");
    b.only(Event::Sensor(1, Sensor::Ended(2, ended(WhyEnded::Delivered, 1, false))));
    assert_eq!(b.records(), 1, "that of the next take");
}

#[test]
fn the_helper_dies_while_the_sensor_is_ready() {
    let mut b = Bench::ready(2, false);
    let record = b.machine.notes.values().next().expect("a record").what.clone();
    let mut later = Bench { machine: Machine::new(vec![], vec![record.clone()]), notes: 200, no: 1 };
    let actions = later.only(Event::Connected);
    let note = Note { what: What::HelperEnded, ..record.clone() };
    assert_eq!(actions[0], Action::Say(FromHelper::Waiting { images: vec![], notes: vec![note.clone()], more: false }));
    assert!(actions.contains(&Action::StoreNote(note)), "under the same key");
    // The image is on the disk and the take wasn't over: a second one may have been on its way, and nobody else would know of it.
    b.image(1, 1);
    let image = b.held(1).clone();
    let mut later = Bench { machine: Machine::new(vec![image.clone()], vec![record.clone()]), notes: 200, no: 1 };
    let actions = later.only(Event::Connected);
    assert_eq!(
        actions[0],
        Action::Say(FromHelper::Waiting { images: vec![image], notes: vec![Note { what: What::HelperEnded, ..record }], more: false })
    );
}

#[test]
fn the_source_hears_got_it_only_when_the_image_is_on_the_disk() {
    let mut b = Bench::ready(2, false);
    let actions = b.image(1, 1);
    assert!(matches!(actions[0], Action::Store(_)));
    assert!(!actions.iter().any(|a| matches!(a, Action::GotIt(_) | Action::Take(..))));
    let actions = b.stored(1);
    assert!(actions.contains(&Action::GotIt(key(1))) && takes(&actions).is_empty(), "the source isn't done yet");
    assert_eq!(b.is(), Is::Storing);
    assert_eq!(takes(&b.ended(1, WhyEnded::Delivered, 1, false)), [2]);
}

#[test]
fn the_depth_is_decided_before_the_enable() {
    let depth = |change: fn(&mut Start), opened: Opened| {
        let mut b = Bench::new();
        let mut start = start(1, 912, 1);
        change(&mut start);
        b.on(Event::Start(Box::new(start), MIN_FREE));
        let actions = b.sensor(Sensor::Opened(opened));
        let take = actions.iter().find_map(|a| if let Action::Take(_, _, take) = a { Some(*take) } else { None }).expect("a take");
        (take.bits, b.machine.state().is_test_due)
    };
    assert_eq!(depth(|_| {}, opened()), (16, false));
    assert_eq!(depth(|s| s.mount.iter_mut().for_each(|m| m.next[0].bits = 8), opened()), (8, false), "a slot without teeth");
    assert_eq!(depth(|s| s.mount = None, opened()), (8, false), "single images");
    assert_eq!(depth(|s| s.device.tested.iter_mut().for_each(|t| t.bits = 14), opened()), (14, false));
    let other = Opened { source: Source { version: "1.1".into(), ..opened().source }, ..opened() };
    assert_eq!(depth(|_| {}, other.clone()), (8, true), "another driver than the one of the test image");
    assert_eq!(depth(|s| s.device.tested = None, opened()), (8, false), "no test image, whatever the server says");
    let test = |s: &mut Start| (s.patient, s.mount, s.device.tested, s.bits) = (None, None, None, 16);
    assert_eq!(depth(test, other), (16, false), "the test image itself");
    // What can't be read isn't asked for again.
    let mut b = Bench::ready(2, false);
    b.ended(1, WhyEnded::LayoutUnusable, 0, false);
    assert_eq!(failed(b.is()), (Failure::Unreadable, [true, false, true]));
    assert!(b.again(Again::GoOn).contains(&Action::Take(1, 2, pipe::Take { bits: 8, again: false })));
}

#[test]
fn no_series_begins_twice_too_late_beside_another_or_on_a_full_disk() {
    let mut b = Bench::new();
    let refused = |actions: Vec<Action>, series, why| assert_eq!(actions, [Action::Say(FromHelper::Refused { series: key(series), why })]);
    refused(b.on(Event::Start(Box::new(start(1, 912, 1)), MIN_FREE - 1)), 1, Refused::DiskFull);
    let late = Start { valid_until: 499, ..start(1, 912, 1) };
    refused(b.on(Event::Start(Box::new(late), MIN_FREE)), 1, Refused::TooLate);
    let mut b = Bench::ready(1, true);
    assert_eq!(b.on(Event::Start(Box::new(start(1, 912, 1)), MIN_FREE)), [], "the same message twice");
    refused(b.on(Event::Start(Box::new(start(2, 913, 1)), MIN_FREE)), 2, Refused::Busy);
    b.stop(Stop::End);
    b.ended(1, WhyEnded::Stopped, 0, false);
    refused(b.on(Event::Start(Box::new(start(2, 913, 1)), MIN_FREE)), 2, Refused::Busy);
    b.sensor(Sensor::Gone);
    assert_eq!(b.on(Event::Start(Box::new(start(1, 912, 1)), MIN_FREE)), [], "a series that is over");
    assert_eq!(b.is(), Is::Idle);
}

#[test]
fn the_cable_is_pulled_before_the_exposure() {
    // The source says so when it is opened, or when it is to be enabled.
    let mut b = Bench::new();
    b.on(Event::Start(Box::new(start(1, 912, 1)), MIN_FREE));
    assert!(b.sensor(Sensor::NotOpened(Failure::NoSensor, Some(5))).contains(&Action::Close(1)));
    assert_eq!(failed(b.is()), (Failure::NoSensor, [false, false, false]));
    assert!(!b.again(Again::GoOn).iter().any(|a| matches!(a, Action::Open(..))), "the first part isn't gone yet");
    assert!(b.sensor(Sensor::Gone).contains(&Action::Open(2, device())));
    assert_eq!(takes(&b.sensor(Sensor::Opened(opened()))), [1]);
    b.ended(1, WhyEnded::NotConnected, 0, false);
    assert_eq!(failed(b.is()), (Failure::NoSensor, [false, false, true]));
    assert_eq!((b.noted(), b.records()), (vec![], 0), "there was no exposure");
    assert_eq!((takes(&b.again(Again::GoOn)), b.slot()), (vec![2], Some(1)));
}

#[test]
fn a_driver_that_crashes_while_it_is_opened_is_not_started_for_ever() {
    let mut b = Bench::new();
    b.on(Event::Start(Box::new(start(1, 912, 1)), MIN_FREE));
    assert!(!b.sensor(Sensor::Gone).iter().any(|a| matches!(a, Action::Open(..))));
    assert_eq!(failed(b.is()), (Failure::Crashed, [false, false, false]));
    assert!(b.again(Again::GoOn).contains(&Action::Open(2, device())));
}

#[test]
fn the_source_ends_without_an_image() {
    for (why, failure, exposed) in [
        (WhyEnded::ClosedWithReason, Failure::NoImage, true),
        (WhyEnded::Delivered, Failure::NoImage, true),
        (WhyEnded::Error, Failure::NoImage, true),
        (WhyEnded::TransferFailed, Failure::Broken, true),
        // A person closed its window: no alarm.
        (WhyEnded::ClosedByPerson, Failure::Closed, false),
        (WhyEnded::EnableRefused, Failure::NotOpened, false),
    ] {
        let mut b = Bench::ready(2, false);
        assert!(takes(&b.ended(1, why, 0, false)).is_empty(), "nothing is made ready by itself");
        assert_eq!(failed(b.is()), (failure, [exposed, false, true]), "{why:?}");
        assert_eq!(b.noted().len(), usize::from(exposed), "{why:?}");
        assert_eq!(b.records(), 0);
        let mut actions = b.again(Again::GoOn);
        if why == WhyEnded::Error {
            assert!(takes(&actions).is_empty(), "the source is opened anew");
            b.sensor(Sensor::Gone);
            actions = b.sensor(Sensor::Opened(opened()));
        }
        assert_eq!((takes(&actions), b.slot()), (vec![2], Some(1)), "the slot that has no image yet");
    }
    // Closed by a person while an image was under way is an alarm after all.
    let mut b = Bench::ready(2, false);
    b.state_of(1, pipe::State::Exposed);
    b.ended(1, WhyEnded::ClosedByPerson, 0, false);
    assert_eq!(failed(b.is()), (Failure::Closed, [true, false, true]));
    assert_eq!(b.noted(), [What::NoImage]);
}

#[test]
fn an_image_that_may_still_be_in_the_source_is_asked_for_without_an_exposure() {
    let mut b = Bench::ready(2, false);
    b.state_of(1, pipe::State::Receiving);
    b.ended(1, WhyEnded::TransferFailed, 0, true);
    assert_eq!(failed(b.is()), (Failure::Broken, [true, true, true]));
    assert_eq!(b.noted(), [What::Broken]);
    let actions = b.again(Again::SameImage);
    assert!(actions.contains(&Action::Take(1, 2, pipe::Take { bits: 16, again: true })));
    assert_eq!(b.records(), 0, "no exposure comes of it");
    // Two come, and nobody knows whose they are.
    b.state_of(2, pipe::State::Ready { safe: false });
    for image in [1, 2] {
        b.sensor(Sensor::Image(2, Arrived { kind: ImageKind::Again, ..arrived(image) }));
        b.stored(image);
        assert_eq!((b.held(image).slot, b.held(image).is_unassigned), (Some(slot(1)), true));
    }
    assert!(takes(&b.ended(2, WhyEnded::Delivered, 2, false)).is_empty());
    assert_eq!(failed(b.is()), (Failure::HandedOver, [true, false, true]));
    // Somebody has put one of them into slot 1, so the server's list goes on with slot 2.
    b.target(2, &[2], false);
    assert!(takes(&b.again(Again::GoOn)) == [3] && b.slot() == Some(2));

    // It has nothing. Then only an exposure is left.
    let mut b = Bench::ready(2, false);
    b.ended(1, WhyEnded::TransferFailed, 0, true);
    b.again(Again::SameImage);
    b.ended(2, WhyEnded::NothingToGiveAgain, 0, false);
    assert_eq!(failed(b.is()), (Failure::NothingToGive, [true, false, false]));
    assert!(takes(&b.again(Again::SameImage)).is_empty());
    assert!(takes(&b.again(Again::GoOn)) == [3] && b.slot() == Some(1));
    // A source that can't do it is never asked.
    let mut b = Bench::new();
    let mut plain = start(1, 912, 1);
    plain.device.settings.again_capability = None;
    b.on(Event::Start(Box::new(plain), MIN_FREE));
    b.sensor(Sensor::Opened(opened()));
    b.ended(1, WhyEnded::TransferFailed, 0, true);
    assert_eq!(failed(b.is()), (Failure::Broken, [true, true, false]));
    assert!(takes(&b.again(Again::SameImage)).is_empty());
}

#[test]
fn an_image_with_rows_missing_goes_into_its_slot_and_the_next_one_into_the_next() {
    for height in [Some(11), None] {
        let mut b = Bench::ready(2, false);
        b.sensor(rows_missing(1, 1, height));
        assert!(takes(&b.ended(1, WhyEnded::Delivered, 1, false)).is_empty(), "not before it is on the disk");
        assert!(takes(&b.stored(1)) == [2] && b.slot() == Some(2), "the series goes on");
        assert_eq!((b.held(1).slot, b.held(1).is_unassigned), (Some(slot(1)), false));
        assert_eq!(b.noted(), [], "there is an image of that exposure");
        b.expose(2, 2);
        b.stored(2);
        assert_eq!((b.held(2).slot, b.held(2).is_unassigned), (Some(slot(2)), false));
    }
}

#[test]
fn a_source_that_may_hold_the_whole_image_is_looked_at_before_the_next_slot() {
    let mut b = Bench::ready(2, false);
    b.sensor(rows_missing(1, 1, Some(11)));
    b.stored(1);
    assert!(takes(&b.ended(1, WhyEnded::TransferFailed, 1, true)).is_empty());
    assert_eq!(failed(b.is()), (Failure::Incomplete, [true, true, true]));
    assert_eq!((b.held(1).slot, b.held(1).is_unassigned), (Some(slot(1)), false), "what came is filed meanwhile");
    // The slot has an image, so it isn't taken again by itself.
    assert!(takes(&b.again(Again::GoOn)) == [2] && b.slot() == Some(2));
}

fn rows_missing(take: u64, image: u8, height: Option<u32>) -> Sensor {
    Sensor::Image(take, Arrived { samples: Samples { height, ..arrived(image).samples }, ..arrived(image) })
}

#[test]
fn the_driver_crashes() {
    let mut b = Bench::ready(2, false);
    b.ended(1, WhyEnded::SourceGone, 0, true);
    b.sensor(Sensor::Gone);
    assert_eq!(failed(b.is()), (Failure::Crashed, [true, true, true]));
    assert_eq!(b.noted(), [What::PartEnded]);
    assert!(b.again(Again::GoOn).contains(&Action::Open(2, device())), "a new part");
    // What the old one still says is of no interest.
    b.on(Event::Sensor(1, Sensor::Opened(opened())));
    b.on(Event::Sensor(1, Sensor::Gone));
    assert_eq!(b.is(), Is::Opening);
    assert_eq!((takes(&b.sensor(Sensor::Opened(opened()))), b.slot()), (vec![2], Some(1)));
    // A program that is gone without a word is the same.
    b.sensor(Sensor::Gone);
    assert_eq!(failed(b.is()), (Failure::Crashed, [true, true, true]));
}

#[test]
fn a_driver_that_hangs_is_ended_only_by_a_person() {
    let mut b = Bench::ready(2, false);
    let actions = b.sensor(Sensor::Silent);
    assert!(!actions.iter().any(|a| matches!(a, Action::Kill(_) | Action::Close(_) | Action::Stop(..))));
    assert_eq!(failed(b.is()), (Failure::Silent, [true, true, false]));
    // It answers after all, with the image.
    b.state_of(1, pipe::State::Receiving);
    assert_eq!(b.is(), Is::Receiving);
    b.image(1, 1);
    b.stored(1);
    assert!(!b.held(1).is_unassigned);

    let mut b = Bench::ready(2, false);
    b.sensor(Sensor::Silent);
    assert!(b.again(Again::EndPart).contains(&Action::Kill(1)));
    b.ended(1, WhyEnded::SourceGone, 0, true);
    b.sensor(Sensor::Gone);
    assert_eq!((failed(b.is()).0, b.noted()), (Failure::Crashed, vec![What::PartEnded]));

    // "Try again" first asks it to stop; what comes then is looked at.
    let mut b = Bench::ready(2, false);
    b.sensor(Sensor::Silent);
    assert!(b.again(Again::GoOn).contains(&Action::Stop(1, 1, StopWhy::Person)));
    assert_eq!(b.is(), Is::Stopping);
    assert!(takes(&b.ended(1, WhyEnded::Stopped, 0, false)) == [2] && b.slot() == Some(1));
}

#[test]
fn a_slot_that_has_its_image_is_not_exposed_again_after_the_last_ones_were_asked_for() {
    // The program dies after the image is safe. Somebody asks for the last ones once more, and goes on.
    let mut b = Bench::ready(2, false);
    b.image(1, 1);
    b.stored(1);
    b.ended(1, WhyEnded::SourceGone, 1, true);
    b.sensor(Sensor::Gone);
    b.again(Again::SameImage);
    b.sensor(Sensor::Opened(opened()));
    b.state_of(2, pipe::State::Ready { safe: false });
    b.sensor(Sensor::Image(2, Arrived { kind: ImageKind::Again, ..arrived(2) }));
    b.stored(2);
    b.ended(2, WhyEnded::Delivered, 1, false);
    assert!(takes(&b.again(Again::GoOn)) == [3] && b.slot() == Some(2));
}

#[test]
fn the_record_of_a_take_stays_while_a_second_image_may_be_on_its_way() {
    let mut b = Bench::ready(1, false);
    b.image(1, 1);
    b.stored(1);
    let records = |b: &Bench| b.machine.notes.values().filter(|n| n.what.what == What::Enabled && !n.is_done).count();
    assert_eq!(records(&b), 1, "if the power goes off now, nobody knows of the second");
    b.image(1, 2);
    b.ended(1, WhyEnded::Delivered, 2, false);
    assert_eq!(records(&b), 1, "the second isn't on the disk yet");
    b.stored(2);
    assert_eq!(records(&b), 0);
}

#[test]
fn a_take_whose_source_may_hold_one_more_is_noted_though_its_image_is_safe() {
    let mut b = Bench::ready(2, false);
    b.image(1, 1);
    b.stored(1);
    let actions = b.ended(1, WhyEnded::SourceGone, 1, true);
    let noted = actions.iter().find_map(|a| if let Action::Say(FromHelper::Note(n)) = a { Some((n.what, n.take)) } else { None });
    assert_eq!(noted, Some((What::PartEnded, 1)));
    assert!(matches!(b.is(), Is::Failed { why: Failure::Crashed, .. }), "and somebody has to look");
    // Also if the source's own end is a good one, or one more was only announced.
    for (is_coming, may_hold, expected) in [(false, false, vec![]), (false, true, vec![What::NoImage]), (true, false, vec![What::NoImage])] {
        let mut b = Bench::ready(1, false);
        b.state_of(1, pipe::State::Receiving);
        b.image(1, 1);
        b.stored(1);
        if is_coming {
            b.state_of(1, pipe::State::Receiving);
        }
        b.ended(1, WhyEnded::Delivered, 1, may_hold);
        assert_eq!(b.noted(), expected, "{is_coming}, {may_hold}");
    }
}

#[test]
fn all_is_taken_also_if_the_program_died_after_the_last_image() {
    let mut b = Bench::ready(1, false);
    b.image(1, 1);
    b.stored(1);
    b.ended(1, WhyEnded::SourceGone, 1, true);
    b.sensor(Sensor::Gone);
    b.again(Again::GoOn);
    assert_eq!(b.is(), Is::AllTaken);
    b.on(Event::Person(Person::End));
    assert_eq!(b.is(), Is::Idle);
}

#[test]
fn a_sensor_that_is_unplugged_is_not_ready_until_it_is_back() {
    let mut b = Bench::ready(2, false);
    b.state_of(1, pipe::State::SensorAway);
    assert_eq!(failed(b.is()), (Failure::NoSensor, [false, false, false]));
    // That the program answers again says nothing about the sensor.
    b.state_of(1, pipe::State::Enabling);
    assert_eq!(failed(b.is()).0, Failure::NoSensor);
    b.state_of(1, pipe::State::SensorReady);
    assert_eq!(b.is(), Is::Ready { says_so: true });
    // "Try again" makes it ready anew, for the same slot.
    b.state_of(1, pipe::State::SensorAway);
    assert!(b.again(Again::GoOn).contains(&Action::Stop(1, 1, StopWhy::Person)));
    assert!(takes(&b.ended(1, WhyEnded::Stopped, 0, false)) == [2] && b.slot() == Some(1));

    // While the image is read out. If it comes after all, it is the slot's.
    let mut b = Bench::ready(2, false);
    b.state_of(1, pipe::State::Receiving);
    b.state_of(1, pipe::State::SensorAway);
    assert_eq!(failed(b.is()), (Failure::NoSensor, [true, true, false]));
    b.image(1, 1);
    b.stored(1);
    assert!(!b.held(1).is_unassigned);
    assert_eq!(takes(&b.ended(1, WhyEnded::Delivered, 1, false)), [2]);
}

#[test]
fn a_driver_that_crashes_between_two_slots_is_started_again_by_itself() {
    let mut b = Bench::ready(2, false);
    b.image(1, 1);
    b.stored(1);
    b.ended(1, WhyEnded::Delivered, 1, false);
    let mut b = Bench::ready(2, false);
    b.image(1, 1);
    b.ended(1, WhyEnded::Delivered, 1, false);
    b.sensor(Sensor::Gone);
    assert!(b.stored(1).contains(&Action::Open(2, device())));
    assert_eq!(takes(&b.sensor(Sensor::Opened(opened()))), [2]);
    assert_eq!((b.slot(), b.noted().len()), (Some(2), 0));
    // If it may hold one more, somebody looks first.
    b.image(2, 2);
    b.stored(2);
    b.ended(2, WhyEnded::SourceGone, 1, true);
    assert_eq!(failed(b.is()), (Failure::Crashed, [true, true, true]));
}

#[test]
fn what_was_stored_is_there_after_the_power_was_off() {
    let mut b = Bench::ready(1, false);
    b.expose(1, 1);
    let image = b.held(1).clone();
    let mut later = Bench { machine: Machine::new(vec![image.clone()], vec![]), notes: 200, no: 1 };
    assert_eq!(later.on(Event::Connected)[0], Action::Say(FromHelper::Waiting { images: vec![image], notes: vec![], more: false }));
    assert_eq!(later.on(Event::Heard(FromServer::Send { image: key(1), ticket: [5; 32] })), [Action::Upload(key(1), [5; 32])]);
}

#[test]
fn without_the_server_the_series_goes_on_and_nothing_new_is_lost() {
    let mut b = Bench::ready(3, false);
    assert_eq!(b.on(Event::Disconnected), []);
    for n in 1..=3 {
        let actions = b.expose(n, n as u8);
        assert!(!actions.iter().any(|a| matches!(a, Action::Say(_))));
    }
    assert_eq!(b.is(), Is::AllTaken);
    let actions = b.on(Event::Connected);
    assert!(matches!(&actions[0], Action::Say(FromHelper::Waiting { images, .. }) if images.len() == 3));
    assert!(matches!(&actions[1], Action::Say(FromHelper::State(s)) if s.is == Is::AllTaken));
    b.on(Event::Disconnected);
    b.on(Event::Person(Person::End));
    b.sensor(Sensor::Gone);
    assert_eq!((b.is(), b.machine.waiting()), (Is::Idle, 3));
}

#[test]
fn many_images_wait_in_several_messages() {
    let image = {
        let mut b = Bench::ready(0, false);
        b.expose(1, 1);
        b.held(1).clone()
    };
    let all: Vec<Image> = (0..250_u8).map(|n| Image { image: key(n), ..image.clone() }).collect();
    let keys = |images: &[Image]| images.iter().map(|i| i.image).collect::<std::collections::BTreeSet<_>>();
    let mut later = Bench { machine: Machine::new(all.clone(), vec![]), notes: 200, no: 1 };
    let said: Vec<(Vec<Image>, bool)> = later
        .on(Event::Connected)
        .into_iter()
        .filter_map(|a| match a {
            Action::Say(FromHelper::Waiting { images, more, .. }) => Some((images, more)),
            _ => None,
        })
        .collect();
    assert_eq!(said.iter().map(|(i, more)| (i.len(), *more)).collect::<Vec<_>>(), [(100, true), (100, true), (50, false)]);
    assert_eq!(keys(&said.into_iter().flat_map(|(i, _)| i).collect::<Vec<_>>()), keys(&all));
}

#[test]
fn only_filed_or_discarded_deletes_the_copy() {
    let mut b = Bench::ready(1, false);
    b.expose(1, 1);
    let image = key(1);
    for why in [helper_protocol::NotFiled::Later, helper_protocol::NotFiled::Person, helper_protocol::NotFiled::Damaged] {
        assert_eq!(b.on(Event::Heard(FromServer::NotFiled { image, why })), []);
    }
    // Nor does the disk's own word.
    b.on(Event::Store(Store::Deleted(image)));
    assert_eq!(b.machine.waiting(), 1);
    assert_eq!(b.on(Event::Heard(FromServer::Discarded { image })), [Action::Delete(image)]);
    // The answer came twice, and the file is asked for again.
    assert_eq!(b.on(Event::Heard(FromServer::Discarded { image })), [Action::Delete(image)]);
    assert_eq!(b.on(Event::Heard(FromServer::Send { image, ticket: [5; 32] })), [Action::Say(FromHelper::Gone { image })]);
    // It couldn't be deleted: tried again at the next connection, and never offered again.
    let actions = b.on(Event::Connected);
    let offers = |a: &Action| matches!(a, Action::Say(FromHelper::Waiting { images, .. }) if !images.is_empty());
    assert!(actions.contains(&Action::Delete(image)) && !actions.iter().any(offers));
    b.on(Event::Store(Store::Deleted(image)));
    assert_eq!(b.on(Event::Heard(FromServer::Filed { image, document: 1 })), []);
}

#[test]
fn an_image_that_was_filed_before_it_was_written_is_deleted_after_it() {
    let mut b = Bench::ready(1, false);
    b.image(1, 1);
    assert_eq!(b.on(Event::Heard(FromServer::Filed { image: key(1), document: 1 })), []);
    let actions = b.stored(1);
    assert!(actions.contains(&Action::GotIt(key(1))) && actions.contains(&Action::Delete(key(1))));
}

#[test]
fn nobody_disables_a_source_by_itself_that_may_lose_an_exposure_by_it() {
    let stops = |actions: &[Action]| actions.iter().any(|a| matches!(a, Action::Stop(..) | Action::Close(_) | Action::Kill(_)));
    for why in [Stop::PageLeft, Stop::SignedOut, Stop::Unused, Stop::Unknown] {
        let mut b = Bench::ready(2, false);
        assert!(!stops(&b.stop(why)));
        assert_eq!(b.is(), Is::EndWaits { asked: false });
        // What still comes waits for a person, and then the series is over by itself.
        b.image(1, 1);
        b.stored(1);
        assert_eq!((b.held(1).slot, b.held(1).is_unassigned), (Some(slot(1)), true), "{why:?}");
        let actions = b.ended(1, WhyEnded::Delivered, 1, false);
        assert!(actions.contains(&Action::Close(1)) && takes(&actions).is_empty());
        // Said to be safe: at once.
        let mut b = Bench::ready(2, true);
        assert!(b.stop(why).contains(&Action::Stop(1, 1, StopWhy::Series)));
        assert!(b.ended(1, WhyEnded::Stopped, 0, false).contains(&Action::Close(1)));
        b.sensor(Sensor::Gone);
        assert_eq!((b.is(), b.noted().len()), (Is::Idle, 0));
    }
    let mut b = Bench::ready(2, false);
    assert!(!stops(&b.on(Event::Unused)));
}

#[test]
fn a_person_presses_end_twice_while_the_source_waits() {
    let mut b = Bench::ready(2, false);
    b.stop(Stop::End);
    assert_eq!(b.is(), Is::EndWaits { asked: true });
    // "Wait until it appears": it does, and goes to its slot. Then the series is over.
    b.image(1, 1);
    b.stored(1);
    assert!(!b.held(1).is_unassigned);
    assert!(b.ended(1, WhyEnded::Delivered, 1, false).contains(&Action::Close(1)));

    let mut b = Bench::ready(2, false);
    b.on(Event::Person(Person::End));
    assert!(b.on(Event::Person(Person::End)).contains(&Action::Stop(1, 1, StopWhy::Person)));
    assert_eq!(b.is(), Is::Stopping);
    // One that comes after the stop never goes into a slot by itself.
    b.sensor(Sensor::Image(1, Arrived { kind: ImageKind::Late, ..arrived(1) }));
    b.ended(1, WhyEnded::Stopped, 1, false);
    assert_eq!(b.is(), Is::Storing, "not over before the image is on the disk");
    assert!(b.stored(1).contains(&Action::Close(1)));
    assert_eq!((b.held(1).slot, b.held(1).is_unassigned), (Some(slot(1)), true));
    b.sensor(Sensor::Gone);
    assert_eq!(b.is(), Is::Idle);

    // The source may hold one: said, and a third click ends it.
    let mut b = Bench::ready(2, false);
    b.stop(Stop::End);
    b.stop(Stop::End);
    b.ended(1, WhyEnded::Stopped, 0, true);
    assert_eq!(failed(b.is()), (Failure::NoImage, [true, true, true]));
    assert_eq!(b.noted(), [What::Stopped]);
    assert!(b.stop(Stop::End).contains(&Action::Close(1)));
}

#[test]
fn an_end_before_the_source_knows_of_the_take_enables_nothing() {
    let mut b = Bench::new();
    b.on(Event::Start(Box::new(start(1, 912, 2)), MIN_FREE));
    let record = match &b.only(Event::Sensor(1, Sensor::Opened(opened())))[..] {
        [Action::StoreNote(note), ..] => note.note,
        other => panic!("{other:?}"),
    };
    assert!(b.only(Event::Person(Person::End)).contains(&Action::Close(1)));
    assert_eq!(b.only(Event::Store(Store::NoteStored(record))), [Action::DeleteNote(record)]);
    // And one that comes while it is being enabled waits until it is known whether it is safe.
    for (safe, stops) in [(true, true), (false, false)] {
        let mut b = Bench::new();
        b.on(Event::Start(Box::new(start(1, 912, 2)), MIN_FREE));
        b.sensor(Sensor::Opened(opened()));
        assert!(!b.stop(Stop::PageLeft).iter().any(|a| matches!(a, Action::Stop(..))));
        let actions = b.state_of(1, pipe::State::Ready { safe });
        assert_eq!(actions.contains(&Action::Stop(1, 1, StopWhy::Series)), stops);
    }
}

#[test]
fn windows_does_not_wait() {
    for (safe, noted) in [(true, vec![]), (false, vec![What::Stopped])] {
        let mut b = Bench::ready(2, safe);
        assert!(b.on(Event::WindowsEnds).contains(&Action::Stop(1, 1, StopWhy::Windows)));
        assert_eq!(b.noted(), noted);
        b.ended(1, WhyEnded::Stopped, 0, false);
        b.sensor(Sensor::Gone);
        assert_eq!((b.is(), b.noted()), (Is::Idle, noted));
    }
}

#[test]
fn an_image_under_way_at_the_end_still_goes_to_its_slot() {
    for why in [Stop::End, Stop::PageLeft] {
        let mut b = Bench::ready(2, true);
        b.state_of(1, pipe::State::Receiving);
        assert!(!b.stop(why).iter().any(|a| matches!(a, Action::Stop(..))), "it is waited for");
        assert_eq!(b.is(), Is::Receiving);
        b.image(1, 1);
        b.stored(1);
        assert!(!b.held(1).is_unassigned);
        assert!(b.ended(1, WhyEnded::Delivered, 1, false).contains(&Action::Close(1)));
        b.sensor(Sensor::Gone);
        assert_eq!((b.is(), b.noted().len()), (Is::Idle, 0));
        // And when it doesn't come, that is noted.
        let mut b = Bench::ready(2, true);
        b.state_of(1, pipe::State::Receiving);
        b.stop(why);
        b.ended(1, WhyEnded::TransferFailed, 0, false);
        b.sensor(Sensor::Gone);
        assert_eq!((b.is(), b.noted()), (Is::Idle, vec![What::Broken]));
    }
}

#[test]
fn one_image_more_than_asked_for_is_not_the_next_slots() {
    let mut b = Bench::ready(2, false);
    b.image(1, 1);
    b.stored(1);
    for kind in [ImageKind::Extra, ImageKind::Asked] {
        b.sensor(Sensor::Image(1, Arrived { kind, ..arrived(2) }));
        assert_eq!((b.held(2).slot, b.held(2).is_unassigned), (Some(slot(1)), true));
    }
    b.stored(2);
    b.ended(1, WhyEnded::Delivered, 2, false);
    assert_eq!(b.slot(), Some(2));
}

#[test]
fn an_image_of_the_patient_before_never_becomes_the_next_ones() {
    let mut b = Bench::ready(1, true);
    b.stop(Stop::End);
    b.sensor(Sensor::Gone);
    b.on(Event::Person(Person::End));
    b.on(Event::Start(Box::new(start(2, 913, 1)), MIN_FREE));
    b.sensor(Sensor::Opened(opened()));
    b.state_of(2, pipe::State::SensorReady);
    // The first part's last words, whatever take it says they are of.
    for (image, take) in [(1, 1), (2, 2)] {
        b.on(Event::Sensor(1, Sensor::Image(take, arrived(image))));
        let held = b.held(image);
        assert_eq!((held.patient, held.series, held.slot, held.is_unassigned), (Some(912), Some(key(1)), None, true));
        b.stored(image);
    }
    assert_eq!(b.is(), Is::Ready { says_so: true });
}

#[test]
fn another_slot_is_for_the_next_image() {
    let mut b = Bench::ready(4, false);
    b.target(1, &[4, 2], false);
    assert_eq!(b.slot(), Some(1));
    b.expose(1, 1);
    assert_eq!((b.held(1).slot, b.slot()), (Some(slot(1)), Some(4)));
    // Made before the server knew that slot 4 is being taken: it would be taken twice.
    let actions = b.target(1, &[4, 2], false);
    assert!(matches!(&actions[..], [Action::Say(FromHelper::State(s))] if s.take == 2 && s.next == [slot(2)]));
    b.expose(2, 2);
    assert_eq!(b.slot(), Some(2));
}

#[test]
fn skip_leaves_the_slot_that_the_sensor_is_ready_for() {
    let mut b = Bench::ready(3, false);
    assert!(b.target(1, &[2, 3], true).contains(&Action::Stop(1, 1, StopWhy::Person)));
    assert_eq!(b.is(), Is::Stopping);
    // An exposure at the same moment: a person has to say where it belongs, whatever the part calls it.
    b.image(1, 1);
    b.stored(1);
    assert!(b.held(1).is_unassigned);
    assert_eq!(takes(&b.ended(1, WhyEnded::Stopped, 1, false)), [2]);
    assert_eq!(b.slot(), Some(2));
    // While an image comes there is nothing to leave.
    b.state_of(2, pipe::State::Receiving);
    assert!(!b.target(2, &[3], true).iter().any(|a| matches!(a, Action::Stop(..))));
}

#[test]
fn a_retake_after_the_last_slot() {
    let mut b = Bench::ready(1, false);
    b.expose(1, 1);
    assert_eq!(b.is(), Is::AllTaken);
    assert_eq!(takes(&b.target(1, &[1], false)), [2]);
    assert_eq!(b.slot(), Some(1));
}

#[test]
fn after_the_last_slot_the_sensor_stays_ready_for_extras() {
    let mut b = Bench::with_extras(1, false);
    assert!(b.machine.state().extras);
    let actions = b.expose(1, 1);
    // With 8 bits, as a file with more says which slot it shows.
    assert!(actions.contains(&Action::Take(1, 2, pipe::Take { bits: 8, again: false })), "{actions:?}");
    assert_eq!((b.is(), b.slot()), (Is::Opening, None));
    b.state_of(2, pipe::State::Ready { safe: false });
    assert_eq!(b.is(), Is::Ready { says_so: false });
    assert_eq!(takes(&b.expose(2, 2)), [3]);
    let extra = b.held(2);
    assert_eq!((extra.mount, extra.slot, extra.is_unassigned), (Some(55), None, false));
    // One more of the same exposure is nobody's.
    b.state_of(3, pipe::State::Receiving);
    b.image(3, 3);
    b.sensor(Sensor::Image(3, Arrived { kind: ImageKind::Extra, ..arrived(4) }));
    assert!(!b.held(3).is_unassigned && b.held(4).is_unassigned);
    b.stored(3);
    b.stored(4);
    b.ended(3, WhyEnded::Delivered, 2, false);

    // It ends as any series: what comes after that is looked at.
    b.state_of(4, pipe::State::Ready { safe: false });
    b.stop(Stop::Unused);
    assert_eq!(b.is(), Is::EndWaits { asked: false });
    b.image(4, 5);
    assert!(b.held(5).is_unassigned);
}

#[test]
fn an_exposure_while_a_slot_is_ordered_goes_where_the_sensor_was_ready() {
    let order = || {
        let mut b = Bench::with_extras(1, false);
        b.expose(1, 1);
        b.state_of(2, pipe::State::Ready { safe: false });
        b
    };
    // The image is on its way already as the order comes: nothing is stopped, and the slot is the next one's.
    let mut b = order();
    b.state_of(2, pipe::State::Receiving);
    assert!(!b.target(2, &[3], true).iter().any(|a| matches!(a, Action::Stop(..))));
    b.image(2, 2);
    b.stored(2);
    assert_eq!(takes(&b.ended(2, WhyEnded::Delivered, 1, false)), [3]);
    assert_eq!((b.held(2).slot, b.held(2).is_unassigned, b.slot()), (None, false, Some(3)));
    // The order was first, and the source gives it while it is being stopped.
    let mut b = order();
    assert!(b.target(2, &[3], true).contains(&Action::Stop(1, 2, StopWhy::Person)));
    b.sensor(Sensor::Image(2, Arrived { kind: ImageKind::Late, ..arrived(2) }));
    b.stored(2);
    assert_eq!(takes(&b.ended(2, WhyEnded::Stopped, 1, false)), [3]);
    assert_eq!((b.held(2).slot, b.held(2).is_unassigned, b.slot()), (None, false, Some(3)));
    // Nobody exposed: the slot comes at once.
    let mut b = order();
    b.target(2, &[3], true);
    assert_eq!(takes(&b.ended(2, WhyEnded::Stopped, 0, false)), [3]);
    assert_eq!(b.slot(), Some(3));
    // The extra's image was here first. The order meant another moment, and the state that is told once more says so.
    let mut b = order();
    b.expose(2, 2);
    let actions = b.target(2, &[3], true);
    assert!(matches!(&actions[..], [Action::Say(FromHelper::State(s))] if s.take == 3 && s.slot.is_none() && s.next.is_empty()), "{actions:?}");
}

#[test]
fn an_extra_that_failed_is_due_to_nobody() {
    let mut b = Bench::with_extras(1, false);
    b.expose(1, 1);
    b.ended(2, WhyEnded::ClosedByPerson, 0, false);
    assert_eq!(failed(b.is()).0, Failure::Closed);
    b.target(2, &[3], false);
    assert_eq!(takes(&b.again(Again::GoOn)), [3]);
    assert_eq!(b.slot(), Some(3));
    // Skip on the last slot that is left.
    b.target(3, &[], true);
    assert_eq!(takes(&b.ended(3, WhyEnded::Stopped, 0, false)), [4]);
    assert_eq!(b.slot(), None);
}

#[test]
fn a_message_twice_or_too_late_changes_nothing() {
    let mut b = Bench::ready(3, false);
    b.target(1, &[3], false);
    let old = Event::Heard(FromServer::Target { series: key(1), no: b.no, take: 1, next: vec![slot(2)], at_once: true });
    assert_eq!(b.on(old), []);
    let foreign = Event::Heard(FromServer::Stop { series: key(7), no: 99, why: Stop::End });
    assert_eq!(b.on(foreign), []);
    assert_eq!(b.machine.state().next, [slot(3)]);
}

#[test]
fn a_full_disk_in_the_middle_of_a_series() {
    let mut b = Bench::ready(2, false);
    b.image(1, 1);
    let actions = b.on(Event::Store(Store::NotStored(key(1))));
    assert!(actions.contains(&Action::NotYet(key(1))) && !actions.contains(&Action::GotIt(key(1))));
    assert_eq!(failed(b.is()), (Failure::NotStored, [true, false, false]));
    assert_eq!((b.machine.waiting(), b.records()), (1, 1));
    assert!(!b.machine.may_end());
    // The server can get it from memory, and then it is safe.
    assert!(actions.iter().any(|a| matches!(a, Action::Say(FromHelper::Image(_)))));
    assert_eq!(b.on(Event::Heard(FromServer::Send { image: key(1), ticket: [5; 32] })), [Action::Upload(key(1), [5; 32])]);
    assert!(b.on(Event::Heard(FromServer::Filed { image: key(1), document: 1 })).contains(&Action::GotIt(key(1))));
    assert_eq!(takes(&b.ended(1, WhyEnded::Delivered, 1, false)), [2]);
}

#[test]
fn an_image_that_was_only_uploaded_isnt_safe() {
    let mut b = Bench::ready(2, false);
    b.image(1, 1);
    b.on(Event::Store(Store::NotStored(key(1))));
    assert_eq!(b.on(Event::Heard(FromServer::Send { image: key(1), ticket: [5; 32] })), [Action::Upload(key(1), [5; 32])]);
    // The connection breaks after the upload and before the API's number. Nothing says "got it", and the image is offered again.
    b.on(Event::Disconnected);
    let held = |b: &Bench| failed(b.is()).0 == Failure::NotStored && b.machine.waiting() == 1 && !b.machine.may_end() && b.records() == 1;
    assert!(held(&b));
    let actions = b.on(Event::Connected);
    assert!(matches!(&actions[0], Action::Say(FromHelper::Waiting { images, .. }) if images.len() == 1) && held(&b));
    assert!(!actions.iter().any(|a| matches!(a, Action::GotIt(_) | Action::LetGo(_) | Action::Delete(_))));
    // Filing failed: the same.
    assert_eq!(b.on(Event::Heard(FromServer::NotFiled { image: key(1), why: helper_protocol::NotFiled::Later })), []);
    assert!(held(&b));
    // The helper dies now: the record of the take is on the disk and says that an exposure may be lost.
    let record = b.machine.notes.values().next().expect("the record").what.clone();
    let later = Machine::new(vec![], vec![record]);
    assert_eq!(later.notes.values().map(|h| h.what.what).collect::<Vec<_>>(), [What::HelperEnded]);
    assert!(b.on(Event::Heard(FromServer::Filed { image: key(1), document: 1 })).contains(&Action::GotIt(key(1))));
}

#[test]
fn the_disk_is_tried_again_and_the_end_waits_for_it() {
    let mut b = Bench::ready(2, false);
    b.image(1, 1);
    b.on(Event::Store(Store::NotStored(key(1))));
    let writes = |actions: &[Action]| actions.iter().any(|a| matches!(a, Action::Store(_)));
    assert!(writes(&b.again(Again::GoOn)));
    b.on(Event::Store(Store::NotStored(key(1))));
    assert!(writes(&b.stop(Stop::End)));
    b.on(Event::Store(Store::NotStored(key(1))));
    assert_eq!(failed(b.is()), (Failure::NotStored, [true, false, false]), "the end doesn't throw it away");
    assert!(writes(&b.on(Event::Person(Person::End))));
    b.on(Event::Store(Store::NotStored(key(1))));
    // Only a person at this computer can, and it is noted.
    let actions = b.on(Event::Person(Person::GiveUp));
    assert!(actions.contains(&Action::LetGo(key(1))) && !actions.contains(&Action::GotIt(key(1))));
    assert_eq!((b.noted(), b.machine.waiting()), (vec![What::GivenUp], 0));
    assert!(b.ended(1, WhyEnded::Delivered, 1, false).contains(&Action::Close(1)));
}

#[test]
fn a_note_is_held_until_it_is_in_the_audit_trail() {
    let mut b = Bench::ready(1, false);
    b.ended(1, WhyEnded::ClosedWithReason, 0, false);
    let note = *b.machine.notes.keys().next().expect("a note");
    b.on(Event::Disconnected);
    let actions = b.on(Event::Connected);
    assert!(matches!(&actions[0], Action::Say(FromHelper::Waiting { notes, .. }) if notes.len() == 1 && notes[0].slot == Some(slot(1))));
    assert_eq!(b.on(Event::Heard(FromServer::Noted { note })), [Action::DeleteNote(note)]);
    assert!(b.machine.notes.is_empty());
    // The record of a take isn't the server's to end.
    b.again(Again::GoOn);
    let record = *b.machine.notes.keys().next().expect("a record");
    assert_eq!(b.on(Event::Heard(FromServer::Noted { note: record })), []);
}

#[test]
fn a_series_that_nobody_uses_ends_but_not_under_an_image() {
    let mut b = Bench::ready(2, true);
    b.state_of(1, pipe::State::Receiving);
    assert_eq!(b.on(Event::Unused), []);
    b.image(1, 1);
    assert!(b.on(Event::Unused).is_empty());
    b.stored(1);
    b.ended(1, WhyEnded::Delivered, 1, false);
    b.state_of(2, pipe::State::Ready { safe: true });
    assert!(b.on(Event::Unused).contains(&Action::Stop(1, 2, StopWhy::Series)));
}

#[test]
fn the_name_is_forgotten_with_the_series() {
    let mut b = Bench::ready(1, true);
    b.stop(Stop::End);
    b.ended(1, WhyEnded::Stopped, 0, false);
    b.sensor(Sensor::Gone);
    assert!(!format!("{:?}", b.machine).contains("Sample"));
    assert!(b.machine.shown().is_none() && b.machine.started.iter().all(|(_, s)| s.shown == Shown::default()));
}
