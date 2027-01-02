// SPDX-License-Identifier: AGPL-3.0-or-later
//! The meeting point against helpers that sign with real keys: the helper's own half where it speaks rightly, messages made by hand where it doesn't.
use super::*;
use helper::link::{self, Link, Signer};
use helper_protocol::{Failure, File, Is, What, pipe};
use ring::{
    rand::SystemRandom,
    signature::{ECDSA_P256_SHA256_FIXED_SIGNING, EcdsaKeyPair, KeyPair},
};
use std::{
    io,
    sync::atomic::{AtomicU64, Ordering},
};

const CERTIFICATE: [u8; 32] = [9; 32];

/// A helper's key, as Windows would keep it.
struct Pair(EcdsaKeyPair);

impl Pair {
    fn new() -> Self {
        let (way, random) = (&ECDSA_P256_SHA256_FIXED_SIGNING, SystemRandom::new());
        let key = EcdsaKeyPair::generate_pkcs8(way, &random).expect("a key");
        Self(EcdsaKeyPair::from_pkcs8(way, key.as_ref(), &random).expect("the key"))
    }
}

impl Signer for Pair {
    fn key(&self) -> &[u8] {
        self.0.public_key().as_ref()
    }
    fn sign(&self, bytes: &[u8]) -> io::Result<Vec<u8>> {
        self.0.sign(&SystemRandom::new(), bytes).map(|s| s.as_ref().to_vec()).map_err(|_| io::ErrorKind::Other.into())
    }
}

/// Different each time, and the same in each run.
fn random() -> [u8; 32] {
    static COUNT: AtomicU64 = AtomicU64::new(0);
    let mut bytes = [0; 32];
    bytes.copy_from_slice(digest(&COUNT.fetch_add(1, Ordering::Relaxed).to_le_bytes()).as_ref());
    bytes
}

fn digest(bytes: &[u8]) -> ring::digest::Digest {
    ring::digest::digest(&ring::digest::SHA256, bytes)
}

fn at(seconds: u64) -> Now {
    Now { at: Duration::from_secs(seconds), ms: 1_800_000_000_000 + seconds as i64 * 1000 }
}

fn known(key: &Pair) -> Known {
    Known { key: key.key().to_vec(), computer: "ROOM-3".into(), by: 3, at: 0, seen: 0 }
}

/// What is said to this connection.
fn said(todo: &[Do], connection: u64) -> Vec<FromServer> {
    todo.iter().filter_map(|d| if let Do::Say(to, message) = d { (*to == connection).then(|| message.clone()) } else { None }).collect()
}

fn told(todo: Vec<Do>) -> Vec<ToPage> {
    todo.into_iter().filter_map(|d| if let Do::Tell(_, _, what) = d { Some(what) } else { None }).collect()
}

fn random_of(todo: &[Do]) -> [u8; 32] {
    match todo {
        [Do::Say(_, FromServer::Hello { random, .. }), ..] => *random,
        other => panic!("{other:?}"),
    }
}

struct Bench {
    hub: Hub,
    keys: Vec<Pair>,
    marks: Vec<String>,
}

impl Bench {
    /// With two helpers that are paired: 1 and 2.
    fn new() -> Self {
        let (mut book, keys) = (Book::default(), vec![Pair::new(), Pair::new()]);
        let marks = vec!["mark one".to_owned(), "mark two".to_owned()];
        for (key, mark) in keys.iter().zip(&marks) {
            book.pair(known(key), mark);
        }
        Self { hub: Hub::new(book, Limits::default(), random), keys, marks }
    }

    fn hello(&self, helper: u64, random: &[u8; 32], versions: Vec<u16>) -> FromHelper {
        let signature = self.keys[helper as usize - 1].sign(&proof(random, helper, &CERTIFICATE)).expect("signed");
        FromHelper::Hello { versions, program: "0.1.0".into(), helper, signature }
    }

    fn connect_with(&mut self, helper: u64, versions: Vec<u16>, now: u64) -> u64 {
        let (id, todo) = self.hub.connected(CERTIFICATE, at(now));
        let hello = self.hello(helper, &random_of(&todo), versions);
        let answer = said(&self.hear(id, &hello, now), id);
        assert!(matches!(answer[0], FromServer::Welcome { .. }), "{answer:?}");
        id
    }

    fn connect(&mut self, helper: u64, now: u64) -> u64 {
        self.connect_with(helper, vec![1], now)
    }

    fn hear(&mut self, connection: u64, message: &FromHelper, now: u64) -> Vec<Do> {
        self.hub.heard(connection, &message.write(), at(now))
    }

    fn start(&mut self, session: &str, mark: usize, now: u64) -> Result<SeriesKey, NoStart> {
        let wanted = Wanted {
            user: 3,
            device: device(),
            patient: Some(912),
            mount: Some(Mount { mount: 55, of: 2, next: vec![slot(1), slot(2)], extras: true }),
            bits: 8,
            provider: Some(4),
            shown: Shown::default(),
        };
        let mark = self.marks.get(mark).cloned().unwrap_or_default();
        self.hub.start(session, &mark, wanted, at(now)).0
    }

    /// One helper that is connected, with a series that runs, of the session "s".
    fn running() -> (Self, u64, SeriesKey) {
        let mut bench = Self::new();
        let id = bench.connect(1, 0);
        let series = bench.start("s", 0, 0).expect("begun");
        assert_eq!(told(bench.hear(id, &state(Some(series), Is::Opening), 1)).len(), 1);
        (bench, id, series)
    }

