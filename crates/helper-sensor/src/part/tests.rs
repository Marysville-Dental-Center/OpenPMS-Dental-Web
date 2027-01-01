// SPDX-License-Identifier: AGPL-3.0-or-later
//! Each rule of the sensor part against the made-up source that breaks it. Every play ends with [`right`]: no fault in the order of the calls.
use crate::{
    sim::{After, Ending, Habits, Shot, Step, World, device, play, secs},
    twain::{ImageInfo, Rc, cap, condition, device_event},
};
use helper_protocol::pipe::{Black, CannotOpen, Device, Ended, FromPart, ImageKind, NotStored, State, StopWhy, Take, ToPart, WhyEnded, WhyNotStored};
use std::time::Duration;

const SAFE: u16 = 0x8001;
const AGAIN: u16 = 0x8002;
const SHOW: u16 = 0x8123;

fn open() -> ToPart {
    ToPart::Open(device())
}
/// A device with everything set.
fn open_all() -> ToPart {
    ToPart::Open(Device {
        safe_capability: Some(SAFE),
        again_capability: Some(AGAIN),
        background_capability: Some(0x8003),
        display_item: Some(SHOW),
        finishing_codes: vec![0x8500],
        own_capability: None,
        own: vec![],
        reports: true,
        window: false,
        ..device()
    })
}
fn take8() -> ToPart {
    ToPart::Take(Take { bits: 8, again: false })
}
fn take16() -> ToPart {
    ToPart::Take(Take { bits: 16, again: false })
}
fn again() -> ToPart {
    ToPart::Take(Take { bits: 16, again: true })
}
fn stop() -> ToPart {
    ToPart::Stop(StopWhy::Person)
}
fn close() -> ToPart {
    ToPart::Close
}
fn is_opened(said: &FromPart) -> bool {
    matches!(said, FromPart::Opened(_))
}
fn is_ended(said: &FromPart) -> bool {
    matches!(said, FromPart::Ended(_))
}
fn is_ready(said: &FromPart) -> bool {
    matches!(said, FromPart::State(State::Ready { .. }))
}
fn is_data(said: &FromPart) -> bool {
    matches!(said, FromPart::Data(_))
}

/// Opens, makes these takes one after the other, and closes.
fn takes(habits: Habits, open: fn() -> ToPart, takes: &[fn() -> ToPart]) -> World {
    let mut steps = vec![Step::Say(0, open), Step::Until(is_opened)];
    for (i, take) in takes.iter().enumerate() {
        steps.extend([Step::Say(i as u32 + 1, *take), Step::Until(is_ended)]);
    }
    steps.push(Step::Say(0, close));
    right(play(World::new(habits, &steps)))
}

fn right(ending: Ending) -> World {
    assert_eq!(ending.world.faults, Vec::<String>::new(), "{:?}", ending.world.said);
    assert_eq!(ending.state, 2, "everything is closed: {:#?}", ending.world.said);
    assert_eq!(ending.world.foreign.0, ending.world.foreign.1, "no message for another window is lost");
    ending.world
}

fn image(after: u64, shots: Vec<Shot>) -> (Duration, After) {
    (secs(after), After::Image(shots))
}

/// A source that gives these images, one after another, in one enable.
fn gives(shots: Vec<Shot>) -> Habits {
    Habits { enables: [vec![image(5, shots)]].into(), ..Habits::default() }
}

fn all(own: &[u16]) -> Vec<u16> {
    let mut all = vec![0x8003];
    all.extend(own);
    all
}

fn one(world: &World) -> &Ended {
    let ends = world.ends();
    assert_eq!(ends.len(), 1, "exactly one end for a take");
    ends[0]
}

fn kinds(world: &World) -> Vec<ImageKind> {
    world.heads().iter().map(|h| h.kind).collect()
}

// -------------------------------------------------------------------- listing and opening

#[test]
fn a_list_and_an_open_by_the_whole_name() {
    let names = vec!["Example Sensor 2".to_owned(), "Example Sensor".to_owned()];
    let steps = [
        Step::Say(0, || ToPart::List),
        Step::Until(|s| matches!(s, FromPart::Sources(_))),
        Step::Say(0, open),
        Step::Until(is_opened),
        Step::Say(0, close),
    ];
    let world = right(play(World::new(Habits { names, ..Habits::default() }, &steps)));
    let listed = world.said.iter().find_map(|(.., s)| if let FromPart::Sources(Ok(all)) = s { Some(all.len()) } else { None });
    assert_eq!((listed, world.opened.as_deref()), (Some(2), Some("Example Sensor")), "not the one that begins like it");
    let opened = world.said.iter().find_map(|(.., s)| if let FromPart::Opened(Ok(o)) = s { Some(o.clone()) } else { None }).expect("open");
    assert_eq!((opened.depths, opened.without_window, opened.knows_safe), (vec![8, 14, 16], true, false));
}

#[test]
fn an_open_source_has_the_name_it_was_asked_for_by() {
    let world = takes(Habits { renames: true, ..Habits::default() }, open, &[]);
    let name = world.said.iter().find_map(|(.., s)| if let FromPart::Opened(Ok(o)) = s { Some(o.source.name.as_str()) } else { None });
    assert_eq!(name, Some("Example Sensor"));
}

/// The manager loads every driver, so opening may take a minute and more. "Close" may come meanwhile.
#[test]
fn a_close_while_the_source_is_opening() {
    let steps = [Step::Say(0, open), Step::Pause(secs(5)), Step::Say(0, close)];
    let world = right(play(World::new(Habits { manager_takes: secs(50), ..Habits::default() }, &steps)));
    assert_eq!((world.called("open source"), world.ended_at), (0, secs(50)), "the source isn't opened any more");
    let world = right(play(World::new(Habits { open_takes: secs(50), ..Habits::default() }, &steps)));
    assert_eq!((world.called("close source"), world.ended_at), (1, secs(50)), "closed in order as soon as the call has come back");
}

const SOFTWARE: u16 = 0x8010;

/// A device whose own software has settings.
fn open_software() -> ToPart {
    let own = vec![("Exam.Kind".into(), "secret-1".into()), ("View.Sharp".into(), "high".into())];
    ToPart::Open(Device { own_capability: Some(SOFTWARE), own, ..device() })
}

