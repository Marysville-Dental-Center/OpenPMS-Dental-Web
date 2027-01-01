// SPDX-License-Identifier: AGPL-3.0-or-later
//! An image of 8 bits as a PNG, without loss. By the rules of `PngEncoder`, but a resolution that isn't known is left out instead of 96 dpi.

use std::borrow::Cow;

use png::{BitDepth, ColorType, Encoder, EncodingError, PixelDimensions, Unit};

use super::{Black, Capture, Format, NotWritten, Written};

/// Of a capture whose samples were checked. The same version of the library gives the same bytes.
pub(super) fn write(c: &Capture) -> Result<Written, NotWritten> {
    let s = c.samples;
    let is_color = s.bits_per_point == 24;
    let is_turned = s.black == Black::Highest;
    if is_color && is_turned {
        return Err(NotWritten::ZeroIsWhite);
    }
    // All 256 values are in use here, so none stands for "nothing seen", as 0 does in deeper images.
    let data = if is_turned { Cow::Owned(c.bytes.iter().map(|v| 255 - v).collect()) } else { Cow::Borrowed(c.bytes) };
    let color = if is_color { ColorType::Rgb } else { ColorType::Grayscale };
    let bytes = encoded([s.width, s.rows], s.per_meter, color, &data).map_err(|_| NotWritten::Failed)?;
    Ok(Written { format: Format::Png, bytes, window_min: 0, window_max: 0, is_turned })
}

/// One byte for each point, 0 is black.
pub(super) fn gray(width: u32, height: u32, per_meter: Option<[u32; 2]>, data: &[u8]) -> Result<Vec<u8>, EncodingError> {
    encoded([width, height], per_meter, ColorType::Grayscale, data)
}

fn encoded([width, height]: [u32; 2], per_meter: Option<[u32; 2]>, color: ColorType, data: &[u8]) -> Result<Vec<u8>, EncodingError> {
    let mut out = Vec::new();
    let mut encoder = Encoder::new(&mut out, width, height);
    encoder.set_color(color);
    encoder.set_depth(BitDepth::Eight);
    // The form has 31 bits for each.
    let per_meter = per_meter.filter(|p| p.iter().all(|n| (1..1 << 31).contains(n)));
    encoder.set_pixel_dims(per_meter.map(|[xppu, yppu]| PixelDimensions { xppu, yppu, unit: Unit::Meter }));
    let mut writer = encoder.write_header()?;
    writer.write_image_data(data)?;
    writer.finish()?;
    Ok(out)
}
