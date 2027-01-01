// SPDX-License-Identifier: AGPL-3.0-or-later
//! The network around the [`Hub`]: the helpers' connections, their uploads, the clock, and the file with the pairings. It decides nothing.

use crate::helper_hub::{Do, Hub, Limits, Now, Recorded, ToPage};
use crate::helper_pairing::Book;
use crate::listen::Certified;
use axum::{
    Extension, Router,
    body::Body,
    extract::{
        Path, State, WebSocketUpgrade,
        ws::{Message, WebSocket},
    },
    http::{HeaderMap, StatusCode, header},
    response::Response,
    routing::{get, put},
};
use futures_util::StreamExt;
use helper_protocol::{FromServer, Image, ImageKey, MAX_MESSAGE, NotFiled, Note, Role, SeriesKey, address};
use ring::digest::{Context, SHA256};
use std::{
    collections::HashMap,
    fs::{self, File},
    future::Future,
    io::{self, Write},
    path::{Path as FilePath, PathBuf},
    pin::Pin,
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tokio::{
    sync::{
        mpsc::{self, Receiver, Sender, error::TrySendError},
        oneshot,
    },
    time::{MissedTickBehavior, interval, timeout},
};

/// A message that can't be sent for so long: nobody takes the bytes any more.
const SENDING: Duration = Duration::from_secs(10);
/// An upload of which nothing more comes for so long is given up.
const PIECE: Duration = Duration::from_secs(20);
/// So many messages wait for one helper. More means that it doesn't take them.
const WAITING: usize = 256;

pub type Files = Vec<(Role, Vec<u8>)>;
type Answer<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// What the meeting point needs of the rest of the web server.
pub trait Around: Send + Sync + 'static {
    /// Makes the file and gives it to the API, in the name of this session. The number comes from the API's answer and from nowhere else.
    fn file(&self, image: Image, files: Files, session: String) -> Answer<'_, Result<Recorded, NotFiled>>;
    /// Writes the note into the audit trail. `false`: it isn't in it, or nobody knows.
    fn log(&self, note: Note, session: String) -> Answer<'_, bool>;
    /// For the windows of this session that show this series.
    fn tell(&self, session: &str, series: SeriesKey, what: ToPage);
    /// A line for the log.
    fn line(&self, text: &str);
}

enum Out {
    Say(FromServer),
    Close,
}

struct Inside {
    hub: Hub,
    /// To each connection.
    out: HashMap<u64, Sender<Out>>,
    /// Files of images that haven't come whole yet, with their ticket.
    files: HashMap<ImageKey, (String, Files)>,
    /// Who waits for the files of an image that a person wants to see.
    wants: HashMap<ImageKey, Vec<oneshot::Sender<Shown>>>,
}

/// An image that a person looks at or files, with its files.
pub type Shown = Arc<(Image, Files)>;

/// The meeting point, with a network.
pub struct Meeting<A> {
    inside: Mutex<Inside>,
    around: A,
    book: PathBuf,
    began: Instant,
}

/// Reads the pairings. No file: there are none yet. One that can't be read is an error, as writing the next one would end all pairings.
fn read_book(path: &FilePath) -> io::Result<Book> {
    match fs::read(path) {
        Ok(text) => serde_json::from_slice(&text).map_err(io::Error::other),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(Book::default()),
        Err(error) => Err(error),
    }
}

/// Whole or not at all, also when the power goes.
fn write_book(path: &FilePath, book: &Book) -> io::Result<()> {
    let beside = path.with_extension("new");
    let mut file = File::create(&beside)?;
    file.write_all(&serde_json::to_vec_pretty(book)?)?;
    file.sync_all()?;
    fs::rename(&beside, path)?;
    path.parent().filter(|dir| !dir.as_os_str().is_empty()).map_or(Ok(()), |dir| File::open(dir)?.sync_all())
}

fn random() -> [u8; 32] {
    let mut bytes = [0; 32];
    getrandom::fill(&mut bytes).expect("the system gives random numbers");
    bytes
}

impl<A: Around> Meeting<A> {
    /// Has to be called inside tokio, as the clock begins to run.
    pub fn new(around: A, book: PathBuf, limits: Limits) -> io::Result<Arc<Self>> {
        let hub = Hub::new(read_book(&book)?, limits, random);
        let inside = Mutex::new(Inside { hub, out: HashMap::new(), files: HashMap::new(), wants: HashMap::new() });
        let meeting = Arc::new(Self { inside, around, book, began: Instant::now() });
        let weak = Arc::downgrade(&meeting);
        tokio::spawn(async move {
            let mut clock = interval(Duration::from_secs(1));
            clock.set_missed_tick_behavior(MissedTickBehavior::Delay);
            loop {
                clock.tick().await;
                let Some(meeting) = weak.upgrade() else { return };
                meeting.with(|hub, now| ((), hub.tick(now)));
            }
        });
        Ok(meeting)
    }