#[test]
fn the_settings_of_its_own_software_are_given_once_before_anything_is_enabled() {
    let habits = || Habits { software: Some(SOFTWARE), ..gives(vec![Shot::default()]) };
    let twice = Habits { enables: [vec![image(1, vec![Shot::default()])], vec![image(1, vec![Shot::default()])]].into(), ..habits() };
    let world = takes(twice, open_software, &[take16, take8]);
    assert_eq!((world.software.as_slice(), world.images.len()), (["Exam.Kind=secret-1;View.Sharp=high".to_owned()].as_slice(), 2));
    assert!(!world.log().iter().any(|line| line.contains("settings")), "all is as it was set");
    // An old one doesn't answer whether it can, and is simply told.
    assert_eq!(takes(Habits { is_old: true, ..habits() }, open_software, &[take16]).software.len(), 1);
    // None to give: the source isn't asked.
    let none = || ToPart::Open(Device { own_capability: Some(SOFTWARE), ..device() });
    assert_eq!(takes(habits(), none, &[take16]).software.len(), 0);
    // It takes them, and something else is in effect: names in the log, and never a value.
    for (says, line) in [
        ("exam.kind=changed;View.Sharp=high;Else.More=3", "the source took its settings, and has another value in effect for: Exam.Kind"),
        ("Exam.Kind=secret-1", "the source took its settings, and doesn't say what is in effect for: View.Sharp"),
        ("", "the source took its settings and doesn't say what is in effect"),
    ] {
        let world = takes(Habits { software_says: Some(says.into()), ..habits() }, open_software, &[take16]);
        assert_eq!((one(&world).why, world.log().contains(&line)), (WhyEnded::Delivered, true), "{:?}", world.log());
        assert!(!world.log().iter().any(|line| ["secret", "changed", "high"].iter().any(|value| line.contains(value))));
    }
}

#[test]
fn a_source_that_does_not_take_its_settings_is_closed_and_never_enabled() {
    for (habits, code) in [
        (Habits::default(), condition::CAP_UNSUPPORTED),
        (Habits { is_old: true, ..Habits::default() }, condition::CAP_UNSUPPORTED),
        (Habits { software: Some(SOFTWARE), software_answer: (Rc::FAILURE, condition::BAD_VALUE), ..Habits::default() }, condition::BAD_VALUE),
        (Habits { software: Some(SOFTWARE), software_answer: (Rc::CHECK_STATUS, 0), ..Habits::default() }, condition::BAD_VALUE),
    ] {
        let world = takes(habits, open_software, &[]);
        let why = world.said.iter().find_map(|(.., s)| if let FromPart::Opened(Err(r)) = s { Some((r.why, r.said.code)) } else { None });
        assert_eq!((why, world.enabled, world.called("close source")), (Some((CannotOpen::SettingsRefused, Some(code))), 0, 1));
    }
}

#[test]
fn why_a_source_does_not_open() {
    let cases = [
        (Habits { names: vec!["Example Sensor 2".into()], ..Habits::default() }, CannotOpen::NoSource),
        (Habits { manager_fails: true, ..Habits::default() }, CannotOpen::ManagerFailed),
        (Habits { is_locked: true, ..Habits::default() }, CannotOpen::InUse),
        (Habits { open_fails: Some(condition::MAX_CONNECTIONS), ..Habits::default() }, CannotOpen::InUse),
        (Habits { open_fails: Some(condition::OPERATION_ERROR), ..Habits::default() }, CannotOpen::SourceFailed),
    ];
    for (habits, right_why) in cases {
        let world = takes(habits, open, &[]);
        let why = world.said.iter().find_map(|(.., s)| if let FromPart::Opened(Err(r)) = s { Some(r.why) } else { None });
        assert_eq!(why, Some(right_why));
    }
    let with_own = || ToPart::Open(Device { own: vec![("Exam.Kind".into(), "1".into())], ..device() });
    let world = takes(Habits::default(), with_own, &[]);
    let refused = world.said.iter().any(|(.., s)| matches!(s, FromPart::Opened(Err(r)) if r.why == CannotOpen::SettingsRefused));
    assert!(refused && world.called("open source") == 0, "settings that it can't pass on are never left out in silence");
}

#[test]
fn what_a_source_knows_is_asked_and_an_old_one_is_asked_for_the_value() {
    let opened = |habits: Habits| {
        let world = takes(habits, open_all, &[]);
        world.said.into_iter().find_map(|(.., s)| if let FromPart::Opened(Ok(o)) = s { Some(o) } else { None }).expect("open")
    };
    let all_known = opened(Habits { own: all(&[SAFE, AGAIN]), ..Habits::default() });
    assert!(all_known.knows_safe && all_known.knows_again && all_known.reports);
    let old = opened(Habits { own: all(&[SAFE]), is_old: true, lacks: vec![cap::DEVICE_EVENT], ..Habits::default() });
    assert!(old.knows_safe && !old.knows_again && !old.reports);
    let silent = opened(Habits { lacks: vec![cap::UI_CONTROLLABLE], ..Habits::default() });
    assert!(!silent.without_window, "a source that doesn't say so gets its window");
    assert!(!opened(Habits { holds: vec![(cap::INDICATORS, 0)], ..Habits::default() }).without_window, "its faults would be seen nowhere");
}

// -------------------------------------------------------------------- one image

#[test]
fn an_image_of_16_bits_through_memory_arrives_as_it_is() {
    let shot = Shot { padding: 3, ..Shot::default() };
    let world = takes(gives(vec![shot.clone()]), open, &[take16]);
    let end = one(&world);
    assert_eq!((end.why, end.images, end.may_hold, end.bits, end.lower.as_str()), (WhyEnded::Delivered, 1, false, Some(16), ""));
    let whole = &world.images[0];
    assert_eq!((whole.image.width, whole.image.height, whole.image.rows, whole.image.is_incomplete()), (10, Some(9), 9, false));
    assert_eq!((whole.image.bits_per_sample, whole.image.bits_per_point, whole.image.kind), (16, 16, ImageKind::Asked));
    assert_eq!((whole.image.per_meter, whole.image.black), (Some([50000, 50000]), Black::Lowest));
    assert_eq!(whole.picture(), shot.bytes(true));
    let states: Vec<State> = world.said.iter().filter_map(|(.., s)| if let FromPart::State(state) = s { Some(*state) } else { None }).collect();
    assert_eq!(states, [State::Enabling, State::Ready { safe: false }, State::Receiving, State::Stopping]);
}

#[test]
fn an_image_of_8_bits_as_a_bitmap() {
    let shot = Shot::default();
    let world = takes(gives(vec![shot.clone()]), open, &[take8]);
    assert_eq!((one(&world).why, one(&world).bits), (WhyEnded::Delivered, Some(8)));
    assert_eq!((world.images[0].picture(), world.called("memory transfer")), (shot.bytes(false).as_slice(), 0));
}

#[test]
fn an_image_in_tiles() {
    let shot = Shot { tile: Some(4), ..Shot::default() };
    let world = takes(gives(vec![shot.clone()]), open, &[take16]);
    assert_eq!(world.images[0].picture(), shot.bytes(true));
    assert!(!world.images[0].image.is_incomplete());
}

