// SPDX-License-Identifier: AGPL-3.0-or-later
//! The whole way of an X-ray: the page's start, the running helper, a stand-in sensor in every mood, the locked store on a real disk, the connection, and
//! a made-up API. Whatever breaks meanwhile, at the end somebody knows of every exposure.
use super::*;
use crate::helper_hub::NoStart;
use helper::{
    run::{self, Buttons, Computer, Line as Connection, Setup, Started, View},
    series::Person,
    stand_in::{Exposure, NoLock, Opening, Pace, StandIn, Taking},
    store::{Disk, Folder, Store},
};
use helper_protocol::{Again, Device, Failure, Mount, Slot, Tested, pipe::WhyEnded};
use std::{
    collections::{BTreeMap, BTreeSet},
    sync::atomic::{AtomicBool, AtomicU64, Ordering::SeqCst},
    thread::JoinHandle,
};

const MS: Duration = Duration::from_millis(1);

/// Repeatable random numbers (xorshift). A failure names its seed.
#[derive(Clone)]
struct Random(Arc<AtomicU64>);

impl Random {
    fn new(seed: u64) -> Self {
        Self(Arc::new(AtomicU64::new(seed * 2 + 1)))
    }
    fn below(&self, n: u64) -> u64 {
        let next = |mut x: u64| {
            x ^= x << 13;
            x ^= x >> 7;
            x ^ (x << 17)
        };
        let last = self.0.fetch_update(SeqCst, SeqCst, |x| Some(next(x))).expect("always some");
        (next(last) >> 16) % n
    }
    fn one_of<T: Copy>(&self, all: &[T]) -> T {
        all[self.below(all.len() as u64) as usize]
    }
}

/// A real folder that sometimes takes nothing more.
struct Full(Folder, Arc<AtomicBool>);

impl Full {
    fn may(&self) -> io::Result<()> {
        if self.1.load(SeqCst) { Err(io::ErrorKind::StorageFull.into()) } else { Ok(()) }
    }
}

impl Disk for Full {
    fn names(&self) -> io::Result<Vec<String>> {
        self.0.names()
    }
    fn create(&mut self, name: &str) -> io::Result<()> {
        self.may().and_then(|()| self.0.create(name))
    }
    fn append(&mut self, name: &str, bytes: &[u8]) -> io::Result<()> {
        self.may().and_then(|()| self.0.append(name, bytes))
    }
    fn sync(&mut self, name: &str) -> io::Result<()> {
        self.0.sync(name)
    }
    fn rename(&mut self, from: &str, to: &str) -> io::Result<()> {
        self.0.rename(from, to)
    }
    fn sync_folder(&mut self) -> io::Result<()> {
        self.0.sync_folder()
    }
    fn remove(&mut self, name: &str) -> io::Result<()> {
        self.0.remove(name)
    }
    fn length(&self, name: &str) -> io::Result<u64> {
        self.0.length(name)
    }
    fn read(&self, name: &str, most: usize) -> io::Result<Vec<u8>> {
        self.0.read(name, most)
    }
}

/// What the helper's window shows, and since when.
#[derive(Clone)]
struct Window {
    is: Is,
    line: Connection,
    since: Instant,
}

/// The computer with the sensor.
struct Desk {
    sensor: StandIn,
    window: Arc<Mutex<Window>>,
    log: Arc<Mutex<Vec<String>>>,
}

impl Computer for Desk {
    fn start(&mut self, device: &Device) -> io::Result<Started> {
        self.sensor.start(device)
    }
    fn free(&self) -> u64 {
        1 << 40
    }
    fn show(&mut self, view: &View<'_>) {
        assert!(view.state.series.is_none() || view.shown.is_some_and(|s| s.patient == "Anna Sample"), "the window says for whom");
        let mut window = self.window.lock().expect("whole");
        let since = if window.is == view.state.is { window.since } else { Instant::now() };
        *window = Window { is: view.state.is, line: view.line, since };
    }
    fn keep(&mut self, _: Option<u64>) {}
    fn log(&mut self, line: &str) {
        self.log.lock().expect("whole").push(line.into());
    }
}

