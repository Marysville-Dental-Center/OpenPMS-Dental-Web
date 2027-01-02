// SPDX-License-Identifier: AGPL-3.0-or-later
//! The helper's own half against the meeting point, over TCP and TLS, with a line between them that the test can freeze and cut.
use super::*;
use crate::helper_hub::Wanted;
use crate::helper_pairing::Known;
use crate::listen::{self, Certificate};
use helper::{
    link::{self, Action, Link, Signer},
    net::{Command, Server, run},
};
use helper_protocol::{FromHelper, Is, NoteKey, SeriesKey, Shown, State as SeriesState, What, pipe};
use ring::{
    digest::digest,
    rand::SystemRandom,
    signature::{ECDSA_P256_SHA256_FIXED_SIGNING, EcdsaKeyPair, KeyPair},
};
use rustls::{ClientConfig, RootCertStore};
use std::{future::pending, sync::atomic::AtomicUsize};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpSocket, TcpStream},
    sync::{
        mpsc::{UnboundedReceiver, unbounded_channel},
        watch,
    },
    time::sleep,
};

mod whole_way;

const SECOND: Duration = Duration::from_secs(1);

/// As it is, and short enough for a test. The helper of these tests, [`Runs`], says nothing again after a new connection as the real one does, so
/// that a silence that only a busy computer makes would end the test: where no silence is meant, it is long.
fn short(silence: Duration) -> (Limits, link::Limits) {
    let ms = Duration::from_millis;
    let here = Limits { alive: ms(300), silence, again: ms(200), upload: SECOND * 5, ..Limits::default() };
    let there = link::Limits { connect: ms(700), greeting: SECOND * 2, alive: ms(300), silence, again: vec![ms(50)] };
    (here, there)
}

const SILENT: Duration = Duration::from_millis(1500);
const PATIENT: Duration = Duration::from_secs(20);

/// A helper's key. Two helpers can be one computer: the same key for a second connection.
#[derive(Clone)]
struct Pair(Arc<EcdsaKeyPair>);

impl Pair {
    fn new() -> Self {
        let (way, random) = (&ECDSA_P256_SHA256_FIXED_SIGNING, SystemRandom::new());
        let key = EcdsaKeyPair::generate_pkcs8(way, &random).expect("a key");
        Self(Arc::new(EcdsaKeyPair::from_pkcs8(way, key.as_ref(), &random).expect("the key")))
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

/// A made-up API: keeps what it is given under the image's key, as the real one does, and answers when the test lets it.
#[derive(Clone, Default)]
struct Made {
    filed: Arc<Mutex<Vec<(ImageKey, Files, String)>>>,
    /// The same images as they were announced, and the notes that are in the audit trail.
    images: Arc<Mutex<Vec<Image>>>,
    notes: Arc<Mutex<Vec<Note>>>,
    told: Arc<Mutex<Vec<(SeriesKey, ToPage)>>>,
    /// So many more times it isn't there, and so many more times the code that asks it panics.
    away: Arc<AtomicUsize>,
    panics: Arc<AtomicUsize>,
    /// It answers only while this is `true`.
    answers: Arc<watch::Sender<bool>>,
}

fn one_less(count: &AtomicUsize) -> bool {
    use std::sync::atomic::Ordering::SeqCst;
    count.fetch_update(SeqCst, SeqCst, |n| n.checked_sub(1)).is_ok()
}

impl Around for Made {
    fn file(&self, image: Image, files: Files, session: String) -> Answer<'_, Result<Recorded, NotFiled>> {
        Box::pin(async move {
            assert!(!one_less(&self.panics), "as a fault in the code would");
            if one_less(&self.away) {
                return Err(NotFiled::Later);
            }
            let number = {
                let mut filed = self.filed.lock().expect("whole");
                let place = filed.iter().position(|(key, ..)| *key == image.image).unwrap_or(filed.len());
                if place == filed.len() {
                    filed.push((image.image, files, session));
                    self.images.lock().expect("whole").push(image);
                }
                place as u64 + 100
            };
            let _ = self.answers.subscribe().wait_for(|answers| *answers).await;
            Ok(number.into())
        })
    }
    fn log(&self, note: Note, session: String) -> Answer<'_, bool> {
        Box::pin(async move {
            self.notes.lock().expect("whole").push(note);
            session == "s"
        })
    }
    fn tell(&self, session: &str, series: SeriesKey, what: ToPage) {
        assert_eq!(session, "s");
        self.told.lock().expect("whole").push((series, what));
    }
    fn line(&self, text: &str) {
        println!("the server's log: {text}");
    }
}

