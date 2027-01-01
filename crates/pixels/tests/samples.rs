// SPDX-License-Identifier: AGPL-3.0-or-later
//! The made-up images of tools/xray_samples.py: what is read is exactly what was written.

#![allow(clippy::unwrap_used, reason = "a test may fail so")]

use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::LazyLock;

use pixels::{Image, Kind, Packing, Values, read};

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
