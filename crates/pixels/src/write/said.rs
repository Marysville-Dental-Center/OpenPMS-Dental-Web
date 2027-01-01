// SPDX-License-Identifier: AGPL-3.0-or-later
//! The description that a source gives with an image, `capture-metadata/1`: JSON, either the object itself or one that is wrapped in another. What is
//! missing, of another kind or unknown never costs an image; but an image counts as changed if somebody may have changed it.

use std::fmt;

use serde::de::{Deserialize, Deserializer, MapAccess, SeqAccess, Visitor};

use super::{Exposure, Local, MAX_MINUTES_AHEAD, Source};

const SCHEMA: &str = "capture-metadata/1";
/// A whole object, so much deep. The reader has a limit of its own, above this one.
const MAX_DEPTH: usize = 64;
/// The most that the API keeps of the rendering's name.
const MAX_RENDERING: usize = 32;
/// What was changed in a picture, in at most so many characters.
const MAX_ADJUSTMENTS: usize = 1000;

/// What the source said about its own picture for display.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct AboutDisplay {
    /// It can't be told how this picture lies or what it is, so it isn't used.
    pub is_doubtful: bool,
    /// By how many degrees it is turned against the original: 0, 90, 180 or 270.
    pub degrees: u16,
    /// Its width and height, if the source named them.
    pub size: Option<[u32; 2]>,
    /// How it was made, for `Rendering` of the API.
    pub rendering: String,
    /// What was changed in it, for `Adjustments` of the API.
    pub adjustments: String,
}

/// JSON with its members in their order, as the first object that fits counts.
enum Json {
    Null,
    Bool(bool),
    Number(f64, String),
    Text(String),
    List(Vec<Json>),
    Object(Vec<(String, Json)>),
}

impl Source {
    /// Reads a description. `None` if it is no JSON, or none that this version knows: then nothing is known about the image.
    pub fn read(description: &str) -> Option<Self> {
        let json: Json = serde_json::from_str(description.trim_start_matches('\u{FEFF}').trim_end_matches(['\0', '\r', '\n', ' '])).ok()?;
        let said = json.find(MAX_DEPTH)?;
        let text = |name: &str| said.get(name).and_then(Json::text).unwrap_or_default().to_owned();
        let positive = |v: &Json| v.number().filter(|n| *n > 0.0);
        let adjustments = said.get("adjustments");
        let exposure = said.get("configuredExposure");
        let set = |name: &str| exposure.and_then(|e| e.get(name)).and_then(Json::number).filter(|n| *n >= 0.0);
        Some(Self {
            manufacturer: text("manufacturer"),
            model: text("model"),
            serial: text("serial"),
            detector: text("detectorType"),
            capture_id: text("captureId"),
            acquired: said.get("acquiredAt").and_then(Json::text).and_then(moment),
            point_mm: said.get("pixelSpacingMm").and_then(|v| {
                let Json::List(v) = v else { return None };
                let [x, y] = &v[..] else { return None };
                positive(x).zip(positive(y)).map(Into::into)
            }),
            effective_bits: said.get("effectiveBits").and_then(Json::whole).filter(|b| (1..=16).contains(b)).map(|b| b as u8),
            is_logarithmic: false,
            is_processed: said.get("rendering").and_then(Json::text).is_some_and(|r| r != "original")
                || adjustments.is_some_and(|a| !is_untouched(a)),
            is_turned: adjustments.is_some_and(|a| !lies_as_taken(a)),
            exposure: Exposure { kv: set("kv"), ma: set("ma"), seconds: set("s"), dap: set("dap") },
            display: said.get_with_null("display").map(AboutDisplay::read).unwrap_or_default(),
        })
    }
}

impl AboutDisplay {
    /// By the rules of `DisplayDibCheck`.
    fn read(said: &Json) -> Self {
        let doubtful = Self { is_doubtful: true, ..Self::default() };
        let Json::Object(_) = said else { return doubtful };
        let size = |name| said.get(name).and_then(Json::whole).and_then(|n| u32::try_from(n).ok());
        // A size that is said must be right, so one that can't be read isn't.
        let Some(size) = size("width").zip(size("height")) else { return doubtful };
        let rendering = said.get("rendering").and_then(|r| if let Json::Text(t) = r { Some(short(t)) } else { None }).unwrap_or_default();
        let read = Self { size: Some(size.into()), rendering, ..Self::default() };
        let adjustments = match said.get("adjustments") {
            None => return read,
            Some(Json::Object(members)) => members,
            Some(_) => return doubtful,
        };
        let among = said.get("adjustments");
        let degrees = match among.and_then(|a| a.get("rotate")).map(Json::whole) {
            None => 0,
            Some(Some(degrees @ (0 | 90 | 180 | 270))) => degrees as u16,
            Some(_) => return doubtful,
        };
        let is_known = match among.and_then(|a| a.get("flip")) {
            None => true,
            Some(Json::Text(flip)) => ["none", "h", "v", "both"].contains(&flip.trim().to_lowercase().as_str()),
            Some(_) => false,
        };
        if !is_known {
            return doubtful;
        }
        Self { degrees, adjustments: written(adjustments), ..read }
    }
}

