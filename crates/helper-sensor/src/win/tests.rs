// SPDX-License-Identifier: AGPL-3.0-or-later
//! What the plays of the made-up source don't reach: sizes in memory, handles that lie, and the real messages and pipes of Windows.
use super::{
    desk::{WinDesk, Window, lock_name},
    fake::{server, wait_for_client},
    layout::*,
    link::connect,
    manager::Manager,
    memory::{Memory, Read, readable},
    sys::{self, Handle, Msg},
};
use crate::{
    desk::{Desk, Heard, Pipe, Woke},
    twain::{Call, Native, Rc},
};
use helper_protocol::pipe::{Beat, FromPart, Hello, StopWhy, ToPart, VERSION};
use std::{
    ffi::c_void,
    fs::File,
    io,
    mem::offset_of,
    sync::atomic::{AtomicU32, Ordering},
    thread,
    time::{Duration, Instant},
};

/// Against the sizes of the specification's own header, compiled for both bitnesses.
#[test]
fn the_structures_lie_as_twain_wants_them() {
    let pick = |small: usize, large: usize| if cfg!(target_pointer_width = "32") { small } else { large };
    assert_eq!((size_of::<Version>(), size_of::<Identity>(), size_of::<Pending>(), size_of::<Status>()), (42, 156, 6, 4));
    assert_eq!((size_of::<ImageInfo>(), size_of::<BufferSizes>()), (42, 12));
    assert_eq!(size_of::<UserInterface>(), pick(8, 12));
    assert_eq!(size_of::<Event>(), pick(6, 10));
    assert_eq!(size_of::<StatusText>(), pick(12, 16));
    assert_eq!(size_of::<Capability>(), pick(8, 12));
    assert_eq!(size_of::<MemoryTransfer>(), pick(38, 42));
    assert_eq!(size_of::<Item>(), pick(12, 16));
    assert_eq!(size_of::<EntryPoint>(), pick(24, 44));
    assert_eq!((offset_of!(Identity, groups), offset_of!(Identity, name)), (50, 122));
    assert_eq!((offset_of!(ImageInfo, bits), offset_of!(ImageInfo, compression)), (18, 40));
    assert_eq!((offset_of!(MemoryTransfer, written), offset_of!(MemoryTransfer, memory)), (22, 34));
    assert_eq!((size_of::<Msg>(), offset_of!(Msg, message), offset_of!(Msg, wparam)), (pick(28, 48), pick(4, 8), pick(8, 16)));
    assert_eq!(size_of::<sys::Region>(), pick(28, 48));
    assert_eq!(size_of::<sys::Overlapped>(), pick(20, 32));
}

#[test]
fn a_text_of_a_driver_ends_where_its_place_ends() {
    assert_eq!(read(&write("Example Sensor")), "Example Sensor");
    assert_eq!(read(&[b'x'; 34]).len(), 34, "without an end");
    assert_eq!(read(&write(&"y".repeat(50))).len(), 32);
    assert_eq!(Fix { whole: 1270, fraction: 32768 }.to_f64(), 1270.5);
}

#[test]
fn memory_is_read_only_as_far_as_it_goes() {
    let bytes = [7u8; 100];
    assert_eq!(readable(bytes.as_ptr().cast(), 100), 100);
    assert_eq!(readable(std::ptr::null(), 100), 0);
    assert_eq!(readable(usize::MAX as *const c_void, 100), 0);
    let handle = Memory::Global.allocate(&bytes).expect("memory");
    // SAFETY: a handle of Windows.
    let size = unsafe { sys::GlobalSize(handle) };
    let Read::Bytes(read) = Memory::Global.take(handle, usize::MAX, false) else { panic!("readable") };
    assert_eq!((read.len(), &read[..100]), (size, bytes.as_slice()), "not past the block, whatever is asked for");
    assert!(matches!(Memory::Global.take(std::ptr::null_mut(), 10, false), Read::Nothing));
}

/// A bitmap whose header announces more than there is, or more than any X-ray has.
#[test]
fn a_bitmap_that_lies_about_its_size() {
    static KIND: AtomicU32 = AtomicU32::new(0);
    unsafe extern "system" fn entry(_: *mut c_void, _: *mut c_void, dg: u32, _: u16, _: u16, data: *mut c_void) -> u16 {
        if dg != 2 {
            return 0;
        }
        let bytes = match KIND.load(Ordering::Relaxed) {
            0 => crate::sim::bitmap::header(4000, 4000, 8, 0, 0.0),
            1 => crate::sim::bitmap::header(9000, 4000, 8, 0, 0.0),
            _ => vec![1, 2, 3],
        };
        // SAFETY: a pointer to a handle.
        unsafe { data.cast::<Handle>().write_unaligned(Memory::Global.allocate(&bytes).unwrap_or(std::ptr::null_mut())) };
        Rc::TRANSFER_DONE.0
    }
    let mut manager = Manager::new(Some(entry), std::ptr::null_mut(), Default::default());
    let mut take = |kind| {
        KIND.store(kind, Ordering::Relaxed);
        let mut native = None;
        assert_eq!(manager.call(Call::NativeTransfer(&mut native)), Rc::TRANSFER_DONE);
        native
    };
    assert!(matches!(take(0), Some(Native::Bytes(bytes)) if bytes.len() < 100), "what is there, and no more");
    assert_eq!(take(1), Some(Native::TooLarge(9000, 4000, 8)));
    assert_eq!(take(2), Some(Native::Unreadable));
}

