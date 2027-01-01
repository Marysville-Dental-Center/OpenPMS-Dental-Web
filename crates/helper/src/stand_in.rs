// SPDX-License-Identifier: AGPL-3.0-or-later
//! A sensor part that is none: it speaks the pipe and takes made-up X-rays, well-behaved or in every bad way that is known. For tests only.
//!
//! It remembers each exposure and what it was told about it, so that a test can ask at the end where every one of them went.

use crate::{
    run::{Program, Started},
    store::Keeper,
};
use helper_protocol::{
    Device,
    pipe::{
        self, Beat, Black, ByteOrder, CannotOpen, Data, Display, Ended, FromPart, Hello, Image, ImageKind, Manager, NotStored, Opened, Reason, Said,
        Source, State, ToPart, VERSION, WhyEnded,
    },
};
use sha2::{Digest, Sha256};
use std::{
    io::{self, PipeWriter, Write},
    sync::{
        Arc, Condvar, Mutex, MutexGuard, PoisonError,
        atomic::{AtomicU32, Ordering::SeqCst},
        mpsc::{self, Receiver, RecvTimeoutError},
    },
    thread,
    time::{Duration, Instant},
};
use zeroize::Zeroizing;

/// How a part begins.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Opening {
    /// As it should.
    Well,
    /// The program isn't there.
    NoProgram,
    /// It starts and says nothing.
    Mute,
    /// It is another program than the one that was started.
    Stranger,
    /// It dies before it says anything, or when it is to open the source.
    Dies,
    /// The same, one word later.
    DiesOpening,
    /// The manager never comes back.
    Hangs,
    /// The source can't be opened.
    Refused(CannotOpen),
}

/// How one take goes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Taking {
    /// An exposure, its image, and the end.
    Well,
    /// No exposure: the sensor isn't there, the source doesn't want to, or a person closes its window.
    Nothing(WhyEnded),
    /// An exposure that never becomes an image. The source says so.
    Lost(WhyEnded),
    /// Rows are missing at the end, or in the middle.
    Short,
    /// The same, in the middle.
    Gap,
    /// The bytes aren't those that were sent.
    Damaged,
    /// Two images for one exposure, as a source that was asked for one may give.
    Extra,
    /// The same, and the program dies in the middle of the second.
    DiesInExtra,
    /// Nobody presses the button until the stop, and then there was one after all.
    Late,
    /// The same, and the source refuses to be disabled until that image is through.
    Finishing,
    /// The sensor is unplugged while it is ready, and comes back.
    Away,
    /// Two exposures are reported, and only one image comes.
    OneOfTwo,
    /// The button is pressed again while the image is being stored, and that gives a second one.
    WhileStored,
    /// The program dies: while it is ready, after the exposure, in the middle of the image, before the answer to it, and after the answer.
    DiesReady,
    /// See [`Taking::DiesReady`].
    DiesExposed,
    /// See [`Taking::DiesReady`].
    DiesInImage,
    /// See [`Taking::DiesReady`].
    DiesUnanswered,
    /// See [`Taking::DiesReady`].
    DiesAnswered,
    /// After the exposure it says something that can't be, and is still there.
    Raves,
    /// After the exposure everything stands still, also the beat.
    Hangs,
    /// The same, but only the driver.
    DriverHangs,
    /// The image stops in the middle for a while, and then comes after all.
    Stalls,
    /// It never ends after a stop.
    NeverStops,
}

impl Taking {
    /// All of them, for a test that draws one.
    pub const ALL: [Self; 29] = [
        Self::Well,
        Self::Nothing(WhyEnded::ClosedByPerson),
        Self::Nothing(WhyEnded::NotConnected),
        Self::Nothing(WhyEnded::EnableRefused),
        Self::Nothing(WhyEnded::ClosedWithReason),
        Self::Lost(WhyEnded::TransferFailed),
        Self::Lost(WhyEnded::LayoutUnusable),
        Self::Lost(WhyEnded::Error),
        Self::Lost(WhyEnded::SourceGone),
        Self::Short,
        Self::Gap,
        Self::Damaged,
        Self::Extra,
        Self::DiesInExtra,
        Self::Late,
        Self::Finishing,
        Self::Away,
        Self::OneOfTwo,
        Self::WhileStored,
        Self::DiesReady,
        Self::DiesExposed,
        Self::DiesInImage,
        Self::DiesUnanswered,
        Self::DiesAnswered,
        Self::Raves,
        Self::Hangs,
        Self::DriverHangs,
        Self::Stalls,
        Self::NeverStops,
    ];
}