/// A room with a sensor, its helper, and a page beside it.
struct Room {
    world: World,
    key: Pair,
    number: u64,
    sensor: StandIn,
    is_full: Arc<AtomicBool>,
    window: Arc<Mutex<Window>>,
    log: Arc<Mutex<Vec<String>>>,
    runs: Option<(Buttons, JoinHandle<io::Result<()>>)>,
    /// All series that began, or may have.
    series: Vec<SeriesKey>,
    /// They go on beside the mount after the last slot.
    extras: bool,
}

impl Room {
    async fn new(openings: impl FnMut() -> Opening + Send + 'static, takings: impl FnMut() -> Taking + Send + 'static) -> Self {
        let (world, key) = (World::with(SILENT).await, Pair::new());
        let number = world.paired(&key);
        let pace = Pace { beat: MS * 50, exposure: MS * 60, stall: MS * 900 };
        let window = Window { is: Is::Idle, line: Connection::Away, since: Instant::now() };
        let mut room = Self {
            world,
            key,
            number,
            sensor: StandIn::new(pace, openings, takings),
            is_full: Arc::default(),
            window: Arc::new(Mutex::new(window)),
            log: Arc::default(),
            runs: None,
            series: vec![],
            extras: false,
        };
        room.switch_on();
        room
    }

    /// All takes as these say, and then well.
    async fn with(takings: &[Taking]) -> Self {
        let mut takings = Vec::from(takings).into_iter();
        Self::new(|| Opening::Well, move || takings.next().unwrap_or(Taking::Well)).await
    }

    fn folder(&self) -> PathBuf {
        self.world.dir.join("store")
    }

    fn switch_on(&mut self) {
        let times = pipe::Times {
            hello: MS * 800,
            sources: MS * 800,
            opened: MS * 800,
            ready: MS * 800,
            data: MS * 600,
            ended: MS * 800,
            end: MS * 800,
            stored: MS * 800,
            beat: MS * 600,
            unanswered: MS * 600,
        };
        let setup = Setup {
            server: self.world.server.clone(),
            signer: self.key.clone(),
            helper: Some(self.number),
            program: "0.1.0".into(),
            computer: "ROOM-3".into(),
            limits: short(SILENT).1,
            times,
            unused: SECOND * 1800,
            pulse: MS * 50,
        };
        let desk = Desk { sensor: self.sensor.clone(), window: Arc::clone(&self.window), log: Arc::clone(&self.log) };
        let disk = Full(Folder::new(self.folder()).expect("a folder"), Arc::clone(&self.is_full));
        let (buttons, inbox) = run::buttons();
        let thread = std::thread::spawn(move || run::run(setup, desk, disk, NoLock, inbox));
        self.runs = Some((buttons, thread));
    }

    fn buttons(&self) -> &Buttons {
        &self.runs.as_ref().expect("it is on").0
    }

    /// The power goes off, or comes to its end in the right order.
    async fn switch_off(&mut self, how: fn(&Buttons)) {
        let (buttons, thread) = self.runs.take().expect("it is on");
        how(&buttons);
        timeout(SECOND * 20, async {
            while !thread.is_finished() {
                sleep(MS * 5).await;
            }
        })
        .await
        .unwrap_or_else(|_| panic!("it doesn't end: {:?}", self.window().is));
        thread.join().expect("no fault in it").expect("the store could be opened");
    }

    fn window(&self) -> Window {
        self.window.lock().expect("whole").clone()
    }

    /// The page begins a mount with so many slots.
    async fn start(&mut self, slots: u16) -> SeriesKey {
        self.start_with(slots, Some(Tested { version: "1.0".into(), version_text: "made up".into(), bits: 8 })).await
    }