    /// The ticket, if the helper is asked for this image.
    fn ticket(todo: &[Do], key: ImageKey) -> Option<String> {
        todo.iter().find_map(|d| match d {
            Do::Say(_, FromServer::Send { image, ticket }) if *image == key => Some(hex(ticket)),
            _ => None,
        })
    }

    /// The whole upload of an image with one file.
    fn upload(&mut self, todo: &[Do], key: ImageKey, now: u64) -> Vec<Do> {
        let ticket = Self::ticket(todo, key).expect("it is asked for");
        self.hub.uploaded(key, Role::Picture, &ticket, true, at(now))
    }
}

fn device() -> Device {
    Device {
        device: 4,
        is_32_bit: false,
        settings: pipe::Device {
            source: "Made-up Sensor".into(),
            safe_capability: None,
            again_capability: None,
            background_capability: None,
            display_item: None,
            finishing_codes: vec![],
            own_capability: None,
            own: vec![],
            reports: false,
            byte_order: pipe::ByteOrder::Little,
            window: true,
        },
        tested: Some(helper_protocol::Tested { version: "1".into(), version_text: String::new(), bits: 8 }),
    }
}

fn slot(number: u16) -> Slot {
    Slot { item: 700 + u64::from(number), number, bits: 8 }
}

fn state(series: Option<SeriesKey>, is: Is) -> FromHelper {
    FromHelper::State(State { series, no: 1, take: 1, slot: None, next: vec![], is, is_test_due: false, extras: true })
}

fn idle() -> FromHelper {
    state(None, Is::Idle)
}

fn key(n: u8) -> ImageKey {
    ImageKey::from_random([n; 16])
}

fn image(n: u8, series: Option<SeriesKey>) -> Image {
    let text = format!(
        r#"{{"image":"{}","series":null,"take":1,"came":"asked","patient":912,"mount":55,"slot":{{"item":701,"number":1,"bits":8}},"is_unassigned":false,
        "user":3,"provider":4,"device":4,"taken_at":{n},"is_time_sure":true,"samples":{{"width":2,"height":1,"rows":1,"gaps":[],"bits_per_sample":8,
        "bits_per_point":8,"black":"lowest","byte_order":"little","per_meter":null,"display":null}},"files":[{{"role":"picture","bytes":2,
        "sha256":"{}"}}]}}"#,
        key(n),
        "07".repeat(32)
    );
    Image { series, ..serde_json::from_str(&text).expect("an image") }
}

fn arrived(n: u8, series: SeriesKey) -> FromHelper {
    FromHelper::Image(Box::new(image(n, Some(series))))
}

fn waiting(images: Vec<Image>) -> FromHelper {
    FromHelper::Waiting { images, notes: vec![], more: false }
}

fn note(n: u8, series: SeriesKey) -> Note {
    Note {
        note: NoteKey::from_random([n; 16]),
        what: What::NoImage,
        code: None,
        at: 1,
        is_time_sure: true,
        series,
        take: 1,
        patient: Some(912),
        mount: Some(55),
        slot: Some(slot(1)),
        user: 3,
        device: 4,
    }
}

// --- Pairing and greeting

/// Carries what the helper's own half wants to say to the server and back, until both are silent.
fn carry(hub: &mut Hub, connection: u64, link: &mut Link<Pair>, mut todo: Vec<Do>, now: u64) -> Vec<link::Action> {
    let mut all = vec![];
    while !todo.is_empty() {
        let mut next = vec![];
        for message in said(&std::mem::take(&mut todo), connection) {
            let actions = link.on(link::Event::Text(&message.write()), Duration::from_secs(now), 0);
            for action in actions {
                match action {
                    link::Action::Send(text) => next.extend(hub.heard(connection, &text, at(now))),
                    other => all.push(other),
                }
            }
        }
        todo = next;
    }
    all
}

#[test]
fn a_helper_is_paired_and_known_from_then_on() {
    let mut hub = Hub::new(Book::default(), Limits::default(), random);
    let mut link = Link::new(Pair::new(), None, "0.1.0".into(), "ROOM-3".into(), link::Limits::default());
    assert_eq!(link.pair(true, Duration::ZERO), [link::Action::Connect]);
    link.on(link::Event::Connected(CERTIFICATE), Duration::ZERO, 0);
    let (id, todo) = hub.connected(CERTIFICATE, at(0));
    let shown = carry(&mut hub, id, &mut link, todo, 0);
    let [link::Action::Show(code, 300)] = &shown[..] else { panic!("{shown:?}") };
    // As people type it.
    let typed = format!(" {}-{}", code[..4].to_lowercase(), &code[4..]);
    let (paired, todo) = hub.typed(&typed, 3, at(60));
    let (helper, mark) = paired.expect("the right code");
    assert!(todo.contains(&Do::Keep));
    assert_eq!(carry(&mut hub, id, &mut link, todo, 60), [link::Action::Drop, link::Action::Paired(helper), link::Action::Connect]);
    hub.closed(id);
    assert_eq!((hub.book.beside(&mark), hub.book.beside("another")), (Some(helper), None));
    assert!(!serde_json::to_string(&hub.book).expect("JSON").contains(&mark), "who reads the file has no mark");
    assert_eq!(hub.typed(&typed, 3, at(61)).0, None, "one use");

    link.on(link::Event::Connected(CERTIFICATE), Duration::from_secs(61), 0);
    let (id, todo) = hub.connected(CERTIFICATE, at(61));
    assert_eq!(carry(&mut hub, id, &mut link, todo, 61), [link::Action::Up(Some(1), at(61).ms)]);

    // Removed while it is connected, and it can't come back.
    let todo = hub.remove(helper, at(70));
    assert!(todo.contains(&Do::Close(id)) && todo.contains(&Do::Keep));
    assert_eq!(hub.book.beside(&mark), None);
    assert!(carry(&mut hub, id, &mut link, todo, 70).contains(&link::Action::NotKnown));
}

