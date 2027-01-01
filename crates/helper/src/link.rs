// SPDX-License-Identifier: AGPL-3.0-or-later
//! The connection to the web server (docs/helper.md, "Connection" and "Pairing"), without a network and a clock inside: it is told what has happened
//! and when, and says what to do. So each way in which a connection can fail is a test.
//!
//! One that can't be made, one that is made and then silent, and one that is refused are the same for the person: "No connection". Each has its
//! limit, as a packet that is swallowed somewhere is never answered, and nothing else would end the wait.

use helper_protocol::{FromHelper, FromServer, NotRead, SPOKEN, proof, proof_of_key};
use std::{io, time::Duration};

/// The helper's key pair. On Windows it is in the key store and never leaves it.
pub trait Signer {
    /// The public key, 65 bytes.
    fn key(&self) -> &[u8];
    /// Signs these bytes: ECDSA with P-256 and SHA-256, the two numbers of 32 bytes one after the other, as Windows gives them.
    fn sign(&self, bytes: &[u8]) -> io::Result<Vec<u8>>;
}

/// The limits. All are settings; these are the values they begin with.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Limits {
    /// Until a connection stands, encrypted and all.
    pub connect: Duration,
    /// From then until the server has said who it takes this helper for.
    pub greeting: Duration,
    /// Between two signs of life.
    pub alive: Duration,
    /// Without a sign from the server it is taken for gone.
    pub silence: Duration,
    /// Before the first new try, the second and so on. The last holds for all others.
    pub again: Vec<Duration>,
}

impl Default for Limits {
    fn default() -> Self {
        let seconds = Duration::from_secs;
        let again = [1, 2, 4, 30].map(seconds).to_vec();
        Self { connect: seconds(5), greeting: seconds(10), alive: seconds(10), silence: seconds(30), again }
    }
}

/// What has happened.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Event<'a> {
    /// Time has passed. At the latest when [`Link::wakes`] says so.
    Tick,
    /// The connection stands. The server's certificate was checked; this is its SHA-256.
    Connected([u8; 32]),
    /// There is no connection, or not any more, for whatever reason.
    Closed,
    /// The server says this.
    Text(&'a str),
}

/// What is to be done.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Action {
    /// Connect to the web server's address. [`Event::Connected`] or [`Event::Closed`] follows.
    Connect,
    /// Give up the connection, or the try to make one. What was still to be sent is thrown away. Nothing more is heard of it.
    Drop,
    /// Send this.
    Send(String),
    /// The server knows this helper. Without a version only images are given over, and the window says that the helper must be updated. The server's
    /// time in milliseconds since 1970 (UTC).
    Up(Option<u16>, i64),
    /// The server says this.
    Heard(FromServer),
    /// No connection any more.
    Down,
    /// Show this code for so many seconds.
    Show(String, u32),
    /// This helper has this number now. It is to be kept on the disk.
    Paired(u64),
    /// The server doesn't know this helper, or not any more. Somebody has to pair it. Its images stay.
    NotKnown,
    /// A line for the log, without anything from a message.
    Log(&'static str),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Stage {
    /// Nothing is done: not paired, and nobody wants to.
    Off,
    /// The next try is at this time.
    Waiting(Duration),
    /// A try that began at this time.
    Connecting(Duration),
    /// It stands since this time, and the server hasn't said yet who this helper is. The certificate, until it was signed for.
    Greeting(Duration, Option<[u8; 32]>),
    /// The code is shown.
    Pairing,
    Up(Option<u16>),
}

/// The connection.
#[derive(Debug)]
pub struct Link<S> {
    signer: S,
    program: String,
    computer: String,
    /// This helper's number, if it is paired.
    helper: Option<u64>,
    /// Somebody has opened the window for pairing.
    wants_pairing: bool,
    limits: Limits,
    stage: Stage,
    /// Tries since the last connection that stood for a while.
    tries: usize,
    /// Since when it is up, when the server was heard last, and when something was sent last.
    up_since: Duration,
    heard: Duration,
    sent: Duration,
}