    async fn start_with(&mut self, slots: u16, tested: Option<Tested>) -> SeriesKey {
        let settings = pipe::Device {
            source: "Made-up Sensor".into(),
            safe_capability: Some(0x8001),
            again_capability: Some(0x8002),
            background_capability: None,
            display_item: None,
            finishing_codes: vec![],
            own_capability: None,
            own: vec![],
            reports: true,
            byte_order: pipe::ByteOrder::Little,
            window: true,
        };
        let device = Device { device: 4, is_32_bit: false, settings, tested };
        let mount = Mount {
            mount: 55,
            of: slots,
            next: (1..=slots).map(|number| Slot { item: 100 + u64::from(number), number, bits: 8 }).collect(),
            extras: self.extras,
        };
        let shown = Shown { patient: "Anna Sample".into(), ..Shown::default() };
        let wanted = Wanted { user: 3, device, patient: Some(912), mount: Some(mount), bits: 8, provider: None, shown };
        timeout(SECOND * 20, async {
            loop {
                match self.world.meeting.with(|hub, now| hub.start("s", "mark", wanted.clone(), now)) {
                    Ok(series) => break self.series.push(series),
                    Err(NoStart::NotConnected | NoStart::Busy) => sleep(MS * 20).await,
                    Err(why) => panic!("{why:?}"),
                }
            }
        })
        .await
        .expect("it begins");
        self.series[self.series.len() - 1]
    }

    /// The page knows it too. If not, the series may still be on its way to the helper.
    fn is_over(&self) -> bool {
        let told = self.world.made.told.lock().expect("whole");
        let is_end = |what: &ToPage| matches!(what, ToPage::State(_) | ToPage::NotBegun(_) | ToPage::Over);
        let last = |key: &SeriesKey| told.iter().rev().find(|(series, what)| series == key && is_end(what)).map(|(_, what)| what.clone());
        self.series.iter().all(|key| matches!(last(key), Some(ToPage::NotBegun(_) | ToPage::Over)))
    }

    /// Somebody at the window does what it asks for, until the series is over. `random`: they don't always choose what is best.
    async fn attend(&self, random: Option<&Random>, limit: Duration) -> bool {
        let began = Instant::now();
        let mut failures = 0;
        while began.elapsed() < limit {
            sleep(MS * 10).await;
            let Window { is, since, .. } = self.window();
            let person = |which| self.buttons().press(which);
            let chance = random.map_or(0, |random| random.below(10));
            match is {
                Is::Idle if self.is_over() => return true,
                Is::AllTaken => person(Person::End),
                // Nobody exposes: the patient had enough.
                Is::Ready { .. } if since.elapsed() > SECOND * 3 => person(Person::End),
                Is::EndWaits { asked } if !asked || since.elapsed() > MS * 200 => person(Person::End),
                Is::Failed { why, can_ask_again, .. } => {
                    let is_new = why != Failure::Silent || since.elapsed() >= MS * 800;
                    failures += u32::from(is_new);
                    match why {
                        Failure::NotStored if chance == 9 => person(Person::GiveUp),
                        // It may answer after all.
                        _ if !is_new => continue,
                        Failure::Silent if chance < 7 => person(Person::Again(Again::EndPart)),
                        _ if can_ask_again && why != Failure::HandedOver && chance < 5 => person(Person::Again(Again::SameImage)),
                        _ if failures > 30 || chance == 8 => person(Person::End),
                        _ => person(Person::Again(Again::GoOn)),
                    }
                    sleep(MS * 20).await;
                }
                _ => {}
            }
        }
        false
    }