#[test]
fn a_second_browser_gets_its_own_mark_and_a_removed_number_is_never_given_again() {
    let (mut book, one, other) = (Book::default(), Pair::new(), Pair::new());
    assert_eq!((book.pair(known(&one), "a"), book.pair(known(&one), "b")), (1, 1));
    assert_eq!((book.beside("a"), book.beside("b")), (Some(1), Some(1)));
    assert!(book.remove(1) && !book.remove(1));
    assert_eq!((book.beside("a"), book.pair(known(&other), "c")), (None, 2));
}

#[test]
fn the_page_hears_once_that_its_series_is_over_and_of_which_series_an_image_is() {
    let (mut bench, id, first) = Bench::running();
    assert_eq!(told(bench.hear(id, &state(None, Is::Idle), 2)), [ToPage::Over]);
    assert_eq!(told(bench.hear(id, &state(None, Is::Idle), 3)), [], "once");
    let second = bench.start("s", 0, 4).expect("the first is over");
    // An image of the first comes late, and is told as one of the first.
    let todo = bench.hear(id, &FromHelper::Image(Box::new(image(1, Some(first)))), 5);
    let about: Vec<_> = todo.iter().filter_map(|d| if let Do::Tell(_, series, _) = d { Some(*series) } else { None }).collect();
    assert_eq!(about, [first]);

    // The helper goes before the second has begun: it may have heard of it or not, so nobody says that it is over. Then it says that it has.
    assert_eq!(told(bench.hub.closed(id)), [ToPage::Connected(false)]);
    let id = bench.connect(1, 6);
    assert!(matches!(told(bench.hear(id, &state(Some(second), Is::Opening), 6))[..], [ToPage::State(_)]));
    assert_eq!(told(bench.hear(id, &state(None, Is::Idle), 7)), [ToPage::Over]);

    // The start of the third was lost with the connection: its first state says so, and only then is it over and another one can begin.
    bench.start("s", 0, 8).expect("the second is over");
    assert_eq!(told(bench.hear(id, &state(None, Is::Idle), 8)), [], "older than the start");
    assert_eq!(told(bench.hub.closed(id)), [ToPage::Connected(false)]);
    let id = bench.connect(1, 9);
    assert_eq!(bench.start("s", 0, 9), Err(NoStart::Busy), "it may still run");
    assert_eq!(told(bench.hear(id, &state(None, Is::Idle), 9)), [ToPage::Over]);
    assert!(bench.start("s", 0, 10).is_ok());
}

#[test]
fn the_list_says_who_is_there_and_who_was_when() {
    let mut bench = Bench::new();
    let is = |bench: &Bench| bench.hub.list().into_iter().map(|l| (l.number, l.is_connected, l.must_update, l.seen)).collect::<Vec<_>>();
    assert_eq!(is(&bench), [(1, false, false, 0), (2, false, false, 0)]);
    let (one, two) = (bench.connect(1, 5), bench.connect_with(2, vec![99], 6));
    bench.hear(one, &FromHelper::Alive, 20);
    assert_eq!(is(&bench), [(1, true, false, at(20).ms), (2, true, true, at(6).ms)]);
    // When it is gone, the file says when it was last heard, for after a restart.
    let todo = bench.hub.closed(one);
    assert!(todo.contains(&Do::Keep), "{todo:?}");
    bench.hub.tick(at(60));
    assert_eq!(is(&bench), [(1, false, false, at(20).ms), (2, false, false, at(6).ms)]);
    let after = Hub::new(bench.hub.book.clone(), Limits::default(), random);
    assert_eq!(after.list(), bench.hub.list());
    bench.hub.closed(two);
    bench.hub.remove(1, at(61));
    assert_eq!(is(&bench).len(), 1);
    // A file from before.
    let old = r#"{"last":1,"helpers":{"1":{"key":[4],"computer":"ROOM-3","by":3,"at":7}},"marks":{}}"#;
    assert_eq!(serde_json::from_str::<Book>(old).expect("it can be read").helper(1).expect("there").seen, 0);
}

