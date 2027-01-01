// SPDX-License-Identifier: AGPL-3.0-or-later
//! Stands in for the rows of an X-ray that never came, before its file is made: slanted stripes, as nothing in an X-ray looks like them, where black could be
//! taken for a part of it. Translated from RowCoverage.cs (MissingRowsPattern), Gray16Builder.cs and DibBuilder.cs (FillMissing) of the Windows app.

use helper_protocol::pipe::MAX_PICTURE;
use pixels::{ByteOrder, Samples};
use std::{borrow::Cow, ops::Range};

/// Makes the picture as high as it was announced, if that is known and isn't beyond measure, with stripes in the gaps and below. Then none of its rows is
/// missing for the file. A whole picture stays as it is, and so does one whose length is wrong, which the file refuses.
pub fn filled<'a>(samples: &mut Samples, bytes: &'a [u8]) -> Cow<'a, [u8]> {
    let came = samples.gaps.iter().fold(samples.rows, |all, [_, missing]| all.saturating_add(*missing));
    let row = u64::from(samples.width) * u64::from(samples.bits_per_point / 8);
    let height = samples.height.filter(|height| *height >= came && u64::from(*height) * row <= MAX_PICTURE).unwrap_or(came);
    let gaps = std::mem::take(&mut samples.gaps);
    (samples.rows, samples.height) = (height, Some(height));
    let Ok(row) = usize::try_from(row) else { return Cow::Borrowed(bytes) };
    if row == 0 || bytes.len() != row * came as usize || (gaps.is_empty() && height == came) {
        return Cow::Borrowed(bytes);
    }
    let missing: Vec<Range<u32>> =
        gaps.iter().map(|[first, n]| *first..first.saturating_add(*n).min(came)).chain(std::iter::once(came..height)).collect();
    let point = stripe(samples, bytes);
    let mut all = bytes.to_vec();
    all.resize(row * height as usize, 0);
    for y in missing.into_iter().flatten() {
        let from = row * y as usize;
        for (x, place) in (0u32..).zip(all[from..from + row].chunks_exact_mut(point.len())) {
            if (x + y) / 8 % 2 == 0 {
                place.copy_from_slice(&point);
            } else {
                place.fill(0);
            }
        }
    }
    Cow::Owned(all)
}

/// A point of a stripe. With more than 8 bits it is the median of what came, without 0: so the window that is made from the samples stays the same.
fn stripe(samples: &Samples, bytes: &[u8]) -> Vec<u8> {
    if samples.bits_per_point != 16 {
        return vec![128; usize::from(samples.bits_per_point / 8).max(1)];
    }
    let is_little = samples.byte_order == ByteOrder::Little;
    let read = |two| if is_little { u16::from_le_bytes(two) } else { u16::from_be_bytes(two) };
    let mut counts = vec![0u64; 1 << 16];
    bytes.as_chunks().0.iter().for_each(|two| counts[usize::from(read(*two))] += 1);
    let all: u64 = counts[1..].iter().sum();
    let mut sum = 0;
    let median = (1..=u16::MAX).find(|value| {
        sum += counts[usize::from(*value)];
        all > 0 && sum * 2 >= all
    });
    let point = median.unwrap_or(1 << (samples.bits_per_sample.clamp(1, 16) - 1));
    if is_little { point.to_le_bytes() } else { point.to_be_bytes() }.to_vec()
}

#[cfg(test)]
mod tests {
    use super::*;
    use pixels::Black;

    fn samples(bits: u8, height: Option<u32>, rows: u32, gaps: Vec<[u32; 2]>) -> Samples {
        Samples {
            width: 16,
            height,
            rows,
            gaps,
            bits_per_sample: bits.min(16),
            bits_per_point: bits,
            black: Black::Lowest,
            byte_order: ByteOrder::Little,
            per_meter: None,
        }
    }

    #[test]
    fn stripes_stand_below_and_in_the_gaps() {
        // Of four rows the second is a gap, and the last never came.
        let mut of = samples(8, Some(4), 2, vec![[1, 1]]);
        let bytes: Vec<u8> = [[9; 16], [0; 16], [7; 16]].concat();
        let all = filled(&mut of, &bytes);
        assert_eq!((of.rows, of.height, of.gaps.len(), all.len()), (4, Some(4), 0, 64));
        assert_eq!((&all[..16], &all[32..48]), (&bytes[..16], &bytes[32..]), "what came stays");
        assert_eq!(all[16..32], [[128; 7].as_slice(), &[0; 8], &[128]].concat(), "slanted by a point for each row");
        assert_eq!(all[48..], [[128; 5].as_slice(), &[0; 8], &[128; 3]].concat());
    }

    #[test]
    fn with_more_bits_they_are_the_median_of_what_came() {
        let mut of = samples(16, Some(2), 1, vec![]);
        let bytes: Vec<u8> = [0u16, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 300, 500, 9000].iter().flat_map(|value| value.to_le_bytes()).collect();
        let all = filled(&mut of, &bytes);
        assert_eq!((&all[32..34], &all[46..48]), (&500u16.to_le_bytes()[..], &[0, 0][..]));
    }

    #[test]
    fn what_is_whole_or_of_unknown_or_absurd_height_gets_none() {
        for (height, rows) in [(Some(2), 2), (None, 2), (Some(u32::MAX), 2)] {
            let mut of = samples(8, height, rows, vec![]);
            let bytes = vec![5; 32];
            assert_eq!(filled(&mut of, &bytes), bytes);
            assert_eq!((of.rows, of.height), (2, Some(2)));
        }
        // A wrong length is for the file to refuse.
        let mut of = samples(8, Some(3), 2, vec![]);
        assert_eq!(filled(&mut of, &[5; 31]).len(), 31);
    }
}
