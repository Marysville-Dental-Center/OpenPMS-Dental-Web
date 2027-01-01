// SPDX-License-Identifier: AGPL-3.0-or-later
//! The filters against a second writing of the Windows app's that is as close to it as can be: whole images, no rows that come and go. Then what its
//! own tests ask for (`ImageAdjustTests`, `WindowDicomTests`).

use super::*;
use crate::random::Random;

const NONE: Look = Look { window_min: 0, window_max: 0, gamma: 1.0, sharpen: 0, smooth: Smooth::Off, is_auto_contrast: false, is_inverted: false };

/// `ImageAdjust`, method by method, for one plane.
#[allow(clippy::needless_range_loop, reason = "so it stays close to what it is translated from")]
mod there {
    fn at(i: usize, d: isize, n: usize) -> usize {
        (i as isize + d).clamp(0, n as isize - 1) as usize
    }

    pub fn median(plane: &[u16], width: usize, height: usize, radius: isize) -> Vec<u16> {
        let mut out = vec![0; plane.len()];
        for y in 0..height {
            for x in 0..width {
                let mut window = Vec::new();
                for dy in -radius..=radius {
                    for dx in -radius..=radius {
                        window.push(plane[at(y, dy, height) * width + at(x, dx, width)]);
                    }
                }
                window.sort_unstable();
                out[y * width + x] = window[window.len() / 2];
            }
        }
        out
    }

    pub fn sharpen(plane: &[u16], width: usize, height: usize, amount: f64, most: f64) -> Vec<u16> {
        let (sigma, radius) = (1.5_f64, 5_isize);
        let mut kernel = [0_f32; 11];
        let mut sum = 0.0;
        for i in -radius..=radius {
            let value = (-((i * i) as f64) / (2.0 * sigma * sigma)).exp();
            kernel[(i + radius) as usize] = value as f32;
            sum += value;
        }
        kernel.iter_mut().for_each(|k| *k = (f64::from(*k) / sum) as f32);
        let blur = |from: &[f32], place: &dyn Fn(usize, usize, isize) -> usize| -> Vec<f32> {
            let mut out = vec![0.0; from.len()];
            for y in 0..height {
                for x in 0..width {
                    for k in -radius..=radius {
                        out[y * width + x] += kernel[(k + radius) as usize] * from[place(y, x, k)];
                    }
                }
            }
            out
        };
        let start: Vec<f32> = plane.iter().map(|v| f32::from(*v)).collect();
        let across = blur(&start, &|y, x, k| y * width + at(x, k, width));
        let both = blur(&across, &|y, x, k| at(y, k, height) * width + x);
        let one = |(v, b): (&u16, &f32)| (f64::from(*v) + amount * f64::from(f32::from(*v) - b)).round_ties_even().clamp(0.0, most) as u16;
        plane.iter().zip(&both).map(one).collect()
    }

    pub fn contrast(plane: &[u16], width: usize, height: usize) -> Vec<u16> {
        let (tiles_x, tiles_y) = (8.min(width), 8.min(height));
        let clamp = |v: f64| v.clamp(0.0, 255.0).round_ties_even();
        let mut maps = vec![vec![[0.0; 256]; tiles_x]; tiles_y];
        for ty in 0..tiles_y {
            let (y0, y1) = (ty * height / tiles_y, (ty + 1) * height / tiles_y);
            for tx in 0..tiles_x {
                let (x0, x1) = (tx * width / tiles_x, (tx + 1) * width / tiles_x);
                let mut histogram = [0_usize; 256];
                for y in y0..y1 {
                    for x in x0..x1 {
                        histogram[usize::from(plane[y * width + x])] += 1;
                    }
                }
                let count = (x1 - x0) * (y1 - y0);
                let limit = ((2.0 * count as f64 / 256.0) as usize).max(1);
                let mut excess = 0;
                for n in &mut histogram {
                    if *n > limit {
                        excess += *n - limit;
                        *n = limit;
                    }
                }
                let mut cumulative = 0;
                for (v, n) in histogram.iter().enumerate() {
                    cumulative += n + excess / 256 + usize::from(v < excess % 256);
                    maps[ty][tx][v] = clamp(255.0 * cumulative as f64 / count as f64);
                }
            }
        }
        let mut out = vec![0; plane.len()];
        for y in 0..height {
            let fy = (y as f64 + 0.5) * tiles_y as f64 / height as f64 - 0.5;
            let ty0 = fy.floor().max(0.0) as usize;
            let ty1 = (tiles_y - 1).min(ty0 + 1);
            let wy = (fy - ty0 as f64).clamp(0.0, 1.0);
            for x in 0..width {
                let fx = (x as f64 + 0.5) * tiles_x as f64 / width as f64 - 0.5;
                let tx0 = fx.floor().max(0.0) as usize;
                let tx1 = (tiles_x - 1).min(tx0 + 1);
                let wx = (fx - tx0 as f64).clamp(0.0, 1.0);
                let v = usize::from(plane[y * width + x]);
                let top = maps[ty0][tx0][v] * (1.0 - wx) + maps[ty0][tx1][v] * wx;
                let bottom = maps[ty1][tx0][v] * (1.0 - wx) + maps[ty1][tx1][v] * wx;
                out[y * width + x] = clamp(top * (1.0 - wy) + bottom * wy) as u16;
            }
        }
        out
    }
}