#[test]
fn a_code_is_void_after_five_wrong_ones_and_after_five_minutes() {
    let mut hub = Hub::new(Book::default(), Limits::default(), random);
    let key = Pair::new();
    let (id, todo) = hub.connected(CERTIFICATE, at(0));
    let signature = key.sign(&proof_of_key(&random_of(&todo), &CERTIFICATE, key.key())).expect("signed");
    let pair = FromHelper::Pair { versions: vec![1], program: "0.1.0".into(), computer: "ROOM-3".into(), key: key.key().to_vec(), signature }.write();
    let code = |todo: &[Do]| match &said(todo, id)[..] {
        [FromServer::Code { code, .. }, ..] => code.clone(),
        other => panic!("{other:?}"),
    };
    let first = code(&hub.heard(id, &pair, at(0)));
    for _ in 0..5 {
        assert_eq!(hub.typed("WRNGWRNG", 3, at(1)), (None, vec![]));
    }
    let second = code(&hub.tick(at(2)));
    assert_ne!(first, second);
    assert_eq!(hub.typed(&first, 3, at(2)).0, None);
    hub.heard(id, &FromHelper::Alive.write(), at(290));
    assert_eq!(hub.typed(&second, 3, at(302)).0, None, "its time is over");
    let third = code(&hub.tick(at(303)));
    assert!(hub.typed(&third, 3, at(304)).0.is_some());
}

#[test]
fn only_the_holder_of_the_key_is_taken_for_the_helper() {
    let mut bench = Bench::new();
    let recorded = {
        let (_, todo) = bench.hub.connected(CERTIFICATE, at(0));
        bench.hello(1, &random_of(&todo), vec![1])
    };
    let refused = |bench: &mut Bench, make: &dyn Fn(&Bench, &[u8; 32]) -> FromHelper, certificate| {
        let (id, todo) = bench.hub.connected(certificate, at(0));
        let message = make(bench, &random_of(&todo));
        let todo = bench.hear(id, &message, 0);
        assert!(todo.contains(&Do::Close(id)) && !said(&todo, id).iter().any(|m| matches!(m, FromServer::Welcome { .. })), "{todo:?}");
        assert_eq!(bench.hear(id, &message, 0), [], "nothing more is heard of it");
    };
    refused(&mut bench, &|_, _| recorded.clone(), CERTIFICATE);
    // Helper 2 with its own key as helper 1; an answer that was given to another server; a number that there isn't.
    refused(
        &mut bench,
        &|b, random| match b.hello(2, random, vec![1]) {
            FromHelper::Hello { versions, program, signature, .. } => FromHelper::Hello { versions, program, helper: 1, signature },
            other => other,
        },
        CERTIFICATE,
    );
    refused(&mut bench, &|b, random| b.hello(1, random, vec![1]), [8; 32]);
    refused(&mut bench, &|_, _| FromHelper::Hello { versions: vec![1], program: String::new(), helper: 99, signature: vec![0; 64] }, CERTIFICATE);
    // Somebody else's key to be paired, and messages before the greeting.
    let foreign = bench.keys[0].key().to_vec();
    let pair = move |_: &Bench, _: &[u8; 32]| FromHelper::Pair {
        versions: vec![1],
        program: String::new(),
        computer: "X".into(),
        key: foreign.clone(),
        signature: vec![0; 64],
    };
    refused(&mut bench, &pair, CERTIFICATE);
    refused(&mut bench, &|_, _| waiting(vec![image(1, None)]), CERTIFICATE);
}

#[test]
fn connections_that_say_nothing_end_and_there_are_never_too_many() {
    let mut bench = Bench::new();
    let (silent, _) = bench.hub.connected(CERTIFICATE, at(0));
    let helper = bench.connect(1, 0);
    assert_eq!(bench.hub.tick(at(9)), []);
    let todo = bench.hub.tick(at(10));
    assert!(todo.contains(&Do::Close(silent)));
    assert_eq!(said(&todo, helper), [FromServer::Alive]);
    bench.hear(helper, &FromHelper::Alive, 12);
    assert!(!bench.hub.tick(at(41)).contains(&Do::Close(helper)));
    assert!(bench.hub.tick(at(42)).contains(&Do::Close(helper)));

    for _ in 0..32 {
        assert!(!bench.hub.connected(CERTIFICATE, at(50)).1.iter().any(|d| matches!(d, Do::Close(_))));
    }
    let (id, todo) = bench.hub.connected(CERTIFICATE, at(50));
    assert_eq!(todo[0], Do::Close(id));
    bench.hub.tick(at(60));
    bench.connect(1, 60);
}

#[test]
fn the_newest_connection_of_a_helper_wins() {
    let mut bench = Bench::new();
    let (older, other) = (bench.connect(1, 0), bench.connect(2, 0));
    let (newer, todo) = bench.hub.connected(CERTIFICATE, at(1));
    let hello = bench.hello(1, &random_of(&todo), vec![1]);
    let todo = bench.hear(newer, &hello, 1);
    assert!(todo.contains(&Do::Close(older)) && !todo.contains(&Do::Close(other)));
    // Its end is noticed late, and is nothing to the new one.
    bench.hub.closed(older);
    bench.start("s", 0, 2).expect("connected");
}

// --- A series

#[test]
fn why_no_series_begins() {
    let mut bench = Bench::new();
    assert_eq!(bench.start("s", 9, 0), Err(NoStart::NoHelper));
    assert_eq!(bench.start("s", 0, 0), Err(NoStart::NotConnected));
    bench.connect_with(1, vec![77], 0);
    assert_eq!(bench.start("s", 0, 0), Err(NoStart::MustUpdate));
    let id = bench.connect(1, 1);
    let series = bench.start("s", 0, 1).expect("begun");
    // The state that was under way when the start was sent doesn't end it.
    bench.hear(id, &idle(), 1);
    assert_eq!(bench.start("t", 0, 1), Err(NoStart::Busy));
    bench.hear(id, &state(Some(series), Is::Opening), 2);
    assert_eq!(bench.start("t", 0, 2), Err(NoStart::Busy));
    bench.hear(id, &idle(), 3);
    let series = bench.start("t", 0, 3).expect("the sensor is free");
    assert_eq!(told(bench.hear(id, &FromHelper::Refused { series, why: Refused::DiskFull }, 4)), [ToPage::NotBegun(Refused::DiskFull)]);
    bench.start("t", 0, 5).expect("the sensor is free");
}

