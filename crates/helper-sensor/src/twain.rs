// SPDX-License-Identifier: AGPL-3.0-or-later
//! The words of TWAIN that the sensor part uses: the numbers of the public specification, and its data as plain Rust values.
//!
//! Nothing here lies in memory as TWAIN wants it. That is the work of the Windows layer alone, so that everything that decides is safe code and is
//! tested on any system. The numbers are carried over from the Windows app (see NOTICE).

/// Flags of an identity.
pub mod group {
    /// Control of the manager and of sources.
    pub const CONTROL: u32 = 0x0001;
    /// Images.
    pub const IMAGE: u32 = 0x0002;
    /// The manager is of version 2.
    pub const MANAGER2: u32 = 0x1000_0000;
    /// The application is of version 2. Not the next one: with the two swapped a manager refuses its memory functions.
    pub const APP2: u32 = 0x2000_0000;
    /// The source is of version 2.
    pub const SOURCE2: u32 = 0x4000_0000;
}

/// What a call returned.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Rc(pub u16);

impl Rc {
    /// Done.
    pub const SUCCESS: Rc = Rc(0);
    /// Refused; the condition code says why.
    pub const FAILURE: Rc = Rc(1);
    /// Done, but not as asked: read back what holds.
    pub const CHECK_STATUS: Rc = Rc(2);
    /// Cancelled by a person.
    pub const CANCEL: Rc = Rc(3);
    /// The message was the source's.
    pub const SOURCE_EVENT: Rc = Rc(4);
    /// The message wasn't the source's.
    pub const NOT_SOURCE_EVENT: Rc = Rc(5);
    /// The last piece of an image.
    pub const TRANSFER_DONE: Rc = Rc(6);
    /// No more sources in the list.
    pub const END_OF_LIST: Rc = Rc(7);
    /// The source doesn't know this item of an image's description.
    pub const INFO_NOT_SUPPORTED: Rc = Rc(8);
    /// The source knows the item and has none for this image.
    pub const DATA_NOT_AVAILABLE: Rc = Rc(9);
}

/// Condition codes.
pub mod condition {
    /// No error. After "wants to close": a person closed the window.
    pub const SUCCESS: u16 = 0;
    /// The source doesn't know why.
    pub const BUMMER: u16 = 1;
    /// No such source.
    pub const NO_SOURCE: u16 = 3;
    /// Open in another program already.
    pub const MAX_CONNECTIONS: u16 = 4;
    /// The device didn't work.
    pub const OPERATION_ERROR: u16 = 5;
    /// The source doesn't know the call.
    pub const BAD_PROTOCOL: u16 = 9;
    /// The value isn't accepted.
    pub const BAD_VALUE: u16 = 10;
    /// Not in this state.
    pub const SEQUENCE_ERROR: u16 = 11;
    /// The source isn't open.
    pub const BAD_DESTINATION: u16 = 12;
    /// The source has no such capability.
    pub const CAP_UNSUPPORTED: u16 = 13;
}

/// Messages.
pub mod msg {
    /// Nothing.
    pub const NULL: u16 = 0;
    /// The possible values and the current one.
    pub const GET: u16 = 1;
    /// The current value.
    pub const GET_CURRENT: u16 = 2;
    /// Sets a value.
    pub const SET: u16 = 6;
    /// Which of these a capability takes.
    pub const QUERY_SUPPORT: u16 = 8;
    /// From the source: an image is ready.
    pub const TRANSFER_READY: u16 = 0x0101;
    /// From the source: it wants to close.
    pub const CLOSE_REQUEST: u16 = 0x0102;
    /// From the source: something happened at the device.
    pub const DEVICE_EVENT: u16 = 0x0104;
}

