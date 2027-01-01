// SPDX-License-Identifier: AGPL-3.0-or-later
//! The thread that talks to the source: its window, its messages and its clock.
use super::{
    link::{Link, Mail},
    manager::{Entry, Manager},
    sys::{self, Handle, Msg, wide},
};
use crate::{
    desk::{Desk, Woke},
    twain::{Call, Rc},
};
use sha2::{Digest, Sha256};
use std::{
    fmt::Write as _,
    sync::Arc,
    time::{Duration, Instant},
};

/// Before anything else on this thread: drivers expect a thread for windows, and nobody would see a box of Windows behind the browser.
pub fn prepare() {
    // SAFETY: once, at the start, on the thread that later talks to the source.
    unsafe {
        sys::SetErrorMode(sys::SEM_NO_BOXES);
        sys::CoInitializeEx(std::ptr::null(), sys::COINIT_APARTMENTTHREADED);
    }
}

/// Our own window. It is never shown; sources need one as the parent of theirs, and orders wake the thread through it.
#[derive(Debug)]
pub struct Window(Handle);

impl Window {
    /// On the thread that is to talk to the source.
    pub fn new() -> Option<Window> {
        let (class, name) = (wide("STATIC"), wide("Open PMS sensor part"));
        let none = std::ptr::null_mut();
        // SAFETY: the texts are ended by 0 and live during the call, and the class is one of Windows.
        let window = unsafe {
            let module = sys::GetModuleHandleW(std::ptr::null());
            sys::CreateWindowExW(
                sys::WS_EX_TOOLWINDOW,
                class.as_ptr(),
                name.as_ptr(),
                sys::WS_POPUP,
                0,
                0,
                0,
                0,
                none,
                none,
                module,
                std::ptr::null(),
            )
        };
        (!window.is_null()).then_some(Window(window))
    }

    /// For the source, and for those who want to wake this thread.
    pub fn handle(&self) -> Handle {
        self.0
    }
}

impl Drop for Window {
    fn drop(&mut self) {
        // SAFETY: made by this thread, and destroyed once.
        unsafe { sys::DestroyWindow(self.0) };
    }
}

/// The real computer.
#[derive(Debug)]
pub struct WinDesk {
    manager: Manager,
    window: Window,
    mail: Arc<Mail>,
    start: Instant,
    /// Held until the program ends; Windows gives it back then.
    lock: Option<Handle>,
}

impl WinDesk {
    /// On the thread that made the window.
    pub fn new(window: Window, entry: Option<Entry>, link: &Link) -> WinDesk {
        let manager = Manager::new(entry, window.handle(), link.inside());
        WinDesk { manager, window, mail: link.mail(), start: Instant::now(), lock: None }
    }
}

/// The name of a source's lock: one in each Windows session. A program that wants to know whether the source is in use takes the same.
pub(super) fn lock_name(source: &str) -> String {
    Sha256::digest(source.as_bytes()).iter().take(16).fold("Local\\OpenPMS-TWAIN-".to_owned(), |mut name, byte| {
        let _ = write!(name, "{byte:02x}");
        name
    })
}

impl Desk for WinDesk {
    type Message = Msg;

    fn call(&mut self, call: Call<'_>) -> Rc {
        self.manager.call(call)
    }

    fn event(&mut self, message: Option<&Msg>) -> (Rc, u16) {
        self.manager.event(message.unwrap_or(&Msg::empty(self.window.handle())))
    }

    fn take(&mut self, wait: Option<Duration>) -> Woke<Msg> {
        let until = wait.map(|wait| Instant::now() + wait);
        loop {
            // First, as the source's own loop of messages may have swallowed the one that says so.
            if self.mail.has_news() {
                return Woke::Order;
            }
            let mut message = Msg::empty(std::ptr::null_mut());
            // SAFETY: it writes one message.
            if unsafe { sys::PeekMessageW(&mut message, std::ptr::null_mut(), 0, 0, sys::PM_REMOVE) } != 0 {
                if message.message == sys::WM_QUIT {
                    return Woke::Quit(message.wparam as i32);
                }
                if message.window == self.window.handle() && message.message == sys::WM_ORDER {
                    continue;
                }
                return Woke::Message(message);
            }
            let milliseconds = match until.map(|until| until.saturating_duration_since(Instant::now())) {
                None => sys::INFINITE,
                Some(Duration::ZERO) => return Woke::Nothing,
                // At least one, so that it doesn't turn in circles.
                Some(left) => (left.as_millis() as u32).clamp(1, 3_600_000),
            };
            // SAFETY: no handles, only messages.
            let woke = unsafe { sys::MsgWaitForMultipleObjectsEx(0, std::ptr::null(), milliseconds, sys::QS_ALLINPUT, sys::MWMO_INPUTAVAILABLE) };
            if woke == sys::WAIT_FAILED {
                std::thread::sleep(Duration::from_millis(50));
            }
        }
    }

    fn is_own(&self, message: &Msg) -> bool {
        message.window == self.window.handle()
    }

    fn dispatch(&mut self, message: &Msg) {
        // SAFETY: a message that came from Windows just now.
        unsafe {
            sys::TranslateMessage(message);
            sys::DispatchMessageW(message);
        }
    }

    fn quit_again(&mut self, code: i32) {
        // SAFETY: it only marks this thread's queue.
        unsafe { sys::PostQuitMessage(code) };
    }

    fn now(&self) -> Duration {
        self.start.elapsed()
    }

    fn lock(&mut self, source: &str) -> bool {
        if self.lock.is_none() {
            let name = wide(&lock_name(source));
            // SAFETY: the name is ended by 0.
            let lock = unsafe { sys::CreateMutexW(std::ptr::null(), 0, name.as_ptr()) };
            if lock.is_null() {
                return false;
            }
            // SAFETY: the handle is open. One that a dead program left behind is ours as well.
            if !matches!(unsafe { sys::WaitForSingleObject(lock, 0) }, 0 | sys::WAIT_ABANDONED) {
                // SAFETY: open, and not used again.
                unsafe { sys::CloseHandle(lock) };
                return false;
            }
            self.lock = Some(lock);
        }
        true
    }
}