/// What goes through the line between helper and server: everything, nothing though it stands, or it is cut.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Line {
    Whole,
    Frozen,
    Cut,
}

async fn carry(mut from: impl AsyncReadExt + Unpin, mut to: impl AsyncWriteExt + Unpin, mut line: watch::Receiver<Line>) {
    let mut bytes = [0; 16 * 1024];
    loop {
        let n = tokio::select! {
            n = from.read(&mut bytes) => n.unwrap_or(0),
            _ = line.wait_for(|line| *line == Line::Cut) => 0,
        };
        // Frozen: what has come is never passed on, and nobody hears of it.
        if n == 0
            || line.wait_for(|line| *line != Line::Frozen).await.is_ok_and(|line| *line == Line::Cut)
            || to.write_all(&bytes[..n]).await.is_err()
        {
            return;
        }
    }
}

struct World {
    meeting: Arc<Meeting<Made>>,
    made: Made,
    line: watch::Sender<Line>,
    server: Server,
    certificate: Arc<Certificate>,
    /// The one that comes after it.
    second: Own,
    dir: PathBuf,
}

impl Drop for World {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.dir);
    }
}

/// A certificate for "localhost" and its key.
struct Own(rcgen::CertifiedKey<rcgen::KeyPair>);

impl Own {
    fn new() -> Self {
        Self(rcgen::generate_simple_self_signed(vec!["localhost".into()]).expect("a certificate"))
    }

    fn write(&self, dir: &FilePath) -> [PathBuf; 2] {
        let files = [dir.join("certificate.pem"), dir.join("key.pem")];
        fs::write(&files[0], self.0.cert.pem()).expect("the test's own folder");
        fs::write(&files[1], self.0.signing_key.serialize_pem()).expect("the test's own folder");
        files
    }
}

/// A helper on a computer that trusts these.
fn trusting(all: &[&Own]) -> Arc<ClientConfig> {
    let mut trusted = RootCertStore::empty();
    for own in all {
        trusted.add(own.0.cert.der().clone()).expect("a certificate");
    }
    let config = ClientConfig::builder_with_provider(api_client::provider()).with_safe_default_protocol_versions().expect("TLS 1.3");
    Arc::new(config.with_root_certificates(trusted).with_no_client_auth())
}

impl World {
    async fn new() -> Self {
        Self::with(PATIENT).await
    }

    async fn with(silence: Duration) -> Self {
        let dir = std::env::temp_dir().join(format!("helper-routes-{}", random()[..8].iter().map(|b| format!("{b:02x}")).collect::<String>()));
        fs::create_dir(&dir).expect("a folder of the test's own");
        let (first, second) = (Own::new(), Own::new());
        let [chain, private] = first.write(&dir);
        let certificate = Certificate::read(chain, private).expect("they fit together");
        let made = Made { answers: Arc::new(watch::Sender::new(true)), ..Made::default() };
        let meeting = Meeting::new(made.clone(), dir.join("helpers.json"), short(silence).0).expect("no pairings yet");
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
        let behind = listener.local_addr().expect("an address");
        let routes = meeting.routes();
        tokio::spawn(listen::serve(listener, routes, listen::Way::Https(Arc::clone(&certificate)), pending()));

        let (line, seen) = watch::channel(Line::Whole);
        let front = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
        let port = front.local_addr().expect("an address").port();
        tokio::spawn(async move {
            while let Ok((stream, _)) = front.accept().await {
                let Ok(other) = TcpStream::connect(behind).await else { continue };
                let ((a, b), (c, d)) = (stream.into_split(), other.into_split());
                tokio::spawn(carry(a, d, seen.clone()));
                tokio::spawn(carry(c, b, seen.clone()));
            }
        });
        Self { meeting, made, line, server: Server { host: "localhost".into(), port, tls: trusting(&[&first, &second]) }, certificate, second, dir }
    }

