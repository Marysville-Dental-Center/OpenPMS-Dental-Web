// SPDX-License-Identifier: AGPL-3.0-or-later
//! The made-up manager and source behind the real function of a manager, with the real structures, pointers and handles. So each play of the made-up
//! source runs through [`Manager`] too, in the program's own bitness. A block of memory ends right where Windows allows no more reading, so that one
//! byte too many ends the test; each handle must be given back once.
use super::{
    layout::{self, Plain, read, write},
    manager::Manager,
    sys::{self, Handle, Msg},
};
use crate::{
    capability::Container,
    desk::{Desk, Woke},
    sim::SimDesk,
    twain::{BufferSizes, Call, Identity, ImageInfo, Item, ItemValue, Native, Rc, Strip, group, msg},
};
use std::{
    cell::RefCell,
    collections::HashMap,
    ffi::c_void,
    fs::File,
    os::windows::io::{AsRawHandle, FromRawHandle},
    sync::atomic::{AtomicU32, Ordering},
    time::Duration,
};

/// Our window's and somebody else's, in the made-up messages. Nobody looks at them.
const OWN: Handle = 0x10 as Handle;
const FOREIGN: Handle = 0x20 as Handle;
const PAGE: usize = 4096;

#[link(name = "kernel32")]
unsafe extern "system" {
    fn VirtualAlloc(address: *mut c_void, size: usize, kind: u32, protect: u32) -> *mut c_void;
    fn VirtualFree(address: *mut c_void, size: usize, kind: u32) -> i32;
    fn CreateNamedPipeW(name: *const u16, open: u32, mode: u32, most: u32, out: u32, into: u32, time: u32, security: *const c_void) -> Handle;
    fn ConnectNamedPipe(pipe: Handle, overlapped: *mut sys::Overlapped) -> i32;
}

/// The helper's end of a pipe, and its name. Reading and writing it at the same time isn't needed in a test.
pub fn server() -> (String, File) {
    static COUNT: AtomicU32 = AtomicU32::new(0);
    let name = format!("openpms-sensor-test-{}-{}", std::process::id(), COUNT.fetch_add(1, Ordering::Relaxed));
    let path = sys::wide(&format!(r"\\.\pipe\{name}"));
    // SAFETY: the name is ended by 0; both directions, bytes, one end, nobody from another computer.
    let pipe = unsafe { CreateNamedPipeW(path.as_ptr(), 3, 8, 1, 1 << 16, 1 << 16, 0, std::ptr::null()) };
    // SAFETY: a new handle that nobody else has.
    (name, unsafe { File::from_raw_handle(pipe) })
}

/// Until somebody has opened the other end.
pub fn wait_for_client(pipe: &File) {
    // SAFETY: an open pipe; if the other end is there already, it says so as an error.
    unsafe { ConnectNamedPipe(pipe.as_raw_handle(), std::ptr::null_mut()) };
}

struct Block {
    pages: *mut c_void,
    start: *mut u8,
    size: usize,
    locks: u32,
}

#[derive(Default)]
struct Behind {
    desk: Option<SimDesk>,
    has_own_memory: bool,
    blocks: HashMap<usize, Block>,
    count: usize,
    faults: Vec<String>,
}

thread_local! {
    static BEHIND: RefCell<Behind> = RefCell::default();
}

fn fault(what: impl Into<String>) {
    BEHIND.with_borrow_mut(|b| b.faults.push(what.into()));
}

unsafe extern "system" fn allocate(size: u32) -> Handle {
    let size = size as usize;
    let pages = size.div_ceil(PAGE).max(1) * PAGE;
    // SAFETY: new memory: one page more is reserved than can be used.
    let start = unsafe {
        let all = VirtualAlloc(std::ptr::null_mut(), pages + PAGE, 0x2000, 1);
        VirtualAlloc(all, pages, 0x1000, 4)
    };
    assert!(!start.is_null());
    // SAFETY: still within the pages.
    let block = Block { pages: start, start: unsafe { start.cast::<u8>().add(pages - size) }, size, locks: 0 };
    BEHIND.with_borrow_mut(|b| {
        // Not an address: whoever takes it for one falls.
        b.count += 1;
        b.blocks.insert(b.count, block);
        b.count as Handle
    })
}

unsafe extern "system" fn free(handle: Handle) {
    match BEHIND.with_borrow_mut(|b| b.blocks.remove(&(handle as usize))) {
        Some(block) => {
            if block.locks != 0 {
                fault("a locked handle was given back");
            }
            // SAFETY: made by `allocate`, and nobody has it any more.
            unsafe { VirtualFree(block.pages, 0, 0x8000) };
        }
        None => fault("a handle was given back that isn't there"),
    }
}

