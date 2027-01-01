// SPDX-License-Identifier: AGPL-3.0-or-later
//! The filters (`ImageAdjust`), each in the place of the image itself: beside it there is only room for a few rows, as an image may be large and
//! several people may look at once. An opacity, the last of two or four samples, is left as it is.

use std::collections::VecDeque;

/// The radius of the blur that sharpening takes away, in points.
const SIGMA: f64 = 1.5;
/// Local contrast: so many parts across and down, and how many times the average a gray may count.
const PARTS: usize = 8;
const CLIP: f64 = 2.0;

/// An image, or the first part of each: `samples` values for each point, row by row.
pub(super) struct Plane<'a, T> {
    pub values: &'a mut [T],
    pub width: usize,
    pub samples: usize,
}

impl<T> Plane<'_, T> {
    fn row(&self) -> usize {
        self.width * self.samples
    }

    /// Without the opacity.
    fn colors(&self) -> usize {
        self.samples - usize::from(self.samples.is_multiple_of(2))
    }
}

pub(super) trait Sample: Copy + Ord + Default + Into<f64> + Into<f32> {
    /// Of a number that is whole and fits.
    fn of(value: f64) -> Self;
}

impl Sample for u8 {
    fn of(value: f64) -> Self {
        value as Self
    }
}

impl Sample for u16 {
    fn of(value: f64) -> Self {
        value as Self
    }
}

/// As .NET rounds: a half goes to the even neighbor. For 0 to 2^52, where the numbers are so far apart that the sum is rounded so. Unlike
/// `round_ties_even` it can be done for many at once on every processor.
fn rounded(value: f64) -> f64 {
    const WHOLE: f64 = (1_u64 << 52) as f64;
    value + WHOLE - WHOLE
}

pub(super) fn byte(value: f64) -> u8 {
    rounded(value.clamp(0.0, 255.0)) as u8
}

/// The same in whole numbers, for 0 to 255.
pub(super) fn half_to_even(dividend: i64, divisor: i64) -> u8 {
    let twice = 2 * dividend + divisor;
    let rounded = twice / (2 * divisor);
    (if twice % (2 * divisor) == 0 && rounded % 2 == 1 { rounded - 1 } else { rounded }) as u8
}

/// Changes each value by itself.
pub(super) fn each<T: Copy>(plane: &mut Plane<T>, change: impl Fn(T) -> T) {
    let colors = plane.colors();
    plane.values.chunks_mut(plane.samples).for_each(|p| p[..colors].iter_mut().for_each(|v| *v = change(*v)));
}

/// Goes over the rows from the top. `make` takes from a row what is needed of it while it is still as it was; `write` gets that of the rows from
/// `radius` above to `radius` below, where the edge counts for what is beyond it, and the row to write.
fn rows<T, U>(values: &mut [T], row: usize, radius: usize, make: impl Fn(&[T]) -> Vec<U>, mut write: impl FnMut(&[&[U]], &mut [T])) {
    let height = values.len() / row;
    let mut made: VecDeque<Vec<U>> = VecDeque::new();
    // The number of the first row in `made`.
    let mut first = 0;
    for y in 0..height {
        while first + made.len() <= (y + radius).min(height - 1) {
            let next = first + made.len();
            made.push_back(make(&values[next * row..(next + 1) * row]));
        }
        while first + radius < y {
            made.pop_front();
            first += 1;
        }
        let around: Vec<&[U]> = (0..=2 * radius).map(|d| &*made[(y + d).saturating_sub(radius).min(height - 1) - first]).collect();
        write(&around, &mut values[y * row..(y + 1) * row]);
    }
}

/// A row with `radius` points more at each side, the same as the edge. So each point has its neighbors, and nobody asks where the row ends.
fn with_edges<T: Copy>(row: &[T], samples: usize, radius: usize) -> Vec<T> {
    let mut out = Vec::with_capacity(row.len() + 2 * radius * samples);
    (0..radius).for_each(|_| out.extend_from_slice(&row[..samples]));
    out.extend_from_slice(row);
    (0..radius).for_each(|_| out.extend_from_slice(&row[row.len() - samples..]));
    out
}

