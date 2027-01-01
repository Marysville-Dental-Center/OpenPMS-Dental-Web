// SPDX-License-Identifier: AGPL-3.0-or-later
//! An intraoral X-ray as a DICOM file: Digital Intra-Oral X-Ray Image Storage - For Presentation, Explicit VR Little Endian, not compressed.
//! Translated from `DicomIntraOralWriter`, element by element, but for the names of the study and of the program.
//!
//! What was set at the X-ray unit stands in the comments only and is called "configured, not measured" there. Values are as they came, never moved or
//! stretched; those of 13 to 15 bits are in a file of 16, and the comments name the real number.

use super::place::Anatomy;
use super::set::{Set, clean, decimal};
use super::turn::{bits_stored, effective_bits, samples, stored_window, turn, window};
use super::{Capture, Exposure, Format, Local, NotWritten, Turning, Written, uid};

const CLASS: &str = "1.2.840.10008.5.1.4.1.1.1.3";
const SYNTAX: &str = "1.2.840.10008.1.2.1";
/// With the number of its version, which goes up when the same image comes out with other bytes.
const WRITER_VERSION: &str = "OPENPMS_WEB_1";
const DETECTORS: [&str; 4] = ["DIRECT", "SCINTILLATOR", "STORAGE", "FILM"];

/// Of a capture whose samples were checked.
pub(super) fn write(c: &Capture) -> Result<Written, NotWritten> {
    let (s, source) = (c.samples, c.source);
    if source.is_processed {
        return Err(NotWritten::Processed);
    }
    let place = c.place.ok_or(NotWritten::Place("the image has no slot in a mount"))?;
    if place.mount.key == [0; 16] {
        return Err(NotWritten::Place("the mount has no key"));
    }
    let anatomy = Anatomy::of(&place.slot, place.mount.is_flipped)?;
    let spacing = spacing(c)?;
    let times = [Some(&c.taken), Some(&c.made), Some(&place.mount.created), source.acquired.as_ref().map(|(at, _)| at)];
    if !times.into_iter().flatten().all(Local::is_sound) || source.acquired.is_some_and(|(_, ahead)| ahead.unsigned_abs() > super::MAX_MINUTES_AHEAD)
    {
        return Err(NotWritten::WrongTime);
    }

    let mut values = samples(c.bytes, s.byte_order);
    let effective = effective_bits(s, source, &values);
    let is_turned = c.turning == Turning::Confirmed;
    if is_turned {
        turn(&mut values, effective);
    }
    let stored = bits_stored(&values, effective);
    let [low, high] = window(&values);
    let name = uid::of_key(c.image);
    let m = &place.mount;
    let has_date = m.created != Local::NEVER;
    let of_study = |text: String| if has_date { text } else { String::new() };

    let mut set = Set(head(&name));
    set.0.reserve(2 * values.len() + 4096);
    // The third value is there and empty (PS3.3 C.8.11.3.1.1).
    set.text(0x0008_0008, b"CS", "ORIGINAL\\PRIMARY\\");
    set.text(0x0008_0012, b"DA", &c.made.date());
    set.text(0x0008_0013, b"TM", &c.made.exact_time());
    set.text(0x0008_0016, b"UI", CLASS);
    set.text(0x0008_0018, b"UI", &name);
    set.text(0x0008_0020, b"DA", &of_study(m.created.date()));
    set.text(0x0008_0023, b"DA", &c.taken.date());
    if let Some((at, ahead)) = source.acquired {
        let (sign, ahead) = (if ahead < 0 { '-' } else { '+' }, ahead.abs());
        set.text(0x0008_002A, b"DT", &format!("{}{}{sign}{:02}{:02}", at.date(), at.exact_time(), ahead / 60, ahead % 60));
    }
    set.text(0x0008_0030, b"TM", &of_study(m.created.exact_time()));
    set.text(0x0008_0033, b"TM", &c.taken.exact_time());
    // Accession number.
    set.text(0x0008_0050, b"SH", "");
    set.text(0x0008_0060, b"CS", "IO");
    set.text(0x0008_0068, b"CS", "FOR PRESENTATION");
    set.text(0x0008_0070, b"LO", &clean(&source.manufacturer, 64));
    // The physician who sent the patient.
    set.text(0x0008_0090, b"PN", "");
    set.text_if_any(0x0008_1090, b"LO", &clean(&source.model, 64));
    set.sequence(0x0008_2218, &[code(anatomy.region[0], "SCT", anatomy.region[1])]);
    set.sequence(0x0008_2228, &anatomy.teeth.iter().map(|t| code(&t.code(), "ISO3950", &t.name())).collect::<Vec<_>>());
    // Name, number, birth date and sex are empty, so that the file is right also after it was moved to another patient.
    for (tag, vr) in [(0x0010_0010, b"PN"), (0x0010_0020, b"LO"), (0x0010_0030, b"DA"), (0x0010_0040, b"CS")] {
        set.text(tag, vr, "");
    }
    let serial = clean(&source.serial, usize::MAX);
    set.text_if_any(0x0018_1000, b"LO", &clean(&serial, 64));
    set.text(0x0018_1164, b"DS", &spacing);
    set.text(0x0018_1508, b"CS", "NONE");
    let detector = source.detector.trim().to_ascii_uppercase();
    set.text(0x0018_7004, b"CS", if DETECTORS.contains(&&*detector) { &detector } else { "" });
    if serial.len() <= 16 {
        set.text_if_any(0x0018_700A, b"SH", &serial);
    }
    set.text(0x0020_000D, b"UI", &uid::of_key(m.key));
    set.text(0x0020_000E, b"UI", &uid::of_key(c.series));
    // Numbers of the study and the series.
    set.text(0x0020_0010, b"SH", "");
    set.text(0x0020_0011, b"IS", "");
    set.text(0x0020_0013, b"IS", &place.slot.order.to_string());
    let [row, column] = anatomy.orientation;
    set.text(0x0020_0020, b"CS", &format!("{row}\\{column}"));
    set.text(0x0020_0062, b"CS", anatomy.side);
    set.text(0x0020_4000, b"LT", &comments(is_turned, effective, &source.exposure));
    set.number(0x0028_0002, 1);
    set.text(0x0028_0004, b"CS", "MONOCHROME2");
    set.number(0x0028_0010, s.rows as u16);
    set.number(0x0028_0011, s.width as u16);
    set.number(0x0028_0100, 16);
    set.number(0x0028_0101, stored);
    set.number(0x0028_0102, stored - 1);
    set.number(0x0028_0103, 0);
    set.text(0x0028_0301, b"CS", "NO");
    set.text(0x0028_1040, b"CS", if source.is_logarithmic { "LOG" } else { "LIN" });
    // A higher value is less radiation, which MONOCHROME2 shows brighter.
    set.short(0x0028_1041, b"SS", &(-1_i16).to_le_bytes());
    // The lower end is the last value that is black, the upper end the first that is white.
    set.text(0x0028_1050, b"DS", &decimal((f64::from(low) + f64::from(high) + 1.0) / 2.0, 10));
    set.text(0x0028_1051, b"DS", &(u32::from(high - low) + 1).to_string());
    set.text(0x0028_1052, b"DS", "0");
    set.text(0x0028_1053, b"DS", "1");
    set.text(0x0028_1054, b"LO", "US");
    set.text(0x0028_2110, b"CS", "00");
    set.sequence(0x0040_0555, &[]);
    set.text(0x2050_0020, b"CS", "IDENTITY");
    set.long(0x7FE0_0010, b"OW", 2 * values.len());
    set.0.extend(values.iter().flat_map(|v| v.to_le_bytes()));

    let [window_min, window_max] = stored_window([low, high], stored);
    Ok(Written { format: Format::Dicom, bytes: set.0, window_min, window_max, is_turned })
}