#[test]
fn a_height_that_is_known_only_behind_the_last_piece() {
    let world = takes(gives(vec![Shot { announced: Some(-1), ..Shot::default() }]), open, &[take16]);
    assert_eq!((world.heads()[0].height, world.heads()[0].is_incomplete()), (Some(9), false));
    let info = ImageInfo { width: 10, height: -1, samples: 1, bits_per_sample: 16, bits_per_pixel: 16, pixel_type: 1, ..ImageInfo::default() };
    let world = takes(gives(vec![Shot { info: Some(info), ..Shot::default() }]), open, &[take16]);
    assert_eq!(
        (world.heads()[0].height, world.heads()[0].rows, world.heads()[0].is_incomplete()),
        (None, 9, true),
        "nobody knows how many there are"
    );
}

/// The source says "done" before all of it came. The patient was exposed: what came is kept, and it never counts as whole.
#[test]
fn what_is_missing_of_an_image_is_counted_and_said() {
    let deep = Shot::default().bytes(true);
    let world = takes(gives(vec![Shot { last_written: Some(0), ..Shot::default() }]), open, &[take16]);
    let head = world.heads()[0];
    assert_eq!((head.rows, head.height, head.is_incomplete(), one(&world).why), (8, Some(9), true, WhyEnded::Delivered), "a short last piece");
    let world = takes(gives(vec![Shot { skips: vec![1], ..Shot::default() }]), open, &[take16]);
    let whole = &world.images[0];
    assert_eq!((whole.image.rows, whole.image.gaps.as_slice(), whole.image.is_incomplete()), (5, [[4, 4]].as_slice(), true));
    assert_eq!(whole.picture()[160..], deep[160..], "what is below the gap isn't moved");
    assert!(whole.picture()[80..160].iter().all(|b| *b == 0));
    let world = takes(gives(vec![Shot { tile: Some(5), skips: vec![1, 3, 5], ..Shot::default() }]), open, &[take16]);
    assert!(world.heads()[0].is_incomplete(), "a column of tiles that never came");
    let world = takes(gives(vec![Shot { cut: Some(40 + 1024 + 12 * 5), ..Shot::default() }]), open, &[take8]);
    assert_eq!((world.heads()[0].rows, world.heads()[0].gaps.as_slice()), (5, [[0, 4]].as_slice()), "a bitmap that ends early lacks its top");
}

#[test]
fn an_image_that_breaks_off_is_kept_as_far_as_it_came() {
    let world = takes(gives(vec![Shot { fails_at: Some((1, condition::OPERATION_ERROR)), ..Shot::default() }]), open, &[take16]);
    let end = one(&world);
    assert_eq!((end.why, end.images, end.may_hold, end.said.code), (WhyEnded::TransferFailed, 1, true, Some(condition::OPERATION_ERROR)));
    assert_eq!(end.said.text, "words to code 5", "the source's own words, asked for before anything cleared them");
    assert_eq!((world.heads()[0].rows, world.heads()[0].is_incomplete()), (4, true));
    assert_eq!(world.called("end transfer"), 1, "a failed transfer is ended like a good one");
}

#[test]
fn an_image_that_does_not_come_ends_the_take_as_failed() {
    let empty = Shot { is_empty: true, ..Shot::default() };
    let broken = Shot { fails_at: Some((0, condition::OPERATION_ERROR)), ..Shot::default() };
    for (shot, take) in [(empty.clone(), take16 as fn() -> ToPart), (empty, take8), (broken.clone(), take16), (broken, take8)] {
        let world = takes(gives(vec![shot, Shot::default()]), open, &[take]);
        assert_eq!((one(&world).why, one(&world).may_hold, one(&world).images), (WhyEnded::TransferFailed, true, 1));
        assert_eq!(world.images.len(), 1, "what else was offered is still taken");
    }
}

#[test]
fn an_image_larger_than_any_takes_no_memory_and_the_text_says_its_size() {
    let info = ImageInfo { width: 9000, height: 9000, samples: 1, bits_per_sample: 16, bits_per_pixel: 16, pixel_type: 1, ..ImageInfo::default() };
    let world = takes(gives(vec![Shot { info: Some(info), ..Shot::default() }]), open, &[take16]);
    assert_eq!((one(&world).why, one(&world).may_hold, world.called("memory transfer")), (WhyEnded::TransferFailed, true, 0));
    assert!(one(&world).said.text.contains("9000 x 9000"));
}

/// Nothing is ever guessed: packed, compressed or strange samples are refused, and the helper asks for 8 bits from then on.
#[test]
fn a_layout_that_cannot_be_read_with_certainty() {
    let good = ImageInfo { width: 10, height: 9, samples: 1, bits_per_sample: 14, bits_per_pixel: 16, pixel_type: 1, ..ImageInfo::default() };
    for info in [
        ImageInfo { bits_per_pixel: 14, ..good },
        ImageInfo { bits_per_pixel: 12, bits_per_sample: 12, ..good },
        ImageInfo { compression: 6, ..good },
        ImageInfo { samples: 2, bits_per_pixel: 32, ..good },
        ImageInfo { bits_per_sample: 32, ..good },
        ImageInfo { pixel_type: 3, bits_per_sample: 8, bits_per_pixel: 8, ..good },
        ImageInfo { pixel_type: 2, samples: 3, bits_per_sample: 8, bits_per_pixel: 24, is_planar: true, ..good },
    ] {
        let world = takes(gives(vec![Shot { info: Some(info), ..Shot::default() }]), open, &[take16]);
        assert_eq!((one(&world).why, one(&world).images, world.called("memory transfer")), (WhyEnded::LayoutUnusable, 0, 0), "{info:?}");
        assert!(one(&world).may_hold);
    }
    let world = takes(gives(vec![Shot { info: Some(good), ..Shot::default() }]), open, &[take16]);
    assert_eq!((one(&world).why, world.heads()[0].bits_per_sample), (WhyEnded::Delivered, 14), "one image of a take may be different");
}

#[test]
fn words_display_and_black_are_read_before_got_it() {
    let show = crate::sim::bitmap::gray8(10, 9, &Shot::default().bytes(false), 1270.0);
    let shot = Shot { words: Some(b"{\"a\":1}\0rest".to_vec()), flavor: Some(cap::VANILLA), display: Some(show), ..Shot::default() };
    let habits = Habits { own: all(&[SAFE]), ..gives(vec![shot.clone()]) };
    let world = takes(habits, open_all, &[take16]);
    let whole = &world.images[0];
    assert_eq!((whole.image.description.as_deref(), whole.image.black), (Some("{\"a\":1}"), Black::Highest));
    assert_eq!(whole.display(), Some(shot.bytes(false).as_slice()));
    let odd = Shot { display: Some(crate::sim::bitmap::gray8(3, 3, &[9; 9], 0.0)), words: Some(vec![0xff, 0xfe]), ..Shot::default() };
    let world = takes(gives(vec![odd]), open_all, &[take16]);
    let whole = &world.images[0];
    assert_eq!((whole.display(), whole.image.description.as_deref(), whole.picture().len()), (None, None, 180), "the X-ray is kept without them");
}