/// So many are done at once.
const LANES: usize = 64;

/// Each point becomes the middle one of those around it.
pub(super) fn median<T: Sample>(plane: &mut Plane<T>, radius: usize) {
    if radius == 0 {
        return;
    }
    let (row, samples, has_opacity) = (plane.row(), plane.samples, plane.colors() < plane.samples);
    let count = (2 * radius + 1).pow(2);
    let make = |r: &[T]| with_edges(r, samples, radius);
    rows(plane.values, row, radius, make, |around, out| {
        for (block, out) in out.chunks_mut(LANES).enumerate() {
            let (start, length) = (block * LANES, out.len());
            let mut window = [[T::default(); LANES]; 25];
            let mut to = window.iter_mut();
            for r in around {
                for (d, to) in (0..=2 * radius).zip(&mut to) {
                    to[..length].copy_from_slice(&r[start + d * samples..][..length]);
                }
            }
            out.copy_from_slice(&middle(&mut window[..count])[..length]);
        }
        if has_opacity {
            let before = &around[radius][radius * samples..];
            out.chunks_mut(samples).zip(before.chunks(samples)).for_each(|(p, b)| p[samples - 1] = b[samples - 1]);
        }
    });
}

/// The middle one of an odd number of values, in each lane. Of half of them and two more the lowest and the highest can't be it. They are left out,
/// one more comes in, and so on until the last three.
fn middle<T: Sample>(values: &mut [[T; LANES]]) -> [T; LANES] {
    // The ones looked at lie at the start, the others behind them.
    let (here, more) = values.split_at_mut(values.len() / 2 + 2);
    let [lowest, rest @ ..] = here else { return [T::default(); LANES] };
    let mut left = rest.len();
    for next in more {
        rest[..left].iter_mut().for_each(|v| order(lowest, v));
        left -= 1;
        let (others, highest) = rest.split_at_mut(left);
        others.iter_mut().for_each(|v| order(v, &mut highest[0]));
        // In the place of the lowest comes the next, and the highest falls away.
        *lowest = *next;
    }
    // Three are left.
    let [b, c, ..] = rest else { return *lowest };
    order(lowest, b);
    order(b, c);
    order(lowest, b);
    *b
}

/// The lower one to the first, in each lane.
#[inline(always)]
fn order<T: Copy + Ord>(low: &mut [T; LANES], high: &mut [T; LANES]) {
    for (low, high) in low.iter_mut().zip(high) {
        (*low, *high) = ((*low).min(*high), (*low).max(*high));
    }
}

/// Sharpens: to each value comes `strength` times what sets it apart from a blurred image. `most` is the highest value there is.
pub(super) fn blur_away<T: Sample>(plane: &mut Plane<T>, strength: f64, most: f64) {
    if strength <= 0.0 {
        return;
    }
    let (row, colors, samples) = (plane.row(), plane.colors(), plane.samples);
    let radius = (3.0 * SIGMA).ceil() as usize;
    // First in 32 bits and then divided by the whole in 64, as there.
    let weights: Vec<f64> = (0..=2 * radius).map(|i| (-(i as f64 - radius as f64).powi(2) / (2.0 * SIGMA * SIGMA)).exp()).collect();
    let sum: f64 = weights.iter().sum();
    let weights: Vec<f32> = weights.iter().map(|w| (f64::from(*w as f32) / sum) as f32).collect();
    let add = |sums: &mut [f32], values: &[f32], weight: f32| sums.iter_mut().zip(values).for_each(|(sum, v)| *sum += weight * v);
    let across = |r: &[T]| {
        let r: Vec<f32> = with_edges(r, samples, radius).into_iter().map(Into::into).collect();
        let mut out = vec![0.0; row];
        weights.iter().enumerate().for_each(|(d, w)| add(&mut out, &r[d * samples..], *w));
        out
    };
    let mut blurred = vec![0.0; row];
    rows(plane.values, row, radius, across, |around, out| {
        blurred.fill(0.0);
        around.iter().zip(&weights).for_each(|(r, w)| add(&mut blurred, r, *w));
        let sharper = |v: T, blurred: f32| {
            let value: f64 = v.into();
            T::of(rounded((value + strength * f64::from(Into::<f32>::into(v) - blurred)).clamp(0.0, most)))
        };
        if samples == colors {
            out.iter_mut().zip(&blurred).for_each(|(v, b)| *v = sharper(*v, *b));
        } else {
            let points = out.chunks_mut(samples).zip(blurred.chunks(samples));
            points.for_each(|(p, b)| p[..colors].iter_mut().zip(b).for_each(|(v, b)| *v = sharper(*v, *b)));
        }
    });
}

