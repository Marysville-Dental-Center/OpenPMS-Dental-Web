// SPDX-License-Identifier: AGPL-3.0-or-later
//! The files, compared with what the Windows app's tests expect of its own (`DicomIntraOralWriterTests`, `RadiographImportTests`).

use super::elements::{File, find};
use super::*;
use crate::random::Random;

const WIDTH: u32 = 40;
const HEIGHT: u32 = 30;

/// What a test changes before it writes.
struct Given {
    samples: Samples,
    values: Vec<u16>,
    turning: Turning,
    place: Option<Place>,
    source: Source,
}

/// A first row of 0, then values that climb from 1 to `highest`.
fn climbing(highest: u32) -> Vec<u16> {
    let count = WIDTH * (HEIGHT - 1);
    let rest = (0..count).map(|i| (1 + i * (highest - 1) / (count - 1)) as u16);
    std::iter::repeat_n(0, WIDTH as usize).chain(rest).collect()
}

fn at(day: u8, hour: u8, minute: u8, second: u8, millisecond: u16) -> Local {
    Local { year: 2026, month: 10, day, hour, minute, second, millisecond }
}

/// 16 bits for an upper front slot that is turned by 90 degrees, and a source that says everything.
fn given() -> Given {
    let samples = Samples {
        width: WIDTH,
        height: Some(HEIGHT),
        rows: HEIGHT,
        gaps: Vec::new(),
        bits_per_sample: 16,
        bits_per_point: 16,
        black: Black::Lowest,
        byte_order: ByteOrder::Little,
        per_meter: Some([50_000, 50_000]),
    };
    let source = Source {
        manufacturer: "Example Imaging".into(),
        model: "Model 2".into(),
        serial: "SN-000123".into(),
        detector: "scintillator".into(),
        acquired: Some((at(31, 14, 25, 30, 123), 60)),
        point_mm: Some([0.03, 0.04]),
        exposure: Exposure { kv: Some(70.0), ma: Some(7.0), seconds: Some(0.125), dap: Some(12.5) },
        ..Source::default()
    };
    let mount = Mount { key: [7; 16], created: at(30, 8, 15, 0, 0), is_flipped: false };
    let slot = Slot { teeth: "8,9".into(), order: 14, degrees: 90 };
    Given { samples, values: climbing(60_000), turning: Turning::Off, place: Some(Place { mount, slot }), source }
}

impl Given {
    fn bytes(&self) -> Vec<u8> {
        let of = if self.samples.byte_order == ByteOrder::Big { u16::to_be_bytes } else { u16::to_le_bytes };
        self.values.iter().flat_map(|v| of(*v)).collect()
    }

    fn capture<'a>(&'a self, bytes: &'a [u8]) -> Capture<'a> {
        Capture {
            samples: &self.samples,
            bytes,
            turning: self.turning,
            image: 0xf81d4fae_7dec_11d0_a765_00a0c91e6bf6_u128.to_be_bytes(),
            series: 0x11111111_2222_3333_4444_555555555555_u128.to_be_bytes(),
            place: self.place.as_ref(),
            taken: at(31, 14, 25, 31, 0),
            made: at(31, 14, 25, 32, 500),
            source: &self.source,
        }
    }

    fn write_bytes(&self, bytes: &[u8]) -> Result<Written, NotWritten> {
        write(&self.capture(bytes))
    }

    fn write(&self) -> Result<Written, NotWritten> {
        self.write_bytes(&self.bytes())
    }

    fn file(&self) -> File {
        File::read(&self.write().unwrap().bytes)
    }
}

/// Changes what is given, and writes it.
fn with(change: impl FnOnce(&mut Given)) -> Result<Written, NotWritten> {
    let mut g = given();
    change(&mut g);
    g.write()
}

fn file_with(change: impl FnOnce(&mut Given)) -> File {
    File::read(&with(change).unwrap().bytes)
}

fn values_of(file: &File) -> Vec<u16> {
    file.get(0x7FE0_0010).value.as_chunks().0.iter().map(|b| u16::from_le_bytes(*b)).collect()
}

