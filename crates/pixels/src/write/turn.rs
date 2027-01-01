// SPDX-License-Identifier: AGPL-3.0-or-later
//! Samples of more than 8 bits: read from their bytes, turned round without loss, and their window.
//! Translated from `Gray16Samples` and `DicomIntraOralWriter.GetWindow` and `GetBitsStored`.

use super::{ByteOrder, Samples, Source};

pub(super) fn samples(bytes: &[u8], order: ByteOrder) -> Vec<u16> {
    let of = match order {
        ByteOrder::Little => u16::from_le_bytes,
        ByteOrder::Big => u16::from_be_bytes,
    };
    bytes.as_chunks().0.iter().map(|b| of(*b)).collect()
}

/// How many lower bits are really used, if that is known and no sample says otherwise.
pub(super) fn effective_bits(samples: &Samples, source: &Source, values: &[u16]) -> Option<u8> {
    let said = source.effective_bits.or(Some(samples.bits_per_sample).filter(|b| *b < 16));
    said.filter(|b| (1..=16).contains(b) && values.iter().all(|v| *v <= highest(*b)))
}

/// The highest value of so many bits.
fn highest(bits: u8) -> u16 {
    u16::MAX >> (16 - bits)
}

/// 0 stays 0, as it marks what the sensor didn't see; of the others the lowest becomes the highest. Done twice, it is undone.
pub(super) fn turn(values: &mut [u16], effective_bits: Option<u8>) {
    let highest = effective_bits.map_or(u16::MAX, highest);
    values.iter_mut().filter(|v| **v != 0).for_each(|v| *v = highest - (*v - 1));
}

/// 12 or 16. Values are never moved, so 13 to 15 bits are stored as 16.
pub(super) fn bits_stored(values: &[u16], effective_bits: Option<u8>) -> u16 {
    if effective_bits.is_some_and(|b| b <= 12) && values.iter().all(|v| *v <= 4095) { 12 } else { 16 }
}

/// The values that 0.5% and 99.5% of all don't exceed, those of 0 left out; 0 and 0 if there are no others.
pub(super) fn window(values: &[u16]) -> [u16; 2] {
    let mut counts = vec![0_u64; 1 << 16];
    values.iter().for_each(|v| counts[usize::from(*v)] += 1);
    counts[0] = 0;
    let all: u64 = counts.iter().sum();
    let at_rank = |rank: u64| {
        let mut sum = 0;
        (0..=u16::MAX).zip(&counts).find(|(_, n)| {
            sum += **n;
            sum >= rank
        })
    };
    // In whole numbers, rounded up, so that no rounding moves a rank.
    [5, 995].map(|n| if all == 0 { 0 } else { at_rank((n * all).div_ceil(1000)).map_or(0, |(v, _)| v) })
}

/// The window on the scale of 0 to 255 that the document has: it covers the one of the values, and its upper end is above the lower.
pub(super) fn stored_window([low, high]: [u16; 2], bits_stored: u16) -> [u8; 2] {
    let scale = if bits_stored == 12 { 16 } else { 256 };
    let min = (low / scale).min(254);
    let max = high.max(low).div_ceil(scale).clamp(min + 1, 255);
    [min as u8, max as u8]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_window_leaves_out_zeros_and_the_outermost() {
        let counted: Vec<u16> = [0; 200].into_iter().chain(1..=1000).collect();
        assert_eq!(window(&counted), [5, 995]);
        assert_eq!(window(&[0; 100]), [0, 0]);
        assert_eq!(window(&[]), [0, 0]);
        assert_eq!(window(&[0, 0, 7]), [7, 7]);
        let mut flat = vec![2000; 1000];
        (flat[0], flat[1]) = (1, 65535);
        assert_eq!(window(&flat), [2000, 2000]);
    }

    #[test]
    fn the_stored_window_covers_it() {
        assert_eq!(stored_window([5, 995], 12), [0, 63]);
        assert_eq!(stored_window([16, 4095], 12), [1, 255]);
        assert_eq!(stored_window([5, 995], 16), [0, 4]);
        assert_eq!(stored_window([256, 257], 16), [1, 2]);
        assert_eq!(stored_window([0, 0], 16), [0, 1]);
        assert_eq!(stored_window([512, 512], 16), [2, 3]);
        assert_eq!(stored_window([65535, 65535], 16), [254, 255]);
        for low in (0..=u16::MAX).step_by(97) {
            for high in (low..=u16::MAX).step_by(89) {
                let [min, max] = stored_window([low, high], 16).map(u32::from);
                assert!(min < max && min * 256 <= u32::from(low) && (max == 255 || max * 256 >= u32::from(high)));
            }
        }
    }

    #[test]
    fn turning_is_undone_by_turning() {
        let original = [0, 1, 2, 4094, 4095];
        let mut values = original;
        turn(&mut values, Some(12));
        assert_eq!(values, [0, 4095, 4094, 2, 1]);
        turn(&mut values, Some(12));
        assert_eq!(values, original);
        turn(&mut values, None);
        assert_eq!(values, [0, 65535, 65534, 61442, 61441]);
        let mut all: Vec<u16> = (0..=u16::MAX).collect();
        turn(&mut all, Some(16));
        assert_eq!((all[0], all[1], all[65535]), (0, 65535, 1));
        turn(&mut all, Some(16));
        assert!(all.into_iter().eq(0..=u16::MAX));
    }

    #[test]
    fn bits_that_are_used() {
        let low: Vec<u16> = (0..100).map(|v| v * 41).collect();
        for (bits, stored) in [(Some(12), 12), (Some(10), 12), (None, 16), (Some(14), 16), (Some(16), 16)] {
            assert_eq!(bits_stored(&low, bits), stored, "{bits:?}");
        }
        assert_eq!(bits_stored(&[4096], Some(12)), 16);
        assert_eq!(bits_stored(&[4095], Some(12)), 12);

        let samples = |bits_per_sample| Samples {
            width: 1,
            height: Some(1),
            rows: 1,
            gaps: Vec::new(),
            bits_per_sample,
            bits_per_point: 16,
            black: super::super::Black::Lowest,
            byte_order: ByteOrder::Little,
            per_meter: None,
        };
        let said = |effective_bits| Source { effective_bits, ..Source::default() };
        assert_eq!(effective_bits(&samples(14), &said(None), &[16383]), Some(14));
        assert_eq!(effective_bits(&samples(14), &said(None), &[16384]), None, "not what it says");
        assert_eq!(effective_bits(&samples(16), &said(None), &[5]), None, "may be fewer");
        assert_eq!(effective_bits(&samples(16), &said(Some(12)), &[5]), Some(12));
        assert_eq!(effective_bits(&samples(14), &said(Some(0)), &[5]), None);
        assert_eq!(effective_bits(&samples(14), &said(Some(17)), &[5]), None);
    }
}
