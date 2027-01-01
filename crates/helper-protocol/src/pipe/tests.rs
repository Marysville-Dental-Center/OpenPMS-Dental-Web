// SPDX-License-Identifier: AGPL-3.0-or-later
use super::*;
use sha2::{Digest, Sha256};
use std::{
    collections::VecDeque,
    io::{self, Read},
    time::Duration,
};

fn device() -> Device {
    Device {
        source: "Made-up Sensor".into(),
        safe_capability: Some(0x8001),
        again_capability: Some(0x8002),
        background_capability: None,
        display_item: Some(0x8003),
        finishing_codes: vec![0x8004],
        own_capability: Some(0x8005),
        own: vec![("Exam.Kind".into(), "Détail 2".into()), ("sensor.Filter1".into(), "3".into())],
        reports: true,
        byte_order: ByteOrder::Little,
        window: true,
    }
}

fn source() -> Source {
    Source { name: "Made-up Sensor".into(), maker: "Nobody".into(), version: "1.0".into() }
}

fn hello() -> FromPart {
    let manager = Some(Manager { file: "C:\\Windows\\System32\\TWAINDSM.dll".into(), version: "2.5".into() });
    FromPart::Hello(Hello { version: VERSION, process: 4711, bits: 64, manager })
}

fn opened() -> Opened {
    let depths = vec![8, 14, 16];
    Opened { source: source(), version_text: "made up".into(), depths, knows_safe: true, knows_again: true, reports: false, without_window: false }
}

fn reason() -> Reason {
    Reason { why: CannotOpen::InUse, said: Said { code: Some(4), text: "In use".into() } }
}

/// 3 x 2 points of 16 bits, and the same with 8 bits for display: 12 and 6 bytes.
fn image(number: u32, kind: ImageKind, bytes: &[u8]) -> Image {
    Image {
        image: number,
        kind,
        width: 3,
        height: Some(2),
        rows: 2,
        gaps: vec![],
        bits_per_sample: 14,
        bits_per_point: 16,
        black: Black::Highest,
        byte_order: ByteOrder::Little,
        per_meter: Some([50_000, 50_000]),
        description: Some("{\"made\": \"up\"}".into()),
        length: 12,
        display: Some(Display { width: 3, height: 2, length: 6 }),
        sha256: Sha256::digest(bytes).into(),
    }
}

fn bytes() -> Vec<u8> {
    (0..18).collect()
}

fn asked() -> Image {
    image(1, ImageKind::Asked, &bytes())
}

fn data(image: u32, offset: u64, bytes: &[u8]) -> FromPart {
    FromPart::Data(Data { image, offset, bytes: bytes.into() })
}

fn ended(why: WhyEnded, images: u32) -> FromPart {
    FromPart::Ended(Ended { why, said: Said::default(), images, may_hold: false, bits: Some(14), lower: String::new() })
}

const TAKE: ToPart = ToPart::Take(Take { bits: 16, again: false });
const PERSON: ToPart = ToPart::Stop(StopWhy::Person);

fn all_from_part() -> Vec<(u32, FromPart)> {
    let inside = Some(Inside { call: "open source".into(), seconds: 3 });
    use State::{Enabling, Exposed, Finishing, Ready, Receiving, SensorAway, SensorReady, Stopping};
    let states = [Enabling, Ready { safe: true }, SensorReady, SensorAway, Exposed, Receiving, Stopping, Finishing];
    let mut all = vec![
        (0, hello()),
        (0, FromPart::Hello(Hello { version: VERSION, process: 1, bits: 32, manager: None })),
        (0, FromPart::Sources(Ok(vec![source(), source()]))),
        (0, FromPart::Sources(Err(reason()))),
        (0, FromPart::Opened(Ok(opened()))),
        (0, FromPart::Opened(Err(reason()))),
        (7, FromPart::Image(asked())),
        (7, FromPart::Image(Image { rows: 1, length: 6, display: None, description: None, per_meter: None, ..asked() })),
        (7, data(1, 0, &[1, 2, 3])),
        (7, ended(WhyEnded::Delivered, 1)),
        (0, FromPart::Beat(Beat { unanswered: 0, inside: None })),
        (0, FromPart::Beat(Beat { unanswered: 70, inside })),
        (0, FromPart::Log("disable refused 0x8004".into())),
    ];
    all.extend(states.map(|s| (7, FromPart::State(s))));
    all
}

fn all_to_part() -> Vec<(u32, ToPart)> {
    vec![
        (0, ToPart::List),
        (0, ToPart::Open(device())),
        (7, TAKE),
        (7, ToPart::Take(Take { bits: 8, again: true })),
        (7, ToPart::Stored(1)),
        (7, ToPart::NotStored(NotStored { image: 1, why: WhyNotStored::Full, given_up: false })),
        (7, PERSON),
        (0, ToPart::Close),
    ]
}

/// A pipe that gives one byte at a time.
struct Slow<'a>(&'a [u8]);
impl Read for Slow<'_> {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        let n = buffer.len().min(1);
        self.0.read(&mut buffer[..n])
    }
}

