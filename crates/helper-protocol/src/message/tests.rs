// SPDX-License-Identifier: AGPL-3.0-or-later
use super::*;
use serde_json::{Value, json};
use std::collections::BTreeSet;

fn key<T>(n: u8) -> crate::Key<T> {
    crate::Key::from_random([n; 16])
}

const SLOT: Slot = Slot { item: 31, number: 3, bits: 16 };

fn device() -> Device {
    let settings = pipe::Device {
        source: "Made-up Sensor".into(),
        safe_capability: Some(0x8001),
        again_capability: None,
        background_capability: None,
        display_item: None,
        finishing_codes: vec![0x8004],
        own_capability: None,
        own: vec![],
        reports: false,
        byte_order: ByteOrder::Little,
        window: true,
    };
    let tested = Some(Tested { version: "1.0".into(), version_text: String::new(), bits: 16 });
    Device { device: 4, is_32_bit: true, settings, tested }
}

fn start() -> Start {
    Start {
        series: key(1),
        no: 1,
        valid_until: 1_798_790_400_000,
        device: device(),
        patient: Some(912),
        mount: Some(Mount { mount: 55, of: 18, next: vec![SLOT], extras: true }),
        bits: 8,
        user: 3,
        provider: Some(2),
        shown: Shown { patient: "Anna Sample".into(), birth_date: "01/02/1980".into(), mount: "FMX".into() },
    }
}

fn image() -> Image {
    Image {
        image: key(2),
        series: Some(key(1)),
        take: 4,
        came: ImageKind::Asked,
        patient: Some(912),
        mount: Some(55),
        slot: Some(SLOT),
        is_unassigned: false,
        user: Some(3),
        provider: None,
        device: Some(4),
        taken_at: 1_798_790_000_000,
        is_time_sure: true,
        samples: Samples {
            width: 1300,
            height: Some(1800),
            rows: 1800,
            gaps: vec![],
            bits_per_sample: 14,
            bits_per_point: 16,
            black: Black::Highest,
            byte_order: ByteOrder::Little,
            per_meter: None,
            display: None,
        },
        files: vec![File { role: Role::Picture, bytes: 4_680_000, sha256: [0xab; 32] }],
    }
}

fn note() -> Note {
    Note {
        note: key(3),
        what: What::NoImage,
        code: Some(-7),
        at: 1_798_790_000_000,
        is_time_sure: false,
        series: key(1),
        take: 4,
        patient: Some(912),
        mount: None,
        slot: None,
        user: 3,
        device: 4,
    }
}

/// One of each kind, and each way a state can be.
fn servers() -> Vec<FromServer> {
    let (series, no, image) = (key(1), 2, key(2));
    vec![
        FromServer::Hello { versions: vec![1], random: [7; 32] },
        FromServer::Welcome { version: Some(1), now: 1_798_790_000_000 },
        FromServer::NotKnown,
        FromServer::Code { code: "ABCD2345".into(), seconds: 300 },
        FromServer::Paired { helper: 7 },
        FromServer::Alive,
        FromServer::Start(Box::new(start())),
        FromServer::Target { series, no, take: 4, next: vec![SLOT], at_once: true },
        FromServer::Again { series, no, how: Again::SameImage },
        FromServer::Stop { series, no, why: Stop::SignedOut },
        FromServer::Send { image, ticket: [5; 32] },
        FromServer::Filed { image, document: 8001 },
        FromServer::NotFiled { image, why: NotFiled::Later },
        FromServer::Discarded { image },
        FromServer::Noted { note: key(3) },
    ]
}

