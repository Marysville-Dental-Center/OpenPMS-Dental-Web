// SPDX-License-Identifier: AGPL-3.0-or-later
//! An image from a helper goes into the chart (docs/helper.md, "Images that couldn't be filed"): its file is made, given to the API, and filed in its place with one
//! call. Only the number of its document counts as filed, as the helper deletes its copy on that word. Sent again it is the same image, as its keys are
//! made of the image's own.

use crate::{helper_routes::Files, helper_start::Order, log, sessions::Session, taking::utc};
use api_client::{Api, Capture, CaptureFile, Failure, NewFile};
use axum::body::Bytes;
use helper_protocol::{Image, NotFiled, Role, pipe};
use pixels::{Display, Format, Local, NotWritten, Place, Source, Written};
use ring::digest::{SHA256, digest};
use std::sync::Arc;

/// A file, ready to be given to the API.
#[derive(Debug)]
struct Ready {
    about: NewFile,
    content: Bytes,
    as_filed: CaptureFile,
}

/// All that is sent for an image.
#[derive(Debug)]
struct Made {
    files: Vec<Ready>,
    capture: Capture,
}

/// Makes the files. It takes the processor for a moment, so it isn't done beside other work.
fn make(image: &Image, files: &Files, order: &Order) -> Result<Made, NotWritten> {
    let of = |role: Role| files.iter().find(|(one, _)| *one == role).map(|(_, bytes)| &bytes[..]);
    let samples = samples(image);
    let source = of(Role::Description).and_then(|text| Source::read(&String::from_utf8_lossy(text))).unwrap_or_default();
    let slot = image.slot.map(|slot| order.slots.get(&slot.item).cloned().ok_or(NotWritten::Place("the slot isn't in the mount")));
    let slot = slot.transpose()?;
    let taken = practice_time(image.taken_at, order.ahead);
    let series = image.series.map_or([0; 16], |key| *key.bytes());
    let place = order.study.zip(slot.clone()).map(|(mount, slot)| Place { mount, slot });
    let capture = pixels::Capture {
        samples: &samples,
        bytes: of(Role::Picture).unwrap_or_default(),
        turning: order.turning,
        image: *image.image.bytes(),
        series,
        place: place.as_ref(),
        taken,
        // Made again tomorrow it is the same file.
        made: taken,
        source: &source,
    };
    // Without a category for the originals of pairs, which the practice chooses, each X-ray is one file.
    let pixels::Files::Single { file, .. } = pixels::files(&capture, None::<&Display>)? else { return Err(NotWritten::Failed) };
    let is_gray = image.samples.bits_per_point <= 16;
    let taken_at = match source.acquired {
        // The sensor's own clock, as the Windows app takes it.
        Some((clock, ahead)) => with_offset(clock, ahead),
        None => utc(image.taken_at),
    };
    let ready = ready(image, order, file, &taken_at);
    let place = slot.map_or_else(|| "a single image".to_owned(), |slot| format!("slot {}", slot.order));
    Ok(Made {
        capture: Capture {
            capture_key: image.image.to_string(),
            pat_num: order.patient,
            mount_num: order.mount,
            mount_item_num: image.slot.map(|slot| slot.item),
            images: vec![ready.as_filed.clone()],
            date_created: taken_at,
            prov_num: order.provider,
            img_type: if is_gray { "Radiograph" } else { "Photo" },
            imaging_device_num: order.device,
            capture_id: short(&source.capture_id, 255),
            rendering: String::new(),
            adjustments: String::new(),
            log_text: sentence(image, order, &source, &place),
        },
        files: vec![ready],
    })
}

fn samples(image: &Image) -> pixels::Samples {
    let s = &image.samples;
    pixels::Samples {
        width: s.width,
        height: s.height,
        rows: s.rows,
        gaps: s.gaps.clone(),
        bits_per_sample: s.bits_per_sample,
        bits_per_point: s.bits_per_point,
        black: if s.black == pipe::Black::Lowest { pixels::Black::Lowest } else { pixels::Black::Highest },
        byte_order: if s.byte_order == pipe::ByteOrder::Little { pixels::ByteOrder::Little } else { pixels::ByteOrder::Big },
        per_meter: s.per_meter,
    }
}

