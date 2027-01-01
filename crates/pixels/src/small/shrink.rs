// SPDX-License-Identifier: AGPL-3.0-or-later
//! An image with fewer points: each is the average of the area that it covers, so nothing thin is skipped.

/// `samples` values for each point. Comes back as it is if it isn't longer than `longest`. Never with more than 4096 points a side.
pub(super) fn shrink(points: Vec<u8>, samples: u8, size: [u32; 2], longest: u32) -> (Vec<u8>, [u32; 2]) {
    let long = size[0].max(size[1]);
    if long <= longest {
        return (points, size);
    }
    let to = size.map(|n| ((2 * u64::from(n) * u64::from(longest) + u64::from(long)) / (2 * u64::from(long))).max(1) as u32);
    let samples = usize::from(samples);
    let (width, height, w, h) = (size[0] as usize, size[1] as usize, to[0] as usize, to[1] as usize);
    let (columns, lines) = (parts(width, w), parts(height, h));
    let mut out = Vec::with_capacity(w * h * samples);
    // A point that is hardly seen counts for as little in the color.
    let has_opacity = samples.is_multiple_of(2);
    for line in lines {
        let mut sums = vec![0_u64; w * samples];
        for (y, down) in line {
            let row = &points[y * width * samples..(y + 1) * width * samples];
            for (sum, column) in sums.chunks_mut(samples).zip(&columns) {
                for (x, across) in column {
                    let p = &row[x * samples..(x + 1) * samples];
                    let weight = down * across;
                    let opacity = if has_opacity { u64::from(p[samples - 1]) } else { 1 };
                    for (i, (sum, v)) in sum.iter_mut().zip(p).enumerate() {
                        *sum += weight * u64::from(*v) * if has_opacity && i == samples - 1 { 1 } else { opacity };
                    }
                }
            }
        }
        let all = (width * height) as u64;
        for sum in sums.chunks(samples) {
            let colors = if has_opacity { sum[samples - 1] } else { all };
            for (i, v) in sum.iter().enumerate() {
                let all = if has_opacity && i == samples - 1 { all } else { colors };
                out.push(if all == 0 { 0 } else { ((2 * v + all) / (2 * all)) as u8 });
            }
        }
    }
    (out, to)
}

/// For each of `to` places the ones of `from` that it covers, and how much of each, in parts of `from`.
fn parts(from: usize, to: usize) -> Vec<Vec<(usize, u64)>> {
    (0..to)
        .map(|i| {
            let (start, end) = (i * from, (i + 1) * from);
            (start / to..end.div_ceil(to)).map(|at| (at, (end.min((at + 1) * to) - start.max(at * to)) as u64)).collect()
        })
        .collect()
}