fn frame_of(take: u32, said: &FromPart) -> Vec<u8> {
    let mut frame = Vec::new();
    said.write(take, &mut frame).expect("written");
    frame
}

/// A frame made by hand, as `write` refuses what can't be read.
fn by_hand(kind: u8, take: u32, body: &[u8]) -> Vec<u8> {
    let mut frame = Vec::from((body.len() as u32).to_le_bytes());
    frame.push(kind);
    frame.extend(take.to_le_bytes());
    frame.extend(body);
    frame
}

/// Neither written nor read.
fn is_refused(take: u32, said: &FromPart, kind: u8, body: &impl serde::Serialize) -> bool {
    let frame = by_hand(kind, take, &serde_json::to_vec(body).expect("JSON"));
    said.write(take, &mut Vec::new()).is_err() && matches!(FromPart::read(&mut frame.as_slice()), Err(Error::Misfit(_)))
}

fn is_image_refused(image: Image) -> bool {
    is_refused(7, &FromPart::Image(image.clone()), 69, &image)
}

#[test]
fn every_frame_arrives_as_it_was_sent_one_after_the_other() {
    let frames: Vec<u8> = all_from_part().iter().flat_map(|(take, said)| frame_of(*take, said)).collect();
    let mut pipe = Slow(&frames);
    for sent in all_from_part() {
        assert_eq!(FromPart::read(&mut pipe).expect("read"), sent);
    }
    assert!(matches!(FromPart::read(&mut pipe), Err(Error::Ended)));

    let mut frames = Vec::new();
    for (take, said) in all_to_part() {
        said.write(take, &mut frames).expect("written");
    }
    let mut pipe = Slow(&frames);
    for sent in all_to_part() {
        assert_eq!(ToPart::read(&mut pipe).expect("read"), sent);
    }
    assert!(matches!(ToPart::read(&mut pipe), Err(Error::Ended)));
}

#[test]
fn a_frame_that_is_cut_off_at_any_byte_is_a_broken_pipe() {
    for (take, said) in all_from_part() {
        let frame = frame_of(take, &said);
        for end in 1..frame.len() {
            assert!(matches!(FromPart::read(&mut &frame[..end]), Err(Error::Io(_))), "{said:?} after {end} bytes");
        }
    }
    for (take, said) in all_to_part() {
        let mut frame = Vec::new();
        said.write(take, &mut frame).expect("written");
        for end in 1..frame.len() {
            assert!(matches!(ToPart::read(&mut &frame[..end]), Err(Error::Io(_))), "{said:?} after {end} bytes");
        }
    }
}

#[test]
fn a_length_alone_takes_no_memory_and_ends_the_pipe() {
    for (kind, longest) in [(65, MAX_BODY), (69, MAX_BODY), (70, MAX_DATA + 12), (73, MAX_BODY), (200, MAX_BODY)] {
        let mut frame = by_hand(kind, 0, &[]);
        frame[..4].copy_from_slice(&(longest as u32 + 1).to_le_bytes());
        assert!(matches!(FromPart::read(&mut frame.as_slice()), Err(Error::Misfit(Misfit("a frame that is too long")))), "{kind}");
        frame[..4].copy_from_slice(&(longest as u32).to_le_bytes());
        assert!(matches!(FromPart::read(&mut frame.as_slice()), Err(Error::Io(_))), "{kind}: as long as may be, and cut off");
    }
}

#[test]
fn what_is_no_message_ends_the_pipe() {
    let misfits = [
        b"sensor: device opened\r\n".to_vec(),
        by_hand(200, 0, &[]),
        by_hand(1, 0, &[]),
        by_hand(65, 0, b"{"),
        by_hand(68, 7, b"\"dreaming\""),
        by_hand(72, 0, b"{\"inside\":null,\"more\":1}"),
        by_hand(70, 7, &[0; 11]),
        by_hand(70, 7, &[0; 12]),
        // A take where none belongs, and none where one does.
        by_hand(72, 7, b"{\"inside\":null}"),
        by_hand(68, 0, b"\"exposed\""),
    ];
    for frame in misfits {
        assert!(matches!(FromPart::read(&mut frame.as_slice()), Err(Error::Misfit(_))), "{frame:?}");
    }
    for frame in [by_hand(65, 0, &[]), by_hand(1, 0, b"1"), by_hand(1, 7, &[]), by_hand(4, 0, b"1"), by_hand(4, 7, b"-1")] {
        assert!(matches!(ToPart::read(&mut frame.as_slice()), Err(Error::Misfit(_))), "{frame:?}");
    }
}

