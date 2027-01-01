// SPDX-License-Identifier: AGPL-3.0-or-later
use super::*;
use crate::sim::bitmap;

fn strip(x: u32, y: u32, columns: u32, rows: u32, bytes_per_row: u32, written: u32) -> Strip {
    Strip { compression: 0, bytes_per_row, columns, rows, x, y, written }
}

#[test]
fn what_is_too_large_and_what_is_not() {
    assert_eq!(size_problem(1000, 1500, 16), None, "an intraoral X-ray");
    assert_eq!(size_problem(6000, 3000, 16), None, "a panoramic one, twice as fine as usual");
    assert_eq!(size_problem(8192, 8192, 16), None, "exactly the limits");
    for (width, height, bits) in
        [(8193, 5, 8), (5, 8193, 8), (0, 5, 8), (-4, 5, 8), (8192, 8192, 24), (i64::from(i32::MAX), i64::from(i32::MAX), 64), (9000, -1, 8)]
    {
        assert!(size_problem(width, height, bits).is_some(), "{width} x {height} x {bits}");
    }
    assert_eq!(size_problem(1000, -1, 16), None, "the height isn't known yet");
}

#[test]
fn padded_rows_and_tiles_come_together() {
    let mut rows = Rows::new(3, 2, Some(2));
    rows.add(&[1, 0, 2, 0, 0xee, 0xee, 4, 0, 5, 0, 0xee, 0xee], &strip(0, 0, 2, 2, 6, 12));
    rows.add(&[3, 0, 6, 0], &strip(2, 0, 1, 2, 2, 4));
    assert_eq!(rows.finish(), Some(Placed { bytes: vec![1, 0, 2, 0, 3, 0, 4, 0, 5, 0, 6, 0], rows: 2, gaps: vec![] }));
}

/// Closed up, the picture below a gap would be moved.
#[test]
fn what_is_missing_in_the_middle_is_a_gap_at_its_place() {
    let mut rows = Rows::new(2, 1, Some(5));
    rows.add(&[1, 2], &strip(0, 0, 2, 1, 2, 2));
    rows.add(&[5], &strip(0, 2, 1, 1, 1, 1));
    rows.add(&[7, 8], &strip(0, 3, 2, 1, 2, 2));
    let right = Placed { bytes: vec![1, 2, 0, 0, 5, 0, 7, 8], rows: 2, gaps: vec![[1, 2]] };
    assert_eq!(rows.finish(), Some(right), "no row, then half a row; the last one stays the fourth");
}

#[test]
fn a_tile_that_is_missing_everywhere_leaves_what_came_and_never_a_whole_picture() {
    let mut rows = Rows::new(2, 1, Some(3));
    rows.add(&[1, 2, 3], &strip(0, 0, 1, 3, 1, 3));
    assert_eq!(rows.finish(), Some(Placed { bytes: vec![1, 0, 2, 0, 3, 0], rows: 1, gaps: vec![[0, 2]] }));
    let mut rows = Rows::new(2, 1, Some(2));
    rows.add(&[1, 2], &strip(0, 0, 2, 1, 2, 2));
    rows.add(&[3], &strip(0, 1, 1, 1, 1, 1));
    assert_eq!(rows.finish(), Some(Placed { bytes: vec![1, 2], rows: 1, gaps: vec![] }), "half a last row isn't one");
    let mut rows = Rows::new(2, 1, Some(2));
    rows.add(&[3], &strip(0, 0, 1, 1, 1, 1));
    assert_eq!(rows.finish(), None);
}

#[test]
fn more_gaps_than_can_be_told_become_fewer_and_larger() {
    let height = 2 * MAX_GAPS as u32 + 11;
    let mut rows = Rows::new(1, 1, Some(height));
    (0..height).filter(|y| y % 2 == 0).for_each(|y| rows.add(&[9], &strip(0, y, 1, 1, 1, 1)));
    let placed = rows.finish().expect("rows came");
    assert_eq!(placed.gaps.len(), MAX_GAPS);
    assert_eq!(placed.rows + placed.gaps.iter().map(|g| g[1]).sum::<u32>(), height);
    assert!(placed.gaps.windows(2).all(|g| g[0][0] + g[0][1] < g[1][0]), "in order, and a row between them");
    assert_eq!(placed.bytes.iter().filter(|b| **b == 9).count() as u32, height.div_ceil(2), "no row that came is lost");
}

