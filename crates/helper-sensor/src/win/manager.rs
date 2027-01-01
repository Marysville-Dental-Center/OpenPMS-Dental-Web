// SPDX-License-Identifier: AGPL-3.0-or-later
//! The TWAIN manager: each [`Call`] becomes one call of its only function, with the structure it wants.
use super::{
    layout::{self, Plain, read, write},
    memory::{Memory, Own, Read},
    sys::{self, Handle, Msg, wide},
};
use crate::{
    capability::{Container, MAX_BYTES, item_type},
    twain::{BufferSizes, Call, DONT_CARE16, DONT_CARE32, Identity, ImageInfo, Item, ItemValue, Native, Rc, Strip, group, item, msg},
};
use helper_protocol::pipe::{MAX_DESCRIPTION, MAX_PICTURE, MAX_TEXT, clean};
use std::{
    ffi::c_void,
    fmt,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, PoisonError},
    time::Instant,
};

/// The manager's only function.
pub type Entry = unsafe extern "system" fn(*mut c_void, *mut c_void, u32, u16, u16, *mut c_void) -> u16;

const CONTROL: u32 = group::CONTROL;
const IMAGE: u32 = group::IMAGE;

/// What a call is about.
mod about {
    pub const CAPABILITY: u16 = 0x0001;
    pub const EVENT: u16 = 0x0002;
    pub const IDENTITY: u16 = 0x0003;
    pub const PARENT: u16 = 0x0004;
    pub const PENDING: u16 = 0x0005;
    pub const BUFFER_SIZES: u16 = 0x0006;
    pub const STATUS: u16 = 0x0008;
    pub const USER_INTERFACE: u16 = 0x0009;
    pub const DEVICE_EVENT: u16 = 0x000d;
    pub const STATUS_TEXT: u16 = 0x0011;
    pub const IMAGE_INFO: u16 = 0x0101;
    pub const MEMORY_TRANSFER: u16 = 0x0103;
    pub const NATIVE_TRANSFER: u16 = 0x0104;
    pub const EXT_IMAGE_INFO: u16 = 0x010b;
    pub const ENTRY_POINT: u16 = 0x0403;
}

/// Messages that only this layer knows.
mod verb {
    pub const FIRST: u16 = 0x0004;
    pub const NEXT: u16 = 0x0005;
    pub const RESET: u16 = 0x0007;
    pub const OPEN_MANAGER: u16 = 0x0301;
    pub const CLOSE_MANAGER: u16 = 0x0302;
    pub const OPEN_SOURCE: u16 = 0x0401;
    pub const CLOSE_SOURCE: u16 = 0x0402;
    pub const DISABLE: u16 = 0x0501;
    pub const ENABLE: u16 = 0x0502;
    pub const PROCESS_EVENT: u16 = 0x0601;
    pub const END_TRANSFER: u16 = 0x0701;
}

/// The memory of a transfer is ours, and given as a pointer.
const OURS_AS_POINTER: u32 = 0x1 | 0x8;
/// An item that is a handle whatever its size.
const KIND_HANDLE: u16 = 0x000f;