#[test]
fn a_start_that_a_break_has_swallowed_doesnt_hold_the_sensor() {
    let mut bench = Bench::new();
    let id = bench.connect(1, 0);
    let first = bench.start("s", 0, 0).expect("begun");
    bench.hub.closed(id);
    let id = bench.connect(1, 2);
    bench.hear(id, &idle(), 2);
    bench.start("s", 0, 3).expect("the sensor is free");
    // And if it had arrived after all, the state says so, and it counts. The second is over then: the sensor can have only one.
    bench.hub.closed(id);
    let id = bench.connect(1, 4);
    let heard = told(bench.hear(id, &state(Some(first), Is::Ready { says_so: false }), 4));
    assert!(matches!(heard[..], [ToPage::Over, ToPage::State(_)]), "{heard:?}");
    assert_eq!(bench.start("s", 0, 5), Err(NoStart::Busy));
}

#[test]
fn what_the_page_wants_goes_to_the_helper_with_a_number_that_grows() {
    let (mut bench, id, series) = Bench::running();
    let (is_told, todo) = bench.hub.target("s", series, 1, vec![slot(2)], true, at(2));
    assert!(is_told);
    assert_eq!(said(&todo, id), [FromServer::Target { series, no: 2, take: 1, next: vec![slot(2)], at_once: true }]);
    assert_eq!(said(&bench.hub.again("s", series, Again::GoOn, at(2)).1, id), [FromServer::Again { series, no: 3, how: Again::GoOn }]);
    for no in [4, 5] {
        assert_eq!(said(&bench.hub.stop("s", series, at(2)).1, id), [FromServer::Stop { series, no, why: Stop::End }]);
    }
    // Another session has no say in it, and without the helper the page learns that nothing was told.
    assert_eq!(bench.hub.stop("t", series, at(3)), (false, vec![]));
    bench.hub.closed(id);
    assert_eq!(bench.hub.stop("s", series, at(3)), (false, vec![]));
}

#[test]
fn a_series_ends_when_nobody_is_there() {
    let stops = |todo: Vec<Do>, id| said(&todo, id).into_iter().filter_map(|m| if let FromServer::Stop { why, .. } = m { Some(why) } else { None });
    let alive = |bench: &mut Bench, id, now| drop(bench.hear(id, &FromHelper::Alive, now));
    let (mut bench, id, series) = Bench::running();
    bench.hub.watched("s", series, false, at(10));
    bench.hub.watched("s", series, false, at(20));
    alive(&mut bench, id, 39);
    assert_eq!(stops(bench.hub.tick(at(39)), id).count(), 0);
    bench.hub.watched("s", series, true, at(39));
    assert_eq!(stops(bench.hub.tick(at(45)), id).count(), 0);
    bench.hub.watched("s", series, false, at(45));
    alive(&mut bench, id, 75);
    assert_eq!(stops(bench.hub.tick(at(75)), id).collect::<Vec<_>>(), [Stop::PageLeft]);
    assert_eq!(stops(bench.hub.tick(at(76)), id).count(), 0, "once");

    let (mut bench, id, series) = Bench::running();
    bench.hear(id, &arrived(1, series), 1000);
    alive(&mut bench, id, 2799);
    assert_eq!(stops(bench.hub.tick(at(2799)), id).count(), 0, "30 minutes after the last image");
    assert_eq!(stops(bench.hub.tick(at(2800)), id).collect::<Vec<_>>(), [Stop::Unused]);

    let (mut bench, id, _) = Bench::running();
    assert_eq!(stops(bench.hub.signed_out("t", at(5)), id).count(), 0);
    assert_eq!(stops(bench.hub.signed_out("s", at(5)), id).collect::<Vec<_>>(), [Stop::SignedOut]);
}

#[test]
fn a_helper_that_was_away_learns_that_its_series_is_over() {
    // Signed out while it was away, or just before the break, when the word may not have arrived.
    for is_before in [false, true] {
        let (mut bench, id, series) = Bench::running();
        if is_before {
            bench.hub.signed_out("s", at(5));
        }
        bench.hub.closed(id);
        if !is_before {
            bench.hub.signed_out("s", at(5));
        }
        let id = bench.connect(1, 8);
        let ready = state(Some(series), Is::Ready { says_so: false });
        let todo = bench.hear(id, &ready, 8);
        assert!(matches!(said(&todo, id)[..], [FromServer::Stop { why: Stop::SignedOut, .. }]), "{todo:?}");
        assert_eq!(bench.hear(id, &ready, 9), [], "once");
    }
    // This server was started anew and knows nothing of it.
    let (mut bench, series) = (Bench::new(), SeriesKey::from_random([1; 16]));
    let id = bench.connect(1, 0);
    assert_eq!(said(&bench.hear(id, &state(Some(series), Is::AllTaken), 0), id), [FromServer::Stop { series, no: 2, why: Stop::Unknown }]);
    assert_eq!(bench.hear(id, &state(Some(series), Is::EndWaits { asked: false }), 0), []);
}