// -------------------------------------------------------------------- the depth

#[test]
fn a_depth_that_the_source_does_not_give() {
    let cases: [(Habits, u8, &str); 8] = [
        (Habits { depths: vec![8, 14], ..Habits::default() }, 14, "16 bits aren't listed"),
        (Habits { depths: vec![8], ..Habits::default() }, 8, "14 bits aren't listed"),
        (Habits { pixel_type: cap::RGB, ..Habits::default() }, 8, "isn't gray"),
        (Habits { native_only: true, ..Habits::default() }, 8, "through memory"),
        (Habits { sets_otherwise: vec![(cap::TRANSFER_MECHANISM, cap::MEMORY, cap::NATIVE)], ..Habits::default() }, 8, "through memory"),
        (Habits { sets_otherwise: vec![(cap::BIT_DEPTH, 16, 8)], ..Habits::default() }, 14, "16 bits weren't taken"),
        (
            Habits { sets_otherwise: vec![(cap::BIT_DEPTH, 16, 12), (cap::BIT_DEPTH, 14, 12)], depths: vec![8, 12, 14, 16], ..Habits::default() },
            8,
            "14 bits weren't taken",
        ),
        (Habits { lacks: vec![cap::BIT_DEPTH], ..Habits::default() }, 8, "which depths"),
    ];
    for (habits, bits, why) in cases {
        let info =
            (habits.pixel_type == cap::RGB).then_some(ImageInfo { width: 10, height: 9, pixel_type: 2, bits_per_pixel: 24, ..ImageInfo::default() });
        let habits = Habits { enables: gives(vec![Shot { info, ..Shot::default() }]).enables, ..habits };
        let world = takes(habits, open, &[take16]);
        assert_eq!((one(&world).why, one(&world).bits), (WhyEnded::Delivered, Some(bits)), "{why}");
        assert!(one(&world).lower.contains(why), "{}", one(&world).lower);
    }
}

/// What was set stays set until the source is closed.
#[test]
fn after_16_bits_8_are_set_and_read_back() {
    let twice = || [vec![image(1, vec![Shot::default()])], vec![image(1, vec![Shot::default()])]].into();
    let world = takes(Habits { enables: twice(), ..Habits::default() }, open, &[take16, take8]);
    assert_eq!(world.heads().iter().map(|h| h.bits_per_point).collect::<Vec<_>>(), [16, 8]);
    let world = takes(Habits { enables: twice(), stays_deep: true, ..Habits::default() }, open, &[take16, take8]);
    let second = world.ends()[1];
    assert_eq!((second.why, second.bits, world.enabled), (WhyEnded::EnableRefused, None, 1), "not enabled: 16 bits in a bitmap are color");
    assert!(second.said.text.contains("it is 16"));
}

#[test]
fn a_source_that_answers_only_one_of_the_two_questions() {
    for only in [crate::twain::msg::GET, crate::twain::msg::GET_CURRENT] {
        let world = takes(Habits { answers_only: Some(only), ..gives(vec![Shot::default()]) }, open, &[take16]);
        assert_eq!(one(&world).why, WhyEnded::Delivered);
        assert_eq!(one(&world).bits, Some(if only == crate::twain::msg::GET { 16 } else { 8 }));
    }
}

#[test]
fn the_buffer_is_as_large_as_the_source_wants_within_limits() {
    use crate::twain::BufferSizes;
    let all = u32::MAX;
    for (min, max, preferred) in [(0, 0, 0), (all, all, all), (1 << 20, 1 << 30, all), (1, 90, 80), (5, all, 0)] {
        let world = takes(Habits { sizes: BufferSizes { min, max, preferred }, ..gives(vec![Shot::default()]) }, open, &[take16]);
        assert_eq!((one(&world).why, world.heads()[0].is_incomplete()), (WhyEnded::Delivered, false), "{min} {max} {preferred}");
    }
}

// -------------------------------------------------------------------- enabling

#[test]
fn a_source_that_cannot_be_enabled() {
    let world = takes(Habits { holds: vec![(cap::DEVICE_ONLINE, 0)], ..Habits::default() }, open, &[take16]);
    assert_eq!((one(&world).why, one(&world).bits, world.enabled), (WhyEnded::NotConnected, None, 0));
    let world = takes(Habits { enable: (Rc::FAILURE, condition::OPERATION_ERROR), ..Habits::default() }, open, &[take16]);
    assert_eq!((one(&world).why, one(&world).said.code, one(&world).may_hold), (WhyEnded::EnableRefused, Some(5), false));
    assert_eq!(one(&world).said.text, "words to code 5");
    let world = takes(Habits { enable: (Rc::CANCEL, 0), ..Habits::default() }, open, &[take16]);
    assert_eq!((one(&world).why, one(&world).bits), (WhyEnded::EnableRefused, None));
}

/// It shows its window although it was told not to.
#[test]
fn check_status_from_the_enable_is_a_yes() {
    let world = takes(Habits { enable: (Rc::CHECK_STATUS, 0), ..gives(vec![Shot::default()]) }, open_all, &[take16]);
    assert_eq!(one(&world).why, WhyEnded::Delivered);
}

/// Some show their window and wait for the exposure inside the call.
#[test]
fn a_source_that_waits_inside_the_enable() {
    let habits = Habits { enable_takes: secs(600), ..gives(vec![Shot::default()]) };
    assert_eq!(one(&takes(habits, open, &[take16])).why, WhyEnded::Delivered);
}

#[test]
fn a_stop_before_the_enable_enables_nothing() {
    let steps = [Step::Say(0, open), Step::Until(is_opened), Step::Say(1, take16), Step::Say(1, stop), Step::Until(is_ended), Step::Say(0, close)];
    let world = right(play(World::new(Habits::default(), &steps)));
    assert_eq!((one(&world).why, one(&world).bits, world.enabled), (WhyEnded::Stopped, None, 0));
}

#[test]
fn what_the_device_reports_becomes_states() {
    let events = [device_event::READY, device_event::CAPTURED, device_event::REMOVED];
    let mut happens: Vec<_> = events.iter().zip(1..).map(|(code, at)| (secs(at), After::Device(*code))).collect();
    happens.push((secs(4), After::Foreign));
    happens.push(image(4, vec![Shot::default()]));
    let world = takes(Habits { enables: [happens].into(), claims: true, ..Habits::default() }, open_all, &[take16]);
    let at = |state| world.said.iter().position(|(.., s)| *s == FromPart::State(state));
    assert!(at(State::SensorReady) < at(State::Exposed) && at(State::Exposed) < at(State::Receiving), "{:?}", world.said);
    assert!(at(State::Exposed) < at(State::SensorAway), "unplugged; the take goes on, and the image comes after all");
}