    /// A helper that is paired, and a browser beside it with the mark "mark".
    fn paired(&self, key: &Pair) -> u64 {
        let known = Known { key: key.key().to_vec(), computer: "ROOM-3".into(), by: 3, at: 0, seen: 0 };
        self.meeting.with(|hub, _| (hub.book.pair(known, "mark"), vec![]))
    }

    fn start(&self) -> SeriesKey {
        let settings = pipe::Device {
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
        };
        let tested = Some(helper_protocol::Tested { version: "1.0".into(), version_text: String::new(), bits: 8 });
        let device = helper_protocol::Device { device: 4, is_32_bit: false, settings, tested };
        let wanted = Wanted { user: 3, device, patient: Some(912), mount: None, bits: 8, provider: None, shown: Shown::default() };
        self.meeting.with(|hub, now| hub.start("s", "mark", wanted, now)).expect("begun")
    }

    fn told(&self) -> Vec<ToPage> {
        self.made.told.lock().expect("whole").iter().map(|(_, what)| what.clone()).collect()
    }

    async fn until(&self, what: impl Fn(&Self) -> bool) {
        timeout(SECOND * 10, async {
            while !what(self) {
                sleep(Duration::from_millis(10)).await;
            }
        })
        .await
        .unwrap_or_else(|_| panic!("it never came to that; the page was told {:?}", self.told()));
    }
}

/// A helper that runs, and what it says to the rest of its program.
struct Runs(Sender<Command>, UnboundedReceiver<Action>);

impl Runs {
    fn new(server: &Server, key: &Pair, helper: Option<u64>) -> Self {
        Self::with(server, key, helper, PATIENT)
    }

    fn with(server: &Server, key: &Pair, helper: Option<u64>, silence: Duration) -> Self {
        let (commands, inbox) = mpsc::channel(8);
        let (tell, actions) = unbounded_channel();
        let link = Link::new(key.clone(), helper, "0.1.0".into(), "ROOM-3".into(), short(silence).1);
        let server = server.clone();
        tokio::spawn(async move {
            let tell = |action| drop(tell.send(action));
            run(server, link, inbox, tell).await;
        });
        Self(commands, actions)
    }

    async fn say(&self, message: FromHelper) {
        self.0.send(Command::Say(message)).await.expect("it runs");
    }

    /// The next action of which this makes something.
    async fn next<T>(&mut self, mut which: impl FnMut(&Action) -> Option<T>) -> T {
        let mut passed = vec![];
        let found = timeout(SECOND * 10, async {
            loop {
                let action = self.1.recv().await.expect("it runs");
                if let Some(found) = which(&action) {
                    return found;
                }
                passed.push(action);
            }
        });
        let found = found.await.ok();
        found.unwrap_or_else(|| panic!("it never came to that; before it: {passed:?}"))
    }

    async fn up(&mut self) {
        self.next(|a| matches!(a, Action::Up(Some(1), _)).then_some(())).await;
    }

    async fn heard<T>(&mut self, mut which: impl FnMut(&FromServer) -> Option<T>) -> T {
        self.next(|a| if let Action::Heard(message) = a { which(message) } else { None }).await
    }

    async fn ticket(&mut self, key: ImageKey) -> [u8; 32] {
        self.heard(|m| if let FromServer::Send { image, ticket } = m { (*image == key).then_some(*ticket) } else { None }).await
    }

    async fn upload(&mut self, image: ImageKey, files: Files) {
        let ticket = self.ticket(image).await;
        self.0.send(Command::Upload { image, files, ticket }).await.expect("it runs");
    }

    async fn filed(&mut self, key: ImageKey) -> u64 {
        self.heard(|m| if let FromServer::Filed { image, document } = m { (*image == key).then_some(*document) } else { None }).await
    }
}

fn runs(series: SeriesKey) -> FromHelper {
    let is = Is::Ready { says_so: false };
    FromHelper::State(SeriesState { series: Some(series), no: 1, take: 1, slot: None, next: vec![], is, is_test_due: false, extras: false })
}