    pub fn routes(self: &Arc<Self>) -> Router {
        Router::new()
            .route(address::CONNECTION, get(connect::<A>))
            .route("/helper/images/{image}/{role}", put(upload::<A>))
            .with_state(Arc::clone(self))
    }

    fn inside(&self) -> MutexGuard<'_, Inside> {
        // Each step of the hub is whole in itself, so a panic elsewhere leaves nothing half done.
        self.inside.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn now(&self) -> Now {
        let since = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
        Now { at: self.began.elapsed(), ms: i64::try_from(since.as_millis()).unwrap_or(i64::MAX) }
    }

    /// Asks or tells the hub something and does what it says.
    pub fn with<T>(self: &Arc<Self>, ask: impl FnOnce(&mut Hub, Now) -> (T, Vec<Do>)) -> T {
        let mut inside = self.inside();
        let (answer, todo) = ask(&mut inside.hub, self.now());
        self.act(&mut inside, todo);
        answer
    }

    /// Nothing in here waits for the network, so it is done before anybody else asks the hub: no message overtakes another.
    fn act(self: &Arc<Self>, inside: &mut Inside, todo: Vec<Do>) {
        let mut todo = std::collections::VecDeque::from(todo);
        while let Some(one) = todo.pop_front() {
            match one {
                Do::Say(connection, message) => {
                    let Some(out) = inside.out.get(&connection) else { continue };
                    if let Err(TrySendError::Full(_)) = out.try_send(Out::Say(message)) {
                        self.around.line("a helper doesn't take its messages");
                        inside.out.remove(&connection);
                        todo.extend(inside.hub.closed(connection));
                    }
                }
                Do::Close(connection) => {
                    if let Some(out) = inside.out.remove(&connection) {
                        // If there is no room for it, the connection ends because nobody can send to it any more.
                        let _ = out.try_send(Out::Close);
                    }
                }
                Do::Tell(session, series, what) => self.around.tell(&session, series, what),
                Do::Keep => {
                    if write_book(&self.book, &inside.hub.book).is_err() {
                        self.around.line("the file with the pairings can't be written: after a restart the helpers must be paired again");
                    }
                }
                Do::File(image, session) => {
                    let files = inside.files.remove(&image.image).map(|(_, files)| files).unwrap_or_default();
                    let meeting = Arc::clone(self);
                    tokio::spawn(async move {
                        let key = image.image;
                        // In a task of its own: should it panic, the image isn't left in the state "the API is asked" for ever.
                        let asked = Arc::clone(&meeting);
                        let answer = tokio::spawn(async move { asked.around.file(*image, files, session).await }).await;
                        meeting.with(|hub, now| ((), hub.filed(key, answer.unwrap_or(Err(NotFiled::Later)), now)));
                    });
                }
                Do::Show(image) => {
                    let files = inside.files.remove(&image.image).map(|(_, files)| files).unwrap_or_default();
                    let waiting = inside.wants.remove(&image.image).unwrap_or_default();
                    let shown = Arc::new((*image, files));
                    for one in waiting {
                        // Who has gone away meanwhile needs it no more.
                        let _ = one.send(Arc::clone(&shown));
                    }
                }
                Do::Log(note, session) => {
                    let meeting = Arc::clone(self);
                    tokio::spawn(async move {
                        let (key, asked) = (note.note, Arc::clone(&meeting));
                        let answer = tokio::spawn(async move { asked.around.log(note, session).await }).await;
                        meeting.with(|hub, now| ((), hub.noted(key, answer.unwrap_or(false), now)));
                    });
                }
                Do::Line(text) => self.around.line(text),
            }
        }
        let Inside { hub, files, wants, .. } = inside;
        files.retain(|key, (ticket, _)| hub.asks(*key, ticket));
        // Whoever waits for one of these hears that it doesn't come.
        wants.retain(|key, _| hub.is_wanted(*key));
    }