/// In which call the thread of the source is, and since when. Read by the thread that gives the sign of life.
pub type Inside = Arc<Mutex<Option<(&'static str, Instant)>>>;

/// A manager that was found.
#[derive(Debug)]
pub struct Loaded {
    /// Its function.
    pub entry: Entry,
    /// For the first words to the helper.
    pub manager: helper_protocol::pipe::Manager,
}

/// Loads the manager of this program's bitness by its full path, so that none from another folder is taken: TWAINDSM.dll of the system, and for 32 bit
/// then the old one that came with Windows. It stays loaded until the program ends.
pub fn load() -> Option<Loaded> {
    let folder = |get: unsafe extern "system" fn(*mut u16, u32) -> u32| {
        let mut buffer = [0u16; 300];
        // SAFETY: the buffer has the size that is said.
        let length = unsafe { get(buffer.as_mut_ptr(), buffer.len() as u32) } as usize;
        (1..buffer.len()).contains(&length).then(|| PathBuf::from(String::from_utf16_lossy(&buffer[..length])))
    };
    // A 32-bit program sees the 32-bit one under the same name.
    let mut paths = vec![folder(sys::GetSystemDirectoryW)?.join("TWAINDSM.dll")];
    if cfg!(target_pointer_width = "32") {
        paths.push(folder(sys::GetSystemWindowsDirectoryW)?.join("twain_32.dll"));
    }
    paths.into_iter().filter(|p| p.is_file()).find_map(|path| {
        let name = wide(&path.to_string_lossy());
        // SAFETY: a full path in the folder of Windows, ended by 0.
        let module = unsafe { sys::LoadLibraryW(name.as_ptr()) };
        if module.is_null() {
            return None;
        }
        // SAFETY: the module is loaded and the name ended by 0.
        let entry = unsafe { sys::GetProcAddress(module, c"DSM_Entry".as_ptr().cast()) };
        if entry.is_null() {
            return None;
        }
        // SAFETY: TWAIN's specification gives this function this shape.
        let entry = unsafe { std::mem::transmute::<*const c_void, Entry>(entry) };
        let manager = helper_protocol::pipe::Manager { file: clean(&path.to_string_lossy(), MAX_TEXT), version: file_version(&path) };
        Some(Loaded { entry, manager })
    })
}

/// The version of a file, like 2.5.1.0; empty if it has none.
fn file_version(path: &Path) -> String {
    let name = wide(&path.to_string_lossy());
    // SAFETY: the name is ended by 0. The block has the size that is said, and the value lies in it as long as it lives; it is read only if it is as
    // large as the structure whose third and fourth number are the version.
    unsafe {
        let size = sys::GetFileVersionInfoSizeW(name.as_ptr(), std::ptr::null_mut());
        let mut block = vec![0u32; (size as usize).div_ceil(4)];
        let (mut value, mut length) = (std::ptr::null_mut(), 0);
        if size == 0
            || sys::GetFileVersionInfoW(name.as_ptr(), 0, size, block.as_mut_ptr().cast()) == 0
            || sys::VerQueryValueW(block.as_ptr().cast(), wide("\\").as_ptr(), &mut value, &mut length) == 0
            || length < 16
        {
            return String::new();
        }
        let [high, low] = [2, 3].map(|i| value.cast::<u32>().add(i).read_unaligned());
        format!("{}.{}.{}.{}", high >> 16, high & 0xffff, low >> 16, low & 0xffff)
    }
}

/// The manager and the source that is open in it.
pub struct Manager {
    entry: Option<Entry>,
    window: Handle,
    /// The manager and the source remember where these lie.
    app: Box<layout::Identity>,
    source: Box<layout::Identity>,
    listed: Vec<layout::Identity>,
    memory: Memory,
    inside: Inside,
}

impl fmt::Debug for Manager {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Manager").field("window", &self.window).finish_non_exhaustive()
    }
}

/// A source's identity in plain words.
fn named(raw: &layout::Identity) -> Identity {
    let version = raw.version;
    Identity {
        id: raw.id,
        version: (version.major, version.minor),
        version_text: read(&version.text),
        groups: raw.groups,
        maker: read(&raw.maker),
        family: read(&raw.family),
        name: read(&raw.name),
    }
}

impl Manager {
    /// With the manager's function, if there is one, and our own window.
    pub fn new(entry: Option<Entry>, window: Handle, inside: Inside) -> Manager {
        let mut app = Box::new(layout::Identity::zeroed());
        let (major, minor) = (env!("CARGO_PKG_VERSION_MAJOR").parse().unwrap_or(0), env!("CARGO_PKG_VERSION_MINOR").parse().unwrap_or(0));
        // 13 and 1: English and the USA.
        app.version = layout::Version { major, minor, language: 13, country: 1, text: write(env!("CARGO_PKG_VERSION")) };
        (app.protocol_major, app.protocol_minor) = (2, 4);
        app.groups = group::APP2 | CONTROL | IMAGE;
        (app.maker, app.family, app.name) = (write("Open PMS - Dental"), write("Open PMS - Dental"), write("Open PMS sensor part"));
        Manager { entry, window, app, source: Box::new(layout::Identity::zeroed()), listed: Vec::new(), memory: Memory::Global, inside }
    }