// -------------------------------------------------------------------- the messages

/// A source reports on whatever message comes next, and claims it with that.
#[test]
fn a_message_for_another_window_is_never_lost() {
    let happens = vec![(secs(1), After::Foreign), (secs(5), After::Foreign), image(5, vec![Shot::default()]), (secs(5), After::Foreign)];
    for claims in [false, true] {
        let world = takes(Habits { enables: [happens.clone()].into(), claims, ..Habits::default() }, open, &[take16]);
        assert_eq!((one(&world).why, world.foreign.0), (WhyEnded::Delivered, 3));
    }
}

/// The event comes between our empty message and the other window's, so that one is claimed with it.
#[test]
fn a_message_that_is_claimed_with_a_report_of_the_device_still_arrives() {
    // The message for the other window is the one that wakes the part.
    let happens = vec![(secs(1), After::Foreign), (secs(1), After::Device(device_event::READY)), image(5, vec![Shot::default()])];
    let world = takes(Habits { enables: [happens].into(), claims: true, reports_late: true, ..Habits::default() }, open, &[take16]);
    assert_eq!((one(&world).why, world.foreign), (WhyEnded::Delivered, (1, 1)));
}

#[test]
fn an_image_that_is_announced_and_not_there_is_passed_over() {
    let happens = vec![(secs(1), After::FalseReady), image(5, vec![Shot::default()])];
    let world = takes(Habits { enables: [happens].into(), ..Habits::default() }, open, &[take16]);
    assert_eq!((one(&world).why, one(&world).images, one(&world).may_hold), (WhyEnded::Delivered, 1, false));
}

#[test]
fn a_source_that_answers_not_open_fifty_times_is_gone() {
    let gone = Habits { enables: [vec![(secs(3), After::Broken(condition::BAD_DESTINATION))]].into(), ..Habits::default() };
    let world = takes(gone, open_all, &[take16]);
    assert_eq!((one(&world).why, one(&world).may_hold), (WhyEnded::SourceGone, true));
    let other = vec![(secs(3), After::Broken(condition::BUMMER))];
    let steps = [
        Step::Say(0, open),
        Step::Until(is_opened),
        Step::Say(1, take16),
        Step::Until(is_ready),
        Step::Pause(secs(60)),
        Step::Say(1, stop),
        Step::Until(is_ended),
        Step::Say(0, close),
    ];
    let world = right(play(World::new(Habits { enables: [other].into(), ..Habits::default() }, &steps)));
    assert_eq!(one(&world).why, WhyEnded::Stopped, "some answer so for each message that isn't theirs");
}

#[test]
fn the_source_wants_to_close() {
    let closes = |code| Habits { enables: [vec![(secs(3), After::Close(code))]].into(), ..Habits::default() };
    let world = takes(closes(condition::SUCCESS), open, &[take16]);
    assert_eq!((one(&world).why, one(&world).may_hold), (WhyEnded::ClosedByPerson, false), "no alarm");
    let world = takes(closes(condition::OPERATION_ERROR), open, &[take16]);
    assert_eq!((one(&world).why, one(&world).said.code), (WhyEnded::ClosedWithReason, Some(5)), "read before the disable, which clears it");
    // It claims the message of another window with the second thing it has to say.
    let happens = vec![(secs(3), After::Foreign), image(3, vec![Shot::default()]), (secs(3), After::Close(0))];
    takes(Habits { enables: [happens].into(), claims: true, ..Habits::default() }, open, &[take16]);
    // In either order, also if the source says both with one message.
    let (closes, shot, foreign) = ((secs(3), After::Close(0)), image(3, vec![Shot::default()]), (secs(3), After::Foreign));
    for both in [vec![closes.clone(), shot.clone()], vec![foreign.clone(), closes.clone(), shot.clone()], vec![foreign, shot, closes]] {
        let world = takes(Habits { enables: [both].into(), ..Habits::default() }, open, &[take16]);
        assert_eq!((one(&world).images, kinds(&world)), (1, vec![ImageKind::Asked]), "an image that is ready is taken all the same");
    }
}

// -------------------------------------------------------------------- "got it"

/// The source waits, in state 7, until the helper has the image on its disk. Meanwhile the messages run.
#[test]
fn got_it_is_said_only_when_the_image_is_stored() {
    let happens = vec![image(5, vec![Shot::default()]), (secs(6), After::Foreign), (secs(7), After::Device(device_event::READY))];
    let mut world = World::new(
        Habits { enables: [happens].into(), ..Habits::default() },
        &[Step::Say(0, open), Step::Until(is_opened), Step::Say(1, take16), Step::Until(is_ended), Step::Say(0, close)],
    );
    world.stores_after = Some(secs(20));
    let world = right(play(world));
    assert_eq!(one(&world).why, WhyEnded::Delivered);
    assert_eq!(world.foreign, (1, 1));
}

#[test]
fn an_image_that_cannot_be_stored_stays_until_it_is_or_a_person_gives_it_up() {
    fn not_yet() -> ToPart {
        ToPart::NotStored(NotStored { image: 1, why: WhyNotStored::Full, given_up: false })
    }
    fn given_up() -> ToPart {
        ToPart::NotStored(NotStored { image: 1, why: WhyNotStored::Full, given_up: true })
    }
    for last in [(|| ToPart::Stored(1)) as fn() -> ToPart, given_up] {
        let steps = [
            Step::Say(0, open),
            Step::Until(is_opened),
            Step::Say(1, take16),
            Step::Until(is_data),
            Step::Pause(secs(1)),
            Step::Say(1, not_yet),
            Step::Pause(secs(600)),
            Step::Say(1, stop),
            Step::Pause(secs(1)),
            Step::Say(1, last),
            Step::Until(is_ended),
            Step::Say(0, close),
        ];
        let mut world = World::new(gives(vec![Shot::default()]), &steps);
        world.stores_after = None;
        let world = right(play(world));
        let end = world.said.iter().find(|(.., s)| is_ended(s)).map(|(when, ..)| *when);
        assert!(end > Some(secs(600)), "also a stop waits for it");
        assert_eq!((one(&world).images, one(&world).may_hold), (1, false));
    }
}