impl Opening {
    /// All of them, for a test that draws one.
    pub const ALL: [Self; 10] = [
        Self::Well,
        Self::NoProgram,
        Self::Mute,
        Self::Stranger,
        Self::Dies,
        Self::DiesOpening,
        Self::Hangs,
        Self::Refused(CannotOpen::NoSource),
        Self::Refused(CannotOpen::InUse),
        Self::Refused(CannotOpen::SettingsRefused),
    ];
}

/// A made-up X-ray: somebody pressed the button.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Exposure {
    /// The picture, whole. Its first four bytes are the exposure's number, so each can be told from all others.
    pub picture: Vec<u8>,
    /// Counts the times that the sensor was made ready: one of them can have two exposures.
    pub take: usize,
    /// How that time went.
    pub taking: Taking,
    /// The source was told "got it".
    pub is_got: bool,
    /// The source was told that a person gave it up.
    pub is_given_up: bool,
}

/// How often things happen.
#[derive(Debug, Clone, Copy)]
pub struct Pace {
    /// Between two beats.
    pub beat: Duration,
    /// From "ready" to the exposure.
    pub exposure: Duration,
    /// How long [`Taking::Stalls`] stands still.
    pub stall: Duration,
}

type Openings = Box<dyn FnMut() -> Opening + Send>;
type Takings = Box<dyn FnMut() -> Taking + Send>;

struct Sensor {
    openings: Openings,
    takings: Takings,
    exposures: Vec<Exposure>,
    /// So many times it was made ready for an exposure.
    takes: usize,
    /// The last exposures of the source's latest session, which it can hand over again.
    session: Vec<usize>,
    /// How the time goes for which it is ready now.
    taking: Taking,
}

/// The sensor on the desk. The parts that are started for it come and go.
#[derive(Clone)]
pub struct StandIn {
    sensor: Arc<Mutex<Sensor>>,
    pace: Pace,
    processes: Arc<AtomicU32>,
}

fn lock<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}

impl StandIn {
    /// With what each start of a part and each take is to be like.
    pub fn new(pace: Pace, openings: impl FnMut() -> Opening + Send + 'static, takings: impl FnMut() -> Taking + Send + 'static) -> Self {
        let sensor =
            Sensor { openings: Box::new(openings), takings: Box::new(takings), exposures: vec![], takes: 0, session: vec![], taking: Taking::Well };
        Self { sensor: Arc::new(Mutex::new(sensor)), pace, processes: Arc::default() }
    }

    /// Every exposure there was.
    pub fn exposures(&self) -> Vec<Exposure> {
        lock(&self.sensor).exposures.clone()
    }

    /// Starts a part, as [`crate::run::Computer::start`] has to.
    pub fn start(&self, device: &Device) -> io::Result<Started> {
        let opening = (lock(&self.sensor).openings)();
        if opening == Opening::NoProgram {
            return Err(io::ErrorKind::NotFound.into());
        }
        let ((mut hears, to), (from, says)) = (io::pipe()?, io::pipe()?);
        let (post, heard) = mpsc::channel();
        thread::spawn(move || {
            while let Ok(said) = ToPart::read(&mut hears) {
                if post.send(said).is_err() {
                    return;
                }
            }
        });
        let life = Arc::new(Life::default());
        let process = self.processes.fetch_add(1, SeqCst) + 1;
        let (sensor, bits) = (Arc::clone(&self.sensor), if device.is_32_bit { 32 } else { 64 });
        let part = Part { sensor, pace: self.pace, life: Arc::clone(&life), says, heard, next_beat: Instant::now(), unanswered: 0, process, bits };
        thread::spawn(move || {
            let life = Arc::clone(&part.life);
            // Whatever it came to: the program ends, and its pipe with it.
            let _ = part.live(opening);
            life.ends();
        });
        Ok(Started { process: Some(process), from: Box::new(from), to: Box::new(to), program: life })
    }
}

/// In the place of the computer's key: it locks nothing.
#[derive(Debug, Clone, Copy)]
pub struct NoLock;

impl Keeper for NoLock {
    fn lock(&self, key: &[u8; 32]) -> io::Result<Vec<u8>> {
        Ok(key.to_vec())
    }
    fn unlock(&self, locked: &[u8]) -> io::Result<Zeroizing<[u8; 32]>> {
        locked.try_into().map(Zeroizing::new).map_err(io::Error::other)
    }
}

/// Whether the made-up program runs.
#[derive(Default)]
struct Life {
    is_over: Mutex<bool>,
    changed: Condvar,
}