fn of(width: u32, samples: u8, values: Values, bits_stored: u8, kind: Kind) -> Raw {
    let length = match &values {
        Values::Eight(v) => v.len(),
        Values::Sixteen(v) => v.len(),
    };
    let height = (length / usize::from(samples)) as u32 / width;
    Raw { width, height, samples, values, bits_stored, is_negative: false, kind, point_mm: None }
}

fn gray(width: u32, height: u32, value: impl Fn(u32, u32) -> u8) -> Raw {
    let values = (0..height).flat_map(|y| (0..width).map(move |x| (x, y))).map(|(x, y)| value(x, y)).collect();
    of(width, 1, Values::Eight(values), 8, Kind::Picture)
}

fn deep(width: u32, bits: u8, values: Vec<u16>) -> Raw {
    of(width, 1, Values::Sixteen(values), bits, Kind::Dicom)
}

fn wide(v: &[u8]) -> Vec<u16> {
    v.iter().map(|v| u16::from(*v)).collect()
}

/// Waves with noise on them.
fn noisy(random: &mut Random, count: usize, most: u32) -> Vec<u16> {
    let most = f64::from(most);
    (0..count).map(|i| ((0.5 + 0.4 * (i as f64 / 7.0).sin() + f64::from(random.below(100)) / 1000.0) * most).clamp(0.0, most) as u16).collect()
}

#[test]
fn the_filters_come_out_as_in_the_windows_app() {
    let mut random = Random::new(4);
    for (width, height) in [(1, 1), (1, 9), (3, 2), (7, 40), (33, 21), (64, 64)] {
        let plane = noisy(&mut random, width * height, 255);
        let eight = || of(width as u32, 1, Values::Eight(plane.iter().map(|v| *v as u8).collect()), 8, Kind::Picture);
        for (smooth, radius) in [(Smooth::Low, 1), (Smooth::High, 2)] {
            assert_eq!(wide(&shown(eight(), &Look { smooth, ..NONE })), there::median(&plane, width, height, radius), "{width} x {height}");
        }
        for sharpen in [1, 40, 100, 250] {
            let amount = f64::from(sharpen.min(100)) / 100.0 * 1.5;
            assert_eq!(wide(&shown(eight(), &Look { sharpen, ..NONE })), there::sharpen(&plane, width, height, amount, 255.0), "{width} x {height}");
        }
        assert_eq!(wide(&shown(eight(), &Look { is_auto_contrast: true, ..NONE })), there::contrast(&plane, width, height), "{width} x {height}");
        // All together, in their order.
        let all = Look { smooth: Smooth::High, is_auto_contrast: true, sharpen: 50, is_inverted: true, ..NONE };
        let expected = there::sharpen(&there::contrast(&there::median(&plane, width, height, 2), width, height), width, height, 0.75, 255.0);
        assert_eq!(wide(&shown(eight(), &all)), expected.iter().map(|v| 255 - v).collect::<Vec<_>>());
    }
}