/// Then nobody can store it. The source isn't told anything, so it still has the image.
#[test]
fn if_the_helper_dies_with_an_image_open_the_source_keeps_it() {
    let steps = [Step::Say(0, open), Step::Until(is_opened), Step::Say(1, take16), Step::Until(is_data), Step::Die];
    let mut world = World::new(gives(vec![Shot::default()]), &steps);
    world.stores_after = None;
    let ending = play(world);
    assert_eq!((ending.state, ending.world.called("end transfer"), ending.world.called("disable")), (7, 0, 0));
    assert_eq!(ending.world.ended_at, secs(5), "the program ends at once, by itself");
    assert_eq!(ending.world.faults, Vec::<String>::new());
}

#[test]
fn if_the_helper_dies_while_nothing_is_open_all_is_closed_in_order() {
    let steps = [Step::Say(0, open), Step::Until(is_opened), Step::Say(1, take16), Step::Until(is_ready), Step::Pause(secs(1)), Step::Die];
    right(play(World::new(gives(vec![Shot::default()]), &steps)));
    let world = World::new(Habits { enables: [vec![image(1, vec![Shot::default()])]].into(), ..Habits::default() }, &steps);
    let ending = play(world);
    assert_eq!((ending.state, ending.world.called("disable")), (6, 0), "an image that is ready isn't thrown away");
}

#[test]
fn if_the_helper_dies_while_the_source_is_finishing_it_still_gets_its_time() {
    let steps = [
        Step::Say(0, open_all),
        Step::Until(is_opened),
        Step::Say(1, take16),
        Step::Until(is_ready),
        Step::Say(1, stop),
        Step::Until(|s| matches!(s, FromPart::State(State::Finishing))),
        Step::Die,
    ];
    let habits = Habits { refusals: [refuses(0x8500, vec![(secs(9), After::Close(0))])].into(), ..Habits::default() };
    assert_eq!(right(play(World::new(habits, &steps))).ended_at, secs(9));
    // The longest that it can take without the source being stuck in a call. The helper ends the program by force after 90 seconds.
    let habits = Habits { refusals: vec![refuses(0x8500, vec![]); 3].into(), ..Habits::default() };
    assert_eq!(right(play(World::new(habits, &steps))).ended_at, secs(60));
}

#[test]
fn a_source_that_refuses_got_it() {
    let world = takes(Habits { end_fails: true, ..gives(vec![Shot::default(), Shot::default()]) }, open, &[take16]);
    assert_eq!((one(&world).why, one(&world).images, one(&world).may_hold), (WhyEnded::Delivered, 1, true));
}

// -------------------------------------------------------------------- more than one image

#[test]
fn more_images_than_asked_for_are_extras() {
    let world = takes(gives(vec![Shot::default(); 3]), open, &[take16]);
    assert_eq!((one(&world).images, kinds(&world)), (3, vec![ImageKind::Asked, ImageKind::Extra, ImageKind::Extra]));
    let world = takes(Habits { one_by_one: true, ..gives(vec![Shot::default(); 3]) }, open, &[take16]);
    assert_eq!(one(&world).images, 3, "it is asked once more before it is disabled");
    let world = takes(Habits { counts: false, ..gives(vec![Shot::default(); 2]) }, open, &[take16]);
    assert_eq!(one(&world).images, 2);
}

/// If all ends in the middle of the second one, the helper knows that there was a second.
#[test]
fn each_image_is_said_before_anything_of_it_is_touched() {
    for (take, one_by_one) in [(take8 as fn() -> ToPart, false), (take16, false), (take16, true)] {
        let world = takes(Habits { one_by_one, ..gives(vec![Shot::default(); 3]) }, open, &[take]);
        let order: Vec<bool> = world
            .said
            .iter()
            .filter_map(|(.., said)| match said {
                FromPart::State(State::Receiving) => Some(false),
                FromPart::Image(_) => Some(true),
                _ => None,
            })
            .collect();
        assert_eq!(order, [false, true, false, true, false, true]);
    }
    let happens = vec![(secs(1), After::FalseReady), (secs(9), After::Close(0))];
    let world = takes(Habits { enables: [happens].into(), ..Habits::default() }, open, &[take16]);
    assert!(!world.said.iter().any(|(.., s)| *s == FromPart::State(State::Receiving)), "what isn't there isn't said either");
}

fn exposed(after: u64) -> (Duration, After) {
    (secs(after), After::Device(device_event::CAPTURED))
}

/// The source has reported an exposure and is still reading the sensor when the stop comes. A disable would throw the image away.
#[test]
fn a_stop_waits_for_the_image_of_an_exposure_that_was_reported() {
    let plan = |happens| Habits { enables: [happens].into(), ..Habits::default() };
    let world = stopped(plan(vec![exposed(2), image(12, vec![Shot::default()])]), open_all, secs(3));
    assert_eq!((one(&world).why, kinds(&world), one(&world).may_hold, world.lost), (WhyEnded::Stopped, vec![ImageKind::Late], false, 0));
    // The report and the stop at the same time.
    let world = stopped(plan(vec![exposed(3), image(12, vec![Shot::default()])]), open_all, secs(3));
    assert_eq!((kinds(&world), world.lost), (vec![ImageKind::Late], 0));
    // "Ready" with nothing there doesn't end the waiting.
    let world = stopped(plan(vec![exposed(2), (secs(5), After::FalseReady), image(12, vec![Shot::default()])]), open_all, secs(3));
    assert_eq!((kinds(&world), world.lost), (vec![ImageKind::Late], 0));
}

#[test]
fn an_exposure_whose_image_never_comes_is_said_at_the_end() {
    let plan = |happens| Habits { enables: [happens].into(), ..Habits::default() };
    let end_of = |world: &World| world.said.iter().find(|(.., s)| is_ended(s)).map(|(when, ..)| *when);
    let world = stopped(plan(vec![exposed(2)]), open_all, secs(3));
    assert_eq!((one(&world).why, one(&world).may_hold, world.lost, end_of(&world)), (WhyEnded::Stopped, true, 1, Some(secs(33))));
    let refusals = vec![refuses(0x8500, vec![]); 3].into();
    let world = stopped(Habits { refusals, ..plan(vec![exposed(2)]) }, open_all, secs(3));
    assert_eq!((one(&world).may_hold, end_of(&world)), (true, Some(secs(63))), "not longer than a source that is still finishing");
    // The source itself says that nothing more comes.
    let world = takes(plan(vec![exposed(2), (secs(4), After::Close(5))]), open_all, &[take16]);
    assert_eq!((one(&world).why, one(&world).may_hold, end_of(&world)), (WhyEnded::ClosedWithReason, true, Some(secs(4))));
}