impl Life {
    fn ends(&self) {
        *lock(&self.is_over) = true;
        self.changed.notify_all();
    }

    fn is_over(&self) -> bool {
        *lock(&self.is_over)
    }

    /// Passes time, until the end at most.
    fn sleep(&self, how_long: Duration) {
        let _ = self.changed.wait_timeout_while(lock(&self.is_over), how_long, |is_over| !*is_over);
    }
}

impl Program for Life {
    fn wait(&self) {
        drop(self.changed.wait_while(lock(&self.is_over), |is_over| !*is_over));
    }
    fn kill(&self) {
        self.ends();
    }
}

/// The program is over: it was ended, it is to die here, or the helper is gone.
struct Over;

struct Part {
    sensor: Arc<Mutex<Sensor>>,
    pace: Pace,
    life: Arc<Life>,
    says: PipeWriter,
    heard: Receiver<(u32, ToPart)>,
    next_beat: Instant,
    unanswered: u32,
    process: u32,
    bits: u8,
}

/// What came of the wait for an answer.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Answer {
    Nothing,
    Stop,
}

impl Part {
    fn say(&mut self, take: u32, said: &FromPart) -> Result<(), Over> {
        if self.life.is_over() {
            return Err(Over);
        }
        said.write(take, &mut self.says).map_err(|_| Over)
    }

    /// Waits for a word, at most so long, and beats meanwhile.
    fn hear(&mut self, how_long: Option<Duration>) -> Result<Option<(u32, ToPart)>, Over> {
        let until = how_long.map(|d| Instant::now() + d);
        loop {
            let now = Instant::now();
            if now >= self.next_beat {
                self.next_beat = now + self.pace.beat;
                self.say(0, &FromPart::Beat(Beat { unanswered: self.unanswered, inside: None }))?;
            }
            let next = until.map_or(self.next_beat, |until| until.min(self.next_beat));
            match self.heard.recv_timeout(next.saturating_duration_since(now)) {
                Ok(said) => return Ok(Some(said)),
                Err(RecvTimeoutError::Timeout) if until.is_some_and(|until| Instant::now() >= until) => return Ok(None),
                Err(RecvTimeoutError::Timeout) => {}
                // The helper is gone. The source is disabled in the right order, and nothing more is told to it.
                Err(RecvTimeoutError::Disconnected) => return Err(Over),
            }
            if self.life.is_over() {
                return Err(Over);
            }
        }
    }

    /// Does nothing at all until somebody ends the program.
    fn stand_still(&self) -> Result<(), Over> {
        self.life.wait();
        Err(Over)
    }

    fn live(mut self, opening: Opening) -> Result<(), Over> {
        match opening {
            Opening::Dies => return Err(Over),
            Opening::Mute => return self.stand_still(),
            _ => {}
        }
        let process = if opening == Opening::Stranger { self.process + 1000 } else { self.process };
        let manager = Some(Manager { file: "made-up manager".into(), version: "2.5".into() });
        self.say(0, &FromPart::Hello(Hello { version: VERSION, process, bits: self.bits, manager }))?;
        loop {
            let Some((take, said)) = self.hear(None)? else { continue };
            match said {
                ToPart::Open(device) => match opening {
                    Opening::DiesOpening => return Err(Over),
                    Opening::Hangs => return self.stand_still(),
                    Opening::Refused(why) => self.say(0, &FromPart::Opened(Err(Reason { why, said: Said::default() })))?,
                    _ => self.opened(&device)?,
                },
                ToPart::List => self.say(0, &FromPart::Sources(Ok(vec![source("Made-up Sensor")])))?,
                ToPart::Take(how) => self.take(take, how)?,
                ToPart::Close => return Ok(()),
                // For a take that has just ended.
                ToPart::Stop(_) | ToPart::Stored(_) | ToPart::NotStored(_) => {}
            }
        }
    }

    fn opened(&mut self, device: &pipe::Device) -> Result<(), Over> {
        let (knows_safe, knows_again) = (device.safe_capability.is_some(), device.again_capability.is_some());
        let (version_text, depths) = ("made up".into(), vec![8, 16]);
        let opened = Opened { source: source(&device.source), version_text, depths, knows_safe, knows_again, reports: true, without_window: true };
        self.say(0, &FromPart::Opened(Ok(opened)))
    }

    fn end(&mut self, take: u32, why: WhyEnded, images: u32, may_hold: bool) -> Result<(), Over> {
        let ended = Ended { why, said: Said::default(), images, may_hold, bits: Some(8), lower: String::new() };
        self.say(take, &FromPart::Ended(ended))
    }