#[test]
fn each_limit_holds_and_one_above_it_is_refused() {
    let name = |n: usize| Source { name: "ä".repeat(n), ..source() };
    let sources = |list: Vec<Source>| FromPart::Sources(Ok(list));
    frame_of(0, &sources(vec![name(MAX_NAME); MAX_SOURCES]));
    for list in [vec![name(MAX_NAME + 1)], vec![source(); MAX_SOURCES + 1], vec![Source { maker: "a\u{7}".into(), ..source() }]] {
        assert!(is_refused(0, &sources(list.clone()), 66, &Ok::<_, Reason>(list)));
    }

    let depths = |n: usize| Opened { depths: vec![8; n], ..opened() };
    frame_of(0, &FromPart::Opened(Ok(depths(MAX_ITEMS))));
    assert!(is_refused(0, &FromPart::Opened(Ok(depths(MAX_ITEMS + 1))), 67, &Ok::<_, Reason>(depths(MAX_ITEMS + 1))));

    frame_of(0, &FromPart::Log("a".repeat(MAX_TEXT)));
    for line in ["a".repeat(MAX_TEXT + 1), "two\nlines".into()] {
        assert!(is_refused(0, &FromPart::Log(line.clone()), 73, &line));
    }

    frame_of(7, &data(1, 0, &vec![0; MAX_DATA]));
    assert!(data(1, 0, &vec![0; MAX_DATA + 1]).write(7, &mut Vec::new()).is_err());

    for other in
        [Hello { version: VERSION + 1, process: 1, bits: 64, manager: None }, Hello { version: VERSION, process: 1, bits: 16, manager: None }]
    {
        assert!(is_refused(0, &FromPart::Hello(other.clone()), 65, &other));
    }

    let names = ["".to_owned(), "a".repeat(MAX_NAME + 1), "a\n".into()].map(|source| Device { source, ..device() });
    let codes = Device { finishing_codes: vec![1; MAX_ITEMS + 1], ..device() };
    let own = |all: &[(&str, &str)]| Device { own: all.iter().map(|(name, value)| ((*name).into(), (*value).into())).collect(), ..device() };
    assert_eq!(device().own_text(), "Exam.Kind=Détail 2;sensor.Filter1=3");
    // "a.b=" are four bytes, and this letter has two.
    ToPart::Open(own(&[("a.b", &"é".repeat(510))])).write(0, &mut Vec::new()).expect("just short enough");
    let wrong_ones = [
        own(&[("a.b", &"é".repeat(511))]),
        own(&[("Kind", "1")]),
        own(&[("Exam.1st", "1")]),
        own(&[("Exam.Kind.More", "1")]),
        own(&[("Exam.", "1")]),
        own(&[(&format!("Exam.{}", "a".repeat(28)), "1")]),
        own(&[("Exam.Kind", "")]),
        own(&[("Exam.Kind", "1;Exam.Other=2")]),
        own(&[("Exam.Kind", "1=2")]),
        own(&[("Exam.Kind", "1\n")]),
        // Twice the same, and out of order.
        own(&[("Exam.Kind", "1"), ("exam.kind", "2")]),
        own(&[("Sensor.Filter", "1"), ("exam.kind", "2")]),
    ];
    for wrong in names.into_iter().chain([codes]).chain(wrong_ones) {
        let frame = by_hand(2, 0, &serde_json::to_vec(&wrong).expect("JSON"));
        assert!(matches!(ToPart::read(&mut frame.as_slice()), Err(Error::Misfit(_))));
        assert!(ToPart::Open(wrong).write(0, &mut Vec::new()).is_err());
    }
    assert!(ToPart::Take(Take { bits: 12, again: false }).write(1, &mut Vec::new()).is_err());
}

#[test]
fn a_picture_that_cannot_be_is_refused() {
    // The largest there is: 8192 x 8192 x 2.
    let largest = Image { width: MAX_SIDE, height: Some(MAX_SIDE), rows: MAX_SIDE, length: MAX_PICTURE, display: None, ..asked() };
    frame_of(7, &FromPart::Image(largest.clone()));
    let display = Display { width: MAX_SIDE, height: MAX_SIDE, length: MAX_DISPLAY };
    frame_of(7, &FromPart::Image(Image { display: Some(display), ..largest.clone() }));
    let turned = Display { width: 2, height: 3, length: 6 };
    frame_of(7, &FromPart::Image(Image { display: Some(turned), ..asked() }));

    let wrong = [
        Image { image: 0, ..asked() },
        Image { width: 0, length: 0, ..asked() },
        Image { width: MAX_SIDE + 1, length: 4 * u64::from(MAX_SIDE + 1), display: None, ..asked() },
        Image { height: Some(MAX_SIDE + 1), display: None, ..asked() },
        Image { height: None, rows: MAX_SIDE + 1, length: 6 * u64::from(MAX_SIDE + 1), display: None, ..asked() },
        // Three bytes a point are too many for the largest.
        Image { bits_per_point: 24, bits_per_sample: 8, length: 3 << 26, ..largest },
        Image { rows: 0, length: 0, ..asked() },
        Image { rows: 3, length: 18, ..asked() },
        Image { length: 11, ..asked() },
        Image { length: 13, ..asked() },
        Image { length: u64::MAX, ..asked() },
        Image { bits_per_sample: 8, ..asked() },
        Image { bits_per_sample: 17, ..asked() },
        Image { bits_per_point: 8, length: 6, ..asked() },
        Image { bits_per_point: 32, length: 24, ..asked() },
        Image { bits_per_point: 0, length: 0, ..asked() },
        Image { display: Some(Display { width: 6, height: 1, length: 6 }), ..asked() },
        Image { display: Some(Display { width: 3, height: 2, length: 5 }), ..asked() },
        Image { description: Some("a".repeat(MAX_DESCRIPTION + 1)), ..asked() },
    ];
    for image in wrong {
        assert!(is_image_refused(image.clone()), "{image:?}");
    }
}