impl<S: Signer> Link<S> {
    /// For a helper that is paired under this number, or isn't yet.
    pub fn new(signer: S, helper: Option<u64>, program: String, computer: String, limits: Limits) -> Self {
        let (stage, zero) = (if helper.is_some() { Stage::Waiting(Duration::ZERO) } else { Stage::Off }, Duration::ZERO);
        Self { signer, program, computer, helper, wants_pairing: false, limits, stage, tries: 0, up_since: zero, heard: zero, sent: zero }
    }

    /// Whether messages of a series can go over it.
    pub fn is_up(&self) -> bool {
        matches!(self.stage, Stage::Up(_))
    }

    /// Somebody opened or closed the window for pairing.
    pub fn pair(&mut self, wants: bool, at: Duration) -> Vec<Action> {
        self.wants_pairing = wants;
        match (wants, self.helper, self.stage) {
            (true, None, Stage::Off) => self.connect(at),
            (false, None, Stage::Off) => vec![],
            (false, None, _) => {
                self.stage = Stage::Off;
                vec![Action::Drop]
            }
            // It is paired. A new pairing goes over Remove, or both would be this helper.
            _ => vec![],
        }
    }

    /// When [`Event::Tick`] is due at the latest.
    pub fn wakes(&self) -> Option<Duration> {
        match self.stage {
            Stage::Off => None,
            Stage::Waiting(until) => Some(until),
            Stage::Connecting(since) => Some(since + self.limits.connect),
            Stage::Greeting(since, _) => Some(since + self.limits.greeting),
            Stage::Pairing | Stage::Up(_) => Some((self.heard + self.limits.silence).min(self.sent + self.limits.alive)),
        }
    }

    /// Something happened at this time, counted from the program's start. `chance` is a random number from 0 to 255: computers that lost the server
    /// at the same moment don't come back at the same moment.
    pub fn on(&mut self, event: Event, at: Duration, chance: u8) -> Vec<Action> {
        match (event, self.stage) {
            (Event::Tick, Stage::Waiting(until)) if at >= until => self.connect(at),
            (Event::Tick, Stage::Connecting(since)) if at >= since + self.limits.connect => self.lost("no answer to the try to connect", at, chance),
            (Event::Tick, Stage::Greeting(since, _)) if at >= since + self.limits.greeting => self.lost("no greeting", at, chance),
            (Event::Tick, Stage::Pairing | Stage::Up(_)) => {
                if at >= self.heard + self.limits.silence {
                    return self.lost("the server is silent", at, chance);
                }
                if at < self.sent + self.limits.alive { vec![] } else { vec![self.send(&FromHelper::Alive, at)] }
            }
            (Event::Connected(certificate), Stage::Connecting(_)) => {
                self.stage = Stage::Greeting(at, Some(certificate));
                vec![]
            }
            (Event::Closed, Stage::Connecting(_) | Stage::Greeting(..) | Stage::Pairing | Stage::Up(_)) => self.lost("closed", at, chance),
            (Event::Text(text), Stage::Greeting(..) | Stage::Pairing | Stage::Up(_)) => {
                self.heard = at;
                match FromServer::read(text) {
                    Ok(message) => self.heard(message, at, chance),
                    // A later version may say things that an older one can do without.
                    Err(NotRead::Foreign) => vec![Action::Log("a message of an unknown kind")],
                    Err(_) => self.lost("a message that can't be read", at, chance),
                }
            }
            // Of a connection that was given up already, or too early.
            _ => vec![],
        }
    }

    /// Says this to the server, if it is there and understands it. What isn't said now is said again at the next connection: where the series is, and
    /// all that is held here.
    pub fn say(&mut self, message: FromHelper, at: Duration) -> Option<Action> {
        let Stage::Up(version) = self.stage else { return None };
        let message = match (version, message) {
            (Some(_), message) => message,
            // Without a common version only the messages that never change.
            (None, message @ (FromHelper::Waiting { .. } | FromHelper::Gone { .. })) => message,
            (None, FromHelper::Image(image)) => FromHelper::Waiting { images: vec![*image], notes: vec![], more: false },
            (None, FromHelper::Note(note)) => FromHelper::Waiting { images: vec![], notes: vec![note], more: false },
            (None, _) => return None,
        };
        Some(self.send(&message, at))
    }