#[test]
fn noise_and_edges_of_a_dicom_image_are_seen_to_at_its_full_depth() {
    let mut random = Random::new(5);
    let (width, height) = (31, 24);
    for (bits, shown_bits) in [(9, 12), (12, 12), (14, 16), (16, 16)] {
        let plane = noisy(&mut random, width * height, (1 << bits) - 1);
        let look = Look { smooth: Smooth::Low, sharpen: 100, window_min: 30, window_max: 200, ..NONE };
        let moved: Vec<u16> = plane.iter().map(|v| v << (shown_bits - bits)).collect();
        let cleaned = there::sharpen(&there::median(&moved, width, height, 1), width, height, 1.5, f64::from((1_u32 << shown_bits) - 1));
        let step = if shown_bits == 12 { 16.0 } else { 256.0 };
        let window = |v: &u16| ((f64::from(*v) / step - 30.0) * 255.0 / 170.0).clamp(0.0, 255.0).round_ties_even() as u8;
        assert_eq!(shown(deep(width as u32, bits, plane), &look), cleaned.iter().map(window).collect::<Vec<_>>(), "{bits} bits");
    }
    // One step apart at 8 bits.
    let edge = |sharpen| {
        let points = shown(deep(40, 12, (0..400).map(|i| if i % 40 < 20 { 1600 } else { 1616 }).collect()), &Look { sharpen, ..NONE });
        assert_eq!(points[202], 100, "flat places stay");
        points[220] - points[219]
    };
    assert!(edge(0) == 1 && edge(100) > 1);
}

#[test]
fn the_window() {
    let with = |raw, window_min, window_max| shown(raw, &Look { window_min, window_max, ..NONE });
    let picture = |min, max| with(gray(6, 1, |x, _| [0, 50, 51, 100, 150, 255][x as usize]), min, max);
    assert_eq!(picture(0, 0), [0, 50, 51, 100, 150, 255], "never set");
    assert_eq!(picture(50, 150), [0, 0, 3, 128, 255, 255], "the ends are black and white; a half goes to the even one");
    assert_eq!(picture(50, 4095), [0, 0, 1, 62, 124, 255], "above 255 is 255");
    let dicom = |min, max| with(deep(5, 12, vec![0, 800, 1600, 2400, 4095]), min, max);
    assert_eq!(dicom(0, 0), [0, 50, 100, 150, 255]);
    assert_eq!(dicom(50, 150), [0, 0, 128, 255, 255]);
    assert_eq!(dicom(800, 2400), dicom(50, 150), "the older scale");
    assert_eq!(dicom(100, 100), [0, 0, 255, 255, 255], "a window of one value");
    let shallow = of(4, 1, Values::Eight(vec![49, 50, 150, 151]), 8, Kind::Dicom);
    assert_eq!(with(shallow, 50, 150), [0, 50, 150, 255], "8 bits of a DICOM file are only cut");
    let sixteen = of(4, 1, Values::Sixteen(vec![0, 128, 129, 65535]), 16, Kind::Picture);
    assert_eq!(with(sixteen, 0, 0), [0, 0, 1, 255]);
}

#[test]
fn gamma_and_inverting_come_last() {
    let points = || gray(4, 1, |x, _| [0, 64, 128, 255][x as usize]);
    assert_eq!(shown(points(), &Look { is_inverted: true, ..NONE }), [255, 191, 127, 0]);
    assert_eq!(shown(points(), &Look { gamma: 2.0, ..NONE }), [0, 128, 181, 255]);
    for gamma in [0.0, 1.0, 1.004, -3.0] {
        assert_eq!(shown(points(), &Look { gamma, ..NONE }), [0, 64, 128, 255], "{gamma} changes nothing");
    }
}