/// Each element that may be there, with its kind (PS3.6), and whether it always is.
const ELEMENTS: [(u32, &str, bool); 55] = [
    (0x0008_0008, "CS", true),
    (0x0008_0012, "DA", true),
    (0x0008_0013, "TM", true),
    (0x0008_0016, "UI", true),
    (0x0008_0018, "UI", true),
    (0x0008_0020, "DA", true),
    (0x0008_0023, "DA", true),
    (0x0008_002A, "DT", false),
    (0x0008_0030, "TM", true),
    (0x0008_0033, "TM", true),
    (0x0008_0050, "SH", true),
    (0x0008_0060, "CS", true),
    (0x0008_0068, "CS", true),
    (0x0008_0070, "LO", true),
    (0x0008_0090, "PN", true),
    (0x0008_1090, "LO", false),
    (0x0008_2218, "SQ", true),
    (0x0008_2228, "SQ", true),
    (0x0010_0010, "PN", true),
    (0x0010_0020, "LO", true),
    (0x0010_0030, "DA", true),
    (0x0010_0040, "CS", true),
    (0x0018_1000, "LO", false),
    (0x0018_1164, "DS", true),
    (0x0018_1508, "CS", true),
    (0x0018_7004, "CS", true),
    (0x0018_700A, "SH", false),
    (0x0020_000D, "UI", true),
    (0x0020_000E, "UI", true),
    (0x0020_0010, "SH", true),
    (0x0020_0011, "IS", true),
    (0x0020_0013, "IS", true),
    (0x0020_0020, "CS", true),
    (0x0020_0062, "CS", true),
    (0x0020_4000, "LT", true),
    (0x0028_0002, "US", true),
    (0x0028_0004, "CS", true),
    (0x0028_0010, "US", true),
    (0x0028_0011, "US", true),
    (0x0028_0100, "US", true),
    (0x0028_0101, "US", true),
    (0x0028_0102, "US", true),
    (0x0028_0103, "US", true),
    (0x0028_0301, "CS", true),
    (0x0028_1040, "CS", true),
    (0x0028_1041, "SS", true),
    (0x0028_1050, "DS", true),
    (0x0028_1051, "DS", true),
    (0x0028_1052, "DS", true),
    (0x0028_1053, "DS", true),
    (0x0028_1054, "LO", true),
    (0x0028_2110, "CS", true),
    (0x0040_0555, "SQ", true),
    (0x2050_0020, "CS", true),
    (0x7FE0_0010, "OW", true),
];

fn are(file: &File) -> Vec<(u32, &str)> {
    file.set.iter().map(|e| (e.tag, e.vr.as_str())).collect()
}

#[test]
fn the_file_has_its_head_and_exactly_its_elements() {
    let file = given().file();
    let meta: Vec<_> = file.meta.iter().map(|e| (e.tag & 0xFFFF, e.vr.as_str())).collect();
    assert_eq!(meta, [(0, "UL"), (1, "OB"), (2, "UI"), (3, "UI"), (0x10, "UI"), (0x12, "UI"), (0x13, "SH")]);
    assert_eq!(file.meta[1].value, [0, 1]);
    let words: Vec<String> = file.meta[2..].iter().map(|e| e.text()).collect();
    assert_eq!(
        words,
        [
            "1.2.840.10008.5.1.4.1.1.1.3",
            "2.25.329800735698586629295641978511506172918",
            "1.2.840.10008.1.2.1",
            "2.25.277030122268991176581253979152336547894",
            "OPENPMS_WEB_1"
        ]
    );
    assert_eq!(file.meta[4].value.last(), Some(&0), "a UID is filled up with 0");
    assert_eq!((file.text(0x0008_0016), file.text(0x0008_0018)), (words[0].clone(), words[1].clone()));
    assert_eq!(are(&file), ELEMENTS.map(|(tag, vr, _)| (tag, vr)));
    for item in file.set.iter().flat_map(|e| &e.items) {
        assert_eq!(item.iter().map(|e| (e.tag, e.vr.as_str())).collect::<Vec<_>>(), [(0x0008_0100, "SH"), (0x0008_0102, "SH"), (0x0008_0104, "LO")]);
    }
}