    fn send(&mut self, message: &FromHelper, at: Duration) -> Action {
        self.sent = at;
        Action::Send(message.write())
    }

    fn connect(&mut self, at: Duration) -> Vec<Action> {
        self.stage = Stage::Connecting(at);
        vec![Action::Connect]
    }

    /// The connection, or the try to make one, is over.
    fn lost(&mut self, why: &'static str, at: Duration, chance: u8) -> Vec<Action> {
        let mut actions = vec![Action::Drop, Action::Log(why)];
        if self.is_up() {
            actions.push(Action::Down);
            // One that broke off at once counts as another try, or a server that closes each connection would be asked every second for ever.
            if at >= self.up_since + self.limits.silence {
                self.tries = 0;
            }
        }
        let wait = self.limits.again.get(self.tries).or(self.limits.again.last()).copied().unwrap_or(Duration::from_secs(30));
        self.tries += 1;
        // Up to a quarter longer.
        self.stage = Stage::Waiting(at + wait + wait * u32::from(chance) / 1024);
        actions
    }

    fn heard(&mut self, message: FromServer, at: Duration, chance: u8) -> Vec<Action> {
        match (message, self.stage) {
            (FromServer::Hello { random, .. }, Stage::Greeting(since, Some(certificate))) => {
                let signed = match self.helper {
                    Some(helper) => self.signer.sign(&proof(&random, helper, &certificate)),
                    None => self.signer.sign(&proof_of_key(&random, &certificate, self.signer.key())),
                };
                let Ok(signature) = signed else { return self.lost("the key can't be used", at, chance) };
                self.stage = Stage::Greeting(since, None);
                let (versions, program) = (SPOKEN.to_vec(), self.program.clone());
                let answer = match self.helper {
                    Some(helper) => FromHelper::Hello { versions, program, helper, signature },
                    None => FromHelper::Pair { versions, program, computer: self.computer.clone(), key: self.signer.key().to_vec(), signature },
                };
                vec![self.send(&answer, at)]
            }
            (FromServer::Welcome { version, now }, Stage::Greeting(_, None)) if self.helper.is_some() => {
                let version = version.filter(|v| SPOKEN.contains(v));
                self.stage = Stage::Up(version);
                self.up_since = at;
                vec![Action::Up(version, now)]
            }
            (FromServer::NotKnown, Stage::Greeting(_, None) | Stage::Up(_)) if self.helper.is_some() => {
                let was_up = self.is_up();
                self.helper = None;
                self.stage = Stage::Off;
                let mut actions = vec![Action::Drop];
                actions.extend(was_up.then_some(Action::Down));
                actions.push(Action::NotKnown);
                actions
            }
            (FromServer::Code { code, seconds }, Stage::Greeting(_, None) | Stage::Pairing) if self.helper.is_none() => {
                self.stage = Stage::Pairing;
                vec![Action::Show(code, seconds)]
            }
            (FromServer::Paired { helper }, Stage::Pairing) => {
                self.helper = Some(helper);
                self.wants_pairing = false;
                self.tries = 0;
                let mut actions = vec![Action::Drop, Action::Paired(helper)];
                actions.extend(self.connect(at));
                actions
            }
            (FromServer::Alive, _) => vec![],
            (message, Stage::Up(Some(_))) if !is_greeting(&message) => vec![Action::Heard(message)],
            (message, Stage::Up(None)) if never_changes(&message) => vec![Action::Heard(message)],
            (_, Stage::Up(None)) => vec![Action::Log("a message of another version")],
            _ => self.lost("a message out of its turn", at, chance),
        }
    }
}

/// Whether it belongs only to the beginning of a connection.
fn is_greeting(message: &FromServer) -> bool {
    use FromServer::{Code, Hello, NotKnown, Paired, Welcome};
    matches!(message, Hello { .. } | Welcome { .. } | NotKnown | Code { .. } | Paired { .. })
}

/// Whether it is one of those by which images are given over: every version has them.
fn never_changes(message: &FromServer) -> bool {
    use FromServer::{Discarded, Filed, NotFiled, Noted, Send};
    matches!(message, Send { .. } | Filed { .. } | NotFiled { .. } | Discarded { .. } | Noted { .. })
}

#[cfg(test)]
mod tests;