/// Local contrast (CLAHE): in each of 8 by 8 parts the grays are spread evenly, but none more than twice what is usual; between the middles of the
/// parts it goes over from one to the next. In color what is added to the brightness is added to each color, so the hue stays.
pub(super) fn contrast(plane: &mut Plane<u8>) {
    let (row, colors, width, samples) = (plane.row(), plane.colors(), plane.width, plane.samples);
    let height = plane.values.len() / row;
    let (across, down) = (PARTS.min(width), PARTS.min(height));
    let bright = |p: &[u8]| match colors {
        1 => p[0],
        _ => (0.299 * f64::from(p[0]) + 0.587 * f64::from(p[1]) + 0.114 * f64::from(p[2])).round_ties_even() as u8,
    };
    let mut maps = Vec::with_capacity(across * down);
    for part in 0..across * down {
        let (ty, tx) = (part / across, part % across);
        let (top, bottom) = (ty * height / down, (ty + 1) * height / down);
        let (left, right) = (tx * width / across, (tx + 1) * width / across);
        let mut counts = [0_usize; 256];
        for y in top..bottom {
            for p in plane.values[y * row + left * samples..y * row + right * samples].chunks(samples) {
                counts[usize::from(bright(p))] += 1;
            }
        }
        maps.push(spread(&counts, (bottom - top) * (right - left)));
    }
    // Which two parts a place lies between, and how far it is from the first to the second.
    let between = |at: usize, length: usize, parts: usize| {
        let place = (at as f64 + 0.5) * parts as f64 / length as f64 - 0.5;
        let first = place.floor().max(0.0) as usize;
        (first, (first + 1).min(parts - 1), (place - first as f64).clamp(0.0, 1.0))
    };
    let columns: Vec<_> = (0..width).map(|x| between(x, width, across)).collect();
    for (y, r) in plane.values.chunks_mut(row).enumerate() {
        let (up, low, wy) = between(y, height, down);
        for (p, (left, right, wx)) in r.chunks_mut(samples).zip(&columns) {
            let v = bright(p);
            let of = |ty: usize, tx: usize| f64::from(maps[ty * across + tx][usize::from(v)]);
            let top = of(up, *left) * (1.0 - wx) + of(up, *right) * wx;
            let bottom = of(low, *left) * (1.0 - wx) + of(low, *right) * wx;
            let more = i16::from(byte(top * (1.0 - wy) + bottom * wy)) - i16::from(v);
            p[..colors].iter_mut().for_each(|c| *c = (i16::from(*c) + more).clamp(0, 255) as u8);
        }
    }
}

/// From how often each gray is there to what it becomes.
fn spread(counts: &[usize; 256], count: usize) -> [u8; 256] {
    let limit = ((CLIP * count as f64 / 256.0) as usize).max(1);
    let over: usize = counts.iter().map(|n| n.saturating_sub(limit)).sum();
    let mut so_far = 0;
    let mut map = [0; 256];
    for (v, (n, to)) in counts.iter().zip(&mut map).enumerate() {
        so_far += (*n).min(limit) + over / 256 + usize::from(v < over % 256);
        *to = byte(255.0 * so_far as f64 / count as f64);
    }
    map
}
