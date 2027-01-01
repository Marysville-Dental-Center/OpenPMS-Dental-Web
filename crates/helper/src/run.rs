// SPDX-License-Identifier: AGPL-3.0-or-later
//! The running helper: the states ([`Machine`]), the store, the connection and the sensor part, each told what the others did. It decides nothing.
//!
//! One thread owns the states and does everything in the order in which it was heard. What can take long has a thread of its own and answers with a
//! message: the disk, the network, and each pipe's two directions. So nothing waits for a full disk, a silent server or a driver that hangs.

use crate::{
    link::{self, Link, Signer},
    net::{self, Command, Server},
    part::{Do, Part, Wish},
    series::{Action, Event, Machine, Now, Person, Sensor, Store as Says},
    store::{Disk, Fault, Keeper, Store},
};
use helper_protocol::{
    Device, Failure, FromServer, ImageKey, Key, Note, NoteKey, Role, Shown, State,
    pipe::{self, FromPart, Times, ToPart, WhyNotStored},
};
use std::{
    collections::{HashMap, VecDeque},
    io::{self, BufReader, Read, Write},
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicUsize, Ordering::SeqCst},
        mpsc::{self, Receiver, RecvTimeoutError, Sender, SyncSender},
    },
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

/// So many messages of a sensor part may wait to be looked at. More stay in its pipe.
const UNREAD: usize = 16;
/// So many messages to the web server may wait.
const UNSENT: usize = 256;
/// After a program has ended, its pipe is read to the end. If nothing comes for so long and no end either, somebody else holds the pipe.
const LAST_WORDS: Duration = Duration::from_secs(5);

/// What the helper needs of the computer it runs on.
pub trait Computer {
    /// Starts a sensor part, and gives both ends of the pipe to it.
    fn start(&mut self, device: &Device) -> io::Result<Started>;
    /// The free room on the disk of the store, in bytes.
    fn free(&self) -> u64;
    /// Shows this in the helper's window. Called after each change.
    fn show(&mut self, view: &View<'_>);
    /// Keeps the helper's number over a restart, or that it has none any more.
    fn keep(&mut self, helper: Option<u64>);
    /// Writes a line into the log. There is no name, no number of a patient and no image in it.
    fn log(&mut self, line: &str);
}

/// A sensor part that was started.
pub struct Started {
    /// Its process. What it says of itself is compared with that.
    pub process: Option<u32>,
    /// What it says.
    pub from: Box<dyn Read + Send>,
    /// What is said to it.
    pub to: Box<dyn Write + Send>,
    /// The program itself.
    pub program: Arc<dyn Program>,
}

/// A program that runs.
pub trait Program: Send + Sync {
    /// Comes back when it has ended, for whatever reason.
    fn wait(&self);
    /// Ends it at once. No harm if it has ended already.
    fn kill(&self);
}

/// What the helper's window shows.
#[derive(Debug, Clone, Copy)]
pub struct View<'a> {
    /// Where the series is.
    pub state: &'a State,
    /// For whom, while one runs. Never to be written into a log or a file.
    pub shown: Option<&'a Shown>,
    /// How many images are here that aren't filed yet.
    pub waiting: usize,
    /// The connection.
    pub line: Line,
    /// The code for pairing.
    pub code: Option<&'a str>,
}

/// The connection to the web server, as a person wants to know it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Line {
    /// Somebody has to pair this helper.
    NotPaired,
    /// No connection.
    Away,
    /// All is well.
    Up,
    /// Images are given over, but no series begins before the helper is updated.
    MustUpdate,
}

/// What a helper is made of.
pub struct Setup<S> {
    /// The one web server.
    pub server: Server,
    /// The key of this helper.
    pub signer: S,
    /// Its number, if it is paired.
    pub helper: Option<u64>,
    /// This program's version, and the computer's name.
    pub program: String,
    /// The computer's name.
    pub computer: String,
    /// The limits of the connection.
    pub limits: link::Limits,
    /// The limits of a sensor part.
    pub times: Times,
    /// A series without an image ends after this.
    pub unused: Duration,
    /// How often it is looked whether one of these limits is over: every second.
    pub pulse: Duration,
}