    /// The file comes as soon as it is asked for, as if the helper had sent it.
    #[cfg(test)]
    pub async fn comes(self: &Arc<Self>, image: ImageKey, role: Role, bytes: Vec<u8>) {
        loop {
            let ticket = self.inside().hub.ticket(image);
            if let Some(ticket) = ticket {
                assert!(self.uploaded(image, role, &ticket, Some(bytes)));
                return;
            }
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
    }

    /// The files of an image that waits for a person. None: it doesn't wait any more, or its helper didn't give them.
    pub async fn show(self: &Arc<Self>, key: ImageKey) -> Option<Shown> {
        let (here, comes) = oneshot::channel();
        {
            let mut inside = self.inside();
            let (is, todo) = inside.hub.want(key, self.now());
            if is {
                inside.wants.entry(key).or_default().push(here);
            }
            self.act(&mut inside, todo);
        }
        comes.await.ok()
    }

    /// The SHA-256 is that of the certificate this connection was made to, which the helper signs for.
    fn connected(self: &Arc<Self>, certificate: [u8; 32]) -> (u64, Receiver<Out>) {
        let (out, messages) = mpsc::channel(WAITING);
        let mut inside = self.inside();
        let (connection, todo) = inside.hub.connected(certificate, self.now());
        inside.out.insert(connection, out);
        self.act(&mut inside, todo);
        (connection, messages)
    }

    /// The whole file has come, or not.
    fn uploaded(self: &Arc<Self>, image: ImageKey, role: Role, ticket: &str, bytes: Option<Vec<u8>>) -> bool {
        let mut inside = self.inside();
        // Asked again: meanwhile the ticket may have become void, or the same file may have come twice at the same time.
        if inside.hub.awaited(image, role, ticket).is_none() {
            return false;
        }
        let is_whole = bytes.is_some();
        if let Some(bytes) = bytes {
            let (of, files) = inside.files.entry(image).or_default();
            if of != ticket {
                (*of, *files) = (ticket.to_owned(), vec![]);
            }
            files.push((role, bytes));
        }
        let todo = inside.hub.uploaded(image, role, ticket, is_whole, self.now());
        self.act(&mut inside, todo);
        is_whole
    }
}

/// Without HTTPS there is no [`Certified`], and no connection.
async fn connect<A: Around>(
    State(meeting): State<Arc<Meeting<A>>>,
    Extension(Certified(certificate)): Extension<Certified>,
    upgrade: WebSocketUpgrade,
) -> Response {
    upgrade.max_message_size(MAX_MESSAGE).max_frame_size(MAX_MESSAGE).on_upgrade(move |socket| serve(meeting, certificate, socket))
}

async fn serve<A: Around>(meeting: Arc<Meeting<A>>, certificate: [u8; 32], mut socket: WebSocket) {
    let (connection, mut out) = meeting.connected(certificate);
    loop {
        tokio::select! {
            out = out.recv() => {
                let Some(Out::Say(message)) = out else { break };
                if !matches!(timeout(SENDING, socket.send(Message::text(message.write()))).await, Ok(Ok(()))) {
                    break;
                }
            }
            heard = socket.recv() => match heard {
                Some(Ok(Message::Text(text))) => meeting.with(|hub, now| ((), hub.heard(connection, &text, now))),
                Some(Ok(Message::Ping(_) | Message::Pong(_))) => {}
                Some(Ok(_) | Err(_)) | None => break,
            },
        }
    }
    let mut inside = meeting.inside();
    inside.out.remove(&connection);
    let todo = inside.hub.closed(connection);
    meeting.act(&mut inside, todo);
}

/// Who has no right ticket learns nothing, not even whether there is such an image. And nothing of what they send is read.
async fn upload<A: Around>(
    State(meeting): State<Arc<Meeting<A>>>,
    Path((image, role)): Path<(String, String)>,
    headers: HeaderMap,
    body: Body,
) -> StatusCode {
    let text = |name: &str| headers.get(name).and_then(|value| value.to_str().ok()).unwrap_or_default();
    let ticket = text(address::TICKET);
    let (Ok(image), Ok(role)) = (image.parse(), role.parse()) else { return StatusCode::NOT_FOUND };
    let Some((length, sha256)) = meeting.inside().hub.awaited(image, role, ticket) else { return StatusCode::NOT_FOUND };
    let bytes = if text(header::CONTENT_LENGTH.as_str()) == length.to_string() { read(body, length, &sha256).await } else { None };
    if meeting.uploaded(image, role, ticket, bytes) { StatusCode::NO_CONTENT } else { StatusCode::UNPROCESSABLE_ENTITY }
}

/// Reads exactly what was announced, or nothing.
async fn read(body: Body, length: u64, sha256: &[u8; 32]) -> Option<Vec<u8>> {
    // The length was checked when the image was announced (helper_protocol), so this can't be larger than an image may be. Still it is taken only as it
    // comes.
    let length = usize::try_from(length).ok()?;
    let (mut bytes, mut hash, mut pieces) = (vec![], Context::new(&SHA256), body.into_data_stream());
    while let Some(piece) = timeout(PIECE, pieces.next()).await.ok()? {
        let piece = piece.ok()?;
        if bytes.len() + piece.len() > length {
            return None;
        }
        hash.update(&piece);
        bytes.extend_from_slice(&piece);
    }
    (bytes.len() == length && hash.finish().as_ref() == sha256).then_some(bytes)
}

#[cfg(test)]
mod tests;
