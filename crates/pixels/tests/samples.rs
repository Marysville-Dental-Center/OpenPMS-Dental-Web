// SPDX-License-Identifier: AGPL-3.0-or-later
//! The made-up images of tools/xray_samples.py: what is read is exactly what was written.

#![allow(clippy::unwrap_used, reason = "a test may fail so")]

use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::LazyLock;

use pixels::{Image, Kind, Look, Packing, Values, read, small};

/// The folder with the images, made once in each run.
static SAMPLES: LazyLock<PathBuf> = LazyLock::new(|| {
    let to = Path::new(env!("CARGO_TARGET_TMPDIR")).join("xray-samples");
    let tool = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tools/xray_samples.py");
    let done = Command::new("python3").arg(tool).arg(&to).output().expect("python3 makes the images");
    assert!(done.status.success(), "{}", String::from_utf8_lossy(&done.stderr));
    to
});

/// The image, and the samples that were put into it.
fn sample(file: &str) -> (Image, Vec<u16>) {
    let path = SAMPLES.join(file);
    let raw = std::fs::read(path.with_extension("raw")).unwrap();
    (read(&std::fs::read(path).unwrap()).unwrap(), raw.as_chunks().0.iter().map(|b| u16::from_le_bytes(*b)).collect())
}

fn values(image: &Image) -> Vec<u16> {
    match &image.values {
        Values::Eight(v) => v.iter().map(|v| u16::from(*v)).collect(),
        Values::Sixteen(v) => v.clone(),
    }
}

#[test]
fn a_dicom_file_is_read_without_loss() {
    for (name, width, height, bits, is_negative) in [
        ("intraoral-8", 901, 1201, 8, false),
        ("intraoral-12", 1300, 1800, 12, false),
        ("intraoral-12-negative", 1300, 1800, 12, true),
        ("intraoral-14", 1300, 1800, 14, false),
        ("intraoral-16", 1300, 1800, 16, false),
        ("intraoral-16-negative", 1300, 1800, 16, true),
        ("panoramic-16", 3000, 1500, 16, false),
    ] {
        let (image, raw) = sample(&format!("{name}.dcm"));
        assert_eq!((image.width, image.height, image.bits_stored, image.is_negative), (width, height, bits, is_negative), "{name}");
        assert_eq!((image.kind, image.point_mm), (Kind::Dicom, Some([0.05, 0.05])), "{name}");
        assert_eq!(matches!(image.values, Values::Eight(_)), bits == 8, "{name}");
        assert!(values(&image) == raw, "{name}");
    }
}

/// The small picture of a DICOM image is as bright, on average, as the image through its window.
#[test]
fn a_dicom_file_gives_a_small_picture() {
    for (name, step) in [("intraoral-8", 1.0), ("intraoral-12-negative", 16.0), ("intraoral-14", 64.0), ("panoramic-16", 256.0)] {
        let (image, raw) = sample(&format!("{name}.dcm"));
        let file = std::fs::read(SAMPLES.join(format!("{name}.dcm"))).unwrap();
        let [low, high] = if name == "intraoral-8" { [0, 255] } else { [40, 200] };
        let made = small(&file, 300, &Look { window_min: low, window_max: high, ..Look::default() }).unwrap();
        assert_eq!((made.width, made.height, made.mime), (image.width, image.height, "image/jpeg"), "{name}");
        let shown = read(&made.bytes).unwrap();
        assert_eq!(shown.width.max(shown.height), 300, "{name}");
        let scale = 255.0 / f64::from(high - low);
        let wanted = raw.iter().map(|v| ((f64::from(*v) / step - f64::from(low)) * scale).clamp(0.0, 255.0)).sum::<f64>() / raw.len() as f64;
        let points = values(&shown);
        let is = points.iter().map(|v| f64::from(*v)).sum::<f64>() / points.len() as f64;
        assert!((is - wanted).abs() < 1.5 && wanted > 10.0, "{name}: {is} instead of {wanted}");
    }
}

#[test]
fn a_png_is_read_without_loss() {
    for (file, bits) in [("picture-8.png", 8), ("picture-16.png", 16)] {
        let (image, raw) = sample(file);
        assert_eq!((image.width, image.height, image.bits_stored, image.kind), (1300, 1800, bits, Kind::Picture), "{file}");
        assert!(!image.is_negative && image.point_mm.is_none(), "{file}");
        assert!(values(&image) == raw, "{file}");
        let form = image.form(Packing::Plain);
        let body: Vec<u8> = if bits == 8 { raw.iter().map(|v| *v as u8).collect() } else { raw.iter().flat_map(|v| v.to_le_bytes()).collect() };
        assert!(form[32..] == body, "{file}");
    }
}

/// A JPEG isn't without loss: how far a point may be off, and how far all are on average.
#[test]
fn a_jpeg_is_read_within_its_loss() {
    let (image, raw) = sample("picture-8-photo.jpg");
    assert_eq!((image.width, image.height, image.bits_stored, image.kind), (901, 1201, 8, Kind::Picture));
    let off: Vec<u32> = values(&image).iter().zip(&raw).map(|(a, b)| u32::from(a.abs_diff(*b))).collect();
    let (most, sum) = (off.iter().max().unwrap(), off.iter().sum::<u32>());
    println!("most {most}, on average {}", f64::from(sum) / off.len() as f64);
    assert!(*most <= 20 && sum < off.len() as u32 / 4);
}
