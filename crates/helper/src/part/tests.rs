// SPDX-License-Identifier: AGPL-3.0-or-later
//! What a sensor part can do, rightly and wrongly, and what the states hear of it.
use super::*;
use helper_protocol::pipe::{Beat, Black, ByteOrder, Data, Display, Hello, Image, ImageKind, Manager, Opened, Reason, Source, VERSION};

const SECOND: Duration = Duration::from_secs(1);

fn key(n: u8) -> ImageKey {
    ImageKey::from_random([n; 16])
}

fn device() -> Device {
    Device {
        source: "Made-up Sensor".into(),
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

fn hello(process: u32, bits: u8) -> FromPart {
    FromPart::Hello(Hello { version: VERSION, process, bits, manager: Some(Manager { file: "made up".into(), version: "2.5".into() }) })
}

fn opened(name: &str) -> FromPart {
    let source = Source { name: name.into(), maker: "Nobody".into(), version: "1".into() };
    let (version_text, depths) = (String::new(), vec![8]);
    FromPart::Opened(Ok(Opened { source, version_text, depths, knows_safe: false, knows_again: false, reports: false, without_window: true }))
}

/// 2 x 2 points of 8 bits and, after them, the same for display.
fn bytes() -> Vec<u8> {
    vec![1, 2, 3, 4, 5, 6, 7, 8]
}

fn head() -> Image {
    Image {
        image: 1,
        kind: ImageKind::Asked,
        width: 2,
        height: Some(2),
        rows: 2,
        gaps: vec![],
        bits_per_sample: 8,
        bits_per_point: 8,
        black: Black::Lowest,
        byte_order: ByteOrder::Little,
        per_meter: None,
        description: Some("its own words".into()),
        length: 4,
        display: Some(Display { width: 2, height: 2, length: 4 }),
        sha256: Sha256::digest(bytes()).into(),
    }
}

fn data(offset: u64, bytes: &[u8]) -> FromPart {
    FromPart::Data(Data { image: 1, offset, bytes: bytes.into() })
}

fn ended(why: WhyEnded, images: u32, may_hold: bool) -> Ended {
    Ended { why, said: Said::default(), images, may_hold, bits: Some(8), lower: String::new() }
}

const TAKE: pipe::Take = pipe::Take { bits: 8, again: false };

/// A part and the time. Images get the keys 1, 2 and so on.
struct Bench {
    part: Part,
    at: Duration,
    keys: u8,
}

impl Bench {
    fn new() -> Self {
        Self { part: Part::new(device(), false, Some(7), Times::default(), Duration::ZERO), at: Duration::ZERO, keys: 0 }
    }

    fn says(&mut self, take: u32, said: FromPart) -> Vec<Do> {
        self.keys = self.keys.wrapping_add(1);
        self.part.heard(take, said, key(self.keys), self.at)
    }

    fn wish(&mut self, wish: Wish) -> Vec<Do> {
        self.part.wish(wish, self.at)
    }

    /// So many seconds pass, with or without beats, and what came of it.
    fn pass(&mut self, seconds: u32, with_beats: bool) -> Vec<Do> {
        let mut todo = vec![];
        for _ in 0..seconds {
            self.at += SECOND;
            if with_beats {
                todo.extend(self.says(0, FromPart::Beat(Beat { unanswered: 0, inside: None })));
            }
            todo.extend(self.part.tick(self.at));
        }
        told(todo)
    }

    fn open() -> Self {
        let mut bench = Self::new();
        assert_eq!(bench.says(0, hello(7, 64)), [Do::Write(0, ToPart::Open(device()))]);
        assert!(matches!(bench.says(0, opened("Made-up Sensor"))[..], [Do::Tell(Sensor::Opened(_))]));
        bench
    }

    /// Take 41 of the series runs, which is 1 on the pipe.
    fn taking() -> Self {
        let mut bench = Self::open();
        assert_eq!(bench.wish(Wish::Take(41, TAKE)), [Do::Write(1, ToPart::Take(TAKE))]);
        assert_eq!(bench.says(1, FromPart::State(State::Ready { safe: false })), [state(41, State::Ready { safe: false })]);
        bench
    }

    /// Its image is here.
    fn with_an_image() -> (Self, ImageKey) {
        let mut bench = Self::taking();
        assert_eq!(bench.says(1, FromPart::Image(head())), []);
        assert_eq!(bench.says(1, data(0, &bytes()[..3])), []);
        let todo = bench.says(1, data(3, &bytes()[3..]));
        let [Do::Image(41, arrived, _)] = &todo[..] else { panic!("{todo:?}") };
        (bench, arrived.image)
    }
}

fn state(take: u64, state: State) -> Do {
    Do::Tell(Sensor::State(take, state))
}

/// Without the lines for the log.
fn told(mut todo: Vec<Do>) -> Vec<Do> {
    todo.retain(|one| !matches!(one, Do::Log(_)));
    todo
}

fn gone() -> Do {
    Do::Tell(Sensor::Gone)
}

fn not_opened(why: Failure) -> Do {
    Do::Tell(Sensor::NotOpened(why, None))
}

#[test]
fn a_series_of_two_from_hello_to_the_end() {
    let mut bench = Bench::taking();
    bench.says(1, FromPart::Image(head()));
    let todo = bench.says(1, data(0, &bytes()));
    let [Do::Image(41, arrived, files)] = &todo[..] else { panic!("{todo:?}") };
    assert_eq!(files[..], [vec![1, 2, 3, 4], vec![5, 6, 7, 8], b"its own words".to_vec()]);
    assert_eq!(arrived.files.iter().map(|f| f.role).collect::<Vec<_>>(), [Role::Picture, Role::Display, Role::Description]);
    for (said, bytes) in arrived.files.iter().zip(files) {
        assert_eq!((said.bytes, &said.sha256[..]), (bytes.len() as u64, &Sha256::digest(bytes)[..]));
    }
    assert_eq!((arrived.samples.height, arrived.samples.rows, arrived.samples.display), (Some(2), 2, Some([2, 2])));
    let key = arrived.image;

    // First the disk is full, then there is room.
    let not = |given_up| ToPart::NotStored(NotStored { image: 1, why: WhyNotStored::Full, given_up });
    assert_eq!(bench.wish(Wish::NotYet(key, WhyNotStored::Full)), [Do::Write(1, not(false))]);
    assert_eq!(bench.wish(Wish::GotIt(key)), [Do::Write(1, ToPart::Stored(1))]);
    assert_eq!(bench.wish(Wish::GotIt(key)), [], "once");
    let end = ended(WhyEnded::Delivered, 1, false);
    assert_eq!(bench.says(1, FromPart::Ended(end.clone())), [Do::Tell(Sensor::Ended(41, end))]);

    assert_eq!(bench.wish(Wish::Take(43, TAKE)), [Do::Write(2, ToPart::Take(TAKE))]);
    assert_eq!(bench.wish(Wish::Stop(41, StopWhy::Person)), [], "that one is over");
    assert_eq!(bench.wish(Wish::Stop(43, StopWhy::Person)), [Do::Write(2, ToPart::Stop(StopWhy::Person))]);
    let end = ended(WhyEnded::Stopped, 0, false);
    assert_eq!(bench.says(2, FromPart::Ended(end.clone())), [Do::Tell(Sensor::Ended(43, end))]);
    assert_eq!(bench.wish(Wish::Close), [Do::Write(0, ToPart::Close)]);
    assert_eq!(bench.wish(Wish::Close), [], "once");
    assert_eq!(bench.part.broken(key, bench.at), []);
    assert_eq!(bench.part.ended(key, bench.at), [gone()]);
}

#[test]
fn a_source_that_does_not_open_is_named_as_what_it_is() {
    let reason = |why| FromPart::Opened(Err(Reason { why, said: Said::default() }));
    for (answer, why) in [
        (reason(CannotOpen::NoManager), Failure::NoDriver),
        (reason(CannotOpen::NoSource), Failure::NoDriver),
        (reason(CannotOpen::InUse), Failure::InUse),
        (reason(CannotOpen::ManagerFailed), Failure::NotOpened),
        (reason(CannotOpen::SourceFailed), Failure::NotOpened),
        (reason(CannotOpen::SettingsRefused), Failure::SettingsRefused),
        // A name that only begins like it is another sensor.
        (opened("Made-up Sensor 2"), Failure::NoDriver),
    ] {
        let mut bench = Bench::new();
        bench.says(0, hello(7, 64));
        assert_eq!(told(bench.says(0, answer)), [not_opened(why)]);
        assert_eq!(bench.wish(Wish::Close), [Do::Write(0, ToPart::Close)]);
    }
}

#[test]
fn a_program_that_is_not_the_one_that_was_started_is_ended() {
    for wrong in [hello(8, 64), hello(7, 32)] {
        let mut bench = Bench::new();
        assert_eq!(told(bench.says(0, wrong)), [not_opened(Failure::NotOpened), Do::Kill]);
    }
}

#[test]
fn one_that_says_nothing_or_never_opens_is_ended_in_time() {
    let mut bench = Bench::new();
    assert_eq!(bench.pass(29, false), []);
    assert_eq!(bench.pass(1, false), [not_opened(Failure::NotOpened), Do::Kill]);
    assert_eq!(bench.pass(100, false), [], "once");
    assert_eq!(bench.part.ended(key(1), bench.at), [gone()]);

    let mut bench = Bench::new();
    bench.says(0, hello(7, 64));
    assert_eq!(bench.pass(104, true), []);
    assert_eq!(bench.pass(1, true), [not_opened(Failure::NotOpened), Do::Kill]);
}

#[test]
fn the_end_is_wished_before_the_source_is_open() {
    let mut bench = Bench::new();
    assert_eq!(bench.wish(Wish::Close), [Do::Kill], "it has touched nothing yet");
    assert_eq!(bench.says(0, hello(7, 64)), []);

    let mut bench = Bench::new();
    bench.says(0, hello(7, 64));
    assert_eq!(bench.wish(Wish::Close), [Do::Write(0, ToPart::Close)]);
    assert_eq!(bench.says(0, opened("Made-up Sensor")), []);
    assert_eq!(bench.pass(9, true), []);
    assert_eq!(bench.pass(1, true), [Do::Kill]);
}

#[test]
fn while_it_waits_for_an_exposure_nobody_is_in_a_hurry() {
    let mut bench = Bench::taking();
    assert_eq!(bench.pass(3600, true), []);
}

#[test]
fn a_part_that_dies_leaves_what_came_and_one_end() {
    for (came, rows) in [(0, None), (1, None), (2, Some(1)), (4, Some(2)), (7, Some(2))] {
        let mut bench = Bench::taking();
        bench.says(1, FromPart::Image(head()));
        if came > 0 {
            bench.says(1, data(0, &bytes()[..came]));
        }
        let todo = told(bench.part.broken(key(99), bench.at));
        let end = Do::Tell(Sensor::Ended(41, Ended { bits: None, ..ended(WhyEnded::SourceGone, 1, true) }));
        match rows {
            None => assert_eq!(todo, [Do::HangUp, end]),
            Some(rows) => {
                let [Do::HangUp, Do::Image(41, arrived, files), last] = &todo[..] else { panic!("{todo:?}") };
                assert_eq!(*last, end);
                assert_eq!((arrived.image, arrived.samples.rows, files[0].len()), (key(99), rows, rows as usize * 2));
                assert_ne!(arrived.samples.height, Some(rows), "a person has to look, also if every row is here");
            }
        }
        assert_eq!(bench.part.ended(key(98), bench.at), [gone()]);
    }
}

#[test]
fn it_dies_without_closing_its_pipe_first() {
    let mut bench = Bench::taking();
    let todo = bench.part.ended(key(1), bench.at);
    assert!(matches!(todo[..], [Do::Tell(Sensor::Ended(41, _)), Do::Tell(Sensor::Gone)]), "{todo:?}");
}

#[test]
fn what_can_not_be_ends_the_pipe_but_not_at_once_a_program_that_was_enabled() {
    let mut bench = Bench::taking();
    let todo = told(bench.says(1, data(0, &[1])));
    assert!(matches!(todo[..], [Do::HangUp, Do::Tell(Sensor::Ended(41, _))]), "{todo:?}");
    // It may still be disabling its source, in the right order.
    assert_eq!(bench.wish(Wish::Close), []);
    assert_eq!(bench.says(1, FromPart::State(State::Receiving)), []);
    assert_eq!(bench.pass(89, false), []);
    assert_eq!(bench.pass(1, false), [Do::Kill]);

    // Nothing was enabled.
    let mut bench = Bench::open();
    assert_eq!(told(bench.says(0, hello(7, 64))), [Do::HangUp, Do::Kill]);
    let mut bench = Bench::new();
    assert_eq!(told(bench.part.broken(key(1), bench.at)), [Do::HangUp, not_opened(Failure::Crashed), Do::Kill]);
}

#[test]
fn an_image_whose_bytes_are_others_is_kept_as_incomplete() {
    let mut bench = Bench::taking();
    bench.says(1, FromPart::Image(head()));
    let todo = told(bench.says(1, data(0, &[9; 8])));
    let [Do::HangUp, Do::Image(41, arrived, _), Do::Tell(Sensor::Ended(41, end))] = &todo[..] else { panic!("{todo:?}") };
    assert_eq!((arrived.samples.height, arrived.samples.rows, end.may_hold), (None, 2, true));
}

#[test]
fn one_that_falls_silent_in_a_take_is_told_and_never_ended_by_itself() {
    let silent = || Do::Tell(Sensor::Silent);
    let mut bench = Bench::taking();
    assert_eq!(bench.pass(30, false), []);
    assert_eq!(bench.pass(1, false), [silent()]);
    assert_eq!(bench.pass(30, false), [silent()], "said again, as somebody may have wanted to wait");
    // It answers after all.
    assert_eq!(bench.says(0, FromPart::Beat(Beat { unanswered: 0, inside: None })), [state(41, State::Enabling)]);
    assert_eq!(bench.pass(100, true), []);

    // Its own thread lives, the driver's doesn't.
    bench.says(0, FromPart::Beat(Beat { unanswered: 31, inside: None }));
    assert_eq!(told(bench.part.tick(bench.at)), [silent()]);
    assert_eq!(bench.wish(Wish::Kill), [Do::Kill], "a person's word");
    // What it had said before is still heard.
    bench.says(1, FromPart::Image(head()));
    assert!(matches!(bench.says(1, data(0, &bytes()))[..], [Do::Image(41, ..), ..]));
    assert!(matches!(bench.part.ended(key(1), bench.at)[..], [Do::Tell(Sensor::Ended(41, _)), Do::Tell(Sensor::Gone)]));
}

#[test]
fn an_image_that_stops_coming_and_an_end_that_never_comes() {
    let silent = || Do::Tell(Sensor::Silent);
    let mut bench = Bench::taking();
    bench.says(1, FromPart::Image(head()));
    bench.pass(20, true);
    bench.says(1, data(0, &bytes()[..2]));
    assert_eq!(bench.pass(29, true), [], "since the last that came");
    assert_eq!(bench.pass(1, true), [silent()]);
    assert_eq!(bench.says(1, data(2, &bytes()[2..4])), [state(41, State::Enabling)]);

    let mut bench = Bench::taking();
    bench.wish(Wish::Stop(41, StopWhy::Person));
    assert_eq!(bench.pass(89, true), []);
    assert_eq!(bench.pass(1, true), [silent()]);
    let end = ended(WhyEnded::Stopped, 0, false);
    assert_eq!(bench.says(1, FromPart::Ended(end.clone())), [Do::Tell(Sensor::Ended(41, end))]);
    assert_eq!(bench.pass(100, true), []);
}

#[test]
fn a_computer_that_slept_did_not_miss_a_beat() {
    for mut bench in [Bench::taking(), Bench::open(), Bench::new()] {
        bench.pass(3, false);
        bench.at += SECOND * 3600;
        assert_eq!(bench.part.tick(bench.at), []);
        assert_eq!(bench.pass(20, false), []);
    }
}

#[test]
fn a_take_that_the_part_never_heard_of_is_no_exposure() {
    let mut bench = Bench::open();
    bench.part.broken(key(1), bench.at);
    let todo = bench.wish(Wish::Take(41, TAKE));
    let [Do::Tell(Sensor::Ended(41, end))] = &todo[..] else { panic!("{todo:?}") };
    assert_eq!((end.why, end.may_hold), (WhyEnded::EnableRefused, false));
    // An answer to an image of a part that is gone goes nowhere.
    let (mut bench, image) = Bench::with_an_image();
    bench.part.broken(key(1), bench.at);
    assert_eq!(bench.wish(Wish::GotIt(image)), []);
}