/// What came in.
enum Heard {
    Link(link::Action),
    Part(u64, u32, FromPart),
    /// The pipe's end, and why if it wasn't a simple one.
    Broken(u64, Option<String>),
    Ended(u64),
    Store(Says),
    NotStored(ImageKey, WhyNotStored),
    Read(ImageKey, [u8; 32], Vec<(Role, Vec<u8>)>),
    Log(String),
    Person(Person),
    Pair(bool),
    WindowsEnds,
    End,
    #[cfg(any(test, feature = "stand-in"))]
    Cut,
}

/// The buttons of the helper's window, and what Windows says. It can be given to any thread.
#[derive(Clone)]
pub struct Buttons(Sender<Heard>);

/// The other end of [`Buttons`].
pub struct Inbox(Sender<Heard>, Receiver<Heard>);

/// Made before the helper runs, as the window is there first.
pub fn buttons() -> (Buttons, Inbox) {
    let (post, inbox) = mpsc::channel();
    (Buttons(post.clone()), Inbox(post, inbox))
}

impl Buttons {
    // Nobody hears it any more if the helper has ended.
    fn say(&self, what: Heard) {
        let _ = self.0.send(what);
    }

    /// A button for the series.
    pub fn press(&self, which: Person) {
        self.say(Heard::Person(which));
    }

    /// The window for pairing was opened or closed.
    pub fn pair(&self, wants: bool) {
        self.say(Heard::Pair(wants));
    }

    /// Windows signs out or shuts down.
    pub fn windows_ends(&self) {
        self.say(Heard::WindowsEnds);
    }

    /// The program is to end, for an update: as soon as no series runs and nothing is only in memory.
    pub fn end(&self) {
        self.say(Heard::End);
    }

    /// As if the power went off: nothing more is written, and nobody is told.
    #[cfg(any(test, feature = "stand-in"))]
    pub fn cut(&self) {
        self.say(Heard::Cut);
    }
}

type Files = Arc<Vec<Vec<u8>>>;

/// What the disk is to do.
enum Job {
    Image(Box<helper_protocol::Image>, Files),
    Note(Note),
    DeleteImage(ImageKey),
    DeleteNote(NoteKey),
    Read(ImageKey, [u8; 32]),
}

/// A sensor part, its program and the way to it.
struct Runs {
    part: Part,
    program: Arc<dyn Program>,
    /// Its writer. None: the pipe was given up.
    to: Option<Sender<(u32, ToPart)>>,
    /// Each message that was looked at makes room for another.
    room: Option<Receiver<()>>,
}

struct Helper<C> {
    computer: C,
    machine: Machine,
    parts: HashMap<u64, Runs>,
    times: Times,
    /// The files of images that aren't safe yet.
    files: HashMap<ImageKey, (Vec<Role>, Files)>,
    /// Why one couldn't be written.
    whys: HashMap<ImageKey, WhyNotStored>,
    net: tokio::sync::mpsc::Sender<Command>,
    store: Sender<Job>,
    post: Sender<Heard>,
    began: Instant,
    /// The server's time in milliseconds since 1970, and when it was heard.
    clock: Option<(Instant, i64)>,
    unused: Duration,
    pulse: Duration,
    unused_at: Option<Instant>,
    line: Line,
    code: Option<String>,
    /// What the window shows.
    showed: Option<(State, usize, Line, Option<String>)>,
    wants_end: bool,
}