#[test]
fn colors_keep_their_hue_and_an_opacity_is_left_alone() {
    let color = |samples: u8, value: fn(u32) -> [u8; 4]| {
        let points = (0..24 * 24).flat_map(|i| value(i).into_iter().take(samples.into())).collect();
        of(24, samples, Values::Eight(points), 8, Kind::Picture)
    };
    let speck = |i| if i == 12 * 24 + 12 { [255, 255, 255, 7] } else { [150 + (i % 24) as u8, 100, 80, 200] };
    let look = Look { smooth: Smooth::Low, is_auto_contrast: true, ..NONE };
    let three = shown(color(3, speck), &look);
    let four = shown(color(4, speck), &look);
    assert!(three[(12 * 24 + 12) * 3 + 1].abs_diff(three[(12 * 24 + 11) * 3 + 1]) < 20, "the speck is gone before the contrast is looked at");
    for (i, (a, b)) in three.chunks(3).zip(four.chunks(4)).enumerate() {
        assert_eq!((a, b[3]), (&b[..3], if i == 12 * 24 + 12 { 7 } else { 200 }));
    }
    // An image that is gray in three samples is the same as in one.
    let mut random = Random::new(6);
    let one: Vec<u8> = noisy(&mut random, 24 * 24, 255).iter().map(|v| *v as u8).collect();
    let look = Look { smooth: Smooth::High, is_auto_contrast: true, sharpen: 60, gamma: 1.4, window_min: 20, window_max: 240, ..NONE };
    let in_three = shown(of(24, 3, Values::Eight(one.iter().flat_map(|v| [*v; 3]).collect()), 8, Kind::Picture), &look);
    let in_one = shown(of(24, 1, Values::Eight(one), 8, Kind::Picture), &look);
    assert_eq!(in_three, in_one.iter().flat_map(|v| [*v; 3]).collect::<Vec<_>>());
}

#[test]
fn a_smaller_image_has_the_averages() {
    let shrunk = |points: &[u8], samples, size, longest| shrink::shrink(points.to_vec(), samples, size, longest);
    assert_eq!(shrunk(&[0, 10, 20, 30, 40, 50, 60, 70], 1, [4, 2], 2), (vec![25, 45], [2, 1]));
    assert_eq!(shrunk(&[0, 90, 180], 1, [3, 1], 2), (vec![30, 150], [2, 1]), "a third of a point");
    assert_eq!(shrunk(&[1, 2, 3], 1, [3, 1], 3), (vec![1, 2, 3], [3, 1]), "never larger");
    assert_eq!(shrunk(&[1, 2, 3], 1, [3, 1], 900).1, [3, 1]);
    assert_eq!(shrunk(&[9; 1000], 1, [1000, 1], 10), (vec![9; 10], [10, 1]), "no side goes away");
    assert_eq!(shrunk(&[200, 255, 0, 0], 2, [2, 1], 1), (vec![200, 128], [1, 1]), "what can't be seen has no color");
    assert_eq!(shrunk(&[200, 0, 9, 0], 2, [2, 1], 1).0, [0, 0]);
    let mut random = Random::new(7);
    for _ in 0..300 {
        let size = [1 + random.below(40), 1 + random.below(40)];
        let value = random.below(256) as u8;
        let longest = 1 + random.below(40);
        let (points, to) = shrunk(&vec![value; (size[0] * size[1] * 3) as usize], 3, size, longest);
        assert!(points.len() as u32 == 3 * to[0] * to[1] && points.iter().all(|v| *v == value), "{size:?} to {to:?}");
        assert_eq!(to[0].max(to[1]), longest.min(size[0].max(size[1])));
    }
}

#[test]
fn samples_that_are_no_file_yet_are_shown_too() {
    let samples = |bits: u8, gaps: Vec<[u32; 2]>| Samples {
        width: 4,
        height: None,
        rows: 2 - gaps.len() as u32,
        gaps,
        bits_per_sample: bits.min(16),
        bits_per_point: bits,
        black: Black::Lowest,
        byte_order: ByteOrder::Little,
        per_meter: None,
    };
    let of = |samples: &Samples, bytes: &[u8], is_turned| {
        let small = preview(samples, bytes, is_turned, 100).map(|small| raw(&small.bytes).unwrap());
        small.map(|raw| if let Values::Eight(points) = raw.values { points } else { panic!("16 bits") })
    };
    let near = |one: &[u8], other: &[u8]| one.len() == other.len() && one.iter().zip(other).all(|(a, b)| a.abs_diff(*b) < 12);
    let flat = [200; 8];
    assert!(near(&of(&samples(8, vec![]), &flat, false).unwrap(), &flat));
    assert!(near(&of(&samples(8, vec![]), &flat, true).unwrap(), &[55; 8]), "the setting turns them round");
    assert!(near(&of(&Samples { black: Black::Highest, ..samples(8, vec![]) }, &flat, false).unwrap(), &[55; 8]), "so does the source");
    // The darkest of 16 bits is black and the brightest white, whatever they are.
    let deep: Vec<u8> = [3000u16, 3000, 3000, 3000, 7000, 7000, 7000, 7000].iter().flat_map(|v| v.to_le_bytes()).collect();
    assert!(near(&of(&samples(16, vec![]), &deep, false).unwrap(), &[0, 0, 0, 0, 255, 255, 255, 255]));
    let same: Vec<u8> = [3000u16; 8].iter().flat_map(|v| v.to_be_bytes()).collect();
    assert!(of(&Samples { byte_order: ByteOrder::Big, ..samples(16, vec![]) }, &same, false).is_ok());
    // A missing row lies in between.
    assert_eq!(of(&samples(8, vec![[0, 1]]), &flat, false).unwrap().len(), 8);
    assert!(of(&samples(8, vec![[0, 1]]), &flat[..4], false).is_err() && of(&samples(12, vec![]), &flat, false).is_err());
    assert_eq!(preview(&Samples { width: 1 << 14, rows: 1 << 14, ..samples(8, vec![]) }, &[], false, 100), Err(NotRead::TooLarge));
}