/// Neither turned nor flipped. What can't be read may have been anything.
fn lies_as_taken(adjustments: &Json) -> bool {
    let Json::Object(_) = adjustments else { return false };
    let is_flipped = |flip: &Json| !matches!(flip, Json::Text(t) if t.trim().eq_ignore_ascii_case("none"));
    adjustments.get("rotate").is_none_or(|v| v.whole() == Some(0)) && !adjustments.get("flip").is_some_and(is_flipped)
}

/// Nothing was changed in the picture. A member that this version doesn't know may stand for a change.
fn is_untouched(adjustments: &Json) -> bool {
    let Json::Object(members) = adjustments else { return false };
    let is_same = |(name, value): &(String, Json)| match (name.as_str(), value) {
        ("rotate" | "flip", _) => true,
        ("brightness" | "contrast", v) => v.is_null() || v.whole() == Some(50),
        ("relief" | "sharpen", v) => v.is_null() || v.whole() == Some(0),
        ("invert", v) => matches!(v, Json::Null | Json::Bool(false)),
        ("gamma", v) => v.is_null() || v.number().is_some_and(|g| (g - 1.0).abs() < 1e-9),
        ("levels", Json::List(v)) => matches!(&v[..], [low, high] if low.whole() == Some(0) && high.whole() == Some(255)),
        ("levels", v) => v.is_null(),
        _ => false,
    };
    lies_as_taken(adjustments) && members.iter().all(is_same)
}

/// Date and time of the day with the distance to UTC, without which they say nothing: `2026-10-31T14:25:30.123+01:00`.
fn moment(text: &str) -> Option<(Local, i16)> {
    let b = text.as_bytes();
    let number = |from: usize, to: usize| {
        let digits = b.get(from..to)?;
        digits.iter().try_fold(0_u16, |n, d| d.is_ascii_digit().then(|| n * 10 + u16::from(d - b'0')))
    };
    let signs = [(4, b'-'), (7, b'-'), (10, b'T'), (13, b':'), (16, b':')];
    if !signs.iter().all(|(at, sign)| b.get(*at) == Some(sign)) {
        return None;
    }
    let mut end = 19;
    let mut millisecond = 0;
    if b.get(end) == Some(&b'.') {
        let digits = b[20..].iter().take_while(|d| d.is_ascii_digit()).count();
        if !(1..=7).contains(&digits) {
            return None;
        }
        end = 20 + digits;
        millisecond = (0..3).fold(0, |n, i| n * 10 + b[20..end].get(i).map_or(0, |d| u16::from(d - b'0')));
    }
    let ahead = match b.get(end..)? {
        [b'Z'] => 0,
        [sign @ (b'+' | b'-'), _, _, b':', _, _] => {
            let (hours, minutes) = (number(end + 1, end + 3)?, number(end + 4, end + 6)?);
            // At most 99 * 60 + 59.
            let ahead = (minutes < 60).then_some((hours * 60 + minutes) as i16)?;
            if *sign == b'-' { -ahead } else { ahead }
        }
        _ => return None,
    };
    let two = |at| number(at, at + 2).map(|n| n as u8);
    let (month, day, hour, minute, second) = (two(5)?, two(8)?, two(11)?, two(14)?, two(17)?);
    let at = Local { year: number(0, 4)?, month, day, hour, minute, second, millisecond };
    (at.is_sound() && ahead.unsigned_abs() <= MAX_MINUTES_AHEAD).then_some((at, ahead))
}

/// For the chart: no control characters, and not long.
fn short(text: &str) -> String {
    clean(text).trim().chars().take(MAX_RENDERING).collect()
}

fn clean(text: &str) -> String {
    text.chars().filter(|c| !c.is_control()).collect()
}