/// Runs the helper until it is told to end. The store is opened first: if that fails, no image may be taken.
pub fn run<S, C, D, K>(setup: Setup<S>, mut computer: C, disk: D, keeper: K, inbox: Inbox) -> io::Result<()>
where
    S: Signer + Send + 'static,
    C: Computer,
    D: Disk + Send + 'static,
    K: Keeper + Send + 'static,
{
    let Inbox(post, inbox) = inbox;
    let (store, found) = Store::open(disk, keeper)?;
    for name in &found.set_aside {
        computer.log(&format!("{name} was cut off while it was written, and is kept under this name"));
    }
    for (name, why) in &found.unreadable {
        computer.log(&format!("{name} can't be read and stays as it is: {}", kind(why)));
    }
    let Setup { server, signer, helper, program, computer: name, limits, times, unused, pulse } = setup;
    let link = Link::new(signer, helper, program, name, limits);
    let (net, commands) = tokio::sync::mpsc::channel(UNSENT);
    let runtime = tokio::runtime::Builder::new_current_thread().enable_io().enable_time().build()?;
    let tell = post.clone();
    thread::Builder::new().name("net".into()).spawn(move || {
        runtime.block_on(net::run(server, link, commands, |action| {
            let _ = tell.send(Heard::Link(action));
        }));
    })?;
    let (jobs, is_cut) = (mpsc::channel(), Arc::new(AtomicBool::new(false)));
    let (answers, stops) = (post.clone(), Arc::clone(&is_cut));
    let disk = thread::Builder::new().name("store".into()).spawn(move || keep(store, &jobs.1, &answers, &stops))?;

    let machine = Machine::new(found.images, found.notes);
    let line = if helper.is_some() { Line::Away } else { Line::NotPaired };
    let mut helper = Helper {
        computer,
        machine,
        parts: HashMap::new(),
        times,
        files: HashMap::new(),
        whys: HashMap::new(),
        net,
        store: jobs.0,
        post,
        began: Instant::now(),
        clock: None,
        unused,
        pulse,
        unused_at: None,
        line,
        code: None,
        showed: None,
        wants_end: false,
    };
    is_cut.store(!helper.listen(&inbox), SeqCst);
    // What was given to the disk is finished.
    drop(helper);
    disk.join().map_err(|_| io::Error::other("the store's thread has failed"))
}

/// What kind of fault it is, without anything from the file.
fn kind(fault: &Fault) -> String {
    match fault {
        Fault::Disk(error) => format!("the disk: {}", error.kind()),
        Fault::Locked(error) => format!("the computer's key: {}", error.kind()),
        Fault::Damaged => "it is damaged".into(),
        Fault::Misfit => "it isn't what its name says".into(),
    }
}

/// The disk's own thread.
fn keep<D: Disk, K: Keeper>(mut store: Store<D, K>, jobs: &Receiver<Job>, post: &Sender<Heard>, is_cut: &AtomicBool) {
    while let Ok(job) = jobs.recv() {
        if is_cut.load(SeqCst) {
            return;
        }
        let log = |what: &str, why: &str| Heard::Log(format!("{what}: {why}"));
        let answer = match job {
            Job::Image(image, files) => {
                let files: Vec<&[u8]> = files.iter().map(Vec::as_slice).collect();
                match store.put_image(&image, &files) {
                    Ok(()) => Heard::Store(Says::Stored(image.image)),
                    Err(fault) => {
                        let _ = post.send(log("an image couldn't be written", &kind(&fault)));
                        let is_full = matches!(&fault, Fault::Disk(error) if error.kind() == io::ErrorKind::StorageFull);
                        Heard::NotStored(image.image, if is_full { WhyNotStored::Full } else { WhyNotStored::Failed })
                    }
                }
            }
            Job::Note(note) => match store.put_note(&note) {
                Ok(()) => Heard::Store(Says::NoteStored(note.note)),
                Err(fault) => {
                    let _ = post.send(log("a note couldn't be written", &kind(&fault)));
                    Heard::Store(Says::NoteNotStored(note.note))
                }
            },
            // If it fails it is tried again at the next connection. Until then a filed image is offered to nobody.
            Job::DeleteImage(key) => match store.delete_image(key) {
                Ok(()) => Heard::Store(Says::Deleted(key)),
                Err(error) => log("an image that is filed couldn't be deleted", &error.kind().to_string()),
            },
            Job::DeleteNote(key) => match store.delete_note(key) {
                Ok(()) => Heard::Store(Says::NoteDeleted(key)),
                Err(error) => log("a note couldn't be deleted", &error.kind().to_string()),
            },
            Job::Read(key, ticket) => match store.image(key) {
                Ok((image, files)) => Heard::Read(key, ticket, image.files.iter().map(|f| f.role).zip(files).collect()),
                // The server asks again later. The image stays.
                Err(fault) => log("an image that waits can't be read", &kind(&fault)),
            },
        };
        if post.send(answer).is_err() {
            return;
        }
    }
}

fn random<T>() -> Key<T> {
    let mut bytes = [0; 16];
    getrandom::fill(&mut bytes).expect("the system gives random numbers");
    Key::from_random(bytes)
}