    fn enter(&mut self, name: &'static str, is_to_source: bool, group: u32, about: u16, message: u16, data: *mut c_void) -> Rc {
        let Some(entry) = self.entry else { return Rc::FAILURE };
        let set = |now| *self.inside.lock().unwrap_or_else(PoisonError::into_inner) = now;
        set(Some((name, Instant::now())));
        let source: *mut c_void = if is_to_source { (&raw mut *self.source).cast() } else { std::ptr::null_mut() };
        // SAFETY: both identities stay where they are as long as `self` lives, and `data` is the structure that the specification wants for this
        // message, alive for the call. What a driver does wrong beyond that, nobody can prevent; that is why this is a program of its own.
        let rc = unsafe { entry((&raw mut *self.app).cast(), source, group, about, message, data) };
        set(None);
        Rc(rc)
    }

    fn source<T: Plain>(&mut self, name: &'static str, group: u32, about: u16, message: u16, data: &mut T) -> Rc {
        self.enter(name, true, group, about, message, (&raw mut *data).cast())
    }

    /// Shows a message to the source.
    pub fn event(&mut self, message: &Msg) -> (Rc, u16) {
        let mut event = layout::Event { message, reported: msg::NULL };
        let rc = self.source("event", CONTROL, about::EVENT, verb::PROCESS_EVENT, &mut event);
        (rc, event.reported)
    }

    /// Carries out a call.
    pub fn call(&mut self, call: Call<'_>) -> Rc {
        let name = call.name();
        match call {
            Call::OpenManager => {
                let mut window = self.window;
                let rc = self.enter(name, false, CONTROL, about::PARENT, verb::OPEN_MANAGER, (&raw mut window).cast());
                if rc == Rc::SUCCESS {
                    self.memory = self.find_memory();
                }
                rc
            }
            Call::CloseManager => {
                let mut window = self.window;
                let rc = self.enter(name, false, CONTROL, about::PARENT, verb::CLOSE_MANAGER, (&raw mut window).cast());
                self.memory = Memory::Global;
                rc
            }
            Call::FirstSource(identity) => {
                self.listed.clear();
                self.list(name, verb::FIRST, identity)
            }
            Call::NextSource(identity) => self.list(name, verb::NEXT, identity),
            Call::OpenSource(identity) => {
                let Some(raw) = self.listed.iter().find(|raw| raw.id == identity.id && read(&raw.name) == identity.name) else { return Rc::FAILURE };
                *self.source = *raw;
                let data = (&raw mut *self.source).cast();
                let rc = self.enter(name, false, CONTROL, about::IDENTITY, verb::OPEN_SOURCE, data);
                *identity = named(&self.source);
                rc
            }
            Call::CloseSource => {
                let data = (&raw mut *self.source).cast();
                self.enter(name, false, CONTROL, about::IDENTITY, verb::CLOSE_SOURCE, data)
            }
            Call::Status { of_source, code, data } => {
                let mut status = layout::Status::zeroed();
                let rc = self.enter(name, of_source, CONTROL, about::STATUS, msg::GET, (&raw mut status).cast());
                (*code, *data) = (status.code, status.data);
                rc
            }
            Call::StatusText { code, data, text } => {
                let mut raw = layout::StatusText { status: layout::Status { code, data }, size: 0, text: std::ptr::null_mut() };
                let rc = self.source(name, CONTROL, about::STATUS_TEXT, msg::GET, &mut raw);
                if rc == Rc::SUCCESS
                    && let Read::Bytes(bytes) = self.memory.take(raw.text, MAX_TEXT * 4, false)
                {
                    let end = bytes.iter().position(|b| *b == 0).unwrap_or(bytes.len());
                    *text = bytes[..end].to_vec();
                }
                rc
            }
            Call::Capability { message, number, container } => self.capability(name, message, number, container),
            Call::Enable { window } => self.user_interface(name, verb::ENABLE, window),
            Call::Disable { window } => self.user_interface(name, verb::DISABLE, window),
            Call::DeviceEvent(code) => {
                // Larger than it is, as nothing but the first number is read.
                let mut raw = [0u32; 128];
                let rc = self.enter(name, true, CONTROL, about::DEVICE_EVENT, msg::GET, raw.as_mut_ptr().cast());
                *code = raw[0];
                rc
            }
            Call::Pending(count) => self.pending(name, msg::GET, count),
            Call::EndTransfer(left) => self.pending(name, verb::END_TRANSFER, left),
            Call::ResetTransfers => self.pending(name, verb::RESET, &mut 0),
            Call::ImageInfo(info) => {
                let mut raw = layout::ImageInfo::zeroed();
                let rc = self.source(name, IMAGE, about::IMAGE_INFO, msg::GET, &mut raw);
                if rc == Rc::SUCCESS {
                    *info = ImageInfo {
                        dpi: (raw.x_resolution.to_f64(), raw.y_resolution.to_f64()),
                        width: raw.width,
                        height: raw.height,
                        samples: raw.samples,
                        bits_per_sample: { raw.bits }[0],
                        bits_per_pixel: raw.bits_per_pixel,
                        is_planar: raw.planar != 0,
                        pixel_type: raw.pixel_type,
                        compression: raw.compression,
                    };
                }
                rc
            }
            Call::BufferSizes(sizes) => {
                let mut raw = layout::BufferSizes::zeroed();
                let rc = self.source(name, CONTROL, about::BUFFER_SIZES, msg::GET, &mut raw);
                *sizes = BufferSizes { min: raw.min, max: raw.max, preferred: raw.preferred };
                rc
            }
            Call::MemoryTransfer { buffer, strip } => self.memory_transfer(name, buffer, strip),
            Call::NativeTransfer(native) => {
                let mut handle: Handle = std::ptr::null_mut();
                let rc = self.enter(name, true, IMAGE, about::NATIVE_TRANSFER, msg::GET, (&raw mut handle).cast());
                if !handle.is_null() {
                    // Room for the header and its table too.
                    *native = Some(match self.memory.take(handle, MAX_PICTURE as usize + 8192, true) {
                        Read::Bytes(bytes) => Native::Bytes(bytes),
                        Read::TooLarge(width, height, bits) => Native::TooLarge(width, height, bits),
                        Read::Nothing => Native::Unreadable,
                    });
                }
                rc
            }
            Call::Describe(items) => self.describe(name, items),
        }
    }