/// The source announces rows in its last piece that it did not write.
#[test]
fn rows_behind_what_was_written_did_not_come_unless_something_stands_there() {
    let mut rows = Rows::new(2, 1, Some(3));
    rows.add(&[1, 2, 3, 4, 0, 0], &strip(0, 0, 2, 3, 2, 4));
    assert_eq!(rows.finish().map(|p| p.rows), Some(2));
    let mut rows = Rows::new(2, 1, Some(3));
    rows.add(&[1, 2, 3, 4, 5, 6], &strip(0, 0, 2, 3, 2, 4));
    assert_eq!(rows.finish(), Some(Placed { bytes: vec![1, 2, 3, 4, 5, 6], rows: 3, gaps: vec![] }), "it wrote more than it says");
    let mut rows = Rows::new(2, 2, Some(2));
    rows.add(&[1, 1, 2, 2, 3], &strip(0, 0, 2, 2, 4, 5));
    assert_eq!(rows.finish().map(|p| p.rows), Some(1), "half a point is none");
}

#[test]
fn what_a_source_says_about_a_piece_never_leads_past_the_memory() {
    let mut rows = Rows::new(4, 1, Some(4));
    let all = u32::MAX - 1;
    for wild in
        [strip(all, 0, 4, 1, 4, 4), strip(0, all, 4, 1, 4, 4), strip(0, 0, all, all, all, all), strip(3, 3, all, all, 0, 0), strip(0, 0, 0, 9, 0, 9)]
    {
        rows.add(&[9; 7], &wild);
    }
    rows.add(&[], &strip(0, 0, 4, 4, 4, 16));
    rows.add(&[1; 4], &Strip::UNSAID);
    assert!(rows.is_beyond());
    let placed = rows.finish().expect("a row");
    assert_eq!((&placed.bytes[..4], placed.bytes.len(), placed.gaps.as_slice()), ([9; 4].as_slice(), 16, [[1, 2]].as_slice()));
    let mut rows = Rows::new(1, 1, None);
    rows.add(&[1], &strip(0, MAX_SIDE - 1, 1, 1, 1, 1));
    assert!(!rows.is_beyond());
    rows.add(&[1], &strip(0, MAX_SIDE, 1, 1, 1, 1));
    assert!(rows.is_beyond());
}

#[test]
fn a_native_image_comes_from_the_top_and_says_which_end_is_black() {
    let points = [1, 2, 3, 4, 5, 6];
    let picture = from_native(&bitmap::gray8(3, 2, &points, 1270.0), true, (0.0, 0.0)).expect("read");
    assert_eq!((picture.placed.bytes.as_slice(), picture.black, picture.per_meter), (points.as_slice(), Black::Lowest, Some([50000, 50000])));
    assert_eq!((picture.height, picture.placed.rows, picture.placed.gaps.len()), (Some(2), 2, 0));
    let mut reversed = bitmap::gray8(3, 2, &points, 0.0);
    reversed[40..40 + 1024].as_chunks_mut::<4>().0.iter_mut().enumerate().for_each(|(i, c)| c[..3].fill(255 - i as u8));
    let picture = from_native(&reversed, true, (1270.0, 1270.0)).expect("read");
    assert_eq!((picture.placed.bytes.as_slice(), picture.black, picture.per_meter), (points.as_slice(), Black::Highest, Some([50000, 50000])));
    let mut odd = bitmap::gray8(3, 2, &points, 0.0);
    odd[40 + 4..40 + 7].fill(200);
    assert_eq!(from_native(&odd, true, (0.0, 0.0)).expect("read").placed.bytes, [200, 2, 3, 4, 5, 6], "another table is looked up");
    let mut from_top = bitmap::gray8(3, 2, &points, 0.0);
    from_top[8..12].copy_from_slice(&(-2i32).to_le_bytes());
    assert_eq!(from_native(&from_top, true, (0.0, 0.0)).expect("read").placed.bytes, [4, 5, 6, 1, 2, 3]);
}