#[test]
fn what_is_always_the_same_or_comes_from_the_caller() {
    let file = given().file();
    for (tag, text) in [
        (0x0008_0008, "ORIGINAL\\PRIMARY\\"),
        (0x0008_0012, "20261031"),
        (0x0008_0013, "142532.500"),
        (0x0008_0020, "20261030"),
        (0x0008_0023, "20261031"),
        (0x0008_002A, "20261031142530.123+0100"),
        (0x0008_0030, "081500.000"),
        (0x0008_0033, "142531.000"),
        (0x0008_0060, "IO"),
        (0x0008_0068, "FOR PRESENTATION"),
        (0x0008_0070, "Example Imaging"),
        (0x0008_1090, "Model 2"),
        (0x0018_1000, "SN-000123"),
        (0x0018_1164, "0.02\\0.02"),
        (0x0018_1508, "NONE"),
        (0x0018_7004, "SCINTILLATOR"),
        (0x0018_700A, "SN-000123"),
        (0x0020_000E, "2.25.22685491133344522328127039013544875349"),
        (0x0020_0013, "14"),
        (0x0020_0020, "F\\R"),
        (0x0020_0062, "B"),
        (0x0020_4000, "rendering=original; configured exposure (configured, not measured): 70 kV, 7 mA, 0.125 s, DAP 12.5 mGy.cm2"),
        (0x0028_0004, "MONOCHROME2"),
        (0x0028_0301, "NO"),
        (0x0028_1040, "LIN"),
        (0x0028_1052, "0"),
        (0x0028_1053, "1"),
        (0x0028_1054, "US"),
        (0x0028_2110, "00"),
        (0x2050_0020, "IDENTITY"),
    ] {
        assert_eq!(file.text(tag), text, "{tag:08X}");
    }
    assert_eq!(file.get(0x0008_0008).value, b"ORIGINAL\\PRIMARY\\ ");
    for (tag, number) in
        [(0x0028_0002, 1), (0x0028_0010, 30), (0x0028_0011, 40), (0x0028_0100, 16), (0x0028_0101, 16), (0x0028_0102, 15), (0x0028_0103, 0)]
    {
        assert_eq!(file.get(tag).number(), number, "{tag:08X}");
    }
    assert_eq!(file.get(0x0028_1041).value, [0xFF, 0xFF], "-1: higher is brighter");
    // Nothing of the patient, no physician, no numbers of a study or order.
    for tag in [0x0010_0010, 0x0010_0020, 0x0010_0030, 0x0010_0040, 0x0008_0050, 0x0008_0090, 0x0020_0010, 0x0020_0011, 0x0040_0555] {
        assert!(file.get(tag).value.is_empty(), "{tag:08X}");
    }
}

#[test]
fn the_teeth_are_named() {
    let item = |file: &File, tag, i: usize| [0x0008_0100, 0x0008_0102, 0x0008_0104].map(|t| find(&file.get(tag).items[i], t).unwrap().text());
    let file = given().file();
    assert_eq!(item(&file, 0x0008_2218, 0), ["70925003", "SCT", "Maxilla"]);
    assert_eq!(file.get(0x0008_2218).items.len(), 1);
    assert_eq!(item(&file, 0x0008_2228, 0), ["11", "ISO3950", "Permanent maxillary right central incisor"]);
    assert_eq!(item(&file, 0x0008_2228, 1), ["21", "ISO3950", "Permanent maxillary left central incisor"]);
    let slot = |teeth: &str, degrees| file_with(|g| g.place.as_mut().unwrap().slot = Slot { teeth: teeth.into(), order: 1, degrees });
    assert_eq!((slot("2,3,30,31", 0).text(0x0020_0062), slot("2,3,30,31", 0).text(0x0020_0020)), ("R".into(), "A\\F".into()));
    assert_eq!((slot("14,15", 180).text(0x0020_0062), slot("14,15", 180).text(0x0020_0020)), ("L".into(), "A\\H".into()));
    let flipped = file_with(|g| g.place.as_mut().unwrap().mount.is_flipped = true);
    assert_eq!(flipped.text(0x0020_0020), "H\\R");
}

#[test]
fn a_study_is_a_mount() {
    let study = |change: fn(&mut Mount)| file_with(|g| change(&mut g.place.as_mut().unwrap().mount)).text(0x0020_000D);
    let same = study(|_| {});
    assert_eq!(same, uid::of_key([7; 16]));
    assert_eq!(study(|m| m.is_flipped = true), same);
    assert_eq!(study(|m| m.created.second = 1), same);
    assert_ne!(study(|m| m.key = [8; 16]), same);
    let never = file_with(|g| g.place.as_mut().unwrap().mount.created = Local::NEVER);
    assert!(never.get(0x0008_0020).value.is_empty() && never.get(0x0008_0030).value.is_empty());
}