#[test]
fn a_drivers_texts_are_made_to_fit() {
    assert_eq!(clean("Sen\u{0}sor\r\n ok", 8), "Sensor o");
    assert_eq!(clean("äöü", 2), "äö");
    assert_eq!(description("a\tb").as_deref(), Some("a\tb"));
    assert!(description(&"a".repeat(MAX_DESCRIPTION)).is_some());
    // As long as it stands in the message, where a quote takes two bytes and a control character six.
    assert!(description(&"\"".repeat(MAX_DESCRIPTION / 2)).is_some());
    assert!(description(&"\"".repeat(MAX_DESCRIPTION / 2 + 1)).is_none());
    let longest = description(&"\u{1}".repeat(MAX_DESCRIPTION / 6));
    assert!(longest.is_some());
    frame_of(7, &FromPart::Image(Image { description: longest, ..asked() }));
}

/// Both sides' talks with the source open and take 1 begun.
fn begun() -> [Talk; 2] {
    [Talk::of_helper(), Talk::of_part()].map(|mut talk| {
        talk.from_part(0, hello()).expect("hello");
        talk.to_part(0, &ToPart::List).expect("list");
        talk.from_part(0, FromPart::Sources(Ok(vec![source()]))).expect("sources");
        talk.to_part(0, &ToPart::Open(device())).expect("open");
        talk.from_part(0, FromPart::Opened(Ok(opened()))).expect("opened");
        talk.to_part(1, &TAKE).expect("take");
        talk
    })
}

/// The talks with an image whole, without its answer.
fn with_an_image() -> [Talk; 2] {
    let [mut helper, mut part] = begun();
    for talk in [&mut helper, &mut part] {
        talk.from_part(1, FromPart::Image(asked())).expect("image");
        assert_eq!(talk.from_part(1, data(1, 0, &bytes()[..10])).expect("data"), None);
    }
    let whole = helper.from_part(1, data(1, 10, &bytes()[10..])).expect("data").expect("whole");
    assert_eq!((whole.take, &whole.image, whole.picture(), whole.display()), (1, &asked(), &bytes()[..12], Some(&bytes()[12..])));
    assert_eq!(part.from_part(1, data(1, 10, &bytes()[10..])).expect("data"), None);
    [helper, part]
}

#[test]
fn a_take_with_its_image_from_hello_to_the_end() {
    for mut talk in with_an_image() {
        assert_eq!(talk.unanswered(), Some((1, 1)));
        let not = |given_up| ToPart::NotStored(NotStored { image: 1, why: WhyNotStored::Full, given_up });
        // The disk is full, and is still full at the next try; then there is room.
        talk.to_part(1, &not(false)).expect("not stored");
        talk.to_part(1, &not(false)).expect("not stored");
        assert_eq!(talk.unanswered(), Some((1, 1)), "the transfer stays open");
        talk.to_part(1, &ToPart::Stored(1)).expect("stored");
        assert_eq!(talk.unanswered(), None);
        talk.from_part(1, ended(WhyEnded::Delivered, 1)).expect("ended");
        assert_eq!(talk.gone(), None, "no take is open");
    }
    for mut talk in with_an_image() {
        talk.to_part(1, &ToPart::NotStored(NotStored { image: 1, why: WhyNotStored::Full, given_up: true })).expect("given up");
        assert_eq!(talk.unanswered(), None);
        talk.from_part(1, ended(WhyEnded::Delivered, 1)).expect("ended");
        talk.to_part(2, &TAKE).expect("the next");
        talk.from_part(2, ended(WhyEnded::NotConnected, 0)).expect("ended");
        talk.to_part(0, &ToPart::Close).expect("close");
        assert_eq!(talk.waits_for(), Some(Wait::End));
        talk.from_part(0, FromPart::Beat(Beat { unanswered: 0, inside: None })).expect("still alive");
    }
}

fn is_misfit_from(mut talk: Talk, take: u32, said: FromPart) -> bool {
    let is_misfit = talk.from_part(take, said).is_err();
    // And nothing is repaired.
    is_misfit && talk.from_part(0, FromPart::Beat(Beat { unanswered: 0, inside: None })).is_err() && talk.to_part(0, &ToPart::Close).is_err()
}

fn is_misfit_to(mut talk: Talk, take: u32, said: &ToPart) -> bool {
    talk.to_part(take, said).is_err() && talk.from_part(0, FromPart::Beat(Beat { unanswered: 0, inside: None })).is_err()
}

