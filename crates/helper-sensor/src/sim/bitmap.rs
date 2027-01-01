// SPDX-License-Identifier: AGPL-3.0-or-later
//! Bitmaps as a source's native transfer hands them over.

/// The 40 bytes before the table. `colors` 0: all that the bits allow.
pub fn header(width: i32, height: i32, bits: u16, colors: u32, dpi: f64) -> Vec<u8> {
    let per_meter = (dpi / 0.0254).round() as i32;
    let mut bytes = Vec::new();
    [40, width, height].iter().for_each(|n| bytes.extend(n.to_le_bytes()));
    [1, bits].iter().for_each(|n| bytes.extend(n.to_le_bytes()));
    [0, 0, per_meter, per_meter, colors as i32, 0].iter().for_each(|n: &i32| bytes.extend(n.to_le_bytes()));
    bytes
}

/// 8 bits with a table from black to white. `points` from the top; the bitmap lies from the bottom up, each row filled up to 4 bytes.
pub fn gray8(width: usize, height: usize, points: &[u8], dpi: f64) -> Vec<u8> {
    let mut bytes = header(width as i32, height as i32, 8, 0, dpi);
    (0..=255u8).for_each(|i| bytes.extend([i, i, i, 0]));
    for row in points.chunks_exact(width).take(height).rev() {
        bytes.extend(row);
        bytes.resize(bytes.len().next_multiple_of(4), 0);
    }
    bytes
}