/// Large enough to go in many pieces, and no piece like another.
fn samples() -> Vec<u8> {
    (0..1300_u32 * 1000).map(|i| (i.wrapping_mul(2_654_435_761) >> 13) as u8).collect()
}

fn image(n: u8, series: SeriesKey, samples: &[u8]) -> Image {
    let sha256: String = digest(&SHA256, samples).as_ref().iter().map(|b| format!("{b:02x}")).collect();
    let text = format!(
        r#"{{"image":"{}","series":"{series}","take":1,"came":"asked","patient":912,"mount":null,"slot":null,"is_unassigned":false,"user":3,
        "provider":null,"device":4,"taken_at":1,"is_time_sure":true,"samples":{{"width":1300,"height":1000,"rows":1000,"gaps":[],"bits_per_sample":8,
        "bits_per_point":8,"black":"lowest","byte_order":"little","per_meter":null,"display":null}},"files":[{{"role":"picture","bytes":{},
        "sha256":"{sha256}"}}]}}"#,
        ImageKey::from_random([n; 16]),
        samples.len()
    );
    serde_json::from_str(&text).expect("an image")
}

#[tokio::test]
async fn from_the_code_to_the_filed_image() {
    let (world, key) = (World::new().await, Pair::new());
    let mut helper = Runs::new(&world.server, &key, None);
    helper.0.send(Command::Pair(true)).await.expect("it runs");
    let code = helper.next(|a| if let Action::Show(code, _) = a { Some(code.clone()) } else { None }).await;
    let (number, mark) = world.meeting.with(|hub, now| hub.typed(&code, 3, now)).expect("the right code");
    assert_eq!(helper.next(|a| if let Action::Paired(number) = a { Some(*number) } else { None }).await, number);
    helper.up().await;
    // It is on the disk, whole, and the mark isn't.
    let kept = read_book(&world.dir.join("helpers.json")).expect("it can be read");
    assert_eq!(kept, world.meeting.with(|hub, _| (hub.book.clone(), vec![])));
    assert_eq!(kept.beside(&mark), Some(number));
    assert!(!fs::read_to_string(world.dir.join("helpers.json")).expect("text").contains(&mark));

    world.meeting.with(|hub, _| (hub.book.pair(hub.book.helper(number).expect("paired").clone(), "mark"), vec![]));
    let series = world.start();
    helper.heard(|m| if let FromServer::Start(start) = m { (start.series == series).then_some(()) } else { None }).await;
    helper.say(runs(series)).await;
    let samples = samples();
    let image = image(1, series, &samples);
    helper.say(FromHelper::Image(Box::new(image.clone()))).await;
    helper.upload(image.image, vec![(Role::Picture, samples.clone())]).await;
    assert_eq!(helper.filed(image.image).await, 100);
    {
        let filed = world.made.filed.lock().expect("whole");
        let [(filed, files, session)] = &filed[..] else { panic!("one image") };
        assert!((*filed, &files[..], session.as_str()) == (image.image, &[(Role::Picture, samples)][..], "s"), "the same bytes");
    }
    world.until(|w| w.told().contains(&ToPage::Filed(image.image, None, Some(0), 100.into()))).await;
    assert!(world.meeting.inside().files.is_empty());

    let note = NoteKey::from_random([1; 16]);
    helper
        .say(FromHelper::Note(Note {
            note,
            what: What::NoImage,
            code: None,
            at: 1,
            is_time_sure: true,
            series,
            take: 1,
            patient: Some(912),
            mount: None,
            slot: None,
            user: 3,
            device: 4,
        }))
        .await;
    helper.heard(|m| (*m == FromServer::Noted { note }).then_some(())).await;
}

/// A helper that is up, with a series that runs.
async fn running() -> (World, Runs, SeriesKey) {
    running_with(PATIENT).await
}

async fn running_with(silence: Duration) -> (World, Runs, SeriesKey) {
    let (world, key) = (World::with(silence).await, Pair::new());
    let number = world.paired(&key);
    let mut helper = Runs::with(&world.server, &key, Some(number), silence);
    helper.up().await;
    let series = world.start();
    helper.say(runs(series)).await;
    world.until(|w| !w.told().is_empty()).await;
    (world, helper, series)
}