impl<C: Computer> Helper<C> {
    /// `false`: cut off.
    fn listen(&mut self, inbox: &Receiver<Heard>) -> bool {
        let mut next = Instant::now() + self.pulse;
        self.show();
        loop {
            match inbox.recv_timeout(next.saturating_duration_since(Instant::now())) {
                #[cfg(any(test, feature = "stand-in"))]
                Ok(Heard::Cut) => return false,
                Ok(heard) => self.heard(heard),
                Err(RecvTimeoutError::Timeout) => {}
                // Not while this has a sender itself.
                Err(RecvTimeoutError::Disconnected) => return true,
            }
            // Also while messages come without a pause.
            if Instant::now() >= next {
                next = Instant::now() + self.pulse;
                self.tick();
            }
            if self.wants_end && self.machine.may_end() {
                return true;
            }
        }
    }

    fn at(&self) -> Duration {
        self.began.elapsed()
    }

    /// The server's time if it was heard since this program began. It goes on by itself, so a change of the computer's clock has no effect.
    fn now(&self) -> Now {
        let notes = [random(), random()];
        let whole = |time: Duration| i64::try_from(time.as_millis()).unwrap_or(i64::MAX);
        match self.clock {
            Some((heard, ms)) => Now { at: ms.saturating_add(whole(heard.elapsed())), is_sure: true, notes },
            None => Now { at: whole(SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default()), is_sure: false, notes },
        }
    }

    fn tick(&mut self) {
        let at = self.at();
        let numbers: Vec<u64> = self.parts.keys().copied().collect();
        for number in numbers {
            self.with(number, |part| part.tick(at));
        }
        if self.unused_at.is_some_and(|until| Instant::now() >= until) {
            self.unused_at = None;
            self.happen(Event::Unused);
        }
    }

    fn heard(&mut self, heard: Heard) {
        let at = self.at();
        match heard {
            Heard::Link(action) => self.link(action),
            Heard::Part(number, take, said) => {
                // As many as were taken out may come in.
                let _ = self.parts.get(&number).and_then(|runs| runs.room.as_ref()).map(Receiver::try_recv);
                self.with(number, |part| part.heard(take, said, random(), at));
            }
            Heard::Broken(number, why) => {
                if let Some(why) = why {
                    self.computer.log(&why);
                }
                self.with(number, |part| part.broken(random(), at));
            }
            Heard::Ended(number) => {
                self.with(number, |part| part.ended(random(), at));
                self.parts.remove(&number);
            }
            Heard::Store(says) => self.happen(Event::Store(says)),
            Heard::NotStored(image, why) => {
                self.whys.insert(image, why);
                self.happen(Event::Store(Says::NotStored(image)));
            }
            Heard::Read(image, ticket, files) => self.send(Command::Upload { image, files, ticket }),
            Heard::Log(line) => self.computer.log(&line),
            Heard::Person(person) => self.happen(Event::Person(person)),
            Heard::Pair(wants) => {
                if !wants {
                    self.code = None;
                }
                self.send(Command::Pair(wants));
                self.show();
            }
            Heard::WindowsEnds => self.happen(Event::WindowsEnds),
            Heard::End => self.wants_end = true,
            #[cfg(any(test, feature = "stand-in"))]
            Heard::Cut => {}
        }
    }

    fn link(&mut self, action: link::Action) {
        match action {
            link::Action::Up(version, ms) => {
                self.clock = Some((Instant::now(), ms));
                self.line = if version.is_some() { Line::Up } else { Line::MustUpdate };
                self.happen(Event::Connected);
            }
            link::Action::Down => {
                self.line = Line::Away;
                self.happen(Event::Disconnected);
            }
            link::Action::Heard(FromServer::Start(start)) => {
                let free = self.computer.free();
                self.happen(Event::Start(start, free));
            }
            link::Action::Heard(message) => self.happen(Event::Heard(message)),
            link::Action::Show(code, _) => {
                self.code = Some(code);
                self.show();
            }
            link::Action::Paired(number) => {
                (self.code, self.line) = (None, Line::Away);
                self.computer.keep(Some(number));
                self.show();
            }
            link::Action::NotKnown => {
                self.line = Line::NotPaired;
                self.computer.keep(None);
                self.show();
            }
            link::Action::Log(line) => self.computer.log(line),
            // Done by the network itself.
            link::Action::Connect | link::Action::Drop | link::Action::Send(_) => {}
        }
    }