unsafe extern "system" fn lock(handle: Handle) -> *mut c_void {
    BEHIND.with_borrow_mut(|b| match b.blocks.get_mut(&(handle as usize)) {
        Some(block) => {
            block.locks += 1;
            block.start.cast()
        }
        None => std::ptr::null_mut(),
    })
}

unsafe extern "system" fn unlock(handle: Handle) {
    BEHIND.with_borrow_mut(|b| {
        if let Some(block) = b.blocks.get_mut(&(handle as usize)) {
            block.locks = block.locks.saturating_sub(1);
        }
    });
}

/// A handle from the source to the application.
fn hand_over(bytes: &[u8]) -> Handle {
    if BEHIND.with_borrow(|b| b.has_own_memory) {
        // SAFETY: a new block of this size.
        unsafe {
            let handle = allocate(bytes.len() as u32);
            std::ptr::copy_nonoverlapping(bytes.as_ptr(), lock(handle).cast(), bytes.len());
            unlock(handle);
            handle
        }
    } else {
        // SAFETY: as above.
        unsafe {
            let handle = sys::GlobalAlloc(sys::GHND, bytes.len().max(1));
            std::ptr::copy_nonoverlapping(bytes.as_ptr(), sys::GlobalLock(handle).cast(), bytes.len());
            sys::GlobalUnlock(handle);
            handle
        }
    }
}

/// What the application gave the source to read.
fn look_at(handle: Handle) -> Vec<u8> {
    let (place, size) = if BEHIND.with_borrow(|b| b.has_own_memory) {
        BEHIND.with_borrow(|b| b.blocks.get(&(handle as usize)).map_or((std::ptr::null(), 0), |b| (b.start.cast_const(), b.size)))
    } else {
        // SAFETY: a handle of Windows that the application holds.
        unsafe { (sys::GlobalLock(handle).cast_const().cast(), sys::GlobalSize(handle)) }
    };
    if place.is_null() {
        fault("a capability without its container");
        return Vec::new();
    }
    // SAFETY: the block has this size.
    unsafe { std::slice::from_raw_parts(place, size) }.to_vec()
}

fn raw_identity(identity: &Identity) -> layout::Identity {
    let mut raw = layout::Identity::zeroed();
    raw.id = identity.id;
    raw.version = layout::Version { major: identity.version.0, minor: identity.version.1, text: write(&identity.version_text), ..Plain::zeroed() };
    (raw.maker, raw.name) = (write(&identity.maker), write(&identity.name));
    raw
}