    /// A manager of version 2 gives out its own four functions. Without all four it is as if it had none.
    fn find_memory(&mut self) -> Memory {
        let mut point = layout::EntryPoint::zeroed();
        point.size = size_of::<layout::EntryPoint>() as u32;
        let has_them = self.app.groups & group::MANAGER2 != 0
            && self.enter("entry point", false, CONTROL, about::ENTRY_POINT, msg::GET, (&raw mut point).cast()) == Rc::SUCCESS;
        let layout::EntryPoint { allocate, free, lock, unlock, .. } = point;
        if !has_them || [allocate, free, lock, unlock].contains(&0) {
            return Memory::Global;
        }
        // SAFETY: the specification gives these functions these shapes, and none of them is 0.
        Memory::Own(unsafe {
            Own {
                allocate: std::mem::transmute::<usize, unsafe extern "system" fn(u32) -> Handle>(allocate),
                free: std::mem::transmute::<usize, unsafe extern "system" fn(Handle)>(free),
                lock: std::mem::transmute::<usize, unsafe extern "system" fn(Handle) -> *mut c_void>(lock),
                unlock: std::mem::transmute::<usize, unsafe extern "system" fn(Handle)>(unlock),
            }
        })
    }

    fn list(&mut self, name: &'static str, message: u16, identity: &mut Identity) -> Rc {
        let mut raw = layout::Identity::zeroed();
        let rc = self.enter(name, false, CONTROL, about::IDENTITY, message, (&raw mut raw).cast());
        if rc == Rc::SUCCESS {
            *identity = named(&raw);
            self.listed.push(raw);
        }
        rc
    }

    fn capability(&mut self, name: &'static str, message: u16, number: u16, container: &mut Container) -> Rc {
        let mut raw = layout::Capability { number, kind: DONT_CARE16, container: std::ptr::null_mut() };
        if message == msg::SET {
            let Some(handle) = self.memory.allocate(&container.bytes) else { return Rc::FAILURE };
            (raw.kind, raw.container) = (container.kind, handle);
            let rc = self.source(name, CONTROL, about::CAPABILITY, message, &mut raw);
            // Ours, whatever the source did with the field.
            self.memory.free(handle);
            return rc;
        }
        let rc = self.source(name, CONTROL, about::CAPABILITY, message, &mut raw);
        if matches!(rc, Rc::SUCCESS | Rc::CHECK_STATUS)
            && let Read::Bytes(bytes) = self.memory.take(raw.container, MAX_BYTES, false)
        {
            *container = Container { kind: raw.kind, bytes };
        }
        rc
    }