    /// If the network takes nothing, this waits, at most until it has given the connection up. Nothing is left out.
    fn send(&mut self, command: Command) {
        let _ = self.net.blocking_send(command);
    }

    /// Lets one sensor part hear or do something, if it is still there.
    fn with(&mut self, number: u64, what: impl FnOnce(&mut Part) -> Vec<Do>) {
        let Some(runs) = self.parts.get_mut(&number) else { return };
        let todo = what(&mut runs.part);
        let mut events = VecDeque::new();
        self.part_does(number, todo, &mut events);
        self.all(events);
    }

    fn happen(&mut self, event: Event) {
        self.all(VecDeque::from([event]));
    }

    fn all(&mut self, mut events: VecDeque<Event>) {
        while let Some(event) = events.pop_front() {
            let now = self.now();
            for action in self.machine.on(event, &now) {
                self.act(action, &mut events);
            }
        }
        self.show();
    }

    fn part_does(&mut self, number: u64, todo: Vec<Do>, events: &mut VecDeque<Event>) {
        for one in todo {
            let Some(runs) = self.parts.get_mut(&number) else { return };
            match one {
                Do::Write(take, said) => {
                    // If the writer has failed, the reader knows it too.
                    let _ = runs.to.as_ref().map(|to| to.send((take, said)));
                }
                Do::Tell(says) => events.push_back(Event::Sensor(number, says)),
                Do::Image(take, arrived, files) => {
                    self.files.insert(arrived.image, (arrived.files.iter().map(|f| f.role).collect(), Arc::new(files)));
                    events.push_back(Event::Sensor(number, Sensor::Image(take, arrived)));
                }
                Do::HangUp => (runs.to, runs.room) = (None, None),
                Do::Kill => runs.program.kill(),
                Do::Log(line) => self.computer.log(line),
                Do::Said(line) => self.computer.log(&format!("sensor part: {line}")),
            }
        }
    }

    fn act(&mut self, action: Action, events: &mut VecDeque<Event>) {
        match action {
            Action::Open(number, device) => self.open(number, &device, events),
            Action::Take(number, take, how) => self.wish(number, Wish::Take(take, how), events),
            Action::Stop(number, take, why) => self.wish(number, Wish::Stop(take, why), events),
            Action::Close(number) => self.wish(number, Wish::Close, events),
            Action::Kill(number) => self.wish(number, Wish::Kill, events),
            Action::GotIt(image) => {
                self.files.remove(&image);
                self.whys.remove(&image);
                self.wish_all(Wish::GotIt(image), events);
            }
            Action::NotYet(image) => {
                let why = self.whys.remove(&image).unwrap_or(WhyNotStored::Failed);
                self.wish_all(Wish::NotYet(image, why), events);
            }
            Action::LetGo(image) => {
                self.files.remove(&image);
                self.wish_all(Wish::LetGo(image), events);
            }
            Action::Store(image) => {
                let files = self.files.get(&image.image).map(|(_, files)| Arc::clone(files)).unwrap_or_default();
                self.job(Job::Image(image, files));
            }
            Action::Delete(image) => self.job(Job::DeleteImage(image)),
            Action::StoreNote(note) => self.job(Job::Note(note)),
            Action::DeleteNote(note) => self.job(Job::DeleteNote(note)),
            Action::Upload(image, ticket) => match self.files.get(&image) {
                // It isn't on the disk, or not yet.
                Some((roles, files)) => {
                    let files = roles.iter().copied().zip(files.iter().cloned()).collect();
                    self.send(Command::Upload { image, files, ticket });
                }
                None => self.job(Job::Read(image, ticket)),
            },
            Action::Say(message) => self.send(Command::Say(message)),
            Action::RestartClock => self.unused_at = Some(Instant::now() + self.unused),
        }
    }

    fn job(&mut self, job: Job) {
        // The thread ends only with this one.
        let _ = self.store.send(job);
    }

    fn wish(&mut self, number: u64, wish: Wish, events: &mut VecDeque<Event>) {
        let at = self.at();
        let Some(runs) = self.parts.get_mut(&number) else { return };
        let todo = runs.part.wish(wish, at);
        self.part_does(number, todo, events);
    }