#[tokio::test]
async fn an_address_that_swallows_every_packet_is_no_connection() {
    // The system takes no more connections for this socket than wait for it already, and answers the next ones with nothing at all.
    let socket = TcpSocket::new_v4().expect("a socket");
    socket.bind("127.0.0.1:0".parse().expect("an address")).expect("a free port");
    let listener = socket.listen(1).expect("it listens");
    let address = listener.local_addr().expect("an address");
    let mut waiting = vec![];
    while let Ok(stream) = timeout(SECOND / 3, TcpStream::connect(address)).await {
        waiting.push(stream.expect("it waits"));
        assert!(waiting.len() < 50, "this system swallows nothing");
    }
    let world = World::new().await;
    let server = Server { host: "localhost".into(), port: address.port(), ..world.server.clone() };
    let mut helper = Runs::new(&server, &Pair::new(), Some(1));
    for _ in 0..2 {
        let before = Instant::now();
        helper.next(|a| (*a == Action::Log("no answer to the try to connect")).then_some(())).await;
        assert!(before.elapsed() < SECOND * 2, "{:?}", before.elapsed());
    }
}

#[tokio::test]
async fn neither_is_a_server_that_takes_the_connection_and_says_nothing() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
    let world = World::new().await;
    let server = Server { port: listener.local_addr().expect("an address").port(), ..world.server.clone() };
    let mut helper = Runs::new(&server, &Pair::new(), Some(1));
    helper.next(|a| (*a == Action::Log("no answer to the try to connect")).then_some(())).await;
    // One that isn't there at all is the same, only sooner.
    drop(listener);
    helper.next(|a| (*a == Action::Log("closed")).then_some(())).await;
}

#[tokio::test]
async fn a_server_with_another_certificate_hears_nothing() {
    let (world, other, key) = (World::new().await, World::new().await, Pair::new());
    let number = world.paired(&key);
    let wrong = Server { tls: Arc::clone(&other.server.tls), ..world.server.clone() };
    let mut helper = Runs::new(&wrong, &key, Some(number));
    for _ in 0..3 {
        helper.next(|a| (*a == Action::Log("closed")).then_some(())).await;
    }
    assert!(world.meeting.inside().out.is_empty());
}

#[tokio::test]
async fn a_line_that_falls_silent_is_noticed_at_both_ends_and_the_images_wait() {
    let (world, mut helper, series) = running_with(SILENT).await;
    world.line.send_replace(Line::Frozen);
    // Nobody is told anything by the network: no end, no error.
    helper.next(|a| (*a == Action::Log("the server is silent")).then_some(())).await;
    helper.next(|a| (*a == Action::Down).then_some(())).await;
    world.until(|w| w.told().contains(&ToPage::Connected(false))).await;
    // An X-ray that is taken now stays with the helper and is given over afterwards.
    let samples = samples();
    let image = image(1, series, &samples);
    helper.say(FromHelper::Image(Box::new(image.clone()))).await;
    world.line.send_replace(Line::Cut);
    sleep(Duration::from_millis(100)).await;
    world.line.send_replace(Line::Whole);
    helper.up().await;
    helper.say(runs(series)).await;
    helper.say(FromHelper::Waiting { images: vec![image.clone()], notes: vec![], more: false }).await;
    helper.upload(image.image, vec![(Role::Picture, samples)]).await;
    helper.filed(image.image).await;
    assert!(world.told().contains(&ToPage::Connected(true)));
}

#[tokio::test]
async fn a_cut_between_the_upload_and_the_apis_answer_files_it_once() {
    let (world, mut helper, series) = running().await;
    world.made.answers.send_replace(false);
    let samples = samples();
    let image = image(1, series, &samples);
    helper.say(FromHelper::Image(Box::new(image.clone()))).await;
    helper.upload(image.image, vec![(Role::Picture, samples.clone())]).await;
    world.until(|w| w.made.filed.lock().expect("whole").len() == 1).await;
    world.line.send_replace(Line::Cut);
    helper.next(|a| (*a == Action::Down).then_some(())).await;
    // The API's answer comes while there is nobody to tell it to.
    world.until(|w| w.meeting.inside().out.is_empty()).await;
    world.made.answers.send_replace(true);
    world.until(|w| w.told().contains(&ToPage::Filed(image.image, None, Some(0), 100.into()))).await;
    world.line.send_replace(Line::Whole);
    helper.up().await;
    helper.say(FromHelper::Waiting { images: vec![image.clone()], notes: vec![], more: false }).await;
    helper.upload(image.image, vec![(Role::Picture, samples)]).await;
    assert_eq!(helper.filed(image.image).await, 100, "the same document");
    assert_eq!(world.made.filed.lock().expect("whole").len(), 1);
}

