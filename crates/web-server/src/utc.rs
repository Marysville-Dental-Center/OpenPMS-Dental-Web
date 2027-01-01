// SPDX-License-Identifier: AGPL-3.0-or-later
//! Times as the API and the page read them.

use std::time::{SystemTime, UNIX_EPOCH};

/// Milliseconds since 1970.
pub fn now() -> i64 {
    let since = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
    i64::try_from(since.as_millis()).unwrap_or(i64::MAX)
}

/// "2026-12-31T23:14:09Z" for milliseconds since 1970.
pub fn utc(ms: i64) -> String {
    let (days, seconds) = (ms.div_euclid(86_400_000), ms.rem_euclid(86_400_000) / 1000);
    // Years that begin in March have their leap day at the end; 400 of them are 146,097 days.
    let day = days + 719_468;
    let (era, day) = (day.div_euclid(146_097), day.rem_euclid(146_097));
    let year = (day - day / 1460 + day / 36_524 - day / 146_096) / 365;
    let day = day - (365 * year + year / 4 - year / 100);
    let month = (5 * day + 2) / 153;
    let day = day - (153 * month + 2) / 5 + 1;
    let month = if month < 10 { month + 3 } else { month - 9 };
    let year = year + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z", seconds / 3600, seconds / 60 % 60, seconds % 60)
}

/// Milliseconds since 1970 of a time as the API writes it: "2026-12-31T23:14:09.123Z" or "2026-12-31T15:14:09-08:00".
pub fn read(text: &str) -> Option<i64> {
    let number = |from: usize, to: usize| text.get(from..to).filter(|part| part.bytes().all(|b| b.is_ascii_digit()))?.parse::<i64>().ok();
    let (year, month, day) = (number(0, 4)?, number(5, 7)?, number(8, 10)?);
    let seconds = number(11, 13)? * 3600 + number(14, 16)? * 60 + number(17, 19)?;
    let rest = text.get(19..)?.trim_start_matches(|c: char| c == '.' || c.is_ascii_digit());
    let ahead = match rest.as_bytes() {
        [b'Z'] => 0,
        [sign @ (b'+' | b'-'), ..] if rest.len() == 6 => {
            let at = text.len() - 5;
            (number(at, at + 2)? * 3600 + number(at + 3, at + 5)? * 60) * if *sign == b'-' { -1 } else { 1 }
        }
        _ => return None,
    };
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    // As above, the other way round.
    let (year, month) = if month > 2 { (year, month - 3) } else { (year - 1, month + 9) };
    let days = year * 365 + year.div_euclid(4) - year.div_euclid(100) + year.div_euclid(400) + (153 * month + 2) / 5 + day - 1 - 719_468;
    Some((days * 86_400 + seconds - ahead) * 1000)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_time_is_written_as_utc() {
        assert_eq!(utc(0), "1970-01-01T00:00:00Z");
        assert_eq!(utc(-1000), "1969-12-31T23:59:59Z");
        assert_eq!(utc(951_782_400_000), "2000-02-29T00:00:00Z");
        assert_eq!(utc(1_798_761_599_999), "2026-12-31T23:59:59Z");
        assert_eq!(utc(1_798_761_600_000), "2027-01-01T00:00:00Z");
    }

    #[test]
    fn a_time_of_the_api_is_read() {
        for text in ["1970-01-01T00:00:00Z", "2000-02-29T12:30:59Z", "2026-12-31T23:59:59Z", "2027-03-01T00:00:00Z"] {
            assert_eq!(read(text).map(utc).as_deref(), Some(text));
        }
        assert_eq!(read("2026-12-31T15:14:09-08:00").map(utc).as_deref(), Some("2026-12-31T23:14:09Z"));
        assert_eq!(read("2027-01-01T05:00:00.1234567+05:30").map(utc).as_deref(), Some("2026-12-31T23:30:00Z"));
        for wrong in [
            "",
            "2026-12-31",
            "2026-12-31T23:14:09",
            "2026-13-31T23:14:09Z",
            "2026-12-31T23:14:09+8",
            "2026-12-31Tab:14:09Z",
            "2026-12-31T23:14:0\u{e9}Z",
        ] {
            assert_eq!(read(wrong), None, "{wrong}");
        }
    }
}