#[test]
fn a_break_is_shown_and_ends_nothing() {
    let (mut bench, id, series) = Bench::running();
    assert_eq!(told(bench.hub.closed(id)), [ToPage::Connected(false)]);
    let (id, todo) = bench.hub.connected(CERTIFICATE, at(5));
    let hello = bench.hello(1, &random_of(&todo), vec![1]);
    assert_eq!(told(bench.hear(id, &hello, 5)), [ToPage::Connected(true)]);
    let failed = Is::Failed { why: Failure::NoImage, code: Some(1), may_be_exposed: true, may_hold: false, can_ask_again: false };
    assert!(matches!(told(bench.hear(id, &state(Some(series), failed), 5))[..], [ToPage::State(_)]));
}

// --- The images

#[test]
fn filed_is_said_only_with_the_number_of_the_apis_document() {
    let (mut bench, id, series) = Bench::running();
    let todo = bench.hear(id, &arrived(1, series), 2);
    assert_eq!(told(todo.clone()), [ToPage::Arrived(key(1), Some(slot(1)), Some(0))]);
    let todo = bench.upload(&todo, key(1), 3);
    assert_eq!(todo, [Do::File(Box::new(image(1, Some(series))), "s".into())], "and nothing to the helper yet");
    let todo = bench.hub.filed(key(1), Ok(4711.into()), at(4));
    assert_eq!(said(&todo, id), [FromServer::Filed { image: key(1), document: 4711 }]);
    assert_eq!(told(todo), [ToPage::Filed(key(1), Some(slot(1)), Some(0), 4711.into())]);
    assert_eq!(bench.hub.filed(key(1), Ok(4712.into()), at(5)), [], "an answer nobody waits for");
}

#[test]
fn a_break_between_the_upload_and_the_filing_loses_nothing() {
    let (mut bench, id, series) = Bench::running();
    let todo = bench.hear(id, &arrived(1, series), 2);
    bench.upload(&todo, key(1), 3);
    bench.hub.closed(id);
    // It is back before the API has answered, and offers the image: not a second time to the API.
    let id = bench.connect(1, 4);
    assert_eq!(bench.hear(id, &waiting(vec![image(1, Some(series))]), 4), []);
    assert_eq!(said(&bench.hub.filed(key(1), Ok(4711.into()), at(5)), id), [FromServer::Filed { image: key(1), document: 4711 }]);

    // The API answers while it is away: it offers the image again, and that is filed again, which the API answers with the same document.
    let todo = bench.hear(id, &arrived(2, series), 6);
    bench.upload(&todo, key(2), 7);
    bench.hub.closed(id);
    let todo = bench.hub.filed(key(2), Ok(4712.into()), at(8));
    assert!(!todo.iter().any(|d| matches!(d, Do::Say(..))));
    let id = bench.connect(1, 9);
    let todo = bench.hear(id, &waiting(vec![image(2, Some(series))]), 9);
    assert!(matches!(bench.upload(&todo, key(2), 10)[..], [Do::File(..)]));

    // This server dies in between: nothing was said, and the image waits for a person, as nobody is signed in any more.
    let mut bench = Bench::new();
    let id = bench.connect(1, 0);
    assert_eq!(bench.hear(id, &waiting(vec![image(2, Some(series))]), 0), []);
    assert_eq!(bench.hub.tick(at(5)), []);
}

#[test]
fn an_upload_needs_its_ticket_and_must_be_what_was_announced() {
    let (mut bench, id, series) = Bench::running();
    let two = Image {
        files: [(Role::Picture, 2), (Role::Description, 5)].map(|(role, bytes)| File { role, bytes, sha256: [7; 32] }).to_vec(),
        ..image(1, Some(series))
    };
    let todo = bench.hear(id, &FromHelper::Image(Box::new(two)), 2);
    let ticket = Bench::ticket(&todo, key(1)).expect("asked for");
    let hub = &mut bench.hub;
    assert_eq!(hub.awaited(key(1), Role::Picture, &ticket), Some((2, [7; 32])));
    for (image, role, ticket) in
        [(1, Role::Picture, "x"), (1, Role::Picture, ""), (2, Role::Picture, ticket.as_str()), (1, Role::Display, ticket.as_str())]
    {
        assert_eq!(hub.awaited(key(image), role, ticket), None);
        assert_eq!(hub.uploaded(key(image), role, ticket, true, at(3)), []);
    }
    assert_eq!(hub.uploaded(key(1), Role::Picture, &ticket, true, at(3)), [], "one is missing yet");
    assert_eq!(hub.awaited(key(1), Role::Picture, &ticket), None, "each once");
    // Cut off: nothing is filed, and after a while it is asked for again, with another ticket and from the beginning.
    let todo = hub.uploaded(key(1), Role::Description, &ticket, false, at(3));
    assert_eq!(said(&todo, id), [FromServer::NotFiled { image: key(1), why: NotFiled::Damaged }]);
    assert_eq!(hub.awaited(key(1), Role::Description, &ticket), None);
    bench.hear(id, &FromHelper::Alive, 30);
    let todo = bench.hub.tick(at(33));
    let second = Bench::ticket(&todo, key(1)).expect("asked for again");
    assert_ne!(ticket, second);
    assert!(bench.hub.awaited(key(1), Role::Picture, &second).is_some());
    // An upload that never comes.
    bench.hear(id, &FromHelper::Alive, 150);
    assert!(Bench::ticket(&bench.hub.tick(at(153)), key(1)).is_some_and(|third| third != second));
}