    fn take(&mut self, take: u32, how: pipe::Take) -> Result<(), Over> {
        if how.again {
            return self.again(take);
        }
        let taking = {
            let mut sensor = lock(&self.sensor);
            sensor.takes += 1;
            sensor.taking = (sensor.takings)();
            sensor.taking
        };
        self.say(take, &FromPart::State(State::Enabling))?;
        if let Taking::Nothing(why @ (WhyEnded::NotConnected | WhyEnded::EnableRefused)) = taking {
            return self.end(take, why, 0, false);
        }
        // A new session: what the source held before is gone.
        lock(&self.sensor).session.clear();
        self.say(take, &FromPart::State(State::Ready { safe: false }))?;
        self.say(take, &FromPart::State(State::SensorReady))?;
        let waits = if matches!(taking, Taking::Late | Taking::Finishing | Taking::NeverStops) { None } else { Some(self.pace.exposure) };
        let mut is_away = taking == Taking::Away;
        if is_away {
            self.say(take, &FromPart::State(State::SensorAway))?;
        }
        loop {
            match self.hear(waits)? {
                None if is_away => {
                    is_away = false;
                    self.say(take, &FromPart::State(State::SensorReady))?;
                }
                None => break,
                Some((_, ToPart::Stop(_))) => {
                    self.say(take, &FromPart::State(State::Stopping))?;
                    if taking == Taking::NeverStops {
                        loop {
                            self.hear(None)?;
                        }
                    }
                    let mut images = 0;
                    if let Taking::Late | Taking::Finishing = taking {
                        if taking == Taking::Finishing {
                            self.say(take, &FromPart::State(State::Finishing))?;
                        }
                        let exposure = self.expose();
                        self.image(take, 1, ImageKind::Late, exposure, Taking::Well)?;
                        images = 1;
                    }
                    return self.end(take, WhyEnded::Stopped, images, false);
                }
                Some(_) => {}
            }
        }
        match taking {
            Taking::DiesReady => return Err(Over),
            Taking::Nothing(why) => return self.end(take, why, 0, false),
            _ => {}
        }
        let exposure = self.expose();
        self.say(take, &FromPart::State(State::Exposed))?;
        if taking == Taking::OneOfTwo {
            self.expose();
            self.say(take, &FromPart::State(State::Exposed))?;
        }
        match taking {
            Taking::DiesExposed => return Err(Over),
            Taking::Hangs => return self.stand_still(),
            Taking::DriverHangs => {
                self.unanswered = 1000;
                loop {
                    self.hear(None)?;
                }
            }
            Taking::Raves => {
                // A kind that doesn't exist. Then it goes on as if nothing were.
                self.says.write_all(&[0, 0, 0, 0, 200, 0, 0, 0, 0]).map_err(|_| Over)?;
                loop {
                    self.hear(None)?;
                }
            }
            _ => self.say(take, &FromPart::State(State::Receiving))?,
        }
        if let Taking::Lost(why) = taking {
            return self.end(take, why, 0, true);
        }
        self.image(take, 1, ImageKind::Asked, exposure, taking)?;
        if taking == Taking::DiesAnswered {
            return Err(Over);
        }
        if let Taking::Extra | Taking::DiesInExtra = taking {
            let exposure = self.expose();
            self.image(take, 2, ImageKind::Extra, exposure, if taking == Taking::Extra { Taking::Well } else { Taking::DiesInImage })?;
        }
        if taking == Taking::WhileStored {
            // The one that was reported while the first was being stored.
            self.image(take, 2, ImageKind::Extra, exposure + 1, Taking::Well)?;
        }
        let images = if let Taking::Extra | Taking::WhileStored = taking { 2 } else { 1 };
        self.end(take, WhyEnded::Delivered, images, taking == Taking::OneOfTwo)
    }

    /// The last images once more, without an exposure.
    fn again(&mut self, take: u32) -> Result<(), Over> {
        let session = lock(&self.sensor).session.clone();
        if session.is_empty() {
            return self.end(take, WhyEnded::NothingToGiveAgain, 0, false);
        }
        self.say(take, &FromPart::State(State::Ready { safe: false }))?;
        for (number, exposure) in (1..).zip(&session) {
            self.image(take, number, ImageKind::Again, *exposure, Taking::Well)?;
        }
        self.end(take, WhyEnded::Delivered, session.len() as u32, false)
    }

