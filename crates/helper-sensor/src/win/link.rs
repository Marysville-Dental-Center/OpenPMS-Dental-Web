// SPDX-License-Identifier: AGPL-3.0-or-later
//! The pipe to the helper, and the three threads at it: one reads, one writes, one gives a sign of life. None of them ever calls the source, and the
//! source's thread never waits for them.
use super::{
    manager::Inside,
    sys::{self, Handle, Overlapped},
};
use crate::desk::{Heard, Pipe};
use helper_protocol::pipe::{self, Beat, FromPart, ToPart};
use std::{
    collections::VecDeque,
    fs::{File, OpenOptions},
    io::{self, BufReader, BufWriter, Read, Write},
    os::windows::{fs::OpenOptionsExt, io::AsRawHandle},
    sync::{
        Arc, Mutex, PoisonError,
        atomic::{AtomicBool, Ordering},
        mpsc::{Receiver, Sender, channel},
    },
    thread,
    time::{Duration, Instant},
};

/// How often the sign of life is given.
const BEAT: Duration = Duration::from_secs(1);
/// How long the last words get at the end.
const LAST_WORDS: Duration = Duration::from_secs(5);

/// A window that other threads only send messages to.
#[derive(Clone, Copy, Debug)]
struct Bell(Handle);
// SAFETY: messages may be sent to a window from any thread.
unsafe impl Send for Bell {}
// SAFETY: as above.
unsafe impl Sync for Bell {}

impl Bell {
    fn ring(self) {
        // SAFETY: if the window is gone, nothing happens.
        unsafe { sys::PostMessageW(self.0, sys::WM_ORDER, 0, 0) };
    }

    /// Whether the window's thread takes an empty message within this time. It does while it waits for messages, also in a loop of the source's own, and
    /// not while it is stuck in a call.
    fn answers(self, within: Duration) -> bool {
        let mut result = 0;
        // SAFETY: the message carries nothing.
        unsafe { sys::SendMessageTimeoutW(self.0, sys::WM_NULL, 0, 0, 0, within.as_millis() as u32, &mut result) != 0 }
    }
}

/// What the helper has said and the source's thread hasn't heard yet.
#[derive(Debug)]
pub struct Mail {
    orders: Mutex<VecDeque<(u32, ToPart)>>,
    is_gone: AtomicBool,
    is_gone_told: AtomicBool,
    bell: Bell,
}

impl Mail {
    fn orders(&self) -> std::sync::MutexGuard<'_, VecDeque<(u32, ToPart)>> {
        self.orders.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Something to hear. That the helper is gone is news once.
    pub fn has_news(&self) -> bool {
        !self.orders().is_empty() || (self.is_gone.load(Ordering::Acquire) && !self.is_gone_told.swap(true, Ordering::AcqRel))
    }

    fn gone(&self) {
        self.is_gone.store(true, Ordering::Release);
        self.bell.ring();
    }
}

/// The source's side of the pipe.
#[derive(Debug)]
pub struct Link {
    mail: Arc<Mail>,
    inside: Inside,
    say: Sender<(u32, FromPart)>,
    is_hello_said: Arc<AtomicBool>,
    /// Set when this link is dropped; then the sign of life stops, and with it the last sender.
    is_over: Arc<AtomicBool>,
    written: Arc<Mutex<Option<Receiver<()>>>>,
}

/// Waits for the last words.
#[derive(Debug)]
pub struct LastWords(Arc<Mutex<Option<Receiver<()>>>>);

impl LastWords {
    /// Until everything is written, or the helper doesn't read it in time.
    pub fn wait(self) {
        if let Some(written) = self.0.lock().unwrap_or_else(PoisonError::into_inner).take() {
            // It ends with an error when the writing thread has ended: that is what is waited for.
            let _ = written.recv_timeout(LAST_WORDS);
        }
    }
}

/// Opens the pipe with this name (the part behind `\\.\pipe\`), makes sure that the helper is at its other end, and starts the threads.
pub fn connect(name: &str, helper: u32, window: Handle) -> io::Result<Link> {
    let path = format!(r"\\.\pipe\{name}");
    let file = OpenOptions::new()
        .read(true)
        .write(true)
        .custom_flags(sys::FILE_FLAG_OVERLAPPED)
        .security_qos_flags(sys::SECURITY_IDENTIFICATION)
        .open(path)?;
    let mut server = 0;
    // SAFETY: the handle is open.
    if unsafe { sys::GetNamedPipeServerProcessId(file.as_raw_handle(), &mut server) } == 0 || server != helper {
        return Err(io::Error::new(io::ErrorKind::PermissionDenied, "another program is at the end of the pipe"));
    }
    let bell = Bell(window);
    let mail = Arc::new(Mail { orders: Mutex::default(), is_gone: false.into(), is_gone_told: false.into(), bell });
    let (say, said) = channel::<(u32, FromPart)>();
    let (writing, written) = channel();
    let (is_hello_said, is_over) = (Arc::new(AtomicBool::new(false)), Arc::new(AtomicBool::new(false)));
    let link = Link {
        mail: mail.clone(),
        inside: Inside::default(),
        say: say.clone(),
        is_hello_said: is_hello_said.clone(),
        is_over: is_over.clone(),
        written: Arc::new(Mutex::new(Some(written))),
    };

    let file = Arc::new(file);
    let mut reader = BufReader::new(End::new(file.clone())?);
    let post = mail.clone();
    thread::Builder::new().name("reads".into()).spawn(move || {
        // Whatever ends it, nothing behind it can be relied on.
        while let Ok(order) = ToPart::read(&mut reader) {
            post.orders().push_back(order);
            post.bell.ring();
        }
        post.gone();
    })?;

    let mut writer = BufWriter::new(End::new(file)?);
    thread::Builder::new().name("writes".into()).spawn(move || {
        let _writing: Sender<()> = writing;
        for (take, said) in said {
            if let Err(why) = said.write(take, &mut writer).and_then(|()| writer.flush()) {
                // A word that may not be written is a fault of ours. The pipe itself is well then.
                if why.kind() == io::ErrorKind::InvalidInput {
                    let _ = FromPart::Log(pipe::clean(&format!("not written: {why}"), pipe::MAX_TEXT)).write(0, &mut writer);
                    let _ = writer.flush();
                }
                mail.gone();
                return;
            }
        }
    })?;

    let inside = link.inside.clone();
    thread::Builder::new().name("beats".into()).spawn(move || {
        let mut answered = Instant::now();
        loop {
            let start = Instant::now();
            if bell.answers(BEAT) {
                answered = Instant::now();
            }
            if is_over.load(Ordering::Acquire) {
                return;
            }
            if is_hello_said.load(Ordering::Acquire) {
                let beat = Beat { unanswered: whole(answered), inside: inside_now(&inside) };
                if say.send((0, FromPart::Beat(beat))).is_err() {
                    return;
                }
            }
            thread::sleep(BEAT.saturating_sub(start.elapsed()));
        }
    })?;
    Ok(link)
}