#[test]
fn a_native_image_that_ends_early_keeps_what_is_there() {
    let points: Vec<u8> = (1..=12).collect();
    let whole = bitmap::gray8(3, 4, &points, 0.0);
    let picture = from_native(&whole[..whole.len() - 5], true, (0.0, 0.0)).expect("read");
    assert_eq!((picture.placed.gaps.as_slice(), picture.placed.rows), ([[0, 2]].as_slice(), 2), "the last bytes are the highest rows");
    assert_eq!(picture.placed.bytes[6..], points[6..]);
    for cut in 0..whole.len() {
        let _ = from_native(&whole[..cut], true, (0.0, 0.0));
        let _ = display(&whole[..cut], (3, 4));
    }
    assert!(from_native(&whole[..40 + 1024 + 3], true, (0.0, 0.0)).is_err(), "not one row");
}

#[test]
fn color_few_bits_and_sixteen_bits() {
    let mut color = bitmap::header(2, 1, 24, 0, 0.0);
    color.extend([3, 2, 1, 6, 5, 4, 0, 0]);
    assert_eq!(from_native(&color, false, (0.0, 0.0)).expect("read").placed.bytes, [1, 2, 3, 4, 5, 6], "red first");
    let mut two = bitmap::header(9, 1, 1, 2, 0.0);
    two.extend([0, 0, 0, 0, 255, 255, 255, 0, 0b1010_0000, 0b1000_0000, 0, 0]);
    assert_eq!(from_native(&two, true, (0.0, 0.0)).expect("read").placed.bytes, [255, 0, 255, 0, 0, 0, 0, 0, 255]);
    let mut deep = bitmap::header(1, 1, 16, 0, 0.0);
    deep.extend([0x34, 0x12, 0, 0]);
    let picture = from_native(&deep, true, (0.0, 0.0)).expect("read");
    assert_eq!((picture.placed.bytes.as_slice(), picture.bits_per_point), ([0x34, 0x12].as_slice(), 16));
    assert!(from_native(&deep, false, (0.0, 0.0)).is_err(), "16 bits in a bitmap are color, unless the source says gray");
}

#[test]
fn a_header_that_lies_takes_no_memory() {
    for (at, value) in
        [(4, 9000i32), (8, -9000), (8, i32::MIN), (4, -1), (4, 0), (0, 12), (0, i32::MAX), (16, 1), (32, 9999), (32, -1), (12, 7 << 16)]
    {
        let mut lying = bitmap::gray8(3, 2, &[0; 6], 0.0);
        lying[at..at + 4].copy_from_slice(&value.to_le_bytes());
        assert!(from_native(&lying, true, (0.0, 0.0)).is_err(), "{at}: {value}");
    }
    assert_eq!(bitmap_size(&bitmap::header(3, 2, 8, 0, 0.0)), Some((3, 2, 8, Some(40 + 1024 + 8))));
    assert_eq!(bitmap_size(&bitmap::header(9000, 2, 8, 0, 0.0)), Some((9000, 2, 8, None)));
}

#[test]
fn a_picture_for_display_is_right_as_a_whole_or_refused() {
    let points = [1, 2, 3, 4, 5, 6];
    let right = bitmap::gray8(3, 2, &points, 1270.0);
    assert_eq!(display(&right, (3, 2)), Ok(DisplayPicture { width: 3, height: 2, bytes: points.to_vec() }));
    assert!(display(&right, (2, 3)).is_ok(), "turned by a quarter");
    assert!(display(&right, (3, 3)).is_err());
    assert!(display(&right[..right.len() - 1], (3, 2)).is_err());
    let mut odd = right;
    odd[40 + 4..40 + 7].fill(200);
    assert!(display(&odd, (3, 2)).is_err());
}