/// Capabilities, and values of them.
pub mod cap {
    /// How many images an enable brings.
    pub const TRANSFER_COUNT: u16 = 0x0001;
    /// Gray, color and so on.
    pub const PIXEL_TYPE: u16 = 0x0101;
    /// Native or memory.
    pub const TRANSFER_MECHANISM: u16 = 0x0103;
    /// Whether it still shows its faults without a window of its own.
    pub const INDICATORS: u16 = 0x100b;
    /// Whether the source can do without its window.
    pub const UI_CONTROLLABLE: u16 = 0x100e;
    /// Whether the device is connected. Many always say yes.
    pub const DEVICE_ONLINE: u16 = 0x100f;
    /// Which events of the device are reported.
    pub const DEVICE_EVENT: u16 = 0x1022;
    /// Which end is black.
    pub const PIXEL_FLAVOR: u16 = 0x111f;
    /// Bits per sample.
    pub const BIT_DEPTH: u16 = 0x112b;
    /// Whether an image's description is asked for.
    pub const EXT_IMAGE_INFO: u16 = 0x112f;
    /// Which items of it there are.
    pub const SUPPORTED_EXT_IMAGE_INFO: u16 = 0x115e;
    /// The pixel type gray.
    pub const GRAY: i32 = 1;
    /// The pixel type red, green and blue.
    pub const RGB: i32 = 2;
    /// Transfer of a whole bitmap.
    pub const NATIVE: i32 = 0;
    /// Transfer in pieces.
    pub const MEMORY: i32 = 2;
    /// 0 is white.
    pub const VANILLA: i32 = 1;
    /// An answer to [`super::msg::QUERY_SUPPORT`] with this bit allows [`super::msg::SET`].
    pub const CAN_SET: i32 = 0x0002;
}

/// Items of an image's description.
pub mod item {
    /// Which end is black, for this image.
    pub const PIXEL_FLAVOR: u16 = 0x123f;
    /// A text about the image (JSON).
    pub const METADATA: u16 = 0x124b;
}

/// Events of the device.
pub mod device_event {
    /// Not connected any more, as far as the source knows.
    pub const OFFLINE: u32 = 7;
    /// Ready for the exposure.
    pub const READY: u32 = 8;
    /// Unplugged.
    pub const REMOVED: u32 = 9;
    /// The exposure was seen.
    pub const CAPTURED: u32 = 10;
}

/// "I don't say", in 32 bit.
pub const DONT_CARE32: u32 = 0xffff_ffff;
/// "I don't say", in 16 bit.
pub const DONT_CARE16: u16 = 0xffff;

/// Who somebody is: the application or a source.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Identity {
    /// Given by the manager.
    pub id: u32,
    /// The version's two numbers.
    pub version: (u16, u16),
    /// The version in words.
    pub version_text: String,
    /// [`group`].
    pub groups: u32,
    /// Who made it.
    pub maker: String,
    /// What it belongs to.
    pub family: String,
    /// The name a source is found by.
    pub name: String,
}

/// What a source says about the next image.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct ImageInfo {
    /// Points per inch, across and down.
    pub dpi: (f64, f64),
    /// -1 if the source doesn't know it yet.
    pub width: i32,
    /// -1 if the source doesn't know it yet.
    pub height: i32,
    /// Samples per point.
    pub samples: i16,
    /// Bits of the first sample.
    pub bits_per_sample: i16,
    /// Bits of a point, with what fills them up.
    pub bits_per_pixel: i16,
    /// The colors lie apart from each other.
    pub is_planar: bool,
    /// The pixel type.
    pub pixel_type: i16,
    /// 0 is none.
    pub compression: u16,
}

/// What a source says about one piece of an image that it sent through memory.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Strip {
    /// 0 is none.
    pub compression: u16,
    /// From one row to the next, in bytes.
    pub bytes_per_row: u32,
    /// Points in a row of the piece.
    pub columns: u32,
    /// Rows of the piece.
    pub rows: u32,
    /// Where its first column belongs.
    pub x: u32,
    /// Where its first row belongs.
    pub y: u32,
    /// How many bytes the source wrote.
    pub written: u32,
}

impl Strip {
    /// As it is handed to the source: it is the source that says something.
    pub const UNSAID: Strip = Strip {
        compression: DONT_CARE16,
        bytes_per_row: DONT_CARE32,
        columns: DONT_CARE32,
        rows: DONT_CARE32,
        x: DONT_CARE32,
        y: DONT_CARE32,
        written: DONT_CARE32,
    };
}

/// Which sizes of buffer a source takes, in bytes.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct BufferSizes {
    /// The smallest.
    pub min: u32,
    /// The largest.
    pub max: u32,
    /// The one it likes best.
    pub preferred: u32,
}

/// A whole bitmap that a source handed over.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Native {
    /// What could be read of it, at most as much as its header announces. It may be less: then rows are missing.
    Bytes(Vec<u8>),
    /// Its header announces an image larger than the limits (width, height, bits of a point). Nothing was copied.
    TooLarge(i64, i64, u16),
    /// Its memory couldn't be read, or it has no usable header.
    Unreadable,
}

