// SPDX-License-Identifier: AGPL-3.0-or-later
//! The first picture of a GIF (GIF89a). What others move is a still picture in a chart.

use crate::read::{Raw, points};
use crate::{Kind, NotRead, Values};

pub(crate) const STARTS: [&[u8]; 2] = [b"GIF87a", b"GIF89a"];

const DAMAGED: NotRead = NotRead::Unreadable("a GIF that is damaged or cut off");
/// A code has at most 12 bits and stands for at most so many points.
const MOST_IN_A_CODE: usize = 4096;
const NONE: u16 = u16::MAX;

pub(crate) fn read(bytes: &[u8]) -> Result<Raw, NotRead> {
    picture(bytes).ok_or(DAMAGED)?
}

/// `None` if it ends too early, or says what can't be.
fn picture(b: &[u8]) -> Option<Result<Raw, NotRead>> {
    let half = |at: usize| Some(u16::from_le_bytes([*b.get(at)?, *b.get(at + 1)?]));
    let (width, height) = (half(6)?, half(8)?);
    let count = match points(width.into(), height.into()) {
        Ok(0) => return None,
        Ok(count) => count,
        Err(why) => return Some(Err(why)),
    };
    let mut at = 13;
    let all = table(b, *b.get(10)?, &mut at)?;
    let mut clear = None;
    loop {
        at += 1;
        match *b.get(at - 1)? {
            // Something beside the picture. One kind says which color can be seen through.
            0x21 => {
                let data = b.get(at..at + 6)?;
                if data[..2] == [0xF9, 4] {
                    clear = (data[2] & 1 == 1).then_some(data[5]);
                }
                at = blocks(b, at + 1)?.1;
            }
            0x2C => break,
            _ => return None,
        }
    }
    let (left, top, w, h, flags) = (half(at)?, half(at + 2)?, half(at + 4)?, half(at + 6)?, *b.get(at + 8)?);
    if w == 0 || h == 0 || left.checked_add(w)? > width || top.checked_add(h)? > height {
        return None;
    }
    at += 9;
    let own = table(b, flags, &mut at)?;
    let colors = if own.is_empty() { all } else { own };
    let (bits, data) = (*b.get(at)?, blocks(b, at + 1)?.0);
    let inside = usize::from(w) * usize::from(h);
    if count.max(inside) > MOST_IN_A_CODE * 8 * data.len() {
        return Some(Err(NotRead::Unreadable("a GIF that is shorter than its picture")));
    }
    let numbers = unpack(&data, bits, inside)?;
    // What the picture leaves free, and its clear color, can be seen through.
    let is_see_through = clear.is_some_and(|c| numbers.contains(&c)) || inside < count;
    let samples = if is_see_through { 4 } else { 3 };
    let mut out = vec![0; count * samples];
    let rows = order(h, flags & 0x40 != 0);
    for (row, y) in numbers.chunks(w.into()).zip(rows) {
        let start = (usize::from(top) + y) * usize::from(width) + usize::from(left);
        for (number, to) in row.iter().zip(out[start * samples..].chunks_mut(samples)) {
            to[..3].copy_from_slice(colors.get(usize::from(*number))?);
            if is_see_through {
                to[3] = if clear == Some(*number) { 0 } else { 255 };
            }
        }
    }
    let (width, height, samples) = (width.into(), height.into(), samples as u8);
    Some(Ok(Raw { width, height, samples, values: Values::Eight(out), bits_stored: 8, is_negative: false, kind: Kind::Picture, point_mm: None }))
}

/// The colors that stand at `at`, if the flags say that there are any.
fn table<'a>(b: &'a [u8], flags: u8, at: &mut usize) -> Option<&'a [[u8; 3]]> {
    if flags & 0x80 == 0 {
        return Some(&[]);
    }
    let length = 3 << ((flags & 7) + 1);
    *at += length;
    Some(b.get(*at - length..*at)?.as_chunks().0)
}

