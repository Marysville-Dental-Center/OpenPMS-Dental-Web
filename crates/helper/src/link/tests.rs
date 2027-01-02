// SPDX-License-Identifier: AGPL-3.0-or-later
//! Each way in which a connection fails, on a clock that the test turns.
use super::*;
use helper_protocol::{Image, Key, Note, NoteKey, State, What};

/// "Signs" by writing the bytes behind a word, so that a test sees what was signed.
struct Plain;

impl Signer for Plain {
    fn key(&self) -> &[u8] {
        &[4; 65]
    }
    fn sign(&self, bytes: &[u8]) -> io::Result<Vec<u8>> {
        Ok([b"signed ", bytes].concat())
    }
}

/// A key store that doesn't answer.
struct Locked;

impl Signer for Locked {
    fn key(&self) -> &[u8] {
        &[4; 65]
    }
    fn sign(&self, _: &[u8]) -> io::Result<Vec<u8>> {
        Err(io::ErrorKind::PermissionDenied.into())
    }
}

fn s(seconds: u64) -> Duration {
    Duration::from_secs(seconds)
}

const CERTIFICATE: [u8; 32] = [9; 32];

fn link(helper: Option<u64>) -> Link<Plain> {
    Link::new(Plain, helper, "0.1.0".into(), "ROOM-3".into(), Limits::default())
}

fn hear<S: Signer>(link: &mut Link<S>, message: FromServer, at: u64) -> Vec<Action> {
    link.on(Event::Text(&message.write()), s(at), 0)
}

fn hello() -> FromServer {
    FromServer::Hello { versions: vec![1], random: [7; 32] }
}

fn sent(actions: &[Action]) -> Vec<FromHelper> {
    actions.iter().filter_map(|a| if let Action::Send(text) = a { Some(FromHelper::read(text).expect("a right message")) } else { None }).collect()
}

/// One that is up since this time.
fn up(version: Option<u16>, at: u64) -> Link<Plain> {
    let mut link = link(Some(7));
    assert_eq!(link.on(Event::Tick, s(at), 0), [Action::Connect]);
    assert_eq!(link.on(Event::Connected(CERTIFICATE), s(at), 0), []);
    assert_eq!(sent(&hear(&mut link, hello(), at)).len(), 1);
    assert_eq!(hear(&mut link, FromServer::Welcome { version, now: 5 }, at), [Action::Up(version, 5)]);
    link
}

/// What the loss of a connection that was up gives.
fn lost(why: &'static str) -> Vec<Action> {
    vec![Action::Drop, Action::Log(why), Action::Down]
}

#[test]
fn the_helper_proves_who_it_is_to_this_server_alone() {
    let mut link = link(Some(7));
    assert_eq!(link.wakes(), Some(s(0)));
    link.on(Event::Tick, s(0), 0);
    link.on(Event::Connected(CERTIFICATE), s(1), 0);
    let answer = sent(&hear(&mut link, hello(), 1));
    let signature = [b"signed ".as_slice(), &proof(&[7; 32], 7, &CERTIFICATE)].concat();
    assert_eq!(answer, [FromHelper::Hello { versions: SPOKEN.to_vec(), program: "0.1.0".into(), helper: 7, signature }]);
    assert!(!link.is_up(), "only the server says so");
    assert_eq!(hear(&mut link, hello(), 1), [Action::Drop, Action::Log("a message out of its turn")], "one signature for each connection");
}

#[test]
fn an_address_that_swallows_every_packet_is_given_up_after_its_time() {
    let mut link = link(Some(7));
    assert_eq!(link.on(Event::Tick, s(0), 0), [Action::Connect]);
    assert_eq!(link.wakes(), Some(s(5)));
    assert_eq!(link.on(Event::Tick, Duration::from_millis(4999), 0), []);
    assert_eq!(link.on(Event::Tick, s(5), 0), [Action::Drop, Action::Log("no answer to the try to connect")]);
    // It comes after all: that connection is given up already.
    assert_eq!(link.on(Event::Connected(CERTIFICATE), s(5), 0), []);
    assert_eq!(link.wakes(), Some(s(6)));
}

#[test]
fn the_waiting_grows_and_has_an_end() {
    let (mut link, mut at, mut waits) = (link(Some(7)), s(0), vec![]);
    for _ in 0..6 {
        assert_eq!(link.on(Event::Tick, at, 0), [Action::Connect]);
        link.on(Event::Closed, at, 0);
        let next = link.wakes().expect("another try");
        assert_eq!(link.on(Event::Tick, next - Duration::from_millis(1), 0), []);
        waits.push((next - at).as_secs());
        at = next;
    }
    assert_eq!(waits, [1, 2, 4, 30, 30, 30]);
    // Spread, by a quarter at most.
    link.on(Event::Tick, at, 0);
    link.on(Event::Closed, at, 255);
    let wait = link.wakes().expect("another try") - at;
    assert!(wait > s(37) && wait < Duration::from_millis(37_500), "{wait:?}");
}