#[test]
fn an_image_whose_filing_failed_stays_and_is_tried_again_or_waits() {
    let (mut bench, id, series) = Bench::running();
    let todo = bench.hear(id, &arrived(1, series), 2);
    bench.upload(&todo, key(1), 3);
    let todo = bench.hub.filed(key(1), Err(NotFiled::Later), at(4));
    assert_eq!(todo, [Do::Say(id, FromServer::NotFiled { image: key(1), why: NotFiled::Later })]);
    bench.hear(id, &FromHelper::Alive, 33);
    assert!(Bench::ticket(&bench.hub.tick(at(33)), key(1)).is_none());
    let todo = bench.hub.tick(at(34));
    bench.upload(&todo, key(1), 35);
    let todo = bench.hub.filed(key(1), Err(NotFiled::Person), at(36));
    assert_eq!(said(&todo, id), [FromServer::NotFiled { image: key(1), why: NotFiled::Person }]);
    assert_eq!(told(todo), [ToPage::Waits(key(1), Some(slot(1)), Some(0))]);
    bench.hear(id, &FromHelper::Alive, 200);
    assert!(Bench::ticket(&bench.hub.tick(at(200)), key(1)).is_none());
}

#[test]
fn only_what_was_ordered_goes_into_the_chart_by_itself() {
    let (mut bench, id, series) = Bench::running();
    let right = image(1, Some(series));
    let wrong = [
        Image { is_unassigned: true, ..right.clone() },
        Image { patient: Some(913), ..right.clone() },
        Image { patient: None, ..right.clone() },
        Image { mount: Some(56), ..right.clone() },
        Image { user: Some(4), ..right.clone() },
        Image { series: Some(SeriesKey::from_random([1; 16])), ..right.clone() },
        Image { series: None, ..right.clone() },
    ];
    for (i, image) in wrong.into_iter().enumerate() {
        let todo = bench.hear(id, &FromHelper::Image(Box::new(Image { image: key(i as u8 + 10), ..image })), 2);
        assert_eq!(said(&todo, id), [], "{i}");
    }
    // The other helper can neither say it for this series nor take the place of an image.
    let other = bench.connect(2, 3);
    assert_eq!(said(&bench.hear(other, &arrived(1, series), 3), other), []);
    bench.hub.closed(other);
    let todo = bench.hear(id, &arrived(1, series), 4);
    let other = bench.connect(2, 5);
    assert_eq!(bench.hear(other, &arrived(1, series), 5), []);
    assert!(matches!(bench.upload(&todo, key(1), 6)[..], [Do::File(..)]));
}

#[test]
fn an_image_with_rows_missing_goes_into_its_slot_by_itself_and_the_page_hears_of_it() {
    // One row of two came; or nobody knows how many there are.
    for (height, missing) in [(Some(2), Some(1)), (None, None)] {
        let (mut bench, id, series) = Bench::running();
        let mut part = image(1, Some(series));
        part.samples.height = height;
        let todo = bench.hear(id, &FromHelper::Image(Box::new(part.clone())), 2);
        assert_eq!(told(todo.clone()), [ToPage::Arrived(key(1), Some(slot(1)), missing)]);
        let todo = bench.upload(&todo, key(1), 3);
        assert_eq!(todo, [Do::File(Box::new(part), "s".into())], "and nothing to the helper before its document has a number");
        let todo = bench.hub.filed(key(1), Ok(4711.into()), at(4));
        assert_eq!(said(&todo, id), [FromServer::Filed { image: key(1), document: 4711 }]);
        assert_eq!(told(todo), [ToPage::Filed(key(1), Some(slot(1)), missing, 4711.into())]);
        // The next one is the next slot's.
        let next = Image { slot: Some(slot(2)), ..image(2, Some(series)) };
        let todo = bench.hear(id, &FromHelper::Image(Box::new(next)), 5);
        assert_eq!(told(todo), [ToPage::Arrived(key(2), Some(slot(2)), Some(0))]);
    }
}

#[test]
fn what_isnt_filed_when_the_person_signs_out_waits() {
    let (mut bench, id, series) = Bench::running();
    let first = bench.hear(id, &arrived(1, series), 2);
    bench.hear(id, &arrived(2, series), 2);
    let ticket = Bench::ticket(&first, key(1)).expect("asked for");
    let todo = bench.hub.signed_out("s", at(3));
    let not = |n| FromServer::NotFiled { image: key(n), why: NotFiled::Person };
    assert!(said(&todo, id).contains(&not(1)) && said(&todo, id).contains(&not(2)));
    assert_eq!(bench.hub.uploaded(key(1), Role::Picture, &ticket, true, at(4)), [], "its ticket is void");

    // The API was being asked already: its answer counts.
    let (mut bench, id, series) = Bench::running();
    let todo = bench.hear(id, &arrived(1, series), 2);
    bench.upload(&todo, key(1), 3);
    bench.hub.signed_out("s", at(3));
    assert_eq!(said(&bench.hub.filed(key(1), Ok(9.into()), at(4)), id), [FromServer::Filed { image: key(1), document: 9 }]);
}