// -------------------------------------------------------------------- pipes and messages

fn hello() -> FromPart {
    FromPart::Hello(Hello { version: VERSION, process: std::process::id(), bits: 64, manager: None })
}

fn is_beat(said: &FromPart) -> bool {
    matches!(said, FromPart::Beat(_))
}

/// The next word that isn't a sign of life.
fn hear(pipe: &mut File) -> FromPart {
    loop {
        let (_, said) = FromPart::read(pipe).expect("a word");
        if !is_beat(&said) {
            return said;
        }
    }
}

#[test]
fn orders_wake_the_thread_and_the_end_is_heard_once() {
    let (name, mut pipe) = server();
    let window = Window::new().expect("a window");
    let mut link = connect(&name, std::process::id(), window.handle()).expect("connected");
    let mut desk = WinDesk::new(window, None, &link);
    assert!(matches!(desk.take(Some(Duration::from_millis(30))), Woke::Nothing));
    link.say(0, hello());
    assert_eq!(hear(&mut pipe), hello());
    let helper = thread::spawn(move || {
        thread::sleep(Duration::from_millis(100));
        ToPart::Stop(StopWhy::Person).write(3, &mut pipe).expect("written");
        pipe
    });
    // The queue may hold messages of Windows' own.
    let mut wait = |link: &mut super::Link| {
        let until = Instant::now() + Duration::from_secs(20);
        while Instant::now() < until {
            match desk.take(Some(Duration::from_secs(20))) {
                Woke::Order => return link.next(),
                Woke::Message(message) => desk.dispatch(&message),
                other => panic!("{other:?}"),
            }
        }
        panic!("never woken")
    };
    assert!(matches!(wait(&mut link), Heard::Order(3, ToPart::Stop(StopWhy::Person))));
    drop(helper.join().expect("written"));
    assert!(matches!(wait(&mut link), Heard::Gone));
    assert!(!link.mail().has_news(), "or a source that is still finishing would be asked without a pause");
}

/// A source that waits in a loop of its own takes every message of the thread, also the one that says "an order is here".
#[test]
fn an_order_is_heard_though_the_source_swallowed_its_message() {
    let (name, mut pipe) = server();
    let window = Window::new().expect("a window");
    let link = connect(&name, std::process::id(), window.handle()).expect("connected");
    let mut desk = WinDesk::new(window, None, &link);
    ToPart::List.write(0, &mut pipe).expect("written");
    let until = Instant::now() + Duration::from_secs(1);
    while Instant::now() < until {
        let mut message = Msg::empty(std::ptr::null_mut());
        // SAFETY: as a source's own loop does.
        unsafe { sys::PeekMessageW(&mut message, std::ptr::null_mut(), 0, 0, sys::PM_REMOVE) };
        thread::sleep(Duration::from_millis(5));
    }
    assert!(matches!(desk.take(Some(Duration::from_secs(5))), Woke::Order));
}

/// Two things at once over one pipe: the thread that reads waits for the helper, and the other one writes an image meanwhile.
#[test]
fn a_large_image_goes_out_while_nothing_comes_in() {
    use helper_protocol::pipe::{Data, MAX_DATA};
    let (name, mut pipe) = server();
    let window = Window::new().expect("a window");
    let mut link = connect(&name, std::process::id(), window.handle()).expect("connected");
    let ending = link.ending();
    let helper = thread::spawn(move || {
        let mut count = 0;
        while count < 30 * MAX_DATA {
            count += if let FromPart::Data(data) = FromPart::read(&mut pipe).expect("a word").1 { data.bytes.len() } else { 0 };
        }
        count
    });
    link.say(0, hello());
    for i in 0..30 {
        link.say(1, FromPart::Data(Data { image: 1, offset: i * MAX_DATA as u64, bytes: vec![5; MAX_DATA] }));
    }
    drop(link);
    ending.wait();
    drop(window);
    assert_eq!(helper.join().expect("read"), 30 * MAX_DATA, "the last words go out after the link is dropped");
}

