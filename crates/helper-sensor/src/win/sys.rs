// SPDX-License-Identifier: AGPL-3.0-or-later
//! The functions of Windows that are used, after Microsoft's documentation.
use std::ffi::c_void;

pub type Handle = *mut c_void;

/// A message of a window.
#[repr(C)]
#[derive(Clone, Copy, Debug)]
pub struct Msg {
    pub window: Handle,
    pub message: u32,
    pub wparam: usize,
    pub lparam: isize,
    pub time: u32,
    pub x: i32,
    pub y: i32,
}

impl Msg {
    pub const fn empty(window: Handle) -> Msg {
        Msg { window, message: WM_NULL, wparam: 0, lparam: 0, time: 0, x: 0, y: 0 }
    }
}

/// What [`VirtualQuery`] says about memory. The compiler fills the gaps as Windows does, in both bitnesses.
#[repr(C)]
#[derive(Clone, Copy, Debug)]
pub struct Region {
    pub base: *mut c_void,
    pub allocation: *mut c_void,
    pub allocation_protect: u32,
    #[cfg(target_pointer_width = "64")]
    pub partition: u16,
    pub size: usize,
    pub state: u32,
    pub protect: u32,
    pub kind: u32,
}

#[repr(C)]
#[derive(Debug)]
pub struct Overlapped {
    pub internal: usize,
    pub internal_high: usize,
    pub offset: u32,
    pub offset_high: u32,
    pub event: Handle,
}

pub const WM_NULL: u32 = 0;
pub const WM_QUIT: u32 = 0x12;
/// The helper said something.
pub const WM_ORDER: u32 = 0x8000 + 0x51;
pub const WS_POPUP: u32 = 0x8000_0000;
pub const WS_EX_TOOLWINDOW: u32 = 0x80;
pub const PM_REMOVE: u32 = 1;
pub const QS_ALLINPUT: u32 = 0x04ff;
pub const MWMO_INPUTAVAILABLE: u32 = 4;
pub const INFINITE: u32 = u32::MAX;
pub const WAIT_ABANDONED: u32 = 0x80;
pub const WAIT_FAILED: u32 = u32::MAX;
pub const MEM_COMMIT: u32 = 0x1000;
pub const PAGE_GUARD: u32 = 0x100;
/// Every kind of page that can be read.
pub const PAGE_READABLE: u32 = 0x02 | 0x04 | 0x08 | 0x20 | 0x40 | 0x80;
pub const GHND: u32 = 0x42;
pub const ERROR_IO_PENDING: i32 = 997;
pub const FILE_FLAG_OVERLAPPED: u32 = 0x4000_0000;
/// The other end of the pipe may see who we are, and can't act as us.
pub const SECURITY_IDENTIFICATION: u32 = 0x1_0000;
pub const COINIT_APARTMENTTHREADED: u32 = 2;
/// No box of Windows about a missing disk or a crash: nobody would look for it behind the browser, and a dead program with a window looks alive.
pub const SEM_NO_BOXES: u32 = 0x0001 | 0x0002 | 0x8000;

#[link(name = "kernel32")]
unsafe extern "system" {
    pub fn LoadLibraryW(name: *const u16) -> Handle;
    pub fn GetProcAddress(module: Handle, name: *const u8) -> *const c_void;
    pub fn GetModuleHandleW(name: *const u16) -> Handle;
    pub fn GetSystemDirectoryW(buffer: *mut u16, size: u32) -> u32;
    pub fn GetSystemWindowsDirectoryW(buffer: *mut u16, size: u32) -> u32;
    pub fn GlobalAlloc(flags: u32, size: usize) -> Handle;
    pub fn GlobalFree(memory: Handle) -> Handle;
    pub fn GlobalLock(memory: Handle) -> *mut c_void;
    pub fn GlobalUnlock(memory: Handle) -> i32;
    pub fn GlobalSize(memory: Handle) -> usize;
    pub fn VirtualQuery(address: *const c_void, region: *mut Region, size: usize) -> usize;
    pub fn CreateMutexW(security: *const c_void, is_owner: i32, name: *const u16) -> Handle;
    pub fn CreateEventW(security: *const c_void, is_manual: i32, is_set: i32, name: *const u16) -> Handle;
    pub fn WaitForSingleObject(handle: Handle, milliseconds: u32) -> u32;
    pub fn CloseHandle(handle: Handle) -> i32;
    pub fn ReadFile(file: Handle, buffer: *mut u8, size: u32, read: *mut u32, overlapped: *mut Overlapped) -> i32;
    pub fn WriteFile(file: Handle, buffer: *const u8, size: u32, written: *mut u32, overlapped: *mut Overlapped) -> i32;
    pub fn GetOverlappedResult(file: Handle, overlapped: *mut Overlapped, count: *mut u32, wait: i32) -> i32;
    pub fn GetNamedPipeServerProcessId(pipe: Handle, process: *mut u32) -> i32;
    pub fn SetErrorMode(mode: u32) -> u32;
}

#[link(name = "user32")]
unsafe extern "system" {
    pub fn CreateWindowExW(
        style_ex: u32,
        class: *const u16,
        name: *const u16,
        style: u32,
        x: i32,
        y: i32,
        width: i32,
        height: i32,
        parent: Handle,
        menu: Handle,
        module: Handle,
        data: *const c_void,
    ) -> Handle;
    pub fn DestroyWindow(window: Handle) -> i32;
    pub fn PeekMessageW(message: *mut Msg, window: Handle, from: u32, to: u32, remove: u32) -> i32;
    pub fn TranslateMessage(message: *const Msg) -> i32;
    pub fn DispatchMessageW(message: *const Msg) -> isize;
    pub fn PostMessageW(window: Handle, message: u32, wparam: usize, lparam: isize) -> i32;
    pub fn PostQuitMessage(code: i32);
    pub fn SendMessageTimeoutW(
        window: Handle,
        message: u32,
        wparam: usize,
        lparam: isize,
        flags: u32,
        milliseconds: u32,
        result: *mut usize,
    ) -> isize;
    pub fn MsgWaitForMultipleObjectsEx(count: u32, handles: *const Handle, milliseconds: u32, wake: u32, flags: u32) -> u32;
}

#[link(name = "ole32")]
unsafe extern "system" {
    pub fn CoInitializeEx(reserved: *const c_void, kind: u32) -> i32;
}

#[link(name = "version")]
unsafe extern "system" {
    pub fn GetFileVersionInfoSizeW(file: *const u16, zero: *mut u32) -> u32;
    pub fn GetFileVersionInfoW(file: *const u16, zero: u32, size: u32, data: *mut c_void) -> i32;
    pub fn VerQueryValueW(block: *const c_void, path: *const u16, value: *mut *mut c_void, size: *mut u32) -> i32;
}

/// A text as Windows wants it.
pub fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}