    /// Everything is well again, the series ends, and the helper with it. Then it is asked where every exposure went.
    async fn check(mut self) -> Found {
        self.is_full.store(false, SeqCst);
        self.world.line.send_replace(Line::Whole);
        if self.runs.is_none() {
            self.switch_on();
        }
        assert!(self.attend(None, SECOND * 60).await, "the series never ends: {:?}", self.window().is);
        self.until("connected", |room| room.window().line == Connection::Up).await;
        // What can be filed by itself is filed, and what was noted is in the audit trail.
        self.until("all is given over", |room| {
            let (found, notes) = room.held();
            found.iter().all(|(image, _)| image.is_unassigned || !room.series.contains(&image.series.expect("of a series"))) && notes.is_empty()
        })
        .await;
        self.switch_off(Buttons::end).await;
        let (held, notes) = self.held();
        assert!(notes.is_empty());
        let images = self.world.made.images.lock().expect("whole").clone();
        let filed: Vec<_> = {
            let all = self.world.made.filed.lock().expect("whole");
            let picture = |key| all.iter().find(|(k, ..)| *k == key).map(|(_, files, _)| files[0].1.clone()).expect("its files");
            images.iter().map(|image| (image.clone(), picture(image.image))).collect()
        };
        let noted = self.world.made.notes.lock().expect("whole").clone();
        let exposures = self.sensor.exposures();
        let found = Found { filed, held, notes: noted, exposures, log: self.log.lock().expect("whole").clone() };
        found.check();
        found
    }

    async fn until(&self, what: &str, is: impl Fn(&Self) -> bool) {
        let all = timeout(SECOND * 30, async {
            while !is(self) {
                sleep(MS * 100).await;
            }
        });
        assert!(all.await.is_ok(), "{what}: never; the log: {:#?}", self.log.lock().expect("whole"));
    }

    /// What is in the store. The helper may be writing into it, so what was just moved or deleted isn't there.
    fn held(&self) -> (Vec<(Image, Vec<u8>)>, Vec<Note>) {
        // A copy: opening the store puts it in order.
        let copy = self.world.dir.join("copy");
        let _ = fs::remove_dir_all(&copy);
        fs::create_dir(&copy).expect("a folder");
        for file in fs::read_dir(self.folder()).expect("the store").flatten() {
            let _ = fs::copy(file.path(), copy.join(file.file_name()));
        }
        let (store, found) = Store::open(Folder::new(copy).expect("a folder"), NoLock).expect("opened");
        let images = found.images.iter().filter_map(|i| store.image(i.image).ok()).map(|(image, mut files)| (image, files.swap_remove(0)));
        (images.collect(), found.notes)
    }
}

/// Where everything is at the end.
struct Found {
    filed: Vec<(Image, Vec<u8>)>,
    held: Vec<(Image, Vec<u8>)>,
    notes: Vec<Note>,
    exposures: Vec<Exposure>,
    log: Vec<String>,
}

impl Found {
    fn check(&self) {
        let of = |bytes: &[u8]| u32::from_le_bytes(bytes[..4].try_into().expect("four")) as usize;
        let mut slots = BTreeMap::new();
        for (image, bytes) in &self.filed {
            assert!(!image.is_unassigned, "nobody has looked at it");
            // With rows missing it is filed too, and those that came are the sensor's.
            let Exposure { picture, taking, .. } = &self.exposures[of(bytes)];
            let is_whole = image.samples.missing() == Some(0);
            let row = image.samples.width as usize;
            let is_zero = |y: usize| bytes[y * row..][..row].iter().all(|byte| *byte == 0);
            // One whose bytes were changed on the way counts as incomplete as well: nobody knows which are wrong.
            let is_missing = |y: usize| !is_whole && (is_zero(y) || *taking == Taking::Damaged);
            assert!(if is_whole { bytes.len() == picture.len() } else { bytes.len() <= picture.len() });
            let differs = (0..bytes.len() / row).find(|y| !is_missing(*y) && bytes[y * row..][..row] != picture[y * row..][..row]);
            assert_eq!(differs, None, "point by point what the sensor gave");
            // An extra has none, and each is its own.
            let other = image.slot.and_then(|slot| slots.insert((image.series, slot.number), image.image));
            assert_eq!(other, None, "one image for a slot: {:#?}", self.filed.iter().map(|(i, b)| (i, of(b))).collect::<Vec<_>>());
            assert_eq!((image.patient, image.mount), (Some(912), Some(55)));
        }
        let here: BTreeSet<usize> = self.filed.iter().chain(&self.held).map(|(_, bytes)| of(bytes)).collect();
        let mut lost = BTreeSet::new();
        let mut which = vec![];
        for (number, exposure) in self.exposures.iter().enumerate().filter(|(number, _)| !here.contains(number)) {
            assert!(!exposure.is_got, "the source was told that exposure {number} is safe, and it is nowhere");
            lost.insert(exposure.take);
            which.push((number, exposure.take, exposure.taking, exposure.is_given_up));
        }
        // A note speaks of one time that the sensor was made ready, whatever came of it.
        let noted: BTreeSet<_> = self.notes.iter().map(|n| (n.series, n.take)).collect();
        let trail: Vec<_> = self.notes.iter().map(|n| (n.take, n.what)).collect();
        assert!(
            noted.len() >= lost.len(),
            "these exposures are nowhere: {which:?}, and the audit trail knows only {trail:?}; the log: {:#?}",
            self.log
        );
        assert!(!self.log.iter().any(|line| line.contains("Anna") || line.contains("912")), "{:#?}", self.log);
    }