#[tokio::test]
async fn what_isnt_the_announced_image_is_never_filed() {
    let (world, mut helper, series) = running().await;
    let right = samples();
    let image = image(1, series, &right);
    helper.say(FromHelper::Image(Box::new(image.clone()))).await;
    let mut changed = right.clone();
    changed[700_000] ^= 1;
    for wrong in [right[..right.len() - 1].to_vec(), [&right[..], &[0]].concat(), changed, vec![]] {
        helper.upload(image.image, vec![(Role::Picture, wrong)]).await;
        helper.next(|a| (*a == Action::Log("an upload failed")).then_some(())).await;
    }
    // A wrong ticket doesn't spoil the right one.
    let ticket = helper.ticket(image.image).await;
    let upload = |ticket| Command::Upload { image: image.image, files: vec![(Role::Picture, right.clone())], ticket };
    helper.0.send(upload([1; 32])).await.expect("it runs");
    helper.next(|a| (*a == Action::Log("an upload failed")).then_some(())).await;
    assert!(world.made.filed.lock().expect("whole").is_empty());
    helper.0.send(upload(ticket)).await.expect("it runs");
    helper.filed(image.image).await;
}

#[tokio::test]
async fn an_api_that_is_away_and_a_fault_of_ours_leave_the_image_where_it_is() {
    let (world, mut helper, series) = running().await;
    let samples = samples();
    let image = image(1, series, &samples);
    world.made.away.store(1, std::sync::atomic::Ordering::SeqCst);
    world.made.panics.store(1, std::sync::atomic::Ordering::SeqCst);
    helper.say(FromHelper::Image(Box::new(image.clone()))).await;
    for _ in 0..2 {
        helper.upload(image.image, vec![(Role::Picture, samples.clone())]).await;
        helper.heard(|m| (*m == FromServer::NotFiled { image: image.image, why: NotFiled::Later }).then_some(())).await;
    }
    helper.upload(image.image, vec![(Role::Picture, samples)]).await;
    assert_eq!(helper.filed(image.image).await, 100);
}

#[test]
fn a_file_of_pairings_that_cant_be_read_is_never_written_over() {
    let dir = std::env::temp_dir().join(format!("helper-book-{}", random()[0]));
    fs::create_dir_all(&dir).expect("a folder of the test's own");
    let path = dir.join("helpers.json");
    assert_eq!(read_book(&path).expect("none yet"), Book::default());
    fs::write(&path, "{\"last\":").expect("written");
    assert!(read_book(&path).is_err());
    let mut book = Book::default();
    book.pair(Known { key: vec![4; 65], computer: "ROOM-3".into(), by: 3, at: 0, seen: 0 }, "mark");
    write_book(&path, &book).expect("written");
    assert_eq!(read_book(&path).expect("whole"), book);
    fs::remove_dir_all(&dir).expect("removed");
}

#[tokio::test]
async fn a_helper_comes_back_after_the_certificate_was_renewed_without_a_restart() {
    let (world, key) = (World::new().await, Pair::new());
    let number = world.paired(&key);
    let mut helper = Runs::new(&world.server, &key, Some(number));
    helper.up().await;
    world.second.write(&world.dir);
    world.certificate.look();
    world.line.send_replace(Line::Cut);
    helper.next(|a| (*a == Action::Down).then_some(())).await;
    world.line.send_replace(Line::Whole);
    helper.up().await;
    // And it is the new one that is shown now.
    let only_new = Server { tls: trusting(&[&world.second]), ..world.server.clone() };
    Runs::new(&only_new, &key, Some(number)).up().await;
}