fn helpers() -> Vec<FromHelper> {
    let failed = Is::Failed { why: Failure::Broken, code: Some(10), may_be_exposed: true, may_hold: true, can_ask_again: false };
    let ends = Is::EndWaits { asked: false };
    let states = [Is::Idle, Is::Opening, Is::Ready { says_so: false }, Is::Receiving, Is::Storing, Is::AllTaken, ends, Is::Stopping, failed];
    let state =
        |is| FromHelper::State(State { series: Some(key(1)), no: 9, take: 4, slot: Some(SLOT), next: vec![], is, is_test_due: false, extras: true });
    let mut all: Vec<_> = states.into_iter().map(state).collect();
    all.extend([
        FromHelper::Hello { versions: vec![1], program: "0.1.0".into(), helper: 7, signature: vec![1, 2, 255] },
        FromHelper::Pair { versions: vec![1], program: "0.1.0".into(), computer: "ROOM-3".into(), key: vec![4; 65], signature: vec![1] },
        FromHelper::Alive,
        FromHelper::Refused { series: key(1), why: Refused::Busy },
        FromHelper::Image(Box::new(image())),
        FromHelper::Note(note()),
        FromHelper::Waiting { images: vec![image()], notes: vec![note()], more: false },
        FromHelper::Gone { image: key(2) },
    ]);
    all
}

fn kind_of(text: &str) -> String {
    serde_json::from_str::<Value>(text).expect("JSON")["kind"].as_str().expect("a kind").to_owned()
}

#[test]
fn every_message_arrives_as_it_was_sent() {
    for message in servers() {
        assert_eq!(FromServer::read(&message.write()).as_ref(), Ok(&message));
    }
    for message in helpers() {
        assert_eq!(FromHelper::read(&message.write()).as_ref(), Ok(&message));
    }
}

#[test]
fn the_kinds_that_are_known_are_the_ones_there_are() {
    let of = |texts: Vec<String>| texts.iter().map(|t| kind_of(t)).collect::<BTreeSet<_>>();
    let known = |kinds: &[&str]| kinds.iter().map(|k| (*k).to_owned()).collect::<BTreeSet<_>>();
    assert_eq!(of(servers().iter().map(FromServer::write).collect()), known(SERVERS));
    assert_eq!(of(helpers().iter().map(FromHelper::write).collect()), known(HELPERS));
}

#[test]
fn a_message_that_is_cut_off_anywhere_is_refused() {
    for text in servers().iter().map(FromServer::write) {
        for end in (0..text.len()).filter(|i| text.is_char_boundary(*i)) {
            assert_eq!(FromServer::read(&text[..end]), Err(NotRead::Broken), "{}", &text[..end]);
        }
    }
}

#[test]
fn a_message_without_one_of_its_fields_is_refused() {
    // What may be missing: these say "none" by being absent.
    let optional = ["version", "patient", "mount", "provider", "slot", "code", "series", "user", "device"];
    for message in servers() {
        let whole: Value = serde_json::from_str(&message.write()).expect("JSON");
        for field in whole.as_object().expect("an object").keys().filter(|f| !optional.contains(&f.as_str())) {
            let mut less = whole.clone();
            less.as_object_mut().expect("an object").remove(field);
            assert_eq!(FromServer::read(&less.to_string()), Err(NotRead::Broken), "{} without {field}", kind_of(&whole.to_string()));
        }
    }
}

