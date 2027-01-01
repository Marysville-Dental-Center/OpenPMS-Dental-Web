// SPDX-License-Identifier: AGPL-3.0-or-later
//! The four marks above a number of a perio chart: each has a shape of its own, so that it is known without its color, as on a print in gray. The shapes are those
//! of `PerioMarkShapes` of the Windows app, and how they stand beside each other is `PerioMarks` there.

use crate::{
    drawing::{Area, Mark},
    layout::Color,
};
use std::f64::consts::PI;

/// A mark of a site, in the order in which they stand there from the left.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PerioMark {
    /// A solid block.
    Plaque,
    /// Two blocks, one above the other.
    Calculus,
    /// A drop.
    Bleeding,
    /// A ring.
    Suppuration,
}

/// From the left.
const ALL: [PerioMark; 4] = [PerioMark::Plaque, PerioMark::Calculus, PerioMark::Bleeding, PerioMark::Suppuration];
const SEGMENTS: usize = 20;
const HOLE: f64 = 0.17;
/// The darker edge, as a part of the mark's shorter side.
const EDGE: f64 = 0.1;

/// The marks of a site in the room above its number: as large as that lets them be, so one alone is the largest, and never wider than high.
pub(crate) fn site(room: Area, colors: &[Option<Color>; 4]) -> Vec<Mark> {
    let there: Vec<(PerioMark, Color)> = ALL.into_iter().zip(colors).filter_map(|(mark, color)| Some((mark, (*color)?))).collect();
    let count = there.len() as f64;
    let width = room.height.min(room.width / count.max(1.0));
    let left = room.x + (room.width - width * count) / 2.0;
    there.into_iter().enumerate().map(|(at, (mark, color))| one(Area { x: left + width * at as f64, width, ..room }, mark, color)).collect()
}

/// One mark that fills its box; the ring stays round. Its edge is a darker shade of its color, which keeps a light one apart from white paper.
pub(crate) fn one(mut room: Area, mark: PerioMark, color: Color) -> Mark {
    if mark == PerioMark::Suppuration && room.height > room.width {
        room = Area { y: room.y + (room.height - room.width) / 2.0, height: room.width, ..room };
    }
    let edge = room.width.min(room.height) * EDGE;
    let inside = Area { x: room.x + edge / 2.0, y: room.y + edge / 2.0, width: room.width - edge, height: room.height - edge };
    let placed = |(x, y): (f64, f64)| (inside.x + x * inside.width, inside.y + y * inside.height);
    let outlines = outlines(mark).into_iter().map(|outline| outline.into_iter().map(placed).collect()).collect();
    let Color(red, green, blue) = color;
    let darker = |part: u8| (u32::from(part) * 6 / 10) as u8;
    Mark::Shape { outlines, color, edge: Color(darker(red), darker(green), darker(blue)), thickness: edge }
}

/// In a box from 0,0 at the upper left to 1,1. What lies within two of them is free: the hole of the ring.
fn outlines(mark: PerioMark) -> Vec<Vec<(f64, f64)>> {
    let block = |top: f64, bottom: f64| vec![(0.0, top), (1.0, top), (1.0, bottom), (0.0, bottom)];
    let circle = |radius: f64| {
        let point = |at: usize| (2.0 * PI * at as f64 / SEGMENTS as f64).sin_cos();
        (0..SEGMENTS).map(point).map(|(sin, cos)| (0.5 + radius * cos, 0.5 + radius * sin)).collect()
    };
    match mark {
        PerioMark::Plaque => vec![block(0.0, 1.0)],
        PerioMark::Calculus => vec![block(0.0, 0.38), block(0.62, 1.0)],
        PerioMark::Bleeding => vec![drop_shape()],
        PerioMark::Suppuration => vec![circle(0.5), circle(HOLE)],
    }
}

/// A point at the top, and a round foot as wide as the box.
fn drop_shape() -> Vec<(f64, f64)> {
    const RADIUS: f64 = 0.34;
    // Where a line from the point touches the round part.
    let side = (RADIUS / (1.0 - RADIUS)).asin();
    let round = (0..=SEGMENTS).map(|at| {
        let (sin, cos) = (-side + (PI + 2.0 * side) * at as f64 / SEGMENTS as f64).sin_cos();
        (0.5 + 0.5 * cos, 1.0 - RADIUS + RADIUS * sin)
    });
    std::iter::once((0.5, 0.0)).chain(round).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const COLOR: Color = Color(200, 100, 50);

    /// Left, top, right and bottom of each mark, with its edge.
    #[track_caller]
    fn stand(colors: [Option<Color>; 4], expected: &[[f64; 4]]) {
        let marks = site(Area { x: 1.0, y: 1.0, width: 10.0, height: 4.5 }, &colors);
        assert_eq!(marks.len(), expected.len());
        for (mark, expected) in marks.iter().zip(expected) {
            let Mark::Shape { outlines, thickness, .. } = mark else { panic!("a shape") };
            let least = |part: fn(&(f64, f64)) -> f64| outlines.iter().flatten().map(part).fold(f64::MAX, f64::min) - thickness / 2.0;
            let most = |part: fn(&(f64, f64)) -> f64| outlines.iter().flatten().map(part).fold(f64::MIN, f64::max) + thickness / 2.0;
            let made = [least(|at| at.0), least(|at| at.1), most(|at| at.0), most(|at| at.1)];
            // The round part of a drop has corners, so it ends a little inside.
            assert!(made.iter().zip(expected).all(|(one, other)| (one - other).abs() < 0.02), "{made:?} and not {expected:?}");
        }
    }

    #[test]
    fn marks_share_the_room_above_their_number() {
        let (one, none) = (Some(COLOR), None);
        // One alone stands in the middle, as wide as it is high.
        stand([one, none, none, none], &[[3.75, 1.0, 8.25, 5.5]]);
        stand([one, none, one, none], &[[1.5, 1.0, 6.0, 5.5], [6.0, 1.0, 10.5, 5.5]]);
        // The ring stays round.
        let four = [[1.0, 1.0, 3.5, 5.5], [3.5, 1.0, 6.0, 5.5], [6.0, 1.0, 8.5, 5.5], [8.5, 2.0, 11.0, 4.5]];
        stand([one; 4], &four);
        stand([none; 4], &[]);
    }

    #[test]
    fn each_mark_has_a_shape_of_its_own() {
        let counts = ALL.map(|mark| outlines(mark).iter().map(Vec::len).collect::<Vec<_>>());
        assert_eq!(counts, [vec![4], vec![4, 4], vec![SEGMENTS + 2], vec![SEGMENTS, SEGMENTS]]);
        let Mark::Shape { edge, .. } = one(Area { x: 0.0, y: 0.0, width: 9.0, height: 9.0 }, PerioMark::Plaque, COLOR) else { panic!("a shape") };
        assert_eq!(edge, Color(120, 60, 30));
    }
}
