// SPDX-License-Identifier: AGPL-3.0-or-later
//! TWAIN's structures as they lie in memory on Windows: packed to 2 bytes in both bitnesses; handles and pointers have the program's size.
use super::sys::Handle;

/// May be all 0, and holds no reference.
///
/// # Safety
/// Only for structures of numbers, arrays of them, and raw pointers.
pub unsafe trait Plain: Copy {
    fn zeroed() -> Self {
        // SAFETY: what the trait promises.
        unsafe { std::mem::zeroed() }
    }
}

macro_rules! plain {
    ($($name:ident { $($field:ident: $type:ty),* $(,)? })*) => {$(
        #[repr(C, packed(2))]
        #[derive(Clone, Copy)]
        pub struct $name { $(pub $field: $type),* }
        // SAFETY: numbers, arrays of them, and raw pointers.
        unsafe impl Plain for $name {}
    )*};
}

/// A text of at most 32 characters, with its end.
pub type Text = [u8; 34];

plain! {
    Version { major: u16, minor: u16, language: u16, country: u16, text: Text }
    Identity { id: u32, version: Version, protocol_major: u16, protocol_minor: u16, groups: u32, maker: Text, family: Text, name: Text }
    UserInterface { show: u16, modal: u16, parent: Handle }
    Event { message: *const super::sys::Msg, reported: u16 }
    Pending { count: i16, job: u32 }
    Status { code: u16, data: u16 }
    StatusText { status: Status, size: u32, text: Handle }
    Capability { number: u16, kind: u16, container: Handle }
    Fix { whole: i16, fraction: u16 }
    ImageInfo {
        x_resolution: Fix, y_resolution: Fix, width: i32, height: i32, samples: i16, bits: [i16; 8], bits_per_pixel: i16, planar: u16,
        pixel_type: i16, compression: u16,
    }
    BufferSizes { min: u32, max: u32, preferred: u32 }
    MemoryTransfer {
        compression: u16, bytes_per_row: u32, columns: u32, rows: u32, x: u32, y: u32, written: u32, flags: u32, length: u32, memory: *mut u8,
    }
    Item { id: u16, kind: u16, count: u16, rc: u16, value: usize }
    EntryPoint { size: u32, entry: usize, allocate: usize, free: usize, lock: usize, unlock: usize }
}

impl Fix {
    pub fn to_f64(self) -> f64 {
        f64::from(self.whole) + f64::from(self.fraction) / 65536.0
    }
}

/// A text up to its end. Drivers write it in the computer's code page; all that isn't ASCII stays readable enough as Latin 1, and the same each time.
pub fn read(text: &Text) -> String {
    text.iter().take_while(|b| **b != 0).map(|b| char::from(*b)).collect()
}

/// A short text of ours.
pub fn write(text: &str) -> Text {
    let mut out = [0; 34];
    out.iter_mut().take(32).zip(text.bytes()).for_each(|(to, from)| *to = from);
    out
}