#[test]
fn a_source_that_says_nothing() {
    let file = file_with(|g| g.source = Source::default());
    assert_eq!(are(&file), ELEMENTS.iter().filter(|e| e.2).map(|(tag, vr, _)| (*tag, *vr)).collect::<Vec<_>>());
    assert!(file.get(0x0008_0070).value.is_empty() && file.get(0x0018_7004).value.is_empty());
    assert_eq!(file.text(0x0020_4000), "rendering=original");
}

#[test]
fn words_of_a_source_are_cleaned() {
    let file = file_with(|g| {
        g.source.manufacturer = "Exämple\\Imaging".into();
        g.source.serial = "SERIAL-NUMBER-LONGER-THAN-16".into();
        g.source.detector = "cmos".into();
        g.source.model = "m".repeat(100);
        g.source.is_logarithmic = true;
        g.source.exposure = Exposure { kv: Some(f64::NAN), ..Exposure::default() };
        g.source.acquired = Some((at(1, 0, 0, 0, 0), -570));
    });
    assert_eq!(file.text(0x0008_0070), "Ex?mple/Imaging");
    assert_eq!(file.text(0x0018_1000), "SERIAL-NUMBER-LONGER-THAN-16");
    assert!(find(&file.set, 0x0018_700A).is_none(), "too long, and not cut");
    assert!(file.get(0x0018_7004).value.is_empty());
    assert_eq!(file.text(0x0008_1090), "m".repeat(64));
    assert_eq!(file.text(0x0028_1040), "LOG");
    assert_eq!(file.text(0x0020_4000), "rendering=original");
    assert_eq!(file.text(0x0008_002A), "20261001000000.000-0930");
}

#[test]
fn the_size_of_a_point() {
    let spacing = |per_meter, point_mm| {
        let written = with(|g| (g.samples.per_meter, g.source.point_mm) = (per_meter, point_mm));
        written.map(|w| File::read(&w.bytes).text(0x0018_1164))
    };
    // Rows first: the distance downward.
    assert_eq!(spacing(Some([40_000, 20_000]), None).unwrap(), "0.05\\0.025");
    assert_eq!(spacing(Some([23_622, 23_622]), None).unwrap(), "0.042333418\\0.042333418");
    assert_eq!(spacing(None, Some([0.03, 0.04])).unwrap(), "0.04\\0.03");
    assert_eq!(spacing(Some([0, 0]), Some([0.03, 0.04])).unwrap(), "0.04\\0.03");
    assert_eq!(spacing(Some([u32::MAX, u32::MAX]), None).unwrap(), "0.0000002328\\0.0000002328");
    for wrong in [None, Some([0.0, 1.0]), Some([-1.0, 1.0]), Some([f64::NAN, 1.0]), Some([f64::INFINITY, 1.0]), Some([1e-12, 1.0])] {
        assert_eq!(spacing(None, wrong), Err(NotWritten::NoPointSize), "{wrong:?}");
    }
}

#[test]
fn the_window_goes_into_the_file_and_to_the_document() {
    let counted: Vec<u16> = [0; 200].into_iter().chain(1..=1000).collect();
    let w = with(|g| g.values = counted.clone()).unwrap();
    let file = File::read(&w.bytes);
    assert_eq!((file.text(0x0028_1050), file.text(0x0028_1051)), ("500.5".into(), "991".into()));
    assert_eq!((w.window_min, w.window_max), (0, 4));
    let w = with(|g| (g.values, g.samples.bits_per_sample) = (counted, 12)).unwrap();
    assert_eq!((w.window_min, w.window_max), (0, 63));
    let w = with(|g| g.values = vec![0; 1200]).unwrap();
    assert_eq!((File::read(&w.bytes).text(0x0028_1051), w.window_min, w.window_max), ("1".into(), 0, 1));
}