#[test]
fn a_server_that_stands_and_says_nothing_is_given_up() {
    for says_hello in [false, true] {
        let mut link = link(Some(7));
        link.on(Event::Tick, s(0), 0);
        link.on(Event::Connected(CERTIFICATE), s(3), 0);
        if says_hello {
            hear(&mut link, hello(), 4);
        }
        // Not from the last word: one that says "alive" for ever isn't a greeting.
        hear(&mut link, FromServer::Alive, 12);
        assert_eq!(link.wakes(), Some(s(13)));
        assert_eq!(link.on(Event::Tick, s(13), 0), [Action::Drop, Action::Log("no greeting")]);
    }
}

#[test]
fn a_connection_that_falls_silent_is_given_up() {
    let mut link = up(Some(1), 0);
    for at in [10, 20] {
        assert_eq!(link.wakes(), Some(s(at)));
        assert_eq!(sent(&link.on(Event::Tick, s(at), 0)), [FromHelper::Alive]);
    }
    hear(&mut link, FromServer::Alive, 25);
    assert_eq!(sent(&link.on(Event::Tick, s(54), 0)), [FromHelper::Alive]);
    assert_eq!(link.wakes(), Some(s(55)));
    assert_eq!(link.on(Event::Tick, s(55), 0), lost("the server is silent"));
    assert!(!link.is_up());
    // The computer slept for a night: it is noticed at once, not after another 30 seconds.
    let mut link = up(Some(1), 0);
    assert_eq!(link.on(Event::Tick, s(30_000), 0), lost("the server is silent"));
}

#[test]
fn a_server_that_breaks_off_each_connection_is_not_asked_every_second() {
    let (mut link, mut at, mut waits) = (link(Some(7)), 0, vec![]);
    for so_long in [1, 1, 1, 1, 30, 1] {
        link.on(Event::Tick, s(at), 0);
        link.on(Event::Connected(CERTIFICATE), s(at), 0);
        hear(&mut link, hello(), at);
        hear(&mut link, FromServer::Welcome { version: Some(1), now: 5 }, at);
        at += so_long;
        assert_eq!(link.on(Event::Closed, s(at), 0), lost("closed"));
        let next = link.wakes().expect("another try").as_secs();
        waits.push(next - at);
        at = next;
    }
    assert_eq!(waits, [1, 2, 4, 30, 1, 2], "one that stood for a while begins anew");
}