#[test]
fn one_image_at_a_time_from_each_helper_and_the_oldest_first() {
    let (mut bench, id, series) = Bench::running();
    let other = bench.connect(2, 0);
    let second = bench.start("t", 1, 0).expect("begun");
    bench.hear(other, &state(Some(second), Is::Opening), 1);
    let todo = bench.hear(id, &waiting(vec![image(3, Some(series)), image(2, Some(series)), image(4, Some(series))]), 2);
    assert_eq!(said(&todo, id).len(), 1);
    let theirs = bench.hear(other, &arrived(9, second), 2);
    assert!(Bench::ticket(&theirs, key(9)).is_some(), "one helper doesn't wait for another");
    bench.upload(&todo, key(2), 3);
    let todo = bench.hub.filed(key(2), Ok(1.into()), at(4));
    assert!(Bench::ticket(&todo, key(3)).is_some() && Bench::ticket(&todo, key(4)).is_none());
    // It has lost the next one; the one after it isn't held up.
    let todo = bench.hear(id, &FromHelper::Gone { image: key(3) }, 5);
    assert!(Bench::ticket(&todo, key(4)).is_some());
}

// --- The notes

#[test]
fn a_note_is_kept_by_the_helper_until_the_audit_trail_has_it() {
    let (mut bench, id, series) = Bench::running();
    let one = note(1, series);
    assert_eq!(bench.hear(id, &FromHelper::Note(one.clone()), 2), [Do::Log(one.clone(), "s".into())]);
    assert_eq!(bench.hear(id, &FromHelper::Note(one.clone()), 2), [], "it is being written");
    assert_eq!(bench.hub.noted(one.note, false, at(3)), []);
    assert_eq!(bench.hear(id, &FromHelper::Note(one.clone()), 4).len(), 1);
    assert_eq!(bench.hub.noted(one.note, true, at(5)), [Do::Say(id, FromServer::Noted { note: one.note })]);
    // Never in somebody else's name.
    assert_eq!(bench.hear(id, &FromHelper::Note(Note { user: 4, ..note(2, series) }), 6), []);
    bench.hub.signed_out("s", at(7));
    assert_eq!(bench.hear(id, &FromHelper::Note(note(3, series)), 8), []);
}

// --- The images that wait for a person

#[test]
fn an_image_that_waits_is_shown_to_a_person_and_goes_nowhere_by_itself() {
    let (mut bench, id, series) = Bench::running();
    bench.hear(id, &FromHelper::Image(Box::new(Image { is_unassigned: true, ..image(1, Some(series)) })), 2);
    assert_eq!(bench.hub.waiting().iter().map(|one| (one.image.image, one.computer.is_empty())).collect::<Vec<_>>(), [(key(1), false)]);
    assert!(!bench.hub.want(key(2), at(3)).0, "there is none");
    let (is, todo) = bench.hub.want(key(1), at(3));
    assert!(is && bench.hub.is_wanted(key(1)) && Bench::ticket(&todo, key(1)).is_some());
    // That whoever took it signs out changes nothing for who looks at it.
    bench.hub.signed_out("s", at(3));
    let todo = bench.upload(&todo, key(1), 4);
    assert!(matches!(&todo[..], [Do::Show(image)] if image.image == key(1)), "{todo:?}");
    assert!(!bench.hub.is_wanted(key(1)) && bench.hub.waiting().len() == 1);

    // One person at a time. What came of it the helper hears only when it is known.
    assert!(bench.hub.take(key(1)) && !bench.hub.take(key(1)) && bench.hub.waiting().is_empty());
    assert!(!bench.hub.want(key(1), at(5)).0);
    assert_eq!(said(&bench.hub.given_back(key(1), at(5)), id), []);
    assert_eq!(bench.hub.waiting().len(), 1);
    assert!(bench.hub.take(key(1)));
    assert_eq!(said(&bench.hub.discarded(key(1), at(6)), id), [FromServer::Discarded { image: key(1) }]);
    assert!(bench.hub.waiting().is_empty() && bench.hub.discarded(key(1), at(6)).is_empty());
}

#[test]
fn a_file_that_doesnt_come_leaves_the_image_waiting() {
    let (mut bench, id, series) = Bench::running();
    bench.hear(id, &FromHelper::Image(Box::new(Image { is_unassigned: true, ..image(1, Some(series)) })), 2);
    let (_, todo) = bench.hub.want(key(1), at(3));
    let ticket = Bench::ticket(&todo, key(1)).expect("asked for");
    assert_eq!(said(&bench.hub.uploaded(key(1), Role::Picture, &ticket, false, at(4)), id), [], "the helper keeps it anyway");
    assert!(!bench.hub.is_wanted(key(1)) && bench.hub.waiting().len() == 1);
    bench.hub.want(key(1), at(5));
    let late = 5 + Limits::default().upload.as_secs();
    (6..late).step_by(20).for_each(|now| drop(bench.hear(id, &FromHelper::Alive, now)));
    bench.hub.tick(at(late));
    assert!(!bench.hub.is_wanted(key(1)) && bench.hub.waiting().len() == 1);

    // Its helper goes while a person files it, which then fails: it is offered again when that is back.
    assert!(bench.hub.take(key(1)));
    bench.hub.closed(id);
    bench.hub.given_back(key(1), at(late + 1));
    assert!(bench.hub.waiting().is_empty() && !bench.hub.take(key(1)));
}