/// What stands before the data set (PS3.10 7.1).
fn head(name: &str) -> Vec<u8> {
    let mut meta = Set::default();
    meta.long(0x0002_0001, b"OB", 2);
    meta.0.extend([0, 1]);
    meta.text(0x0002_0002, b"UI", CLASS);
    meta.text(0x0002_0003, b"UI", name);
    meta.text(0x0002_0010, b"UI", SYNTAX);
    meta.text(0x0002_0012, b"UI", &uid::of_key(uid::WRITER));
    meta.text(0x0002_0013, b"SH", WRITER_VERSION);
    let mut out = Set(vec![0; 128]);
    out.0.extend(b"DICM");
    out.short(0x0002_0000, b"UL", &(meta.0.len() as u32).to_le_bytes());
    out.0.extend(meta.0);
    out.0
}

fn code(value: &str, scheme: &str, meaning: &str) -> Set {
    let mut set = Set::default();
    set.text(0x0008_0100, b"SH", value);
    set.text(0x0008_0102, b"SH", scheme);
    set.text(0x0008_0104, b"LO", meaning);
    set
}

/// The distance of the rows, then that of the columns, in millimeters.
fn spacing(c: &Capture) -> Result<String, NotWritten> {
    let known = c.samples.per_meter.filter(|[x, y]| *x > 0 && *y > 0).map(|p| p.map(|n| 1000.0 / f64::from(n)));
    let [x, y] = known.or(c.source.point_mm).ok_or(NotWritten::NoPointSize)?;
    // What is written has to be a number above 0, in at most 16 signs.
    if ![x, y].iter().all(|v| (1e-9..=1000.0).contains(v)) {
        return Err(NotWritten::NoPointSize);
    }
    Ok(format!("{}\\{}", decimal(y, 10), decimal(x, 10)))
}

fn comments(is_turned: bool, effective_bits: Option<u8>, e: &Exposure) -> String {
    let mut out = String::from("rendering=original");
    if is_turned {
        out += "; polarity=inverted";
    }
    if let Some(bits) = effective_bits {
        out += &format!("; effectiveBits={bits}");
    }
    let set: Vec<String> = [("", e.kv, " kV"), ("", e.ma, " mA"), ("", e.seconds, " s"), ("DAP ", e.dap, " mGy.cm2")]
        .into_iter()
        .filter_map(|(before, value, unit)| Some(format!("{before}{}{unit}", decimal(value.filter(|v| (0.0..1e9).contains(v))?, 6))))
        .collect();
    if !set.is_empty() {
        out += &format!("; configured exposure (configured, not measured): {}", set.join(", "));
    }
    out
}