#[test]
fn samples_are_as_they_came() {
    for (bits, highest, stored, noted) in [
        (16, 60_000, 16, None),
        (14, 16_383, 16, Some(14)),
        (14, 4095, 16, Some(14)),
        (12, 4095, 12, Some(12)),
        (10, 1023, 12, Some(10)),
        (12, 4096, 16, None),
    ] {
        for byte_order in [ByteOrder::Little, ByteOrder::Big] {
            let mut g = given();
            g.values = climbing(highest);
            (g.samples.bits_per_sample, g.samples.byte_order) = (bits, byte_order);
            let w = g.write().unwrap();
            let file = File::read(&w.bytes);
            assert!(values_of(&file) == g.values && !w.is_turned, "{bits} bits");
            assert_eq!((file.get(0x0028_0100).number(), file.get(0x0028_0101).number(), file.get(0x0028_0102).number()), (16, stored, stored - 1));
            let noted = noted.map_or(String::new(), |n| format!("; effectiveBits={n}"));
            assert!(file.text(0x0020_4000).starts_with(&format!("rendering=original{noted}; configured")));
        }
    }
    let said = file_with(|g| (g.values, g.source.effective_bits) = (climbing(4095), Some(12)));
    assert_eq!(said.get(0x0028_0101).number(), 12, "the source's own word");
}

#[test]
fn values_are_turned_only_where_that_is_confirmed() {
    assert_eq!(with(|g| g.samples.black = Black::Highest), Err(NotWritten::ZeroIsWhite));
    for black in [Black::Lowest, Black::Highest] {
        let of = |turning| with(|g| (g.samples.black, g.turning) = (black, turning));
        assert_eq!(of(Turning::Unconfirmed), Err(NotWritten::TurningNotConfirmed));
        let w = of(Turning::Confirmed).unwrap();
        let file = File::read(&w.bytes);
        assert!(w.is_turned);
        assert!(file.text(0x0020_4000).starts_with("rendering=original; polarity=inverted; "));
        assert_eq!(file.text(0x0028_0004), "MONOCHROME2");
        assert!(values_of(&file).into_iter().eq(climbing(60_000).into_iter().map(|v| if v == 0 { 0 } else { u16::MAX - v + 1 })));
    }
    let of_12 = with(|g| (g.values, g.samples.bits_per_sample, g.turning) = (climbing(4095), 12, Turning::Confirmed)).unwrap();
    let file = File::read(&of_12.bytes);
    assert_eq!(file.get(0x0028_0101).number(), 12, "12 bits stay 12");
    assert_eq!(values_of(&file)[WIDTH as usize], 4095);
}

#[test]
fn the_same_gives_the_same() {
    assert_eq!(given().write(), given().write());
}

#[test]
fn what_is_not_a_whole_original_is_refused() {
    use NotWritten::*;
    let of = |change: fn(&mut Samples)| with(|g| change(&mut g.samples));
    assert_eq!(of(|s| s.height = None), Err(Incomplete));
    assert_eq!(of(|s| s.height = Some(31)), Err(Incomplete));
    assert_eq!(of(|s| s.height = Some(29)), Err(Incomplete));
    assert_eq!(of(|s| s.gaps = vec![[3, 1]]), Err(Incomplete));
    assert_eq!(of(|s| (s.rows, s.height) = (0, Some(0))), Err(WrongSize));
    assert_eq!(of(|s| s.width = 0), Err(WrongSize));
    assert_eq!(of(|s| s.width = u32::MAX), Err(WrongSize));
    assert_eq!(of(|s| (s.width, s.rows, s.height) = (65_536, 1, Some(1))), Err(WrongSize));
    assert_eq!(of(|s| (s.width, s.rows, s.height) = (8192, 8192, Some(8192))), Err(WrongLength));
    assert_eq!(of(|s| s.width = 41), Err(WrongLength));
    for (sample, point) in [(0, 0), (1, 1), (8, 16), (17, 16), (16, 8), (16, 48), (32, 32), (255, 255)] {
        assert_eq!(with(|g| (g.samples.bits_per_sample, g.samples.bits_per_point) = (sample, point)), Err(WrongDepth), "{sample} in {point}");
    }
    let g = given();
    let bytes = g.bytes();
    for length in 0..bytes.len() {
        assert_eq!(g.write_bytes(&bytes[..length]), Err(WrongLength));
    }
    assert_eq!(with(|g| g.source.is_processed = true), Err(Processed));
    assert!(matches!(with(|g| g.place = None), Err(Place(_))));
    assert!(matches!(with(|g| g.place.as_mut().unwrap().mount.key = [0; 16]), Err(Place(_))));
    assert!(matches!(with(|g| g.place.as_mut().unwrap().slot.teeth.clear()), Err(Place(_))));
    for wrong in [(2026, 2, 29), (2100, 2, 29), (2026, 13, 1), (2026, 0, 1), (2026, 4, 31), (0, 1, 1), (10_000, 1, 1), (2026, 1, 0)] {
        let (year, month, day) = wrong;
        let created = Local { year, month, day, ..at(1, 0, 0, 0, 0) };
        assert_eq!(with(|g| g.place.as_mut().unwrap().mount.created = created), Err(WrongTime), "{wrong:?}");
    }
    assert!(with(|g| g.place.as_mut().unwrap().mount.created = Local { year: 2028, month: 2, day: 29, ..at(1, 0, 0, 0, 0) }).is_ok());
    assert_eq!(with(|g| g.source.acquired = Some((at(1, 24, 0, 0, 0), 0))), Err(WrongTime));
    assert_eq!(with(|g| g.source.acquired = Some((at(1, 0, 0, 0, 0), i16::MIN))), Err(WrongTime));
}