#[test]
fn what_cannot_be_read_ends_the_connection() {
    for text in ["", "{}", "hello", r#"{"kind":"filed","image":"x"}"#, r#"{"kind":"welcome","version":1,"now":1}"#] {
        let mut link = up(Some(1), 0);
        let actions = link.on(Event::Text(text), s(1), 0);
        assert!(actions.contains(&Action::Down) && actions.contains(&Action::Drop), "{text}");
    }
    let mut link = up(Some(1), 0);
    let later = link.on(Event::Text(r#"{"kind":"of a later version"}"#), s(1), 0);
    assert_eq!(later, [Action::Log("a message of an unknown kind")]);
    assert!(link.is_up());
}

#[test]
fn nothing_is_heard_before_the_server_has_greeted() {
    let filed = || FromServer::Filed { image: Key::from_random([2; 16]), document: 1 };
    let mut early = link(Some(7));
    early.on(Event::Tick, s(0), 0);
    assert_eq!(early.on(Event::Text(&filed().write()), s(0), 0), [], "no connection stands");
    early.on(Event::Connected(CERTIFICATE), s(0), 0);
    assert_eq!(hear(&mut early, filed(), 0), [Action::Drop, Action::Log("a message out of its turn")]);
    let mut link = up(Some(1), 0);
    assert_eq!(hear(&mut link, filed(), 0), [Action::Heard(filed())]);
}

fn image() -> Image {
    let text = r#"{"image":"02020202-0202-4202-8202-020202020202","series":null,"take":4,"came":"asked","patient":912,"mount":null,"slot":null,
        "is_unassigned":false,"user":3,"provider":null,"device":4,"taken_at":1,"is_time_sure":true,"samples":{"width":2,"height":1,"rows":1,"gaps":[],
        "bits_per_sample":8,"bits_per_point":8,"black":"lowest","byte_order":"little","per_meter":null,"display":null},"files":[{"role":"picture",
        "bytes":2,"sha256":"0000000000000000000000000000000000000000000000000000000000000000"}]}"#;
    let waiting = format!(r#"{{"kind":"waiting","images":[{text}],"notes":[],"more":false}}"#);
    match FromHelper::read(&waiting) {
        Ok(FromHelper::Waiting { mut images, .. }) => images.remove(0),
        other => panic!("{other:?}"),
    }
}

#[test]
fn without_a_common_version_only_images_are_given_over() {
    let mut link = up(None, 0);
    let say = |link: &mut Link<Plain>, message| link.say(message, s(1)).map(|a| sent(&[a]).remove(0));
    let waiting = |images, notes| Some(FromHelper::Waiting { images, notes, more: false });
    assert_eq!(say(&mut link, FromHelper::Image(Box::new(image()))), waiting(vec![image()], vec![]));
    let note = Note {
        note: NoteKey::from_random([3; 16]),
        what: What::NoImage,
        code: None,
        at: 1,
        is_time_sure: true,
        series: Key::from_random([1; 16]),
        take: 1,
        patient: None,
        mount: None,
        slot: None,
        user: 3,
        device: 4,
    };
    assert_eq!(say(&mut link, FromHelper::Note(note.clone())), waiting(vec![], vec![note]));
    let state = State { series: None, no: 1, take: 0, slot: None, next: vec![], is: helper_protocol::Is::Idle, is_test_due: false, extras: false };
    assert_eq!(say(&mut link, FromHelper::State(state)), None);
    let send = FromServer::Send { image: image().image, ticket: [5; 32] };
    assert_eq!(hear(&mut link, send.clone(), 1), [Action::Heard(send)]);
    let stop = FromServer::Stop { series: Key::from_random([1; 16]), no: 1, why: helper_protocol::Stop::End };
    assert_eq!(hear(&mut link, stop, 1), [Action::Log("a message of another version")]);
    // A version that only the server speaks is none.
    let mut link = self::link(Some(7));
    link.on(Event::Tick, s(0), 0);
    link.on(Event::Connected(CERTIFICATE), s(0), 0);
    hear(&mut link, hello(), 0);
    assert_eq!(hear(&mut link, FromServer::Welcome { version: Some(99), now: 5 }, 0), [Action::Up(None, 5)]);
}

#[test]
fn pairing_from_the_code_to_the_first_greeting() {
    let mut link = link(None);
    assert_eq!((link.wakes(), link.on(Event::Tick, s(0), 0)), (None, vec![]), "nobody has asked for it");
    assert_eq!(link.pair(true, s(1)), [Action::Connect]);
    link.on(Event::Connected(CERTIFICATE), s(2), 0);
    let answer = sent(&hear(&mut link, hello(), 2)).remove(0);
    let FromHelper::Pair { computer, key, signature, .. } = answer else { panic!("{answer:?}") };
    assert_eq!((computer.as_str(), key.len()), ("ROOM-3", 65));
    assert_eq!(signature, [b"signed ".as_slice(), &proof_of_key(&[7; 32], &CERTIFICATE, &[4; 65])].concat());
    let code = |code: &str| FromServer::Code { code: code.into(), seconds: 300 };
    assert_eq!(hear(&mut link, code("ABCD2345"), 3), [Action::Show("ABCD2345".into(), 300)]);
    // It stays alive meanwhile, and a code whose time is over is followed by another.
    assert_eq!(sent(&link.on(Event::Tick, s(13), 0)), [FromHelper::Alive]);
    assert_eq!(hear(&mut link, code("WXYZ6789"), 30), [Action::Show("WXYZ6789".into(), 300)]);
    assert_eq!(hear(&mut link, FromServer::Paired { helper: 8 }, 31), [Action::Drop, Action::Paired(8), Action::Connect]);
    link.on(Event::Connected(CERTIFICATE), s(32), 0);
    assert!(matches!(sent(&hear(&mut link, hello(), 32))[..], [FromHelper::Hello { helper: 8, .. }]));
}

#[test]
fn a_number_comes_only_after_a_code() {
    // Nor does a server make a paired helper another one.
    for (helper, message) in [(None, FromServer::Paired { helper: 8 }), (Some(7), FromServer::Code { code: "ABCD2345".into(), seconds: 1 })] {
        let mut link = link(helper);
        link.pair(true, s(0));
        link.on(Event::Tick, s(0), 0);
        link.on(Event::Connected(CERTIFICATE), s(0), 0);
        hear(&mut link, hello(), 0);
        assert_eq!(hear(&mut link, message, 0), [Action::Drop, Action::Log("a message out of its turn")]);
    }
}

#[test]
fn closing_the_window_ends_the_pairing() {
    let mut link = link(None);
    assert_eq!(link.pair(false, s(0)), []);
    link.pair(true, s(0));
    assert_eq!(link.pair(false, s(1)), [Action::Drop]);
    assert_eq!((link.wakes(), link.on(Event::Closed, s(2), 0)), (None, vec![]));
    // A paired one isn't touched by it.
    let mut link = up(Some(1), 0);
    assert_eq!((link.pair(true, s(1)), link.pair(false, s(1))), (vec![], vec![]));
    assert!(link.is_up());
}

#[test]
fn a_helper_that_was_removed_stops_asking() {
    let mut link = up(Some(1), 0);
    assert_eq!(hear(&mut link, FromServer::NotKnown, 1), [Action::Drop, Action::Down, Action::NotKnown]);
    assert_eq!(link.wakes(), None);
    assert_eq!(link.say(FromHelper::Alive, s(2)), None);
    // It can be paired again.
    assert_eq!(link.pair(true, s(3)), [Action::Connect]);
}

#[test]
fn a_key_that_cannot_be_used_is_no_proof() {
    let mut link = Link::new(Locked, Some(7), "0.1.0".into(), "ROOM-3".into(), Limits::default());
    link.on(Event::Tick, s(0), 0);
    link.on(Event::Connected(CERTIFICATE), s(0), 0);
    assert_eq!(hear(&mut link, hello(), 0), [Action::Drop, Action::Log("the key can't be used")]);
}