#[test]
fn a_take_ends_once() {
    for mut talk in begun() {
        talk.from_part(1, ended(WhyEnded::ClosedByPerson, 0)).expect("ended");
        assert!(is_misfit_from(talk, 1, ended(WhyEnded::ClosedByPerson, 0)));
    }
    for (number, kind) in [(1, ImageKind::Asked), (1, ImageKind::Late), (2, ImageKind::Extra)] {
        for mut talk in begun() {
            talk.to_part(1, &PERSON).expect("stop");
            talk.from_part(1, ended(WhyEnded::Stopped, 0)).expect("ended");
            assert!(is_misfit_from(talk, 1, FromPart::Image(image(number, kind, &bytes()))), "an image after the end");
        }
    }
    for talk in begun() {
        assert!(is_misfit_from(talk, 1, ended(WhyEnded::Delivered, 1)), "an image that never came");
    }
    for mut talk in begun() {
        talk.from_part(1, FromPart::Image(asked())).expect("image");
        assert!(is_misfit_from(talk, 1, ended(WhyEnded::TransferFailed, 1)), "the end in the middle of an image");
    }
}

#[test]
fn words_that_cross_are_right() {
    // The stop crosses the image: it goes into no slot by itself on neither side's word, and it is stored like every other.
    let [mut helper, mut part] = begun();
    helper.to_part(1, &PERSON).expect("stop");
    for said in [FromPart::Image(asked()), data(1, 0, &bytes())] {
        part.from_part(1, said.clone()).expect("the part doesn't know yet");
        helper.from_part(1, said).expect("the helper hears it after its stop");
    }
    part.to_part(1, &PERSON).expect("stop");
    for talk in [&mut helper, &mut part] {
        talk.to_part(1, &ToPart::Stored(1)).expect("stored");
        talk.from_part(1, FromPart::State(State::Stopping)).expect("state");
        talk.from_part(1, FromPart::Image(image(2, ImageKind::Late, &bytes()))).expect("a late one");
        talk.from_part(1, data(2, 0, &bytes())).expect("data");
        talk.to_part(1, &ToPart::Stored(2)).expect("stored");
        talk.from_part(1, ended(WhyEnded::Stopped, 2)).expect("ended");
    }
    // The stop crosses the end.
    let [_, mut part] = begun();
    part.from_part(1, ended(WhyEnded::ClosedByPerson, 0)).expect("ended");
    part.to_part(1, &PERSON).expect("too late, and right");
    part.to_part(2, &TAKE).expect("the next");
    part.to_part(1, &PERSON).expect("twice pressed");
    assert_eq!(part.waits_for(), Some(Wait::Ready), "take 2 isn't stopped");
    // "Stored" crosses the end: the source died meanwhile.
    for mut talk in with_an_image() {
        talk.from_part(1, ended(WhyEnded::SourceGone, 1)).expect("ended");
        assert_eq!(talk.unanswered(), None);
        talk.to_part(1, &ToPart::Stored(1)).expect("stored");
        assert!(is_misfit_to(talk, 1, &ToPart::Stored(1)), "only once");
    }
}

#[test]
fn an_answer_to_an_image_that_never_was_ends_the_pipe() {
    for answer in [ToPart::Stored(1), ToPart::NotStored(NotStored { image: 1, why: WhyNotStored::Failed, given_up: false })] {
        for talk in begun() {
            assert!(is_misfit_to(talk, 1, &answer));
        }
        for mut talk in begun() {
            talk.from_part(1, FromPart::Image(asked())).expect("image");
            assert!(is_misfit_to(talk, 1, &answer), "not whole yet");
        }
        for mut talk in with_an_image() {
            talk.to_part(1, &ToPart::Stored(1)).expect("stored");
            assert!(is_misfit_to(talk, 1, &answer), "answered already");
        }
    }
    for talk in with_an_image() {
        assert!(is_misfit_to(talk, 1, &ToPart::Stored(2)));
    }
}

#[test]
fn a_word_out_of_its_turn_ends_the_pipe() {
    for new in [Talk::of_helper, Talk::of_part] {
        assert!(new().from_part(0, FromPart::Log(String::new())).is_err(), "before the hello");
        assert!(new().to_part(0, &ToPart::List).is_err(), "before the hello");
        let up = || {
            let mut talk = new();
            talk.from_part(0, hello()).expect("hello");
            talk
        };
        assert!(is_misfit_from(up(), 0, hello()), "twice");
        assert!(is_misfit_from(up(), 0, FromPart::Sources(Ok(vec![]))), "nobody asked");
        assert!(is_misfit_from(up(), 0, FromPart::Opened(Ok(opened()))), "nobody asked");
        assert!(is_misfit_to(up(), 1, &TAKE), "nothing is open");
        assert!(is_misfit_to(up(), 1, &PERSON), "no take was");
        let mut talk = up();
        talk.to_part(0, &ToPart::Open(device())).expect("open");
        talk.from_part(0, FromPart::Opened(Err(reason()))).expect("not opened");
        assert!(is_misfit_to(talk, 1, &TAKE), "nothing is open");
        let mut talk = up();
        talk.to_part(0, &ToPart::List).expect("list");
        assert!(is_misfit_to(talk, 0, &ToPart::Open(device())), "the list opens every driver");
    }
    for wrong in [ToPart::List, ToPart::Open(device()), ToPart::Close] {
        for talk in begun() {
            assert!(is_misfit_to(talk, 0, &wrong), "{wrong:?} while a take runs");
        }
    }
    for talk in begun() {
        assert!(is_misfit_to(talk, 2, &TAKE), "two at once");
    }
    for mut talk in begun() {
        talk.from_part(1, ended(WhyEnded::Error, 0)).expect("ended");
        assert!(is_misfit_to(talk, 1, &TAKE), "the same number again");
    }
    let second = FromPart::Image(image(2, ImageKind::Extra, &bytes()));
    for talk in with_an_image() {
        assert!(is_misfit_from(talk, 1, second.clone()), "two on the way");
    }
    for wrong in
        [data(1, 0, &[1]), second, FromPart::Image(image(1, ImageKind::Late, &bytes())), FromPart::Image(image(1, ImageKind::Again, &bytes()))]
    {
        for talk in begun() {
            assert!(is_misfit_from(talk, 1, wrong.clone()), "{wrong:?}");
        }
    }
    for wrong in [data(1, 1, &[1]), data(2, 0, &[1]), data(1, 0, &[0; 19])] {
        for mut talk in begun() {
            talk.from_part(1, FromPart::Image(asked())).expect("image");
            assert!(is_misfit_from(talk, 1, wrong.clone()), "{wrong:?}");
        }
    }
    for talk in begun() {
        assert!(is_misfit_from(talk, 2, FromPart::State(State::Exposed)), "a take nobody asked for");
    }
}