#[test]
fn a_look_that_changes_nothing_says_so() {
    let all = || gray(256, 1, |x, _| x as u8);
    let stored: Vec<u8> = (0..=255).collect();
    let some = [
        NONE,
        Look { window_max: 255, gamma: 1.004, ..NONE },
        Look { window_min: 9, window_max: 0, gamma: 0.0, sharpen: -1, ..NONE },
        Look { window_min: 1, window_max: 255, ..NONE },
        Look { window_max: 254, ..NONE },
        Look { gamma: 1.01, ..NONE },
        Look { sharpen: 1, ..NONE },
        Look { smooth: Smooth::Low, ..NONE },
        Look { is_auto_contrast: true, ..NONE },
        Look { is_inverted: true, ..NONE },
    ];
    assert_eq!(some.map(|look| look.is_as_stored()), [true, true, true, false, false, false, false, false, false, false]);
    for look in some.into_iter().filter(Look::is_as_stored) {
        assert_eq!(shown(all(), &look), stored, "{look:?}");
    }
}

#[test]
fn a_whole_picture_keeps_each_point() {
    let wide = jpeg(&vec![90; 5000 * 3], 1, 5000, 3).unwrap();
    let size = |bytes: &[u8]| raw(bytes).map(|raw| [raw.width, raw.height]).unwrap();
    assert_eq!(size(&small(&wide, u32::MAX, &NONE).unwrap().bytes), [MAX_LONGEST, 2]);
    let whole = whole(&wide, &Look { is_inverted: true, ..NONE }).unwrap();
    assert_eq!((size(&whole.bytes), [whole.width, whole.height]), ([5000, 3], [5000, 3]));
}

#[test]
fn from_a_file_to_a_file() {
    let wave = |samples: u32| -> Vec<u8> { (0..60 * 40 * samples).map(|i| (i / samples % 60 * 4) as u8).collect() };
    let gray = jpeg(&wave(1), 1, 60, 40).unwrap();
    let made = small(&gray, 30, &Look::default()).unwrap();
    assert_eq!((made.mime, made.width, made.height), ("image/jpeg", 60, 40));
    let back = crate::read(&made.bytes).unwrap();
    assert_eq!((back.width, back.height), (30, 20));
    let colors: Vec<u8> = wave(1).iter().flat_map(|v| [*v, 200, 20]).collect();
    let made = small(&jpeg(&colors, 3, 60, 40).unwrap(), 4096, &Look::default()).unwrap();
    let back = raw(&made.bytes).unwrap();
    assert_eq!((made.mime, back.samples, back.width), ("image/jpeg", 3, 60));
    let Values::Eight(points) = back.values else { panic!("16 bits") };
    assert!(points.iter().zip(&colors).all(|(a, b)| a.abs_diff(*b) < 24));
    let clear: Vec<u8> = wave(1).iter().flat_map(|v| [*v, *v, 9, 255 - *v]).collect();
    let made = small(&png(&clear, 4, 60, 40).unwrap(), 20, &Look::default()).unwrap();
    assert_eq!((made.mime, raw(&made.bytes).unwrap().samples), ("image/png", 4));
    assert_eq!(small(&gray[..gray.len() - 9], 30, &Look::default()), Err(NotRead::Unreadable("a JPEG that is damaged or cut off")));
    assert!(small(b"no picture", 30, &Look::default()).is_err());
    assert_eq!(crate::read(&small(&gray, 0, &Look::default()).unwrap().bytes).unwrap().width, 1);
}