#[test]
fn a_dicom_file_that_was_written_is_read_again() {
    let mut random = Random::new(5);
    for _ in 0..300 {
        let (width, rows) = (random.below(60) + 1, random.below(60) + 1);
        let bits = 9 + random.below(8) as u8;
        let mut g = given();
        g.samples = Samples { width, rows, height: Some(rows), bits_per_sample: bits, per_meter: Some([40_000, 20_000]), ..g.samples };
        g.values = (0..width * rows).map(|_| random.next() as u16 >> (16 - bits)).collect();
        let image = crate::read(&g.write().unwrap().bytes).unwrap();
        assert_eq!((image.width, image.height, image.bits_stored), (width, rows, if bits <= 12 { 12 } else { 16 }));
        assert_eq!((image.kind, image.is_negative, image.point_mm), (crate::Kind::Dicom, false, Some([0.025, 0.05])));
        assert_eq!(image.values, crate::Values::Sixteen(g.values));
    }
}

/// Cut anywhere: refused. Any byte before the pixels changed: an answer, with no more points than are there.
#[test]
fn a_written_file_that_is_damaged_gets_an_answer() {
    let mut g = given();
    g.samples = Samples { width: 4, rows: 3, height: Some(3), ..g.samples };
    g.values = (1..=12).collect();
    let good = g.write().unwrap().bytes;
    for i in 0..good.len() {
        assert!(crate::read(&good[..i]).is_err(), "cut at {i}");
    }
    for i in 0..good.len() - 24 {
        for to in [0, 1, 0x20, 0x7F, 0x80, 0xFE, 0xFF, good[i] ^ 1] {
            let mut b = good.clone();
            b[i] = to;
            if let Ok(image) = crate::read(&b) {
                let count = match image.values {
                    crate::Values::Eight(v) => v.len(),
                    crate::Values::Sixteen(v) => v.len(),
                };
                assert!(count == (image.width * image.height) as usize && count <= 24, "byte {i} changed to {to}");
            }
        }
    }
}

/// Two rows of two points, of 8 bits.
fn small(change: impl FnOnce(&mut Given), bytes: &[u8]) -> Result<Written, NotWritten> {
    let mut g = given();
    g.samples = Samples { width: 2, rows: 2, height: Some(2), bits_per_sample: 8, bits_per_point: 8, ..g.samples };
    (g.place, g.source) = (None, Source::default());
    change(&mut g);
    g.write_bytes(bytes)
}

/// The values, the kind of color and the points in a meter of a PNG.
fn decoded(w: &Written) -> (Vec<u8>, ::png::ColorType, Option<[u32; 2]>) {
    assert_eq!((w.format, w.format.mime(), w.format.extension()), (Format::Png, "image/png", ".png"));
    assert_eq!((w.window_min, w.window_max), (0, 0), "no window");
    let mut reader = ::png::Decoder::new(std::io::Cursor::new(&w.bytes)).read_info().unwrap();
    let mut out = vec![0; reader.output_buffer_size().unwrap()];
    reader.next_frame(&mut out).unwrap();
    let info = reader.info();
    assert_eq!((info.bit_depth, info.gama_chunk, info.srgb.is_some()), (::png::BitDepth::Eight, None, false));
    (out, info.color_type, info.pixel_dims.map(|d| [d.xppu, d.yppu]))
}