/// One item of an image's description.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Item {
    /// [`item`], or a source's own.
    pub id: u16,
    /// What the source answered for this item.
    pub rc: Rc,
    /// What it holds.
    pub value: ItemValue,
}

impl Item {
    /// To be filled in by the source.
    pub fn asked(id: u16) -> Item {
        Item { id, rc: Rc::INFO_NOT_SUPPORTED, value: ItemValue::None }
    }
}

/// What an item holds. Handles are copied and given back by the Windows layer, whatever they are.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ItemValue {
    /// Nothing, or nothing that could be read.
    None,
    /// A number.
    Number(u32),
    /// The memory behind a handle, as far as it is allowed and readable.
    Bytes(Vec<u8>),
}

/// One call to the manager or, through it, to the open source.
#[derive(Debug)]
pub enum Call<'a> {
    /// Opens the manager. It loads every installed driver to ask its name, which can take long.
    OpenManager,
    /// Closes the manager.
    CloseManager,
    /// The first source of the list.
    FirstSource(&'a mut Identity),
    /// The next one.
    NextSource(&'a mut Identity),
    /// Opens a source.
    OpenSource(&'a mut Identity),
    /// Closes the open source.
    CloseSource,
    /// The condition code of the last failed call, and a number to it. Asking clears it.
    Status {
        /// The source's, else the manager's own.
        of_source: bool,
        /// [`condition`].
        code: &'a mut u16,
        /// The source's own addition.
        data: &'a mut u16,
    },
    /// The source's text to a condition code.
    StatusText {
        /// The code.
        code: u16,
        /// The number to it.
        data: u16,
        /// The text, as bytes.
        text: &'a mut Vec<u8>,
    },
    /// Asks or sets a capability.
    Capability {
        /// [`msg`].
        message: u16,
        /// [`cap`], or a source's own.
        number: u16,
        /// What is set, or what came back.
        container: &'a mut crate::capability::Container,
    },
    /// Enables the source: from now on an exposure may come.
    Enable {
        /// With the source's own window.
        window: bool,
    },
    /// Disables it.
    Disable {
        /// As it was enabled.
        window: bool,
    },
    /// What the device reported, after [`msg::DEVICE_EVENT`].
    DeviceEvent(&'a mut u32),
    /// How many images wait. -1 is "some".
    Pending(&'a mut i32),
    /// "Got it": the image is the application's now. Gives the number that wait.
    EndTransfer(&'a mut i32),
    /// Throws away the images that wait.
    ResetTransfers,
    /// About the next image, or after its last piece about this one.
    ImageInfo(&'a mut ImageInfo),
    /// Which buffers it takes.
    BufferSizes(&'a mut BufferSizes),
    /// The next piece of the image.
    MemoryTransfer {
        /// Where the source writes.
        buffer: &'a mut [u8],
        /// What it wrote.
        strip: &'a mut Strip,
    },
    /// The whole image as a bitmap.
    NativeTransfer(&'a mut Option<Native>),
    /// The image's description: the items asked for, filled in.
    Describe(&'a mut Vec<Item>),
}

impl Call<'_> {
    /// Its name, for the log and the sign of life.
    pub fn name(&self) -> &'static str {
        match self {
            Call::OpenManager => "open manager",
            Call::CloseManager => "close manager",
            Call::FirstSource(_) | Call::NextSource(_) => "list sources",
            Call::OpenSource(_) => "open source",
            Call::CloseSource => "close source",
            Call::Status { .. } => "status",
            Call::StatusText { .. } => "status text",
            Call::Capability { .. } => "capability",
            Call::Enable { .. } => "enable",
            Call::Disable { .. } => "disable",
            Call::DeviceEvent(_) => "device event",
            Call::Pending(_) => "pending",
            Call::EndTransfer(_) => "end transfer",
            Call::ResetTransfers => "reset transfers",
            Call::ImageInfo(_) => "image info",
            Call::BufferSizes(_) => "buffer sizes",
            Call::MemoryTransfer { .. } => "memory transfer",
            Call::NativeTransfer(_) => "native transfer",
            Call::Describe(_) => "describe",
        }
    }
}