    /// For the part that has this image, if it is still there.
    fn wish_all(&mut self, wish: Wish, events: &mut VecDeque<Event>) {
        let numbers: Vec<u64> = self.parts.keys().copied().collect();
        numbers.into_iter().for_each(|number| self.wish(number, wish, events));
    }

    fn open(&mut self, number: u64, device: &Device, events: &mut VecDeque<Event>) {
        let started = self.computer.start(device).and_then(|started| {
            let part = Part::new(device.settings.clone(), device.is_32_bit, started.process, self.times, self.at());
            let program = Arc::clone(&started.program);
            threads(number, started, &self.post).map(|(to, room)| Runs { part, program, to: Some(to), room: Some(room) })
        });
        match started {
            Ok(runs) => {
                self.parts.insert(number, runs);
            }
            Err(error) => {
                self.computer.log(&format!("the sensor part can't be started: {}", error.kind()));
                let not_opened = Sensor::NotOpened(Failure::NotOpened, error.raw_os_error());
                events.extend([Event::Sensor(number, not_opened), Event::Sensor(number, Sensor::Gone)]);
            }
        }
    }

    fn show(&mut self) {
        let (state, waiting, code) = (self.machine.state(), self.machine.waiting(), self.code.as_deref());
        if !self.showed.as_ref().is_some_and(|(s, w, l, c)| (s, *w, *l, c.as_deref()) == (&state, waiting, self.line, code)) {
            self.computer.show(&View { state: &state, shown: self.machine.shown(), waiting, line: self.line, code });
            self.showed = Some((state, waiting, self.line, self.code.clone()));
        }
    }
}

/// To its writer, and the room that is made for its reader.
type Ways = (Sender<(u32, ToPart)>, Receiver<()>);

/// The threads of a pipe: one reads, one writes, and one waits for the program's end and says it after everything that was read.
fn threads(number: u64, started: Started, post: &Sender<Heard>) -> io::Result<Ways> {
    let Started { from, to, program, .. } = started;
    let name = |what: &str| thread::Builder::new().name(format!("part {number}: {what}"));
    let (says, words) = mpsc::channel::<(u32, ToPart)>();
    let begin = || -> io::Result<Receiver<()>> {
        name("writes").spawn(move || {
            let mut to = to;
            while let Ok((take, said)) = words.recv() {
                if said.write(take, &mut to).is_err() {
                    return;
                }
            }
        })?;
        let (takes, room) = mpsc::sync_channel(UNREAD);
        let (reads, is_read) = (Arc::new(AtomicUsize::new(0)), mpsc::channel::<()>());
        let (hears, count) = (post.clone(), Arc::clone(&reads));
        name("reads").spawn(move || {
            // Its end tells the third thread.
            let _ends = is_read.0;
            read(number, BufReader::new(from), &takes, &hears, &count);
        })?;
        let (hears, program) = (post.clone(), Arc::clone(&program));
        name("waits").spawn(move || {
            program.wait();
            loop {
                let before = reads.load(SeqCst);
                let is_reading = before % 2 == 1;
                match is_read.1.recv_timeout(LAST_WORDS) {
                    Err(RecvTimeoutError::Timeout) if !is_reading || reads.load(SeqCst) != before => {}
                    _ => break,
                }
            }
            let _ = hears.send(Heard::Ended(number));
        })?;
        Ok(room)
    };
    let room = begin();
    if room.is_err() {
        // Without its threads it can't be heard. It has been told nothing yet.
        program.kill();
    }
    Ok((says, room?))
}

/// `count` is odd while the pipe is read, and even while what was read waits to be looked at.
fn read(number: u64, mut from: impl Read, takes: &SyncSender<()>, post: &Sender<Heard>, count: &AtomicUsize) {
    loop {
        count.fetch_add(1, SeqCst);
        let next = FromPart::read(&mut from);
        count.fetch_add(1, SeqCst);
        let heard = match next {
            Ok((take, said)) => {
                // Nobody looks any more: the pipe was given up.
                if takes.send(()).is_err() {
                    return;
                }
                Heard::Part(number, take, said)
            }
            Err(why) => {
                let why = if matches!(why, pipe::Error::Ended) { None } else { Some(why.to_string()) };
                let _ = post.send(Heard::Broken(number, why));
                return;
            }
        };
        if post.send(heard).is_err() {
            return;
        }
    }
}