    /// Somebody presses the button.
    fn expose(&self) -> usize {
        let mut sensor = lock(&self.sensor);
        let number = sensor.exposures.len();
        let (take, taking) = (sensor.takes, sensor.taking);
        sensor.exposures.push(Exposure { picture: picture(number), take, taking, is_got: false, is_given_up: false });
        sensor.session.push(number);
        number
    }

    /// Hands an image over and waits for the answer. Without one the source isn't told anything.
    fn image(&mut self, take: u32, number: u32, kind: ImageKind, exposure: usize, taking: Taking) -> Result<(), Over> {
        let mut bytes = lock(&self.sensor).exposures[exposure].picture.clone();
        let mut image = Image {
            image: number,
            kind,
            width: WIDTH,
            height: Some(HEIGHT),
            rows: HEIGHT,
            gaps: vec![],
            bits_per_sample: 8,
            bits_per_point: 8,
            black: Black::Lowest,
            byte_order: ByteOrder::Little,
            per_meter: Some([20_000, 20_000]),
            description: Some(format!("{{\"made-up\":{exposure}}}")),
            length: 0,
            display: None,
            sha256: [0; 32],
        };
        let row = WIDTH as usize;
        match taking {
            Taking::Short => {
                image.rows -= 7;
                bytes.truncate(image.rows as usize * row);
            }
            Taking::Gap => {
                image.rows -= 5;
                image.gaps = vec![[20, 5]];
                bytes[20 * row..25 * row].fill(0);
            }
            _ => {}
        }
        image.length = bytes.len() as u64;
        // Every second one comes with a picture for display.
        if exposure % 2 == 1 {
            bytes.extend((0..WIDTH * HEIGHT).map(|i| (i % 251) as u8));
            image.display = Some(Display { width: WIDTH, height: HEIGHT, length: u64::from(WIDTH * HEIGHT) });
        }
        image.sha256 = Sha256::digest(&bytes).into();
        if taking == Taking::Damaged {
            bytes[9 * row] ^= 1;
        }
        self.say(take, &FromPart::Image(image))?;
        let mut offset = 0;
        for (piece, is_first) in bytes.chunks(20 * row).zip([true].into_iter().chain(std::iter::repeat(false))) {
            self.say(take, &FromPart::Data(Data { image: number, offset, bytes: piece.to_vec() }))?;
            offset += piece.len() as u64;
            match taking {
                Taking::DiesInImage if is_first => return Err(Over),
                Taking::Stalls if is_first => self.stall()?,
                _ => {}
            }
        }
        if taking == Taking::DiesUnanswered {
            return Err(Over);
        }
        if taking == Taking::WhileStored {
            self.expose();
            self.say(take, &FromPart::State(State::Exposed))?;
        }
        while self.answer(number, exposure)? == Answer::Stop {
            self.say(take, &FromPart::State(State::Stopping))?;
        }
        Ok(())
    }

    /// Beats, and does nothing else.
    fn stall(&mut self) -> Result<(), Over> {
        let until = Instant::now() + self.pace.stall;
        while let Some(left) = until.checked_duration_since(Instant::now()) {
            self.life.sleep(left.min(self.pace.beat));
            self.say(0, &FromPart::Beat(Beat { unanswered: 0, inside: None }))?;
        }
        Ok(())
    }

    fn answer(&mut self, number: u32, exposure: usize) -> Result<Answer, Over> {
        loop {
            match self.hear(None)? {
                Some((_, ToPart::Stored(image))) if image == number => {
                    lock(&self.sensor).exposures[exposure].is_got = true;
                    return Ok(Answer::Nothing);
                }
                Some((_, ToPart::NotStored(NotStored { image, given_up: true, .. }))) if image == number => {
                    lock(&self.sensor).exposures[exposure].is_given_up = true;
                    return Ok(Answer::Nothing);
                }
                Some((_, ToPart::Stop(_))) => return Ok(Answer::Stop),
                _ => {}
            }
        }
    }
}

const WIDTH: u32 = 300;
const HEIGHT: u32 = 200;

fn source(name: &str) -> Source {
    Source { name: name.into(), maker: "Nobody".into(), version: "1.0".into() }
}

/// No picture like another, and no row like another.
fn picture(number: usize) -> Vec<u8> {
    let number = number as u32;
    let mut bytes: Vec<u8> = (0..WIDTH * HEIGHT).map(|i| ((i ^ number).wrapping_mul(2_654_435_761) >> 13) as u8).collect();
    bytes[..4].copy_from_slice(&number.to_le_bytes());
    bytes
}