/// Somebody presses the button once more while the first image is being stored.
#[test]
fn a_second_exposure_while_the_first_image_is_stored() {
    let happens = vec![exposed(1), image(5, vec![Shot::default()]), exposed(6), image(20, vec![Shot::default()])];
    let steps = [Step::Say(0, open_all), Step::Until(is_opened), Step::Say(1, take16), Step::Until(is_ended), Step::Say(0, close)];
    let mut world = World::new(Habits { enables: [happens].into(), ..Habits::default() }, &steps);
    world.stores_after = Some(secs(3));
    let world = right(play(world));
    assert_eq!((one(&world).why, kinds(&world), world.lost), (WhyEnded::Delivered, vec![ImageKind::Asked, ImageKind::Extra], 0));
}

/// Two exposures, one image: the first image doesn't make the second exposure forgotten.
#[test]
fn two_exposures_and_one_image() {
    let happens = vec![exposed(1), exposed(2), image(5, vec![Shot::default()]), image(20, vec![Shot::default()])];
    let world = takes(Habits { enables: [happens.clone()].into(), ..Habits::default() }, open_all, &[take16]);
    assert_eq!((kinds(&world), one(&world).may_hold, world.lost), (vec![ImageKind::Asked, ImageKind::Extra], false, 0));
    let world = takes(Habits { enables: [happens[..3].to_vec()].into(), ..Habits::default() }, open_all, &[take16]);
    assert_eq!((one(&world).why, one(&world).images, one(&world).may_hold, world.lost), (WhyEnded::Delivered, 1, true, 1));
}

/// The source refused to be disabled, and while its image is stored somebody presses the button once more.
#[test]
fn an_exposure_while_the_source_is_finishing_gets_its_time_too() {
    let steps = [Step::Say(0, open_all), Step::Until(is_opened), Step::Say(1, take16), Step::Until(is_ready), Step::Say(1, stop)];
    let steps = [&steps[..], &[Step::Until(is_ended), Step::Say(0, close)]].concat();
    let happens = vec![image(5, vec![Shot::default()]), exposed(6), image(20, vec![Shot::default()])];
    let mut world = World::new(Habits { refusals: [refuses(0x8500, happens)].into(), ..Habits::default() }, &steps);
    world.stores_after = Some(secs(3));
    let world = right(play(world));
    assert_eq!((kinds(&world), one(&world).may_hold, world.lost), (vec![ImageKind::Late, ImageKind::Extra], false, 0));
    // It says that it wants to close: nothing more comes, and nobody waits.
    let happens = vec![exposed(6), (secs(8), After::Close(0))];
    let world = right(play(World::new(Habits { refusals: [refuses(0x8500, happens)].into(), ..Habits::default() }, &steps)));
    assert_eq!((one(&world).why, one(&world).may_hold, world.ended_at), (WhyEnded::Stopped, true, secs(8)));
}

/// The helper's patience after a stop is 90 seconds, and begins anew with each image. With each image the source gets its time anew too, and with
/// nothing else.
#[test]
fn only_an_image_gives_a_source_more_time() {
    let happens = vec![exposed(1), exposed(2), image(28, vec![Shot::default()]), image(50, vec![Shot::default()])];
    let world = stopped(Habits { enables: [happens].into(), ..Habits::default() }, open_all, secs(3));
    assert_eq!((kinds(&world), world.lost), (vec![ImageKind::Late, ImageKind::Extra], 0), "the second one 47 seconds after the stop");
    let broken = || Shot { fails_at: Some((0, condition::OPERATION_ERROR)), ..Shot::default() };
    let happens = (1..9).map(|i| image(i * 25, vec![broken()])).collect();
    let refusals = [vec![refuses(0x8500, happens)], vec![refuses(0x8500, vec![]); 20]].concat().into();
    let world = stopped(Habits { refusals, ..Habits::default() }, open_all, secs(3));
    assert_eq!((one(&world).why, one(&world).may_hold, world.ended_at), (WhyEnded::TransferFailed, true, secs(63)));
}

/// Nobody can store it. It is left with the source, also if it is ready only after that.
#[test]
fn if_the_helper_dies_after_an_exposure_its_image_stays_with_the_source() {
    let steps = [Step::Say(0, open_all), Step::Until(is_opened), Step::Say(1, take16), Step::Until(is_ready), Step::Pause(secs(3)), Step::Die];
    let happens = vec![exposed(2), image(12, vec![Shot::default()])];
    let ending = play(World::new(Habits { enables: [happens].into(), ..Habits::default() }, &steps));
    assert_eq!((ending.state, ending.world.lost, ending.world.ended_at), (6, 0, secs(12)));
}

#[test]
fn a_source_that_never_stops_sending_is_stopped_after_500() {
    let small = Shot { width: 1, height: 1, ..Shot::default() };
    for one_by_one in [false, true] {
        let world = play(World::new(
            Habits { one_by_one, ..gives(vec![small.clone(); 503]) },
            &[Step::Say(0, open), Step::Until(is_opened), Step::Say(1, take16), Step::Until(is_ended), Step::Say(0, close)],
        ))
        .world;
        assert_eq!((one(&world).images, one(&world).may_hold), (500, true));
    }
}

#[test]
fn the_last_images_again_only_if_the_source_can() {
    let habits = Habits {
        own: all(&[AGAIN]),
        enables: [vec![image(1, vec![Shot::default(); 2])], vec![image(1, vec![Shot::default()])]].into(),
        ..Habits::default()
    };
    let world = takes(habits, open_all, &[again, take16]);
    assert_eq!(kinds(&world), [ImageKind::Again, ImageKind::Again, ImageKind::Asked]);
    let habits = Habits { own: all(&[AGAIN]), ..gives(vec![Shot::default()]) };
    assert_eq!(takes(habits, open_all, &[again]).caps.get(&AGAIN), Some(&0), "taken back at once, not only before the next enable");
    for open in [open as fn() -> ToPart, open_all] {
        let world = takes(Habits::default(), open, &[again]);
        assert_eq!((one(&world).why, one(&world).bits, world.enabled), (WhyEnded::NothingToGiveAgain, None, 0));
    }
}

// -------------------------------------------------------------------- stopping

fn stopped(habits: Habits, open: fn() -> ToPart, after: Duration) -> World {
    let steps = [
        Step::Say(0, open),
        Step::Until(is_opened),
        Step::Say(1, take16),
        Step::Until(is_ready),
        Step::Pause(after),
        Step::Say(1, stop),
        Step::Until(is_ended),
        Step::Say(0, close),
    ];
    right(play(World::new(habits, &steps)))
}

#[test]
fn a_stop_while_nothing_happened() {
    let world = stopped(Habits::default(), open, secs(700));
    assert_eq!((one(&world).why, one(&world).images, one(&world).may_hold, one(&world).bits), (WhyEnded::Stopped, 0, false, Some(16)));
}

/// An image that is ready when the stop comes: a disable would throw it away.
#[test]
fn a_stop_takes_every_image_that_is_offered() {
    let world = stopped(gives(vec![Shot::default(); 2]), open, secs(5));
    assert_eq!((one(&world).images, kinds(&world)), (2, vec![ImageKind::Late, ImageKind::Extra]));
    assert_eq!(one(&world).why, WhyEnded::Stopped);
}