#[test]
fn eight_bits_become_a_png_without_loss() {
    use ::png::ColorType::{Grayscale, Rgb};
    let gray = small(|_| {}, &[0, 1, 128, 255]).unwrap();
    assert_eq!(decoded(&gray), (vec![0, 1, 128, 255], Grayscale, Some([50_000, 50_000])));
    for per_meter in [None, Some([0, 5]), Some([u32::MAX, 5])] {
        assert_eq!(decoded(&small(|g| g.samples.per_meter = per_meter, &[0; 4]).unwrap()).2, None);
    }
    let color: Vec<u8> = (0..12).collect();
    assert_eq!(decoded(&small(|g| g.samples.bits_per_point = 24, &color).unwrap()), (color.clone(), Rgb, Some([50_000, 50_000])));

    // Turned round only if 0 is white.
    let of = |black, turning, bytes: &[u8]| small(|g| (g.samples.black, g.turning) = (black, turning), bytes);
    let turned = of(Black::Highest, Turning::Confirmed, &[0, 1, 128, 255]).unwrap();
    assert_eq!((decoded(&turned).0, turned.is_turned), (vec![255, 254, 127, 0], true));
    let kept = of(Black::Lowest, Turning::Confirmed, &[0, 1, 128, 255]).unwrap();
    assert_eq!((decoded(&kept).0, kept.is_turned), (vec![0, 1, 128, 255], false));
    // Before the test image has passed every image is taken with 8 bits, and none of them may be held up by it.
    assert_eq!(of(Black::Lowest, Turning::Unconfirmed, &[0, 1, 128, 255]).unwrap(), kept);
    assert_eq!(of(Black::Highest, Turning::Off, &[0; 4]), Err(NotWritten::ZeroIsWhite));
    assert_eq!(of(Black::Highest, Turning::Unconfirmed, &[0; 4]), Err(NotWritten::TurningNotConfirmed));
    let color = |g: &mut Given| (g.samples.bits_per_point, g.samples.black, g.turning) = (24, Black::Highest, Turning::Confirmed);
    assert_eq!(small(color, &[0; 12]), Err(NotWritten::ZeroIsWhite));
    assert_eq!(small(|g| g.samples.height = Some(3), &[0; 4]), Err(NotWritten::Incomplete));
    assert_eq!(small(|_| {}, &[0; 5]), Err(NotWritten::WrongLength));
}

#[test]
fn a_png_that_was_written_is_read_again() {
    let mut random = Random::new(4);
    for _ in 0..300 {
        let (width, rows) = (random.below(60) + 1, random.below(60) + 1);
        let values: Vec<u8> = (0..width * rows).map(|_| random.next() as u8).collect();
        let change = |g: &mut Given| (g.samples.width, g.samples.rows, g.samples.height) = (width, rows, Some(rows));
        let w = small(change, &values).unwrap();
        assert_eq!(small(change, &values).as_ref(), Ok(&w), "the same gives the same");
        let image = crate::read(&w.bytes).unwrap();
        assert_eq!((image.width, image.height, image.values), (width, rows, crate::Values::Eight(values)));
    }
}

/// Made-up images of every size, depth and order of bytes: what is in the file is what came, or its exact opposite.
#[test]
fn made_up_images_are_in_their_files() {
    let mut random = Random::new(3);
    for _ in 0..300 {
        let (width, rows) = (random.below(50) + 1, random.below(50) + 1);
        let bits = 9 + random.below(8) as u8;
        let mut g = given();
        g.samples = Samples { width, rows, height: Some(rows), bits_per_sample: bits, ..g.samples };
        g.samples.byte_order = if random.below(2) == 0 { ByteOrder::Little } else { ByteOrder::Big };
        g.turning = if random.below(2) == 0 { Turning::Off } else { Turning::Confirmed };
        g.values = (0..width * rows).map(|_| random.next() as u16 >> (16 - bits)).collect();
        let mut found = values_of(&g.file());
        if g.turning == Turning::Confirmed {
            turn::turn(&mut found, Some(bits));
        }
        assert!(found == g.values, "{width} x {rows}, {bits} bits");
    }
}