/// Data in blocks of up to 255 bytes, each behind its length, until one has none. Also where it ends.
fn blocks(b: &[u8], mut at: usize) -> Option<(Vec<u8>, usize)> {
    let mut out = Vec::new();
    loop {
        let length = usize::from(*b.get(at)?);
        out.extend_from_slice(b.get(at + 1..at + 1 + length)?);
        at += 1 + length;
        if length == 0 {
            return Some((out, at));
        }
    }
}

/// Which row comes when: from the top, or every eighth first and then those between.
fn order(height: u16, is_in_steps: bool) -> Vec<usize> {
    let height = height.into();
    let steps: &[(usize, usize)] = if is_in_steps { &[(0, 8), (4, 8), (2, 4), (1, 2)] } else { &[(0, 1)] };
    steps.iter().flat_map(|(from, step)| (*from..height).step_by(*step)).collect()
}

/// LZW with codes that grow from `bits` + 1 to 12 bits. `None` if it doesn't give `count` points.
fn unpack(data: &[u8], bits: u8, count: usize) -> Option<Vec<u8>> {
    if !(2..=8).contains(&bits) {
        return None;
    }
    let (reset, end) = (1_u16 << bits, (1 << bits) + 1);
    // What a code stands for: what another one does, and one point more.
    let mut before = [NONE; MOST_IN_A_CODE];
    let mut last = [0_u8; MOST_IN_A_CODE];
    let mut first = [0_u8; MOST_IN_A_CODE];
    for v in 0..reset {
        // It fits: below 256.
        (last[usize::from(v)], first[usize::from(v)]) = (v as u8, v as u8);
    }
    let (mut out, mut next, mut previous) = (Vec::with_capacity(count), end + 1, NONE);
    let (mut length, mut held, mut waiting) = (u32::from(bits) + 1, 0_u32, 0_u32);
    let mut bytes = data.iter();
    while out.len() < count {
        while waiting < length {
            held |= u32::from(*bytes.next()?) << waiting;
            waiting += 8;
        }
        let code = (held & ((1 << length) - 1)) as u16;
        held >>= length;
        waiting -= length;
        if code == reset {
            (length, next, previous) = (u32::from(bits) + 1, end + 1, NONE);
            continue;
        }
        if code == end || code > next || (code == next || code > end) && previous == NONE {
            return None;
        }
        if previous != NONE && usize::from(next) < MOST_IN_A_CODE {
            // A code may mean the one that is just being made: what came before, and its own first point.
            let point = first[usize::from(if code == next { previous } else { code })];
            (before[usize::from(next)], last[usize::from(next)], first[usize::from(next)]) = (previous, point, first[usize::from(previous)]);
            next += 1;
            if next.is_power_of_two() && length < 12 {
                length += 1;
            }
        } else if code == next {
            return None;
        }
        let start = out.len();
        let mut at = code;
        while at != NONE {
            out.push(last[usize::from(at)]);
            at = before[usize::from(at)];
        }
        out[start..].reverse();
        previous = code;
    }
    out.truncate(count);
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::random::Random;
    use crate::read::raw;

    /// Writes codes that say one point each, and starts anew before they would grow.
    fn packed(numbers: &[u8], bits: u8) -> Vec<u8> {
        let (mut held, mut waiting, mut data) = (0_u32, 0, Vec::new());
        let mut put = |code: u32| {
            held |= code << waiting;
            waiting += u32::from(bits) + 1;
            while waiting >= 8 {
                data.push(held as u8);
                held >>= 8;
                waiting -= 8;
            }
        };
        for some in numbers.chunks((1 << bits) - 2) {
            put(1 << bits);
            some.iter().for_each(|n| put(u32::from(*n)));
        }
        put((1 << bits) + 1);
        put(0);
        put(0);
        let mut out = vec![bits];
        for some in data.chunks(255) {
            out.push(some.len() as u8);
            out.extend(some);
        }
        out.push(0);
        out
    }

    fn gif(size: [u16; 2], colors: &[[u8; 3]], clear: Option<u8>, place: [u16; 4], in_steps: bool, data: &[u8]) -> Vec<u8> {
        let mut out = b"GIF89a".to_vec();
        out.extend(size.iter().flat_map(|n| n.to_le_bytes()));
        out.extend([0x80 | (colors.len().ilog2() - 1) as u8, 0, 0]);
        out.extend(colors.iter().flatten());
        // Something that nobody here reads, and then the clear color.
        out.extend(b"\x21\xFE\x03abc\x00");
        out.extend([0x21, 0xF9, 4, u8::from(clear.is_some()), 0, 0, clear.unwrap_or_default(), 0]);
        out.push(0x2C);
        out.extend(place.iter().flat_map(|n| n.to_le_bytes()));
        out.push(if in_steps { 0x40 } else { 0 });
        out.extend(data);
        out.push(0x3B);
        out
    }

    fn eight(raw: &Raw) -> &[u8] {
        let Values::Eight(v) = &raw.values else { panic!("16 bits") };
        v
    }

    const COLORS: [[u8; 3]; 4] = [[0; 3], [9, 9, 9], [200, 10, 0], [255; 3]];

    #[test]
    fn colors_places_and_what_is_clear() {
        let whole = raw(&gif([3, 2], &COLORS, None, [0, 0, 3, 2], false, &packed(&[0, 1, 2, 3, 0, 1], 2))).unwrap();
        assert_eq!((whole.width, whole.height, whole.samples), (3, 2, 3));
        assert_eq!(eight(&whole), [COLORS[0], COLORS[1], COLORS[2], COLORS[3], COLORS[0], COLORS[1]].as_flattened());
        let clear = raw(&gif([2, 1], &COLORS, Some(3), [0, 0, 2, 1], false, &packed(&[3, 2], 2))).unwrap();
        assert_eq!((clear.samples, eight(&clear)[3], &eight(&clear)[4..]), (4, 0, &[200, 10, 0, 255][..]));
        let part = raw(&gif([2, 2], &COLORS, None, [1, 1, 1, 1], false, &packed(&[1], 2))).unwrap();
        assert_eq!(eight(&part), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9, 9, 9, 255]);
        let rows: Vec<u8> = (0..10).map(|y| y % 4).collect();
        let steps = raw(&gif([1, 10], &COLORS, None, [0, 0, 1, 10], true, &packed(&[0, 8, 4, 2, 6, 1, 3, 5, 7, 9].map(|y| rows[y]), 2))).unwrap();
        assert_eq!(eight(&steps), rows.iter().flat_map(|n| COLORS[usize::from(*n)]).collect::<Vec<_>>());
        let gray = gif([2, 1], &COLORS, None, [0, 0, 2, 1], false, &packed(&[1, 3], 2));
        assert_eq!(crate::read(&gray).unwrap().values, Values::Eight(vec![9, 255]));
    }

    /// Codes that stand for many points, in a picture of 64 by 64 whose points are (x * y / 7) % 16. Chromium reads it so too.
    #[test]
    fn codes_that_grow() {
        let data = include_bytes!("../tests/data/growing.gif");
        let read = raw(data).unwrap();
        let expected: Vec<u8> = (0..64 * 64).map(|i| ((i % 64) * (i / 64) / 7 % 16 * 17) as u8).collect();
        assert!(eight(&read).chunks(3).map(|p| p[0]).eq(expected));
    }

    #[test]
    fn damaged_files_get_an_answer() {
        let good = include_bytes!("../tests/data/growing.gif");
        for i in 0..good.len() - 2 {
            assert!(raw(&good[..i]).is_err(), "cut at {i}");
        }
        let mut random = Random::new(8);
        for _ in 0..3000 {
            let mut b = good.to_vec();
            let at = random.below(b.len() as u32) as usize;
            b[at] = random.below(256) as u8;
            let _ = raw(&b);
        }
        let large = gif([8192, 8192], &COLORS, None, [0, 0, 1, 1], false, &packed(&[1], 2));
        assert_eq!(raw(&large).err(), Some(NotRead::Unreadable("a GIF that is shorter than its picture")));
        assert_eq!(raw(&gif([8193, 8192], &COLORS, None, [0, 0, 1, 1], false, &[])).err(), Some(NotRead::TooLarge));
    }
}