    fn user_interface(&mut self, name: &'static str, message: u16, window: bool) -> Rc {
        let mut raw = layout::UserInterface { show: window.into(), modal: 0, parent: self.window };
        self.source(name, CONTROL, about::USER_INTERFACE, message, &mut raw)
    }

    fn pending(&mut self, name: &'static str, message: u16, count: &mut i32) -> Rc {
        let mut raw = layout::Pending::zeroed();
        let rc = self.source(name, CONTROL, about::PENDING, message, &mut raw);
        *count = i32::from(raw.count);
        rc
    }

    fn memory_transfer(&mut self, name: &'static str, buffer: &mut [u8], strip: &mut Strip) -> Rc {
        let mut raw = layout::MemoryTransfer {
            compression: DONT_CARE16,
            bytes_per_row: DONT_CARE32,
            columns: DONT_CARE32,
            rows: DONT_CARE32,
            x: DONT_CARE32,
            y: DONT_CARE32,
            written: DONT_CARE32,
            flags: OURS_AS_POINTER,
            length: buffer.len() as u32,
            memory: buffer.as_mut_ptr(),
        };
        let rc = self.source(name, IMAGE, about::MEMORY_TRANSFER, msg::GET, &mut raw);
        *strip = Strip {
            compression: raw.compression,
            bytes_per_row: raw.bytes_per_row,
            columns: raw.columns,
            rows: raw.rows,
            x: raw.x,
            y: raw.y,
            written: raw.written,
        };
        rc
    }

    fn describe(&mut self, name: &'static str, items: &mut [Item]) -> Rc {
        // A number, and behind it the items.
        const START: usize = 4;
        let size = START + size_of::<layout::Item>() * items.len();
        // Of 4 bytes each, so that it lies well for any source.
        let mut buffer = vec![0u32; size.div_ceil(4)];
        buffer[0] = items.len() as u32;
        let base: *mut u8 = buffer.as_mut_ptr().cast();
        // SAFETY: the buffer has room for all of them behind the first number.
        let place = |i: usize| unsafe { base.add(START + i * size_of::<layout::Item>()).cast::<layout::Item>() };
        for (i, item) in items.iter().enumerate() {
            let raw = layout::Item { id: item.id, rc: Rc::INFO_NOT_SUPPORTED.0, ..layout::Item::zeroed() };
            // SAFETY: as above.
            unsafe { place(i).write_unaligned(raw) };
        }
        let rc = self.enter(name, true, IMAGE, about::EXT_IMAGE_INFO, msg::GET, base.cast());
        if rc != Rc::SUCCESS {
            return rc;
        }
        for (i, item) in items.iter_mut().enumerate() {
            // SAFETY: as above, and any bits are a right item.
            let raw = unsafe { place(i).read_unaligned() };
            item.rc = Rc(raw.rc);
            // Of an item that failed, nothing is said about what stands there.
            if item.rc != Rc::SUCCESS {
                continue;
            }
            // Up to 4 bytes lie in the item itself, in both bitnesses; anything larger is a handle, and ours to give back.
            let is_handle = raw.kind == KIND_HANDLE || size_of_kind(raw.kind) * usize::from(raw.count) > 4;
            item.value = if !is_handle {
                ItemValue::Number(raw.value as u32)
            } else {
                let is_text = item.id == item::METADATA;
                let most = if is_text { MAX_DESCRIPTION + 1 } else { MAX_PICTURE as usize };
                match self.memory.take(raw.value as Handle, most, !is_text) {
                    Read::Bytes(bytes) => ItemValue::Bytes(bytes),
                    _ => ItemValue::None,
                }
            };
        }
        rc
    }
}

/// Bytes of one item of this type.
fn size_of_kind(kind: u16) -> usize {
    match kind {
        // A frame, and the texts.
        8 => 16,
        9 => 34,
        10 => 66,
        11 => 130,
        12 => 256,
        13 | 14 => 1026,
        kind => item_type::size(kind).unwrap_or(0),
    }
}