#[test]
fn only_the_first_image_of_a_take_is_the_one_asked_for() {
    for mut talk in with_an_image() {
        talk.to_part(1, &ToPart::Stored(1)).expect("stored");
        assert!(is_misfit_from(talk, 1, FromPart::Image(image(2, ImageKind::Asked, &bytes()))));
    }
    // What is handed over again is never taken for a new one.
    for (kind, fits) in [(ImageKind::Again, true), (ImageKind::Asked, false), (ImageKind::Extra, false), (ImageKind::Late, false)] {
        for mut talk in begun() {
            talk.from_part(1, ended(WhyEnded::TransferFailed, 0)).expect("ended");
            talk.to_part(2, &ToPart::Take(Take { bits: 8, again: true })).expect("take");
            talk.to_part(2, &PERSON).expect("stop");
            assert_eq!(talk.from_part(2, FromPart::Image(image(1, kind, &bytes()))).is_ok(), fits, "{kind:?}");
        }
    }
}

#[test]
fn a_take_has_no_more_images_than_it_may() {
    for mut talk in begun() {
        for n in 1..=MAX_IMAGES {
            let kind = if n == 1 { ImageKind::Asked } else { ImageKind::Extra };
            talk.from_part(1, FromPart::Image(image(n, kind, &bytes()))).expect("image");
            talk.from_part(1, data(n, 0, &bytes())).expect("data");
            talk.to_part(1, &ToPart::Stored(n)).expect("stored");
        }
        assert!(is_misfit_from(talk, 1, FromPart::Image(image(MAX_IMAGES + 1, ImageKind::Extra, &bytes()))));
    }
}

#[test]
fn a_part_that_dies_leaves_no_take_open_and_keeps_what_came() {
    let gone = |images| Ended { why: WhyEnded::SourceGone, said: Said::default(), images, may_hold: true, bits: None, lower: String::new() };
    let [mut helper, _] = begun();
    assert_eq!(helper.gone(), Some(Gone { take: 1, ended: gone(0), rest: None }));
    assert_eq!(helper.gone(), None, "once");
    assert!(helper.to_part(2, &TAKE).is_err());

    // Between the image and "stored": the helper has it whole and stores it.
    let [mut helper, mut part] = with_an_image();
    assert_eq!(helper.gone(), Some(Gone { take: 1, ended: gone(1), rest: None }));
    // The helper dies at the same place: the part finds its image without an answer, and doesn't tell the source that it arrived.
    assert_eq!(part.unanswered(), Some((1, 1)));
    assert!(part.gone().is_some_and(|g| g.ended.may_hold));
    assert!(part.to_part(1, &ToPart::Stored(1)).is_err(), "nothing ends the transfer any more");

    // In the middle of an image: the rows that came.
    for (came, rows) in [(0, 0), (5, 0), (6, 1), (11, 1), (12, 2), (17, 2)] {
        let [mut helper, _] = begun();
        helper.from_part(1, FromPart::Image(asked())).expect("image");
        if came > 0 {
            helper.from_part(1, data(1, 0, &bytes()[..came])).expect("data");
        }
        let gone = helper.gone().expect("a take ran");
        let whole = gone.rest.map(|r| (r.image.rows, r.image.length, r.image.display, r.bytes));
        assert_eq!(whole, (rows > 0).then(|| (rows, u64::from(rows) * 6, None, bytes()[..rows as usize * 6].to_vec())), "{came} bytes");
    }
}

#[test]
fn an_image_whose_bytes_are_others_than_those_sent_ends_the_pipe_and_is_kept() {
    let [mut helper, _] = begun();
    helper.from_part(1, FromPart::Image(asked())).expect("image");
    let mut other = bytes();
    other[3] ^= 1;
    assert!(helper.from_part(1, data(1, 0, &other)).is_err());
    let gone = helper.gone().expect("a take ran");
    assert!(gone.ended.may_hold);
    let rest = gone.rest.expect("its rows");
    assert_eq!(rest.bytes, other[..12]);
    assert!(rest.image.is_incomplete(), "every row is there, and still a person has to look");
    frame_of(1, &FromPart::Image(rest.image));
}