#[test]
fn a_kind_that_is_not_known_is_told_apart_from_a_broken_message() {
    assert_eq!(FromServer::read(r#"{"kind":"run_program","path":"x"}"#), Err(NotRead::Foreign));
    assert_eq!(FromHelper::read(r#"{"kind":"start"}"#), Err(NotRead::Foreign));
    for text in ["", "null", "[]", "{}", r#"{"kind":7}"#, r#"{"kind":"stop"}"#, r#"{"kind":"alive"} x"#] {
        assert_eq!(FromServer::read(text), Err(NotRead::Broken), "{text}");
    }
}

#[test]
fn a_patient_is_taken_with_8_bits_where_no_test_image_has_passed() {
    let mut start = start();
    start.device.tested = None;
    start.mount = Some(Mount { mount: 55, of: 18, next: vec![Slot { bits: 8, ..SLOT }], extras: false });
    let message = FromServer::Start(Box::new(start));
    assert_eq!(FromServer::read(&message.write()), Ok(message));
}

#[test]
fn what_cannot_be_is_refused() {
    let refused = |message: FromServer, what| assert_eq!(FromServer::read(&message.write()), Err(NotRead::OutOfBounds(what)));
    let with = |change: fn(&mut Start)| {
        let mut start = start();
        change(&mut start);
        FromServer::Start(Box::new(start))
    };
    refused(with(|s| s.shown.patient = "x".repeat(256)), "text");
    refused(with(|s| s.shown.mount = "one\ntwo".into()), "text");
    refused(with(|s| s.device.settings.source.clear()), "the sensor's settings");
    refused(with(|s| s.device.settings.source = "a\u{7}".into()), "the sensor's settings");
    refused(with(|s| s.device.tested = None), "more than 8 bits without a test image");
    refused(with(|s| s.bits = 12), "depth");
    refused(with(|s| s.mount = Some(Mount { mount: 1, of: 1, next: vec![Slot { bits: 0, ..SLOT }], extras: false })), "depth");
    refused(
        with(|s| {
            s.patient = None;
            s.device.tested = None;
        }),
        "a mount without a patient",
    );
    refused(with(|s| s.mount = Some(Mount { mount: 1, of: 1, next: vec![SLOT; MAX_SLOTS + 1], extras: false })), "slots");
    refused(FromServer::Filed { image: key(2), document: 0 }, "document");

    let refused = |change: fn(&mut Image), what| {
        let mut image = image();
        change(&mut image);
        assert_eq!(FromHelper::read(&FromHelper::Image(Box::new(image.clone())).write()), Err(NotRead::OutOfBounds(what)));
        let waiting = FromHelper::Waiting { images: vec![image], notes: vec![], more: false };
        assert_eq!(FromHelper::read(&waiting.write()), Err(NotRead::OutOfBounds(what)));
    };
    refused(|i| i.samples.width = 0, "the picture's size");
    refused(|i| i.samples.height = Some(pipe::MAX_SIDE + 1), "the picture's size");
    refused(|i| i.samples.rows = 1801, "the picture's size");
    refused(|i| i.samples.bits_per_sample = 0, "the picture's depth");
    refused(|i| i.files[0].bytes -= 1, "the picture's length");
    refused(|i| i.files[0].bytes = u64::MAX, "the picture's length");
    refused(|i| i.files.clear(), "files of the image");
    refused(|i| i.files[0].role = Role::Display, "files of the image");
    refused(|i| i.files.push(i.files[0].clone()), "files of the image");
    refused(|i| i.files.push(File { role: Role::Display, ..i.files[0].clone() }), "files of the image");
    refused(|i| i.samples.display = Some([1300, 1800]), "files of the image");
    refused(|i| i.files.push(File { role: Role::Description, ..i.files[0].clone() }), "length of a file");
    let many = FromHelper::Waiting { images: vec![image(); WAITING_AT_ONCE + 1], notes: vec![], more: false };
    assert_eq!(FromHelper::read(&many.write()), Err(NotRead::OutOfBounds("waiting")));
    assert_eq!(FromServer::read(&" ".repeat(MAX_MESSAGE + 1)), Err(NotRead::TooLong));
}

#[test]
fn a_full_waiting_is_not_too_long() {
    let file = |role, bytes| File { role, bytes, sha256: [0xff; 32] };
    let samples = Samples { per_meter: Some([u32::MAX; 2]), display: Some([1300, 1800]), ..image().samples };
    let files = vec![file(Role::Picture, 4_680_000), file(Role::Display, 2_340_000), file(Role::Description, 65_536)];
    let image = Image { provider: Some(u64::MAX), samples, files, ..image() };
    let waiting = FromHelper::Waiting { images: vec![image; WAITING_AT_ONCE], notes: vec![], more: true };
    assert!(waiting.write().len() < MAX_MESSAGE);
    assert_eq!(FromHelper::read(&waiting.write()), Ok(waiting));
}

#[test]
fn a_field_that_is_not_known_is_passed_over() {
    let text = r#"{"kind":"noted","note":"03030303-0303-4303-8303-030303030303","added_later":{"a":1}}"#;
    assert_eq!(FromServer::read(text), Ok(FromServer::Noted { note: key(3) }));
}

#[test]
fn neither_a_message_nor_its_refusal_writes_a_name_into_a_log() {
    let text = format!("{:?}", FromServer::Start(Box::new(start())));
    assert!(!text.contains("Sample") && !text.contains("1980"), "{text}");
    let broken = FromServer::Start(Box::new(start())).write().replace("\"user\":3", "\"user\":\"Anna Sample\"");
    let refusal = FromServer::read(&broken).expect_err("a text for a number");
    assert!(!format!("{refusal} {refusal:?}").contains("Sample"));
}

/// Giving over an image must work between every two versions there ever were: a computer may be found years later with an image on it. So these texts
/// may gain fields, but what stands here must be read for good.
#[test]
fn the_messages_that_give_images_over_never_change() {
    let image = json!({
        "image": "02020202-0202-4202-8202-020202020202", "series": "01010101-0101-4101-8101-010101010101", "take": 4,
        "came": "asked", "patient": 912, "mount": 55, "slot": {"item": 31, "number": 3, "bits": 16}, "is_unassigned": false,
        "user": 3, "provider": null, "device": 4, "taken_at": 1_798_790_000_000_i64,
        "is_time_sure": true,
        "samples": {"width": 1300, "height": 1800, "rows": 1800, "gaps": [], "bits_per_sample": 14, "bits_per_point": 16, "black": "highest",
            "byte_order": "little", "per_meter": null, "display": null},
        "files": [{"role": "picture", "bytes": 4_680_000, "sha256": "ab".repeat(32)}]
    });
    let note = json!({
        "note": "03030303-0303-4303-8303-030303030303", "what": "no_image", "code": -7, "at": 1_798_790_000_000_i64, "is_time_sure": false,
        "series": "01010101-0101-4101-8101-010101010101", "take": 4, "patient": 912, "mount": null, "slot": null, "user": 3, "device": 4
    });
    let helpers = [
        (
            json!({"kind": "hello", "versions": [1], "program": "0.1.0", "helper": 7, "signature": "0102ff"}),
            FromHelper::Hello { versions: vec![1], program: "0.1.0".into(), helper: 7, signature: vec![1, 2, 255] },
        ),
        (json!({"kind": "alive"}), FromHelper::Alive),
        (
            json!({"kind": "waiting", "images": [image], "notes": [note], "more": false}),
            FromHelper::Waiting { images: vec![self::image()], notes: vec![self::note()], more: false },
        ),
        (json!({"kind": "gone", "image": "02020202-0202-4202-8202-020202020202"}), FromHelper::Gone { image: key(2) }),
    ];
    for (text, message) in helpers {
        assert_eq!(FromHelper::read(&text.to_string()), Ok(message));
    }
    let key = "02020202-0202-4202-8202-020202020202";
    let servers = [
        (json!({"kind": "hello", "versions": [1], "random": "07".repeat(32)}), FromServer::Hello { versions: vec![1], random: [7; 32] }),
        (json!({"kind": "welcome", "version": null, "now": 5}), FromServer::Welcome { version: None, now: 5 }),
        (json!({"kind": "alive"}), FromServer::Alive),
        (json!({"kind": "send", "image": key, "ticket": "05".repeat(32)}), FromServer::Send { image: self::key(2), ticket: [5; 32] }),
        (json!({"kind": "filed", "image": key, "document": 8001}), FromServer::Filed { image: self::key(2), document: 8001 }),
        (json!({"kind": "not_filed", "image": key, "why": "person"}), FromServer::NotFiled { image: self::key(2), why: NotFiled::Person }),
        (json!({"kind": "discarded", "image": key}), FromServer::Discarded { image: self::key(2) }),
        (json!({"kind": "noted", "note": "03030303-0303-4303-8303-030303030303"}), FromServer::Noted { note: self::key(3) }),
    ];
    for (text, message) in servers {
        assert_eq!(FromServer::read(&text.to_string()), Ok(message));
    }
}