#[test]
fn a_source_that_cries_ready_for_ever_is_stopped_all_the_same() {
    let world = stopped(Habits { cries_ready: true, ..Habits::default() }, open, secs(3));
    assert_eq!((one(&world).why, one(&world).images, one(&world).may_hold), (WhyEnded::Stopped, 0, false));
}

fn refuses(code: u16, happens: Vec<(Duration, After)>) -> (u16, Vec<(Duration, After)>) {
    (code, happens)
}

#[test]
fn a_source_that_is_still_finishing_gets_its_time() {
    // The X-ray was being taken when the stop came.
    let habits = Habits { refusals: [refuses(0x8500, vec![image(12, vec![Shot::default()])])].into(), ..Habits::default() };
    let world = stopped(habits, open_all, secs(3));
    assert_eq!((one(&world).why, kinds(&world), one(&world).may_hold), (WhyEnded::Stopped, vec![ImageKind::Late], false));
    assert!(world.said.iter().any(|(.., s)| *s == FromPart::State(State::Finishing)));
    // There was nothing after all.
    let habits = Habits { refusals: [refuses(0x8500, vec![(secs(12), After::Close(0))])].into(), ..Habits::default() };
    let world = stopped(habits, open_all, secs(3));
    assert_eq!((one(&world).why, one(&world).images, one(&world).may_hold), (WhyEnded::Stopped, 0, false));
    assert_eq!(world.called("disable"), 2, "asking in a loop doesn't help");
}

#[test]
fn without_a_sign_it_is_asked_after_30_seconds_and_once_more_after_60() {
    let disables = |refusals: usize, happens: Vec<(Duration, After)>| {
        let mut all = vec![refuses(0x8500, happens)];
        all.resize(refusals, refuses(0x8500, vec![]));
        let world = stopped(Habits { refusals: all.into(), ..Habits::default() }, open_all, secs(3));
        let time = |is_it: fn(&FromPart) -> bool| world.said.iter().find(|(.., s)| is_it(s)).map(|(when, ..)| *when).unwrap_or_default();
        let waited = time(is_ended) - time(|s| matches!(s, FromPart::State(State::Finishing)));
        (world.called("disable"), one(&world).may_hold, one(&world).images, waited.as_secs())
    };
    assert_eq!(disables(1, vec![]), (2, true, 0, 30));
    assert_eq!(disables(2, vec![]), (3, true, 0, 60));
    assert_eq!(disables(3, vec![]), (3, true, 0, 60), "then it counts as disabled");
    assert_eq!(disables(2, vec![image(45, vec![Shot::default()])]), (3, true, 1, 45), "its image still comes in the second half");
    assert_eq!(disables(2, vec![(secs(1), After::FalseReady)]), (3, true, 0, 60), "a false sign is none");
}

#[test]
fn any_code_means_finishing_while_disabling_is_safe_and_else_only_those_that_are_set() {
    let refusal = || Habits { refusals: [refuses(1, vec![image(3, vec![Shot::default()])])].into(), ..Habits::default() };
    let world = stopped(Habits { own: all(&[SAFE]), ..refusal() }, open_all, secs(3));
    assert_eq!((one(&world).images, world.called("disable")), (1, 2));
    assert!(world.said.iter().any(|(.., s)| *s == FromPart::State(State::Ready { safe: true })));
    let ending = play(World::new(
        refusal(),
        &[
            Step::Say(0, open_all),
            Step::Until(is_opened),
            Step::Say(1, take16),
            Step::Until(is_ready),
            Step::Say(1, stop),
            Step::Until(is_ended),
            Step::Say(0, close),
        ],
    ));
    assert_eq!((one(&ending.world).images, ending.world.called("disable")), (0, 1), "it counts as disabled at once");
}

/// It refuses with a code that says nothing. If it gave no image, nobody knows what it has; and it is asked once more before the next enable.
#[test]
fn a_source_that_refuses_to_be_disabled_for_no_reason() {
    let twice = || [vec![image(1, vec![Shot::default()])], vec![image(1, vec![Shot::default()])]].into();
    let world = takes(Habits { enables: twice(), refusals: [refuses(1, vec![])].into(), ..Habits::default() }, open, &[take16, take16]);
    let ends = world.ends();
    assert_eq!((ends[0].may_hold, ends[1].why, kinds(&world).len()), (false, WhyEnded::Delivered, 2), "it gave its image: no alarm each time");
    let world = stopped(Habits { refusals: [refuses(1, vec![])].into(), ..Habits::default() }, open, secs(3));
    assert_eq!((one(&world).why, one(&world).may_hold), (WhyEnded::Stopped, true));
}

/// The disable that follows an image may be refused too.
#[test]
fn a_refusal_after_the_image_was_delivered() {
    let habits = Habits { refusals: [refuses(0x8500, vec![image(3, vec![Shot::default()])])].into(), ..gives(vec![Shot::default()]) };
    let world = takes(habits, open_all, &[take16]);
    assert_eq!((one(&world).why, kinds(&world)), (WhyEnded::Delivered, vec![ImageKind::Asked, ImageKind::Extra]));
}

#[test]
fn windows_wants_the_program_to_end() {
    let steps = [Step::Say(0, open), Step::Until(is_opened), Step::Say(1, take16)];
    let happens = vec![(secs(3), After::Quit), image(3, vec![Shot::default()])];
    let world = right(play(World::new(Habits { enables: [happens].into(), ..Habits::default() }, &steps)));
    assert_eq!((one(&world).why, one(&world).images, world.quit_again), (WhyEnded::Stopped, 1, 1), "first the image, then \"quit\" once more");
    // While the source is still finishing.
    let habits = Habits {
        enables: [vec![(secs(3), After::Quit)]].into(),
        refusals: [refuses(0x8500, vec![(secs(1), After::Quit), image(9, vec![Shot::default()])])].into(),
        ..Habits::default()
    };
    let steps = [Step::Say(0, open_all), Step::Until(is_opened), Step::Say(1, take16)];
    assert_eq!(one(&right(play(World::new(habits, &steps)))).images, 1);
}

#[test]
fn a_word_of_the_helper_that_cannot_be_ends_the_talk_and_touches_nothing() {
    let steps = [Step::Say(0, open), Step::Until(is_opened), Step::Say(1, take16), Step::Until(is_ready), Step::Say(1, || ToPart::Stored(9))];
    let ending = play(World::new(gives(vec![Shot::default()]), &steps));
    assert_eq!(ending.state, 2);
    assert_eq!((ending.world.ends().len(), ending.world.called("disable")), (0, 1));
}