/// The manager's function.
unsafe extern "system" fn entry(app: *mut c_void, dest: *mut c_void, dg: u32, dat: u16, message: u16, data: *mut c_void) -> u16 {
    let desk = BEHIND.with_borrow(|b| b.desk.as_ref().map(|d| SimDesk(d.0.clone())));
    let Some(mut desk) = desk else { return 1 };
    // SAFETY: both point to identities of the application, which outlive the call.
    let (app, dest) = unsafe { (&mut *app.cast::<layout::Identity>(), dest.cast::<layout::Identity>().as_ref()) };
    if { app.groups } & (group::APP2 | 3) != group::APP2 | 3 {
        fault("the application doesn't say that it is one of version 2");
    }
    let is_about_source = dest.is_some();
    /// The structure behind a call.
    macro_rules! at {
        ($type:ty) => {
            // SAFETY: the specification's structure for this call, which the application gave.
            unsafe { &mut *data.cast::<$type>() }
        };
    }
    let rc = match (dg, dat, message) {
        (1, 0x0004, 0x0301 | 0x0302) => {
            // SAFETY: a pointer to the window's handle.
            if unsafe { *data.cast::<Handle>() } != OWN {
                fault("the manager was opened with another window");
            }
            if message == 0x0301 {
                let rc = desk.call(Call::OpenManager);
                if BEHIND.with_borrow(|b| b.has_own_memory) {
                    app.groups |= group::MANAGER2;
                }
                rc
            } else {
                desk.call(Call::CloseManager)
            }
        }
        (1, 0x0403, msg::GET) => {
            let point = at!(layout::EntryPoint);
            if { point.size } as usize != size_of::<layout::EntryPoint>() {
                fault("the entry point's size isn't filled in");
            }
            (point.allocate, point.free, point.lock, point.unlock) =
                (allocate as *const () as usize, free as *const () as usize, lock as *const () as usize, unlock as *const () as usize);
            Rc::SUCCESS
        }
        (1, 0x0003, 0x0004 | 0x0005 | 0x0401) => {
            let raw = at!(layout::Identity);
            let mut identity = Identity { name: read(&{ raw.name }), id: raw.id, ..Identity::default() };
            let rc = desk.call(match message {
                0x0004 => Call::FirstSource(&mut identity),
                0x0005 => Call::NextSource(&mut identity),
                _ => Call::OpenSource(&mut identity),
            });
            if rc == Rc::SUCCESS {
                if message == 0x0401 {
                    raw.name = write(&identity.name);
                } else {
                    *raw = raw_identity(&identity);
                }
            }
            rc
        }
        (1, 0x0003, 0x0402) => desk.call(Call::CloseSource),
        (1, 0x0008, msg::GET) => {
            let status = at!(layout::Status);
            let (mut code, mut more) = (0, 0);
            let rc = desk.call(Call::Status { of_source: is_about_source, code: &mut code, data: &mut more });
            (status.code, status.data) = (code, more);
            rc
        }
        _ if !is_about_source => {
            fault(format!("a call for the source went to the manager: {dat:#x}"));
            Rc::FAILURE
        }
        (1, 0x0011, msg::GET) => {
            let status = at!(layout::StatusText);
            let (mut text, Status { code, data }) = (Vec::new(), status.status.into());
            let rc = desk.call(Call::StatusText { code, data, text: &mut text });
            text.push(0);
            (status.size, status.text) = (text.len() as u32, hand_over(&text));
            rc
        }
        (1, 0x0001, msg::SET) => {
            let raw = at!(layout::Capability);
            let mut container = Container { kind: raw.kind, bytes: look_at(raw.container) };
            desk.call(Call::Capability { message, number: raw.number, container: &mut container })
        }
        (1, 0x0001, _) => {
            let raw = at!(layout::Capability);
            let mut container = Container::default();
            let rc = desk.call(Call::Capability { message, number: raw.number, container: &mut container });
            if rc == Rc::SUCCESS {
                (raw.kind, raw.container) = (container.kind, hand_over(&container.bytes));
            } else {
                // What a driver leaves behind after a failure is nothing to be given back.
                raw.container = 0x7fff_0000 as Handle;
            }
            rc
        }
        (1, 0x0009, 0x0501 | 0x0502) => {
            let raw = at!(layout::UserInterface);
            if { raw.parent } != OWN {
                fault("the source was given another window as its parent");
            }
            let window = { raw.show } != 0;
            desk.call(if message == 0x0502 { Call::Enable { window } } else { Call::Disable { window } })
        }
        (1, 0x0002, 0x0601) => {
            let raw = at!(layout::Event);
            // SAFETY: the message that the application shows.
            let (window, number) = unsafe { ((*raw.message).window, (*raw.message).message) };
            let (rc, reported) = desk.event((number != sys::WM_NULL).then_some(&(window == OWN)));
            raw.reported = reported;
            rc
        }
        (1, 0x000d, msg::GET) => {
            let mut code = 0;
            let rc = desk.call(Call::DeviceEvent(&mut code));
            // SAFETY: the structure of 294 bytes that the application made room for.
            unsafe {
                data.cast::<u8>().write_bytes(0x5a, 294);
                data.cast::<u32>().write_unaligned(code);
            }
            rc
        }
        (1, 0x0005, msg::GET | 0x0701 | 0x0007) => {
            let mut count = 0;
            let rc = desk.call(match message {
                msg::GET => Call::Pending(&mut count),
                0x0701 => Call::EndTransfer(&mut count),
                _ => Call::ResetTransfers,
            });
            at!(layout::Pending).count = count as i16;
            rc
        }
        (1, 0x0006, msg::GET) => {
            let mut sizes = BufferSizes::default();
            let rc = desk.call(Call::BufferSizes(&mut sizes));
            *at!(layout::BufferSizes) = layout::BufferSizes { min: sizes.min, max: sizes.max, preferred: sizes.preferred };
            rc
        }
        (2, 0x0101, msg::GET) => {
            let mut info = ImageInfo::default();
            let rc = desk.call(Call::ImageInfo(&mut info));
            let fix = |value: f64| layout::Fix { whole: value as i16, fraction: (value.fract() * 65536.0) as u16 };
            let mut bits = [0; 8];
            bits[0] = info.bits_per_sample;
            *at!(layout::ImageInfo) = layout::ImageInfo {
                x_resolution: fix(info.dpi.0),
                y_resolution: fix(info.dpi.1),
                width: info.width,
                height: info.height,
                samples: info.samples,
                bits,
                bits_per_pixel: info.bits_per_pixel,
                planar: info.is_planar.into(),
                pixel_type: info.pixel_type,
                compression: info.compression,
            };
            rc
        }
        (2, 0x0103, msg::GET) => {
            let raw = at!(layout::MemoryTransfer);
            if { raw.flags } != 9 {
                fault("the buffer isn't given as a pointer of the application");
            }
            // SAFETY: the buffer that the application gave, with its size.
            let buffer = unsafe { std::slice::from_raw_parts_mut(raw.memory, raw.length as usize) };
            let mut strip = Strip::UNSAID;
            let rc = desk.call(Call::MemoryTransfer { buffer, strip: &mut strip });
            (raw.compression, raw.bytes_per_row, raw.columns, raw.rows) = (strip.compression, strip.bytes_per_row, strip.columns, strip.rows);
            (raw.x, raw.y, raw.written) = (strip.x, strip.y, strip.written);
            rc
        }
        (2, 0x0104, msg::GET) => {
            let mut native = None;
            let rc = desk.call(Call::NativeTransfer(&mut native));
            let handle = if let Some(Native::Bytes(bytes)) = native { hand_over(&bytes) } else { std::ptr::null_mut() };
            // SAFETY: a pointer to a handle.
            unsafe { data.cast::<Handle>().write_unaligned(handle) };
            rc
        }
        (2, 0x010b, msg::GET) => {
            // SAFETY: a number and so many items behind it.
            let raws = unsafe {
                let count = data.cast::<u32>().read_unaligned() as usize;
                std::slice::from_raw_parts_mut(data.cast::<u8>().add(4).cast::<layout::Item>(), count)
            };
            let mut items: Vec<Item> = raws.iter().map(|raw| Item::asked(raw.id)).collect();
            let rc = desk.call(Call::Describe(&mut items));
            for (raw, item) in raws.iter_mut().zip(items) {
                raw.rc = item.rc.0;
                (raw.kind, raw.count, raw.value) = match item.value {
                    ItemValue::Number(number) => (4, 1, number as usize),
                    ItemValue::Bytes(bytes) => (0x0f, 1, hand_over(&bytes) as usize),
                    // Nothing that may be touched.
                    ItemValue::None => (0x0f, 1, 0x7fff_0000),
                };
            }
            rc
        }
        other => {
            fault(format!("a call that isn't known: {other:x?}"));
            Rc::FAILURE
        }
    };
    rc.0
}

