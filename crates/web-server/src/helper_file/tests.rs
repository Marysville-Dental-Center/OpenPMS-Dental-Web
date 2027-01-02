// SPDX-License-Identifier: AGPL-3.0-or-later
use super::*;
use helper_protocol::{File, ImageKey, Samples, SeriesKey, Slot, pipe::ImageKind};
use pixels::Turning;
use std::collections::HashMap;

/// 2027-01-01 09:30:07.5 in a practice eight hours behind UTC.
const AT: i64 = 1_798_824_607_500;

pub fn pacific() -> Zone {
    Zone::of("America/Los_Angeles").expect("the system's list of time zones")
}

pub fn order() -> Order {
    let slot = pixels::Slot { teeth: "2,3,4".into(), order: 1, degrees: 90 };
    Order {
        patient: 912,
        device: Some(12),
        device_name: "Room 3".into(),
        source: "Example Sensor".into(),
        provider: Some(3),
        category: 135,
        turning: Turning::Off,
        zone: pacific(),
        mount: Some(55),
        study: None,
        slots: HashMap::from([(702, slot)]),
        teeth: String::new(),
        extra: None,
    }
}

/// Four points wide, two rows.
pub fn image(bits: u8, bytes: Vec<u8>) -> (Image, Files) {
    let samples = Samples {
        width: 4,
        height: Some(2),
        rows: 2,
        gaps: vec![],
        bits_per_sample: bits.min(16),
        bits_per_point: bits,
        black: pipe::Black::Lowest,
        byte_order: pipe::ByteOrder::Little,
        per_meter: Some([40_000, 40_000]),
        display: None,
    };
    let image = Image {
        image: ImageKey::from_random([5; 16]),
        series: Some(SeriesKey::from_random([6; 16])),
        take: 1,
        came: ImageKind::Asked,
        patient: Some(912),
        mount: Some(55),
        slot: Some(Slot { item: 702, number: 1, bits }),
        is_unassigned: false,
        user: Some(7),
        provider: Some(3),
        device: Some(12),
        taken_at: AT,
        is_time_sure: true,
        samples,
        files: vec![File { role: Role::Picture, bytes: bytes.len() as u64, sha256: [0; 32] }],
    };
    (image, vec![(Role::Picture, bytes)])
}

#[test]
fn an_image_of_8_bits_is_one_file_in_its_slot() {
    let (image, files) = image(8, vec![0, 50, 100, 150, 200, 250, 30, 60]);
    let made = make(&image, &files, &order(), None, &key(image.image, 0), false).expect("made");
    let c = &made.capture;
    assert_eq!(c.capture_key, image.image.to_string(), "the helper's own key");
    let again = [key(image.image, 1), key(image.image, 1), key(image.image, 2)];
    assert!(
        again[0] == again[1] && again[1] != again[2] && !again.contains(&c.capture_key),
        "its document was deleted: another one, and sent twice still one"
    );
    assert_eq!((c.pat_num, c.mount_num, c.mount_item_num, c.prov_num, c.img_type), (912, Some(55), Some(702), Some(3), "Radiograph"));
    assert_eq!(c.date_created, "2027-01-01T17:30:07Z");
    assert_eq!((c.images.len(), c.images[0].role, c.images[0].doc_category), (1, "Single", 135));
    let about = &made.files[0].about;
    assert_eq!((&about.file_key, about.extension, about.pat_num), (&c.images[0].file_key, ".png", 912));
    assert_eq!(about.sha256, hex(digest(&SHA256, &made.files[0].content).as_ref()));
    assert!(c.log_text.contains("device \"Room 3\"") && c.log_text.contains("target slot 1"), "{}", c.log_text);

    // Sent again it is the same file. For another patient it is another.
    let key = key(image.image, 0);
    assert_eq!(make(&image, &files, &order(), None, &key, false).expect("made").files[0].about.file_key, about.file_key);
    let others = Order { patient: 913, ..order() };
    assert_ne!(make(&image, &files, &others, None, &key, false).expect("made").files[0].about.file_key, about.file_key);
}