/// `rotate=90;levels=[0,255]`, as the Windows app keeps them with a pair.
fn written(adjustments: &[(String, Json)]) -> String {
    let of = |(name, value): &(String, Json)| {
        let (name, value) = (clean(name).replace('=', "").replace(';', ","), clean(&value.shown(0)).replace(';', ","));
        (!name.trim().is_empty()).then(|| format!("{}={}", name.trim(), value.trim()))
    };
    let all = adjustments.iter().filter_map(of).collect::<Vec<_>>().join(";");
    if all.chars().count() <= MAX_ADJUSTMENTS { all } else { all.chars().take(MAX_ADJUSTMENTS - 3).chain("...".chars()).collect() }
}

impl Json {
    /// The first object that says it is such a description, from the outside in.
    fn find(&self, depth: usize) -> Option<&Self> {
        let depth = depth.checked_sub(1)?;
        match self {
            Self::Object(_) if matches!(self.get("schema"), Some(Self::Text(t)) if t == SCHEMA) => Some(self),
            Self::Object(members) => members.iter().find_map(|(_, v)| v.find(depth)),
            Self::List(items) => items.iter().find_map(|v| v.find(depth)),
            _ => None,
        }
    }

    /// A member that isn't `null`.
    fn get(&self, name: &str) -> Option<&Self> {
        self.get_with_null(name).filter(|v| !v.is_null())
    }

    fn get_with_null(&self, name: &str) -> Option<&Self> {
        let Self::Object(members) = self else { return None };
        members.iter().find(|(n, _)| n == name).map(|(_, v)| v)
    }

    fn is_null(&self) -> bool {
        matches!(self, Self::Null)
    }

    /// A text, or a number as it is written: some send a serial number so.
    fn text(&self) -> Option<&str> {
        if let Self::Text(t) | Self::Number(_, t) = self { Some(t) } else { None }
    }

    fn number(&self) -> Option<f64> {
        if let Self::Number(n, _) = self { Some(*n) } else { None }
    }

    /// A number without a fraction.
    fn whole(&self) -> Option<i32> {
        self.number().filter(|n| n.fract() == 0.0 && n.abs() <= f64::from(i32::MAX)).map(|n| n as i32)
    }

    /// As a word of the list of changes.
    fn shown(&self, depth: usize) -> String {
        match self {
            Self::Null => "null".into(),
            Self::Bool(b) => b.to_string(),
            Self::Number(_, t) | Self::Text(t) => t.clone(),
            Self::List(_) if depth > 2 => "[...]".into(),
            Self::List(items) => format!("[{}]", items.iter().map(|v| v.shown(depth + 1)).collect::<Vec<_>>().join(",")),
            Self::Object(_) => "{}".into(),
        }
    }
}

impl<'de> Deserialize<'de> for Json {
    fn deserialize<D: Deserializer<'de>>(from: D) -> Result<Self, D::Error> {
        from.deserialize_any(Any)
    }
}

struct Any;

impl<'de> Visitor<'de> for Any {
    type Value = Json;

    fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("JSON")
    }

    fn visit_unit<E>(self) -> Result<Json, E> {
        Ok(Json::Null)
    }

    fn visit_bool<E>(self, v: bool) -> Result<Json, E> {
        Ok(Json::Bool(v))
    }

    fn visit_i64<E>(self, v: i64) -> Result<Json, E> {
        Ok(Json::Number(v as f64, v.to_string()))
    }

    fn visit_u64<E>(self, v: u64) -> Result<Json, E> {
        Ok(Json::Number(v as f64, v.to_string()))
    }

    fn visit_f64<E>(self, v: f64) -> Result<Json, E> {
        Ok(Json::Number(v, v.to_string()))
    }

    fn visit_str<E>(self, v: &str) -> Result<Json, E> {
        Ok(Json::Text(v.to_owned()))
    }

    fn visit_seq<A: SeqAccess<'de>>(self, mut from: A) -> Result<Json, A::Error> {
        let mut items = Vec::new();
        while let Some(item) = from.next_element()? {
            items.push(item);
        }
        Ok(Json::List(items))
    }

    fn visit_map<A: MapAccess<'de>>(self, mut from: A) -> Result<Json, A::Error> {
        let mut members = Vec::new();
        while let Some(member) = from.next_entry()? {
            members.push(member);
        }
        Ok(Json::Object(members))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::random::Random;

    /// With every member; made-up values.
    const ALL: &str = r#"{"schema": "capture-metadata/1", "manufacturer": "Example Imaging", "model": null, "serial": "SN-000123",
        "captureId": "c-7f3a91", "sequence": 3, "acquiredAt": "2026-10-31T14:25:30.123+01:00", "pixelSpacingMm": [0.02, 0.025],
        "bitsStored": 16, "effectiveBits": 12, "byteOrder": "LE", "photometric": "MONOCHROME2", "window": {"low": 312, "high": 3900},
        "rendering": "original", "detectorType": "SCINTILLATOR", "redelivered": false,
        "configuredExposure": {"kv": 70, "ma": 7, "s": 0.125, "source": "configured"}, "dsVersion": "1.1.0", "vendor": {},
        "display": {"item": 1, "width": 30, "height": 40, "rendering": " HD\n", "adjustments": {"rotate": 90, "flip": "None", "levels": [0, 255]}}}"#;

    /// An object with these members.
    fn with(members: &str) -> Source {
        Source::read(&format!(r#"{{"schema":"capture-metadata/1",{members}}}"#)).unwrap()
    }

    #[test]
    fn every_member_is_read_wherever_the_object_is() {
        let at = Local { year: 2026, month: 10, day: 31, hour: 14, minute: 25, second: 30, millisecond: 123 };
        let all = Source {
            manufacturer: "Example Imaging".into(),
            serial: "SN-000123".into(),
            detector: "SCINTILLATOR".into(),
            capture_id: "c-7f3a91".into(),
            acquired: Some((at, 60)),
            point_mm: Some([0.02, 0.025]),
            effective_bits: Some(12),
            exposure: Exposure { kv: Some(70.0), ma: Some(7.0), seconds: Some(0.125), dap: None },
            display: AboutDisplay {
                degrees: 90,
                size: Some([30, 40]),
                rendering: "HD".into(),
                adjustments: "rotate=90;flip=None;levels=[0,255]".into(),
                ..AboutDisplay::default()
            },
            ..Source::default()
        };
        for text in [
            ALL.to_owned(),
            format!("\u{FEFF}{ALL}\0\0\r\n"),
            format!(r#"{{"version":"1.0","metadata":{{"vendorSpecific":[{{"other":{{"schema":"else/3"}}}},{{"x":{ALL}}}]}}}}"#),
            format!(r#"{{"schema":"capture-metadata/2","serial":"2","z":{ALL},"a":{{"schema":"capture-metadata/1"}}}}"#),
        ] {
            assert_eq!(Source::read(&text), Some(all.clone()), "{text}");
        }
        assert_eq!(Source::read(r#"{"schema":"capture-metadata/1"}"#), Some(Source::default()));
    }

    #[test]
    fn what_is_no_description_is_none() {
        let later = ALL.replace("capture-metadata/1", "capture-metadata/2");
        let deep = format!("{}{ALL}{}", "[".repeat(64), "]".repeat(64));
        let endless = "[".repeat(100_000);
        for text in
            ["", "  ", "{}", "[]", "null", "42", r#""capture-metadata/1""#, &ALL[..ALL.len() - 1], &format!("{ALL}x"), &later, &deep, &endless]
        {
            assert_eq!(Source::read(text), None);
        }
        // Whatever comes, there is an answer.
        let mut random = Random::new(3);
        for _ in 0..3000 {
            let mut bytes = ALL.as_bytes().to_vec();
            let at = random.below(bytes.len() as u32) as usize;
            bytes[at] = random.below(128) as u8;
            let _ = Source::read(&String::from_utf8(bytes).unwrap());
        }
    }

    #[test]
    fn what_is_of_another_kind_is_not_there() {
        let odd = with(
            r#""manufacturer":{"a":1},"serial":12345,"acquiredAt":"31.10.2026 14:25","pixelSpacingMm":[0.02],"effectiveBits":20,
            "configuredExposure":{"kv":"70","ma":-1,"s":0.1}"#,
        );
        let exposure = Exposure { seconds: Some(0.1), ..Exposure::default() };
        assert_eq!(odd, Source { serial: "12345".into(), exposure, ..Source::default() });
        for spacing in ["[0,0.02]", "[-0.02,0.02]", r#"["0.02",0.02]"#, "[0.02,0.02,0.02]", "0.02"] {
            assert_eq!(with(&format!(r#""pixelSpacingMm":{spacing}"#)).point_mm, None, "{spacing}");
        }
    }

    #[test]
    fn a_time_counts_only_with_its_distance_to_utc() {
        let of = |text: &str| moment(text).map(|(at, ahead)| (at.hour, at.millisecond, ahead));
        assert_eq!(of("2026-01-02T03:04:05Z"), Some((3, 0, 0)));
        assert_eq!(of("2026-01-02T03:04:05.5-05:30"), Some((3, 500, -330)));
        assert_eq!(of("2026-01-02T03:04:05.1239999+14:00"), Some((3, 123, 840)));
        for text in [
            "2026-01-02T03:04:05",
            "2026-13-02T03:04:05Z",
            "2026-02-29T03:04:05Z",
            "2026-01-02T24:04:05Z",
            "2026-01-02 03:04:05Z",
            "2026-01-02T03:04:05.Z",
            "2026-01-02T03:04:05.12345678Z",
            "2026-01-02T03:04:05+14:01",
            "2026-01-02T03:04:05+01:60",
            "2026-01-02T03:04:05+0100",
            "2026-01-02T03:04:05Zx",
            "２026-01-02T03:04:05Z",
            "",
        ] {
            assert_eq!(of(text), None, "{text}");
        }
    }

    #[test]
    fn an_image_counts_as_changed_if_it_may_have_been() {
        let (same, lies) = ((false, false), |changed: &str| {
            let said = with(changed);
            (said.is_processed, said.is_turned)
        });
        for text in [
            r#""adjustments":null"#,
            r#""adjustments":{}"#,
            r#""adjustments":{"brightness":50,"contrast":50.0,"rotate":0,"flip":"None","invert":false,"levels":[0,255]}"#,
            r#""adjustments":{"relief":0,"sharpen":0,"gamma":1.0}"#,
            r#""adjustments":{"brightness":null,"rotate":null,"flip":null,"invert":null,"levels":null,"relief":null,"sharpen":null,"gamma":null}"#,
            r#""rendering":"original""#,
            r#""rendering":null"#,
        ] {
            assert_eq!(lies(text), same, "{text}");
        }
        for text in [
            r#""rendering":"vendor8""#,
            r#""adjustments":{"brightness":60}"#,
            r#""adjustments":{"invert":true}"#,
            r#""adjustments":{"invert":1}"#,
            r#""adjustments":{"levels":[20,230]}"#,
            r#""adjustments":{"levels":"0,255"}"#,
            r#""adjustments":{"levels":[0,255,1]}"#,
            r#""adjustments":{"relief":"0"}"#,
            r#""adjustments":{"sharpen":0.5}"#,
            r#""adjustments":{"gamma":0.8}"#,
            r#""adjustments":{"colormap":0}"#,
            r#""adjustments":{"Gamma":1.0}"#,
        ] {
            assert_eq!(lies(text), (true, false), "{text}");
        }
        for text in [r#"{"rotate":270}"#, r#"{"rotate":"0"}"#, r#"{"rotate":45.5}"#, r#"{"flip":"Both"}"#, r#"{"flip":true}"#, "[0]"] {
            assert_eq!(lies(&format!(r#""adjustments":{text}"#)), (true, true), "{text}");
        }
    }

    #[test]
    fn a_picture_for_display_is_doubtful_unless_it_is_certain_how_it_lies() {
        let of = |display: &str| with(&format!(r#""display":{display}"#)).display;
        assert_eq!(of(r#"{"width":3,"height":4,"adjustments":null}"#), AboutDisplay { size: Some([3, 4]), ..AboutDisplay::default() });
        let turned = of(r#"{"width":3,"height":4,"adjustments":{"rotate":180,"flip":"h","a=b;\n":"c;d","":1}}"#);
        assert_eq!((turned.is_doubtful, turned.degrees, turned.adjustments.as_str()), (false, 180, "rotate=180;flip=h;ab,=c,d"));
        for display in [
            "null",
            "1",
            "{}",
            r#"{"width":3}"#,
            r#"{"width":3,"height":-4}"#,
            r#"{"width":3,"height":4,"adjustments":[]}"#,
            r#"{"width":3,"height":4,"adjustments":{"rotate":45}}"#,
            r#"{"width":3,"height":4,"adjustments":{"rotate":"90"}}"#,
            r#"{"width":3,"height":4,"adjustments":{"flip":"x"}}"#,
            r#"{"width":3,"height":4,"adjustments":{"flip":1}}"#,
        ] {
            assert!(of(display).is_doubtful, "{display}");
        }
        let long = of(&format!(r#"{{"width":3,"height":4,"rendering":"{0}","adjustments":{{"x":"{0}"}}}}"#, "é".repeat(2000)));
        assert_eq!((long.rendering.chars().count(), long.adjustments.chars().count()), (32, 1000));
    }
}