/// What is filed of `g` with a picture for display of this size, turned so far.
fn files_with(g: &mut Given, size: [u32; 2], degrees: u16, bytes: &[u8]) -> Files {
    g.source.display = AboutDisplay { degrees, ..AboutDisplay::default() };
    let display = Display { width: size[0], height: size[1], bytes };
    files(&g.capture(&g.bytes()), Some(&display)).unwrap()
}

#[test]
fn an_xray_with_a_picture_for_display_is_filed_as_a_pair() {
    let (mut g, shown) = (given(), (0..WIDTH * HEIGHT).map(|i| (i % 251) as u8).collect::<Vec<_>>());
    g.samples.per_meter = Some([50_000, 40_000]);
    let alone = g.write().unwrap();
    for (degrees, size, per_meter) in
        [(0, [WIDTH, HEIGHT], [50_000, 40_000]), (180, [WIDTH, HEIGHT], [50_000, 40_000]), (90, [HEIGHT, WIDTH], [40_000, 50_000])]
    {
        let Files::Pair { original, display } = files_with(&mut g, size, degrees, &shown) else { panic!("{degrees}: not a pair") };
        assert_eq!(original, alone, "the original is the same as without it");
        assert_eq!((display.format, display.window_min, display.window_max, display.is_turned), (Format::Png, 0, 0, false));
        let read = crate::read(&display.bytes).unwrap();
        assert_eq!(([read.width, read.height], read.values), (size, crate::Values::Eight(shown.clone())));
        let png = ::png::Decoder::new(std::io::Cursor::new(&display.bytes)).read_info().unwrap();
        assert_eq!(png.info().pixel_dims.map(|d| [d.xppu, d.yppu]), Some(per_meter));
    }
    assert_eq!(files(&g.capture(&g.bytes()), None), Ok(Files::Single { file: alone, unused: None }));
}

/// Never does an X-ray wait because of its picture for display, and never is a doubtful one shown in its place.
#[test]
fn a_picture_for_display_that_does_not_fit_is_left_out() {
    let (mut g, shown) = (given(), vec![7; (WIDTH * HEIGHT) as usize]);
    let alone = g.write().unwrap();
    for (size, degrees, length, why) in [
        ([HEIGHT, WIDTH], 0, shown.len(), Unused::OtherSize),
        ([WIDTH, HEIGHT], 90, shown.len(), Unused::OtherSize),
        ([WIDTH / 2, HEIGHT * 2], 0, shown.len(), Unused::OtherSize),
        ([0, 0], 0, 0, Unused::OtherSize),
        ([WIDTH, HEIGHT], 45, shown.len(), Unused::Wrong),
        ([WIDTH, HEIGHT], 0, shown.len() - 1, Unused::Wrong),
    ] {
        assert_eq!(files_with(&mut g, size, degrees, &shown[..length]), Files::Single { file: alone.clone(), unused: Some(why) });
    }
    for about in
        [AboutDisplay { is_doubtful: true, ..AboutDisplay::default() }, AboutDisplay { size: Some([WIDTH, HEIGHT + 1]), ..AboutDisplay::default() }]
    {
        g.source.display = about;
        let display = Display { width: WIDTH, height: HEIGHT, bytes: &shown };
        let made = files(&g.capture(&g.bytes()), Some(&display));
        assert_eq!(made, Ok(Files::Single { file: alone.clone(), unused: Some(Unused::Wrong) }));
    }
    g.source.display = AboutDisplay::default();
    // What a person must look at stays so, with a picture for display too.
    g.source.is_processed = true;
    let display = Display { width: WIDTH, height: HEIGHT, bytes: &shown };
    assert_eq!(files(&g.capture(&g.bytes()), Some(&display)), Err(NotWritten::Processed));
    // An X-ray of 8 bits goes to the place itself.
    g.samples.bits_per_sample = 8;
    g.samples.bits_per_point = 8;
    let made = files(&g.capture(&shown), Some(&display)).unwrap();
    assert!(matches!(made, Files::Single { file: Written { format: Format::Png, .. }, unused: Some(Unused::NotNeeded) }));
}