#[test]
fn more_bits_than_can_be_named_wait_for_a_person() {
    let (image, files) = image(16, [1000u16, 2000, 3000, 4000, 5000, 6000, 7000, 8000].iter().flat_map(|v| v.to_le_bytes()).collect());
    assert!(matches!(make(&image, &files, &order(), None, "k", false), Err(NotWritten::Place(_))), "without the name of its study no file is made");
    let created = practice_time(AT, &pacific());
    let named = Order { study: Some(pixels::Mount { key: [9; 16], created, is_flipped: false }), ..order() };
    let made = make(&image, &files, &named, None, "k", false).expect("made");
    assert_eq!(made.files[0].about.extension, ".dcm");
    assert!(made.capture.images[0].windowing_max > 0, "it is shown through its window");
}

#[test]
fn what_the_source_says_is_told_and_cannot_break_the_line() {
    let (image, mut files) = image(8, vec![0; 8]);
    let said = r#"{"schema":"capture-metadata/1","manufacturer":"Made \"up\"\nX","captureId":"c-7","acquiredAt":"2027-01-01T09:29:58-08:00"}"#;
    files.push((Role::Description, said.as_bytes().to_vec()));
    let source = Source::read(said).expect("read");
    let c = make(&image, &files, &order(), None, "k", false).expect("made").capture;
    assert_eq!(c.capture_id, source.capture_id);
    assert_eq!(c.date_created, "2027-01-01T09:29:58-08:00", "the sensor's clock");
    assert!(c.log_text.contains("captureId \"c-7\"") && !c.log_text.contains('\n'), "{}", c.log_text);
}

#[test]
fn an_image_says_what_the_clock_showed_when_it_was_taken() {
    let taken = |utc: &str| {
        let t = practice_time(crate::utc::read(utc).expect("a time"), &pacific());
        (t.month, t.day, t.hour, t.minute)
    };
    assert_eq!(taken("2027-01-12T00:30:00Z"), (1, 11, 16, 30), "in the afternoon it is the next day in UTC");
    // Taken in summer, it says so also when it is filed in winter.
    assert_eq!(taken("2027-07-12T17:05:00Z"), (7, 12, 10, 5));
    assert_eq!((taken("2027-11-07T08:30:00Z"), taken("2027-11-07T09:30:00Z")), ((11, 7, 1, 30), (11, 7, 1, 30)), "twice in this night");
    // And it is so in the file.
    let (mut image, files) = image(16, vec![0; 16]);
    image.taken_at = crate::utc::read("2027-01-12T00:30:00Z").expect("a time");
    let study = pixels::Mount { key: [9; 16], created: practice_time(image.taken_at, &pacific()), is_flipped: false };
    let made = make(&image, &files, &Order { study: Some(study), ..order() }, None, "k", false).expect("made");
    let has = |text: &[u8]| made.files[0].content.windows(text.len()).any(|one| one == text);
    assert!(has(b"20270111") && has(b"163000") && !has(b"20270112"));
}

#[test]
fn a_slot_of_another_mount_makes_no_file() {
    let (mut other, files) = image(8, vec![0; 8]);
    other.slot = Some(Slot { item: 999, number: 1, bits: 8 });
    assert!(make(&other, &files, &order(), None, "k", false).is_err());
}