fn ready(image: &Image, order: &Order, file: Written, taken_at: &str) -> Ready {
    let content = Bytes::from(file.bytes);
    let sha256 = hex(digest(&SHA256, &content).as_ref());
    // Of the image and of what is in the file: should another version of this program make other bytes of the same image, that is another file.
    let mut of = image.image.bytes().to_vec();
    of.extend(sha256.as_bytes());
    of.extend(order.patient.to_be_bytes());
    let mut key = [0; 16];
    key.copy_from_slice(&digest(&SHA256, &of).as_ref()[..16]);
    let file_key = uuid(key);
    let extension = match file.format {
        Format::Dicom => Format::Dicom.extension(),
        Format::Png => Format::Png.extension(),
    };
    Ready {
        as_filed: CaptureFile {
            role: "Single",
            file_key: file_key.clone(),
            doc_category: order.category,
            windowing_min: file.window_min,
            windowing_max: file.window_max,
        },
        about: NewFile { pat_num: order.patient, extension, file_key, sha256, label: "Xray", date_created: taken_at.to_owned() },
        content,
    }
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// As a UUID of no kind that others make (version 8).
fn uuid(mut bytes: [u8; 16]) -> String {
    bytes[6] = bytes[6] & 0x0F | 0x80;
    bytes[8] = bytes[8] & 0x3F | 0x80;
    let all = hex(&bytes);
    format!("{}-{}-{}-{}-{}", &all[..8], &all[8..12], &all[12..16], &all[16..20], &all[20..])
}

/// What a clock in the practice showed.
fn practice_time(ms: i64, ahead: i16) -> Local {
    let text = utc(ms.saturating_add(i64::from(ahead) * 60_000));
    let number = |range: std::ops::Range<usize>| text.get(range).and_then(|n| n.parse::<u16>().ok()).unwrap_or(0);
    let small = |range| u8::try_from(number(range)).unwrap_or(0);
    Local {
        year: number(0..4),
        month: small(5..7),
        day: small(8..10),
        hour: small(11..13),
        minute: small(14..16),
        second: small(17..19),
        millisecond: u16::try_from(ms.rem_euclid(1000)).unwrap_or(0),
    }
}

fn with_offset(c: Local, ahead: i16) -> String {
    let (sign, ahead) = if ahead < 0 { ('-', ahead.unsigned_abs()) } else { ('+', ahead.unsigned_abs()) };
    let clock = format!("{:04}-{:02}-{:02}T{:02}:{:02}:{:02}", c.year, c.month, c.day, c.hour, c.minute, c.second);
    format!("{clock}{sign}{:02}:{:02}", ahead / 60, ahead % 60)
}

fn short(text: &str, most: usize) -> String {
    text.chars().filter(|c| !c.is_control()).take(most).collect()
}

/// For the audit trail, with the words of the Windows app. What the source says of itself stands in quotes; nothing of the patient.
fn sentence(image: &Image, order: &Order, source: &Source, place: &str) -> String {
    let quoted = |text: &str| {
        let text = short(text.trim(), 100).replace('"', "'");
        if text.is_empty() { "(not reported)".to_owned() } else { format!("\"{text}\"") }
    };
    let mut parts = vec![
        format!("device {}", quoted(&order.device_name)),
        format!("source {}", quoted(&order.source)),
        format!("manufacturer {}", quoted(&source.manufacturer)),
        format!("model {}", quoted(&source.model)),
        format!("serial {}", quoted(&source.serial)),
        format!("captureId {}", quoted(&source.capture_id)),
    ];
    if source.is_turned {
        parts.push("turned or flipped by the sensor's software".into());
    }
    parts.push(format!("{}-bit", image.samples.bits_per_sample));
    parts.push(format!("target {place}"));
    if !image.is_time_sure {
        parts.push("time by that computer's own clock".into());
    }
    parts.extend(image.series.map(|series| format!("series {series}")));
    format!("Capture: {}.", parts.join(", "))
}

/// Files it in the name of this session.
pub async fn file(api: &Api, session: &Session, image: Image, files: Files, mut order: Order) -> Result<u64, NotFiled> {
    let here = Arc::new((image, files));
    for is_first in [true, false] {
        let (all, for_this) = (Arc::clone(&here), order.clone());
        let made = tokio::task::spawn_blocking(move || make(&all.0, &all.1, &for_this)).await;
        let made = match made {
            Ok(Ok(made)) => made,
            Ok(Err(not_written)) => {
                log::note("helper", &format!("no file is made of an image: {not_written}"));
                return Err(NotFiled::Person);
            }
            Err(_) => return Err(NotFiled::Person),
        };
        let failure = match send(api, session, &made).await {
            Ok(document) => return Ok(document),
            Err(failure) => failure,
        };
        log::note("helper", &format!("an image isn't filed: {failure}"));
        match kept(&failure).filter(|_| is_first) {
            Some(patient) => order.patient = patient,
            None => return Err(why(&failure)),
        }
    }
    Err(NotFiled::Person)
}

async fn send(api: &Api, session: &Session, made: &Made) -> Result<u64, Failure> {
    for file in &made.files {
        session.ask(api, |token| async move { api.upload_document_file(&token, &file.about, &file.content).await }).await?;
    }
    session.ask(api, |token: Arc<str>| async move { api.file_capture(&token, &made.capture).await }).await
}

/// Whether it is tried again by itself. When in doubt a person looks; the helper keeps the image either way.
fn why(failure: &Failure) -> NotFiled {
    match failure {
        // Perhaps it was filed. Sent again it is answered with the same document.
        Failure::Unreachable | Failure::Broken | Failure::TimedOut => NotFiled::Later,
        Failure::Refused(problem) if matches!(problem.status, 408 | 429 | 502..=504) || problem.code == "record_busy" => NotFiled::Later,
        Failure::Refused(_) | Failure::Unreadable => NotFiled::Person,
    }
}

/// The patient whose chart was kept, if the image's own was merged into it.
fn kept(failure: &Failure) -> Option<u64> {
    let Failure::Refused(problem) = failure else { return None };
    let patient = problem.references.iter().find(|one| one.kind == "Patient" && one.num > 0)?;
    (problem.code == "patient_merged").then_some(patient.num)
}

#[cfg(test)]
pub mod tests;