fn whole(since: Instant) -> u32 {
    u32::try_from(since.elapsed().as_secs()).unwrap_or(u32::MAX)
}

fn inside_now(inside: &Inside) -> Option<pipe::Inside> {
    let now = *inside.lock().unwrap_or_else(PoisonError::into_inner);
    now.map(|(call, since)| pipe::Inside { call: call.to_owned(), seconds: whole(since) })
}

impl Link {
    /// What the source's thread has to hear.
    pub fn mail(&self) -> Arc<Mail> {
        self.mail.clone()
    }

    /// Where the source's thread says in which call it is.
    pub fn inside(&self) -> Inside {
        self.inside.clone()
    }

    /// To wait for the last words after the link is dropped.
    pub fn ending(&self) -> LastWords {
        LastWords(self.written.clone())
    }
}

impl Drop for Link {
    fn drop(&mut self) {
        self.is_over.store(true, Ordering::Release);
    }
}

impl Pipe for Link {
    fn next(&mut self) -> Heard {
        let order = self.mail.orders().pop_front();
        match order {
            Some((take, order)) => Heard::Order(take, order),
            // What came before the end is still heard.
            None if self.mail.is_gone.load(Ordering::Acquire) => Heard::Gone,
            None => Heard::Nothing,
        }
    }

    fn say(&mut self, take: u32, said: FromPart) {
        let is_hello = matches!(said, FromPart::Hello(_));
        // If nobody reads it any more, the other thread has said that the helper is gone.
        let _ = self.say.send((take, said));
        if is_hello {
            self.is_hello_said.store(true, Ordering::Release);
        }
    }
}

/// One direction of the pipe. Reading and writing at the same time needs Windows' overlapped way, as it would do one after the other otherwise.
struct End {
    file: Arc<File>,
    event: Handle,
}
// SAFETY: an event may be used from any thread, and only one has this one.
unsafe impl Send for End {}

impl End {
    fn new(file: Arc<File>) -> io::Result<End> {
        // SAFETY: nothing is handed over.
        let event = unsafe { sys::CreateEventW(std::ptr::null(), 1, 0, std::ptr::null()) };
        if event.is_null() { Err(io::Error::last_os_error()) } else { Ok(End { file, event }) }
    }

    /// Starts, and waits until it is done: so the buffer lives as long as Windows uses it.
    fn carry_out(&self, start: impl FnOnce(Handle, *mut Overlapped) -> i32) -> io::Result<usize> {
        let mut overlapped = Overlapped { internal: 0, internal_high: 0, offset: 0, offset_high: 0, event: self.event };
        let file = self.file.as_raw_handle();
        if start(file, &mut overlapped) == 0 {
            let error = io::Error::last_os_error();
            if error.raw_os_error() != Some(sys::ERROR_IO_PENDING) {
                return Err(error);
            }
        }
        let mut count = 0;
        // SAFETY: the same file and structure; it waits for the end.
        if unsafe { sys::GetOverlappedResult(file, &mut overlapped, &mut count, 1) } == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(count as usize)
    }
}

impl Drop for End {
    fn drop(&mut self) {
        // SAFETY: made in `new`, and nothing runs with it any more.
        unsafe { sys::CloseHandle(self.event) };
    }
}

impl Read for End {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        let size = u32::try_from(buffer.len()).unwrap_or(u32::MAX);
        // SAFETY: the buffer has this size, and `carry_out` waits for the end.
        let read = self.carry_out(|file, overlapped| unsafe { sys::ReadFile(file, buffer.as_mut_ptr(), size, std::ptr::null_mut(), overlapped) });
        match read {
            // The other end was closed.
            Err(error) if error.kind() == io::ErrorKind::BrokenPipe => Ok(0),
            other => other,
        }
    }
}

impl Write for End {
    fn write(&mut self, buffer: &[u8]) -> io::Result<usize> {
        let size = u32::try_from(buffer.len()).unwrap_or(u32::MAX);
        // SAFETY: as above.
        self.carry_out(|file, overlapped| unsafe { sys::WriteFile(file, buffer.as_ptr(), size, std::ptr::null_mut(), overlapped) })
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}