#[test]
fn an_image_with_rows_missing_is_filed_in_its_slot_and_named_so() {
    let (mut cut, files) = image(8, vec![0; 4]);
    cut.samples.rows = 1;
    let made = make(&cut, &files, &order(), None, "k", false).expect("made");
    assert_eq!((made.capture.mount_item_num, made.lacks_word), (Some(702), true));
    // An API that doesn't take one for an image in a slot would refuse the image.
    assert_eq!(made.capture.description, "");
    let in_one = make(&cut, &files, &order(), None, "k", true).expect("made");
    assert_eq!((&in_one.capture.description[..], in_one.lacks_word), ("Incomplete image", false));
    assert!(made.capture.log_text.contains("incomplete (1 of 2 rows missing), target slot 1"), "{}", made.capture.log_text);
    cut.samples.height = None;
    let made = make(&cut, &files, &order(), None, "k", false).expect("made");
    assert!(made.lacks_word && made.capture.log_text.contains("incomplete (unknown number of rows missing)"));

    // By itself, and beside the mount, the description goes with it, after its own.
    let (mount, slot) = (std::mem::take(&mut cut.mount), std::mem::take(&mut cut.slot));
    let single = Order { mount: None, slots: HashMap::new(), ..order() };
    let made = make(&cut, &files, &single, None, "k", false).expect("made");
    assert_eq!((&made.capture.description[..], made.lacks_word), ("Incomplete image", false));
    (cut.mount, cut.slot) = (mount, slot);
    let recovery =
        |kind| Recovery { kind, pat_num_from: None, reason: None, received_at: String::new(), taken_by_user_num: None, text: String::new() };
    let of = |to, is_recovered, kind| Chosen { to, is_recovered, is_part_enough: true, recovery: recovery(kind) };
    let beside = of(To::Beside(Some(702)), true, "Assigned");
    assert_eq!(
        make(&cut, &files, &order(), Some(&beside), "k", false).expect("made").capture.description,
        "Recovered: Slot 1 (teeth 2,3,4) - Incomplete image"
    );
    let unknown = of(To::Beside(None), true, "Assigned");
    assert_eq!(
        make(&cut, &files, &order(), Some(&unknown), "k", false).expect("made").capture.description,
        "Recovered: slot unknown - Incomplete image"
    );
    let others = of(To::Single, false, REASSIGNED);
    assert_eq!(make(&cut, &files, &single, Some(&others), "k", false).expect("made").capture.description, "Reassigned capture - Incomplete image");
    // Nobody has said that they know.
    let unseen = Chosen { is_part_enough: false, ..others };
    assert_eq!(make(&cut, &files, &single, Some(&unseen), "k", false).expect_err("no"), NotWritten::Incomplete);
    // A whole one is named as before.
    let (whole, files) = image(8, vec![0; 8]);
    let made = make(&whole, &files, &order(), None, "k", false).expect("made");
    assert!(!made.lacks_word && !made.capture.log_text.contains("incomplete"));
}

#[test]
fn an_extra_goes_beside_the_mount_with_its_number() {
    let (mut extra, files) = image(8, vec![0, 50, 100, 150, 200, 250, 30, 60]);
    extra.slot = None;
    let key = key(extra.image, 0);
    let third = Order { extra: Some(3), ..order() };
    let made = make(&extra, &files, &third, None, &key, false).expect("made");
    let c = &made.capture;
    assert_eq!((c.mount_num, c.mount_item_num, c.extra, &c.description[..]), (Some(55), None, true, "Extra 3"));
    assert!(c.recovery.is_none() && c.tooth_numbers.is_empty() && !made.lacks_word);
    assert!(c.log_text.contains("target beside the mount, extra 3"), "{}", c.log_text);

    // The web server was started anew before it heard that the image was filed: the number is gone, and that is said. Under the same key the API
    // answers with the document that there is, and keeps its description.
    let recovery =
        Recovery { kind: "Assigned", pat_num_from: None, reason: None, received_at: String::new(), taken_by_user_num: None, text: String::new() };
    let chosen = Chosen { to: To::Beside(None), is_recovered: true, is_part_enough: false, recovery };
    let again = make(&extra, &files, &order(), Some(&chosen), &key, false).expect("made").capture;
    assert_eq!((&again.capture_key, &again.images[0].file_key), (&c.capture_key, &c.images[0].file_key));
    assert_eq!((again.extra, &again.description[..]), (true, "Recovered: Extra, number unknown"));
    let known = make(&extra, &files, &third, Some(&chosen), &key, false).expect("made").capture;
    assert_eq!(known.description, "Recovered: Extra 3");

    extra.samples.height = Some(3);
    assert_eq!(make(&extra, &files, &third, None, &key, false).expect("made").capture.description, "Extra 3 - Incomplete image");
}

#[test]
fn only_what_may_go_away_is_tried_again_by_itself() {
    let refused = |status: u16, code: &str| {
        let references = [api_client::Reference { kind: "Patient".into(), num: 913 }].into();
        Failure::Refused(api_client::Problem { status, code: code.into(), references, ..Default::default() })
    };
    for later in [
        Failure::Unreachable,
        Failure::Broken,
        Failure::TimedOut,
        refused(503, "store_unavailable"),
        refused(408, "upload_stopped"),
        refused(409, "record_busy"),
    ] {
        assert_eq!(why(&later), NotFiled::Later, "{later}");
    }
    for person in [Failure::Unreadable, refused(409, "slot_taken"), refused(409, "patient_deleted"), refused(403, "not_granted"), refused(500, "x")] {
        assert_eq!(why(&person), NotFiled::Person, "{person}");
    }
    assert_eq!((kept(&refused(409, "patient_merged")), kept(&refused(409, "slot_taken"))), (Some(913), None));
}