#[test]
fn a_part_is_ended_by_itself_only_while_the_source_can_hold_nothing() {
    let times = Times::default();
    let seconds = Duration::from_secs;
    let beat = |unanswered| FromPart::Beat(Beat { unanswered, inside: Some(Inside { call: "enable".into(), seconds: 3600 }) });
    let mut talk = Talk::of_helper();
    assert_eq!(talk.waits_for(), Some(Wait::Hello));
    talk.from_part(0, hello()).expect("hello");
    assert_eq!(talk.waits_for(), None);
    assert!(!talk.may_be_ended(seconds(30), &times));
    assert!(talk.may_be_ended(seconds(31), &times), "no beat");
    for (unanswered, hangs) in [(0, false), (30, false), (31, true)] {
        talk.from_part(0, beat(unanswered)).expect("beat");
        assert_eq!(talk.may_be_ended(seconds(0), &times), hangs, "{unanswered} s, and never by the time in a call alone");
    }
    talk.to_part(0, &ToPart::Open(device())).expect("open");
    assert_eq!(talk.waits_for(), Some(Wait::Opened));
    assert!(!talk.hangs(seconds(0), &times), "opening has a limit of its own");
    talk.from_part(0, FromPart::Opened(Ok(opened()))).expect("opened");
    talk.to_part(1, &TAKE).expect("take");
    assert_eq!(talk.waits_for(), Some(Wait::Ready));
    assert!(talk.hangs(seconds(0), &times) && !talk.may_be_ended(seconds(3600), &times), "the source may hold an image");
    talk.from_part(1, FromPart::State(State::Enabling)).expect("state");
    assert_eq!(talk.waits_for(), Some(Wait::Ready));
    talk.from_part(1, FromPart::State(State::Ready { safe: false })).expect("state");
    assert_eq!(talk.waits_for(), None, "the exposure has no time limit");
    talk.from_part(1, FromPart::Image(asked())).expect("image");
    assert_eq!(talk.waits_for(), Some(Wait::Data));
    talk.from_part(1, data(1, 0, &bytes())).expect("data");
    talk.to_part(1, &PERSON).expect("stop");
    assert_eq!(talk.waits_for(), None, "the helper itself has to answer first");
    talk.to_part(1, &ToPart::Stored(1)).expect("stored");
    assert_eq!(talk.waits_for(), Some(Wait::Ended));
    assert_eq!(times.of(Wait::Ended), seconds(90));
}

/// Steps of chance, the same in each run.
struct Chance(u64);
impl Chance {
    fn below(&mut self, n: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0 % n
    }
}

/// A right helper and a right part, with words on their way in both directions as long as chance wants: neither ever hears a misfit, and each take
/// ends once.
#[test]
fn two_right_sides_understand_each_other_however_their_words_cross() {
    let mut crossed = [0; 3];
    for seed in 1..=3000 {
        let mut chance = Chance(u64::wrapping_mul(seed, 0x9E37_79B9_7F4A_7C15));
        let [mut helper, mut part] = begun();
        let mut to_part: VecDeque<(u32, ToPart)> = VecDeque::new();
        let mut from_part: VecDeque<(u32, FromPart)> = VecDeque::new();
        // What each side knows by itself.
        let (mut h_take, mut h_images, mut h_runs, mut ends) = (1, VecDeque::new(), true, vec![]);
        let (mut p_take, mut p_runs, mut p_images, mut p_sent, mut p_stopped) = (1, true, 0, None::<u64>, false);
        for step in 0..200 {
            let is_last = step > 150;
            match chance.below(8) {
                0 => {
                    if let Some((n, said)) = to_part.pop_front() {
                        part.to_part(n, &said).unwrap_or_else(|e| panic!("seed {seed}: the part: {e}: {n} {said:?}"));
                        match said {
                            ToPart::Take(_) => (p_take, p_runs, p_images, p_stopped) = (n, true, 0, false),
                            ToPart::Stop(_) if n == p_take => {
                                p_stopped = true;
                                crossed[0] += u32::from(!p_runs);
                            }
                            ToPart::Stored(_) => crossed[1] += u32::from(!p_runs),
                            _ => {}
                        }
                    }
                }
                1 => {
                    if let Some((n, said)) = from_part.pop_front() {
                        if let FromPart::Ended(_) = said {
                            ends.push(n);
                            h_runs = false;
                        }
                        let whole = helper.from_part(n, said.clone()).unwrap_or_else(|e| panic!("seed {seed}: the helper: {e}: {n} {said:?}"));
                        h_images.extend(whole.map(|w| (w.take, w.image.image)));
                    }
                }
                2 if !h_runs && !is_last => {
                    // As the helper does it: every image has its answer before the next take.
                    if h_images.is_empty() {
                        h_take += 1;
                        h_runs = true;
                        helper.to_part(h_take, &TAKE).expect("the helper's take");
                        to_part.push_back((h_take, TAKE));
                    }
                }
                3 => {
                    if let Some((n, image)) = h_images.pop_front() {
                        helper.to_part(n, &ToPart::Stored(image)).expect("the helper's stored");
                        to_part.push_back((n, ToPart::Stored(image)));
                    }
                }
                4 if chance.below(4) == 0 => {
                    helper.to_part(h_take, &PERSON).expect("the helper's stop");
                    crossed[2] += u32::from(!from_part.is_empty());
                    to_part.push_back((h_take, PERSON));
                }
                5 | 6 if p_runs => {
                    let said = match p_sent {
                        Some(so_far) => {
                            let end = (so_far + 1 + chance.below(9)).min(18);
                            p_sent = (end < 18).then_some(end);
                            data(p_images, so_far, &bytes()[so_far as usize..end as usize])
                        }
                        None if part.unanswered().is_none() && p_images < 3 && !is_last => {
                            p_images += 1;
                            p_sent = Some(0);
                            let kind = if p_stopped {
                                ImageKind::Late
                            } else if p_images == 1 {
                                ImageKind::Asked
                            } else {
                                ImageKind::Extra
                            };
                            FromPart::Image(image(p_images, kind, &bytes()))
                        }
                        None => FromPart::State(State::Receiving),
                    };
                    part.from_part(p_take, said.clone()).expect("the part's word");
                    from_part.push_back((p_take, said));
                }
                // The end comes also while an image waits for its answer: the source died.
                7 if p_runs && p_sent.is_none() && chance.below(3) == 0 => {
                    let said = ended(WhyEnded::SourceGone, p_images);
                    part.from_part(p_take, said.clone()).expect("the part's end");
                    from_part.push_back((p_take, said));
                    p_runs = false;
                }
                _ => {}
            }
        }
        let open = helper.gone().map(|g| g.take);
        assert_eq!(ends.iter().copied().chain(open).collect::<Vec<_>>(), (1..=h_take).collect::<Vec<_>>(), "seed {seed}");
    }
    assert!(crossed.iter().all(|n| *n > 50), "each kind of crossing came: {crossed:?}");
}