#[test]
fn the_sign_of_life_says_when_the_thread_takes_no_messages() {
    let (name, mut pipe) = server();
    let window = Window::new().expect("a window");
    let mut link = connect(&name, std::process::id(), window.handle()).expect("connected");
    let inside = link.inside();
    let mut desk = WinDesk::new(window, None, &link);
    link.say(0, hello());
    let beats = thread::spawn(move || {
        let mut beats = Vec::new();
        loop {
            match FromPart::read(&mut pipe).expect("a word").1 {
                FromPart::Beat(beat) => beats.push(beat),
                FromPart::Log(_) => return beats,
                _ => {}
            }
        }
    });
    // It waits for messages, as the part does and as a source's own window does.
    let until = Instant::now() + Duration::from_millis(2500);
    while Instant::now() < until {
        if let Woke::Message(message) = desk.take(Some(Duration::from_millis(100))) {
            desk.dispatch(&message);
        }
    }
    // It is stuck in a call.
    *inside.lock().expect("free") = Some(("enable", Instant::now()));
    thread::sleep(Duration::from_millis(4500));
    *inside.lock().expect("free") = None;
    link.say(0, FromPart::Log("the end".to_owned()));
    let beats: Vec<Beat> = beats.join().expect("read");
    // Every second, also while the thread is stuck, as it is while a source opens.
    assert!(beats.len() >= 6, "{beats:?}");
    assert!(beats[..2].iter().all(|b| b.unanswered <= 1 && b.inside.is_none()), "{beats:?}");
    let stuck = beats.iter().map(|b| b.unanswered).max();
    assert!(stuck >= Some(2), "{beats:?}");
    assert!(beats.iter().any(|b| b.inside.as_ref().is_some_and(|i| i.call == "enable" && i.seconds >= 2)), "{beats:?}");
}

#[test]
fn another_program_at_the_end_of_the_pipe_is_refused() {
    let (name, _pipe) = server();
    let window = Window::new().expect("a window");
    let refused = connect(&name, std::process::id() + 1, window.handle()).expect_err("refused");
    assert_eq!(refused.kind(), io::ErrorKind::PermissionDenied);
    assert!(connect("openpms-sensor-test-none", 1, window.handle()).is_err());
}

#[test]
fn messages_for_others_and_quit_come_through() {
    let (name, _pipe) = server();
    let (window, other) = (Window::new().expect("a window"), Window::new().expect("another"));
    let link = connect(&name, std::process::id(), window.handle()).expect("connected");
    let mut desk = WinDesk::new(window, None, &link);
    // SAFETY: an open window of this thread.
    unsafe { sys::PostMessageW(other.handle(), 0x8001, 5, 6) };
    let found = (0..50).find_map(|_| match desk.take(Some(Duration::from_millis(50))) {
        Woke::Message(m) if m.message == 0x8001 => Some((m.window == other.handle(), desk.is_own(&m), m.wparam)),
        _ => None,
    });
    assert_eq!(found, Some((true, false, 5)));
    desk.quit_again(9);
    assert!((0..50).any(|_| matches!(desk.take(Some(Duration::from_millis(50))), Woke::Quit(9))));
}

/// Another thread stands for another program: Windows gives a lock to a thread.
#[test]
fn one_program_at_a_time_has_a_source() {
    let try_lock = |name: String| {
        thread::spawn(move || {
            let (pipe_name, _pipe) = server();
            let window = Window::new().expect("a window");
            let link = connect(&pipe_name, std::process::id(), window.handle()).expect("connected");
            WinDesk::new(window, None, &link).lock(&name)
        })
        .join()
        .expect("tried")
    };
    let (pipe_name, _pipe) = server();
    let window = Window::new().expect("a window");
    let link = connect(&pipe_name, std::process::id(), window.handle()).expect("connected");
    let mut desk = WinDesk::new(window, None, &link);
    let source = format!("Example Sensor {}", std::process::id());
    assert!(desk.lock(&source) && desk.lock(&source));
    assert!(!try_lock(source.clone()));
    assert!(try_lock(format!("{source} B")));
    assert_eq!(lock_name("Example Sensor"), lock_name("Example Sensor"));
    assert!(lock_name("A\\B").starts_with("Local\\OpenPMS-TWAIN-"), "a name of a source can't lead elsewhere");
}

#[test]
fn a_part_without_a_manager_says_so() {
    use helper_protocol::pipe::CannotOpen;
    let (name, mut pipe) = server();
    let part = thread::spawn(move || {
        let window = Window::new().expect("a window");
        let link = connect(&name, std::process::id(), window.handle()).expect("connected");
        let desk = WinDesk::new(window, None, &link);
        let FromPart::Hello(hello) = hello() else { unreachable!() };
        crate::part::Part::new(desk, link, hello).run();
    });
    wait_for_client(&pipe);
    assert_eq!(hear(&mut pipe), hello());
    ToPart::List.write(0, &mut pipe).expect("written");
    assert!(matches!(hear(&mut pipe), FromPart::Sources(Err(reason)) if reason.why == CannotOpen::NoManager));
    ToPart::Close.write(0, &mut pipe).expect("written");
    part.join().expect("ended by itself");
}