    /// The slots that were filled.
    fn slots(&self) -> Vec<u16> {
        let mut slots: Vec<u16> = self.filed.iter().filter_map(|(image, _)| image.slot).map(|slot| slot.number).collect();
        slots.sort_unstable();
        slots
    }

    fn noted(&self) -> Vec<What> {
        self.notes.iter().map(|n| n.what).collect()
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn three_slots_and_nothing_goes_wrong() {
    let mut room = Room::with(&[]).await;
    room.start(3).await;
    assert!(room.attend(None, SECOND * 20).await);
    let found = room.check().await;
    assert_eq!((found.slots(), found.held.len(), found.noted(), found.exposures.len()), (vec![1, 2, 3], 0, vec![], 3));
    assert!(found.exposures.iter().all(|e| e.is_got));
    assert_eq!(found.log, Vec::<String>::new());
    // The first says nothing for display, the second does; both have their description.
    let roles = |n: usize| found.filed[n].0.files.iter().map(|f| f.role).collect::<Vec<_>>();
    assert_eq!((roles(0), roles(1)), (vec![Role::Picture, Role::Description], vec![Role::Picture, Role::Display, Role::Description]));
}

#[tokio::test(flavor = "multi_thread")]
async fn after_the_last_slot_every_exposure_is_an_extra_until_the_end() {
    let mut room = Room::with(&[Taking::Well, Taking::Well, Taking::Well, Taking::Short, Taking::Late]).await;
    room.extras = true;
    room.start(2).await;
    assert!(room.attend(None, SECOND * 30).await);
    let found = room.check().await;
    let extras: Vec<_> = found.filed.iter().filter(|(image, _)| image.slot.is_none()).map(|(image, _)| image.samples.missing() == Some(0)).collect();
    assert_eq!((found.slots(), extras, found.exposures.len()), (vec![1, 2], vec![true, false], 5));
    // The one after End waits for a person.
    assert_eq!(found.held.iter().map(|(image, _)| image.is_unassigned).collect::<Vec<_>>(), [true]);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_sensor_without_a_test_image_takes_them_with_8_bits() {
    let mut room = Room::with(&[]).await;
    room.start_with(2, None).await;
    assert!(room.attend(None, SECOND * 20).await);
    let found = room.check().await;
    assert_eq!((found.slots(), found.held.len(), found.noted()), (vec![1, 2], 0, vec![]));
    assert_eq!(found.log, Vec::<String>::new());
}

/// Each mood of the sensor in the first take; then it behaves. So each slot has its image in the end, and only what has to be looked at is left.
#[tokio::test(flavor = "multi_thread")]
async fn each_way_in_which_a_take_can_go_wrong() {
    let one = |taking: Taking| async move {
        let mut room = Room::with(&[taking]).await;
        room.start(2).await;
        let is_over = room.attend(None, SECOND * 40).await;
        assert!(is_over, "{taking:?}: {:?}; the log: {:#?}", room.window().is, room.log.lock().expect("whole"));
        (taking, room.check().await)
    };
    for (taking, found) in futures_util::future::join_all(Taking::ALL.map(one)).await {
        let (slots, held, noted) = (found.slots(), found.held.len(), found.noted());
        // With "the last images again" first, as the window proposes it.
        let expected = match taking {
            Taking::Well | Taking::Stalls | Taking::Away => (vec![1, 2], 0, vec![]),
            // It was safe already, and then it was given once more. Nobody can know that there wasn't a second.
            Taking::DiesAnswered | Taking::DiesUnanswered => (vec![1, 2], 1, vec![What::PartEnded]),
            // The first was safe; then the piece of the second, and both once more.
            Taking::DiesInExtra => (vec![1, 2], 3, vec![What::PartEnded]),
            Taking::Nothing(WhyEnded::ClosedWithReason) | Taking::DiesReady => (vec![1, 2], 0, noted.clone()),
            Taking::Nothing(_) => (vec![1, 2], 0, vec![]),
            // It goes into its slot as it came, and the next one into the next.
            Taking::Short | Taking::Gap => (vec![1, 2], 0, vec![]),
            // The same. The source may hold the whole one, which comes once more, and a person has to look at that.
            Taking::Damaged | Taking::DiesInImage => (vec![1, 2], 1, vec![What::PartEnded]),
            Taking::Lost(_) | Taking::DiesExposed | Taking::Raves | Taking::Hangs | Taking::DriverHangs => (vec![1, 2], 1, noted.clone()),
            Taking::Extra | Taking::WhileStored => (vec![1, 2], 1, vec![]),
            // The one that is here may be either of the two, so both are asked for once more, and the note stays.
            Taking::OneOfTwo => (vec![1, 2], 2, noted.clone()),
            Taking::Late | Taking::Finishing => (vec![], 1, noted.clone()),
            Taking::NeverStops => (vec![], 0, noted.clone()),
        };
        assert_eq!((slots, held, noted), expected, "{taking:?}; the log: {:#?}", found.log);
    }
}

/// A part that can't be used costs no exposure, and "Try again" is enough.
#[tokio::test(flavor = "multi_thread")]
async fn each_way_in_which_the_sensor_can_not_be_opened() {
    let one = |opening: Opening| async move {
        let mut openings = Some(opening).into_iter();
        let mut room = Room::new(move || openings.next().unwrap_or(Opening::Well), || Taking::Well).await;
        room.start(1).await;
        let is_over = room.attend(None, SECOND * 40).await;
        assert!(is_over, "{opening:?}: {:?}; the log: {:#?}", room.window().is, room.log.lock().expect("whole"));
        (opening, room.check().await)
    };
    for (opening, found) in futures_util::future::join_all(Opening::ALL.map(one)).await {
        assert_eq!((found.slots(), found.held.len(), found.noted(), found.exposures.len()), (vec![1], 0, vec![], 1), "{opening:?}");
    }
}

/// The program ends in the middle of everything, and begins anew. What was on the disk is given over, and of the rest there is a note.
#[tokio::test(flavor = "multi_thread")]
async fn the_power_goes_off_and_on_again() {
    let mut room = Room::with(&[]).await;
    room.start(3).await;
    room.until("the first exposure", |room| !room.sensor.exposures().is_empty()).await;
    room.switch_off(Buttons::cut).await;
    room.switch_on();
    let found = room.check().await;
    let here = found.filed.len() + found.held.len();
    assert!(here + found.noted().len() >= found.exposures.len(), "{:?}", found.noted());
}

/// The disk is full, the image is given up, and then the power goes off: the record of the take is still there.
#[tokio::test(flavor = "multi_thread")]
async fn an_image_that_was_given_up_on_a_full_disk_is_known_after_a_power_cut() {
    for with_power in [true, false] {
        // The image stands still in the middle, which leaves time to fill the disk: the record is on it, the image isn't.
        let mut room = Room::with(&[Taking::Stalls]).await;
        room.start(1).await;
        room.until("an image on its way", |room| !room.sensor.exposures().is_empty()).await;
        room.is_full.store(true, SeqCst);
        // Or it would be given over from memory, and nothing were to be given up.
        room.world.line.send_replace(Line::Cut);
        room.until("not stored", |room| matches!(room.window().is, Is::Failed { why: Failure::NotStored, .. })).await;
        room.buttons().press(Person::GiveUp);
        room.until("given up", |room| room.sensor.exposures()[0].is_given_up).await;
        if !with_power {
            room.switch_off(Buttons::cut).await;
        }
        let noted = room.check().await.noted();
        assert_eq!(noted, [if with_power { What::GivenUp } else { What::HelperEnded }]);
    }
}

/// Everything at once, in any order.
#[tokio::test(flavor = "multi_thread")]
async fn whatever_happens_somebody_knows_of_every_exposure() {
    let seeds = std::env::var("HELPER_SEEDS").ok().and_then(|n| n.parse().ok()).unwrap_or(12);
    let first = std::env::var("HELPER_SEED").ok().and_then(|n| n.parse().ok()).unwrap_or(0);
    let all = futures_util::future::join_all((first..first + seeds).map(|seed| tokio::spawn(in_any_order(seed)))).await;
    let mut seen = [0; 3];
    for (seed, found) in (first..).zip(all) {
        let found = found.unwrap_or_else(|_| panic!("seed {seed}"));
        let counts = [found.filed.len(), found.held.len(), found.notes.len()];
        seen.iter_mut().zip(counts).for_each(|(all, one)| *all += one);
    }
    println!("filed, held for a person, noted: {seen:?}");
    assert!(first > 0 || seen.iter().all(|n| *n > 0), "something never happened: {seen:?}");
}

async fn in_any_order(seed: u64) -> Found {
    let random = Random::new(seed);
    let is_kind = Arc::new(AtomicBool::new(false));
    let (kind, other, draws, more) = (Arc::clone(&is_kind), Arc::clone(&is_kind), random.clone(), random.clone());
    let openings = move || if kind.load(SeqCst) || draws.below(4) > 0 { Opening::Well } else { draws.one_of(&Opening::ALL) };
    let takings = move || if other.load(SeqCst) || more.below(3) == 0 { Taking::Well } else { more.one_of(&Taking::ALL) };
    let mut room = Room::new(openings, takings).await;
    for _ in 0..3 {
        // The page may begin one while another computer's trouble goes on.
        room.start(1 + random.below(4) as u16).await;
        for _ in 0..12 {
            if room.attend(Some(&random), MS * 50 * random.below(12) as u32).await {
                break;
            }
            match random.below(12) {
                0 | 1 => {
                    room.switch_off(Buttons::cut).await;
                    sleep(MS * 10 * random.below(20) as u32).await;
                    room.switch_on();
                }
                2 => drop(room.world.line.send_replace(Line::Cut)),
                3 => drop(room.world.line.send_replace(Line::Frozen)),
                4..7 => drop(room.world.line.send_replace(Line::Whole)),
                7 => room.is_full.store(true, SeqCst),
                8 | 9 => room.is_full.store(false, SeqCst),
                10 => room.world.made.away.store(2, SeqCst),
                _ => room.buttons().windows_ends(),
            }
        }
        // Well again, so that the next one can begin.
        room.is_full.store(false, SeqCst);
        room.world.line.send_replace(Line::Whole);
        let is_over = room.attend(Some(&random), SECOND * 60).await;
        assert!(is_over, "seed {seed}: {:?}; the log: {:#?}", room.window().is, room.log.lock().expect("whole"));
    }
    is_kind.store(true, SeqCst);
    room.check().await
}