#[test]
fn an_image_is_whole_only_with_every_row_that_was_announced() {
    let (width, six) = (3, |rows: u64| rows * 6);
    for (height, rows, gaps, is_whole) in [
        (Some(4), 4, vec![], true),
        // It broke off in the middle.
        (Some(4), 2, vec![], false),
        // A piece in the middle is missing; or the first one.
        (Some(4), 3, vec![[1, 1]], false),
        (Some(4), 2, vec![[0, 2]], false),
        (Some(6), 3, vec![[1, 1], [3, 2]], false),
        // The source didn't know the height before, and never said it.
        (None, 4, vec![], false),
    ] {
        let all = u64::from(rows) + gaps.iter().map(|g| u64::from(g[1])).sum::<u64>();
        let image = Image { width, height, rows, gaps, length: six(all), display: None, ..asked() };
        frame_of(7, &FromPart::Image(image.clone()));
        assert_eq!(!image.is_incomplete(), is_whole, "{image:?}");
    }
    let many = |n: u32| (0..n).map(|i| [2 * i + 1, 1]).collect::<Vec<_>>();
    let with = |rows, gaps: Vec<[u32; 2]>, all| Image { height: Some(200), rows, gaps, length: six(all), display: None, ..asked() };
    frame_of(7, &FromPart::Image(with(65, many(64), 129)));
    for wrong in [
        with(66, many(65), 131),
        // Nothing missing, over each other, side by side, out of order, and at the end.
        with(4, vec![[1, 0]], 4),
        with(4, vec![[1, 2], [2, 1]], 7),
        with(4, vec![[1, 1], [2, 1]], 6),
        with(4, vec![[3, 1], [1, 1]], 6),
        with(4, vec![[4, 1]], 5),
        with(4, vec![[9, 1]], 5),
        with(4, vec![[1, u32::MAX]], 4),
        with(4, vec![[u32::MAX, 1]], 5),
        // Filled up, and not said.
        with(4, vec![], 5),
        with(0, vec![[0, 4]], 4),
    ] {
        assert!(is_image_refused(wrong.clone()), "{wrong:?}");
    }
}

#[test]
fn what_is_left_of_an_image_with_gaps_ends_with_a_row_that_came() {
    // Rows 0, 3 and 4 came, and of 6 none was there.
    let image = Image { height: Some(6), rows: 3, gaps: vec![[1, 2]], length: 30, display: None, ..asked() };
    for (came, left) in [(5, None), (6, Some((1, 0))), (12, Some((1, 0))), (23, Some((1, 0))), (24, Some((2, 1))), (29, Some((2, 1)))] {
        let [mut helper, _] = begun();
        helper.from_part(1, FromPart::Image(image.clone())).expect("image");
        helper.from_part(1, data(1, 0, &vec![1; came])).expect("data");
        let rest = helper.gone().expect("a take ran").rest;
        assert_eq!(rest.as_ref().map(|r| (r.image.rows, r.image.gaps.len())), left, "{came} bytes");
        if let Some(rest) = rest {
            assert_eq!((rest.bytes.len() as u64, rest.image.is_incomplete()), (rest.image.length, true));
            frame_of(1, &FromPart::Image(rest.image));
        }
    }
}