/// A status in plain numbers.
struct Status {
    code: u16,
    data: u16,
}

impl From<layout::Status> for Status {
    fn from(raw: layout::Status) -> Status {
        Status { code: raw.code, data: raw.data }
    }
}

/// The made-up computer, with its calls through the real structures.
pub struct RawDesk {
    sim: SimDesk,
    manager: Manager,
}

impl RawDesk {
    /// `has_own_memory`: the manager is of version 2 and gives out its own memory.
    pub fn new(sim: SimDesk, has_own_memory: bool) -> RawDesk {
        BEHIND.set(Behind { desk: Some(SimDesk(sim.0.clone())), has_own_memory, ..Behind::default() });
        RawDesk { sim, manager: Manager::new(Some(entry), OWN, Default::default()) }
    }

    /// At the end: what went wrong here, and how many handles weren't given back.
    pub fn end() -> (Vec<String>, usize) {
        let behind = BEHIND.take();
        (behind.faults, behind.blocks.len())
    }
}

impl Desk for RawDesk {
    type Message = bool;

    fn call(&mut self, call: Call<'_>) -> Rc {
        self.manager.call(call)
    }

    fn event(&mut self, message: Option<&bool>) -> (Rc, u16) {
        let window = if message.is_none_or(|is_own| *is_own) { OWN } else { FOREIGN };
        // Any number but that of the empty one.
        let number = if message.is_some() { 0x400 } else { sys::WM_NULL };
        self.manager.event(&Msg { message: number, ..Msg::empty(window) })
    }

    fn take(&mut self, wait: Option<Duration>) -> Woke<bool> {
        self.sim.take(wait)
    }

    fn is_own(&self, message: &bool) -> bool {
        *message
    }

    fn dispatch(&mut self, message: &bool) {
        self.sim.dispatch(message);
    }

    fn quit_again(&mut self, code: i32) {
        self.sim.quit_again(code);
    }

    fn now(&self) -> Duration {
        self.sim.now()
    }

    fn lock(&mut self, source: &str) -> bool {
        self.sim.lock(source)
    }
}
