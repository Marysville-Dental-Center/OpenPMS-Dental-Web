// SPDX-License-Identifier: AGPL-3.0-or-later
//! Memory that goes back and forth between us, the manager and a source, as handles. Who gets one gives it back, in the way it was made.
use super::sys::{self, GHND, Handle, MEM_COMMIT, PAGE_GUARD, PAGE_READABLE, Region};
use crate::picture::{BITMAP_HEADER, bitmap_size};
use std::ffi::c_void;

/// The manager's own four functions.
#[derive(Clone, Copy)]
pub struct Own {
    pub allocate: unsafe extern "system" fn(u32) -> Handle,
    pub free: unsafe extern "system" fn(Handle),
    pub lock: unsafe extern "system" fn(Handle) -> *mut c_void,
    pub unlock: unsafe extern "system" fn(Handle),
}

/// How handles are made.
#[derive(Clone, Copy)]
pub enum Memory {
    /// By Windows.
    Global,
    /// By the manager. Nothing tells how large a block is.
    Own(Own),
}

/// What could be read behind a handle.
pub enum Read {
    /// So many bytes at most.
    Bytes(Vec<u8>),
    /// A bitmap that is larger than the limits.
    TooLarge(i64, i64, u16),
    /// Nothing.
    Nothing,
}

impl Memory {
    /// A block of 0 of this size, or nothing.
    pub fn allocate(self, bytes: &[u8]) -> Option<Handle> {
        let size = u32::try_from(bytes.len().max(1)).ok()?;
        // SAFETY: both make a new block of at least this size, or none.
        let handle = unsafe {
            match self {
                Memory::Global => sys::GlobalAlloc(GHND, size as usize),
                Memory::Own(own) => (own.allocate)(size),
            }
        };
        if handle.is_null() {
            return None;
        }
        let place = self.lock(handle);
        if place.is_null() {
            self.free(handle);
            return None;
        }
        // SAFETY: the block is ours alone and has this size.
        unsafe { std::ptr::copy_nonoverlapping(bytes.as_ptr(), place.cast(), bytes.len()) };
        self.unlock(handle);
        Some(handle)
    }

    pub fn free(self, handle: Handle) {
        if handle.is_null() {
            return;
        }
        // SAFETY: each handle is given back once, by the one who got it, and isn't used again.
        unsafe {
            match self {
                Memory::Global => drop(sys::GlobalFree(handle)),
                Memory::Own(own) => (own.free)(handle),
            }
        }
    }

    fn lock(self, handle: Handle) -> *mut c_void {
        // SAFETY: the handle hasn't been given back.
        unsafe {
            match self {
                Memory::Global => sys::GlobalLock(handle),
                Memory::Own(own) => (own.lock)(handle),
            }
        }
    }

    fn unlock(self, handle: Handle) {
        // SAFETY: it was locked before.
        unsafe {
            match self {
                Memory::Global => drop(sys::GlobalUnlock(handle)),
                Memory::Own(own) => (own.unlock)(handle),
            }
        }
    }

    /// Copies what is behind a handle and gives the handle back: at most `most` bytes, never more than can be read. A bitmap is copied as far as its
    /// header says it goes.
    pub fn take(self, handle: Handle, most: usize, is_bitmap: bool) -> Read {
        let read = self.read(handle, most, is_bitmap);
        self.free(handle);
        read
    }

    fn read(self, handle: Handle, most: usize, is_bitmap: bool) -> Read {
        if handle.is_null() {
            return Read::Nothing;
        }
        let place = self.lock(handle);
        if place.is_null() {
            return Read::Nothing;
        }
        let limit = match self {
            // SAFETY: the handle is one of Windows.
            Memory::Global => most.min(unsafe { sys::GlobalSize(handle) }),
            Memory::Own(_) => most,
        };
        let there = readable(place, limit);
        let copy = |count: usize| {
            // SAFETY: `readable` has just said that so many bytes can be read there, and the block is locked.
            unsafe { std::slice::from_raw_parts(place.cast::<u8>(), count.min(there)) }.to_vec()
        };
        let read = match is_bitmap.then(|| bitmap_size(&copy(BITMAP_HEADER))) {
            None => Read::Bytes(copy(there)),
            Some(Some((.., Some(whole)))) => Read::Bytes(copy(whole)),
            Some(Some((width, height, bits, None))) => Read::TooLarge(width, height, bits),
            Some(None) => Read::Nothing,
        };
        self.unlock(handle);
        read
    }
}

/// How many of the next `most` bytes can be read: as far as Windows says that memory is there.
pub fn readable(place: *const c_void, most: usize) -> usize {
    let start = place as usize;
    let end = start.saturating_add(most);
    let mut at = start;
    while at < end {
        // SAFETY: all its fields may be 0.
        let mut region: Region = unsafe { std::mem::zeroed() };
        // SAFETY: it writes one region and looks at the address only as a number.
        let size = unsafe { sys::VirtualQuery(at as *const c_void, &mut region, size_of::<Region>()) };
        let can = size != 0 && region.state == MEM_COMMIT && region.protect & PAGE_GUARD == 0 && region.protect & PAGE_READABLE != 0;
        let next = (region.base as usize).saturating_add(region.size);
        if !can || next <= at {
            break;
        }
        at = next;
    }
    at.min(end) - start
}
