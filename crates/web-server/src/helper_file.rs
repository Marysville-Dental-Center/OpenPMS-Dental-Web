// SPDX-License-Identifier: AGPL-3.0-or-later
//! An image from a helper goes into the chart (docs/helper.md, "Images that couldn't be filed"): its file is made, given to the API, and filed in its place with one
//! call. Only the number of its document counts as filed, as the helper deletes its copy on that word. Sent again it is the same image, as its keys are
//! made of the image's own.

use crate::{
    App,
    hand::is_listed,
    helper_hub::Recorded,
    helper_routes::{Files, Shown},
    helper_start::Order,
    helper_stripes, log,
    practice::Zone,
    sessions::{Session, random},
    utc::utc,
};
use api_client::{Api, Capture, CaptureFile, Failure, Filed, NewFile, Reassign, Recovery};
use axum::body::Bytes;
use helper_protocol::{Image, ImageKey, NotFiled, Role, pipe};
use pixels::{Display, Format, Local, NotWritten, Place, Source, Written};
use ring::digest::{SHA256, digest};
use serde_json::Value;
use std::{borrow::Cow, sync::Arc};

/// The description of an image whose rows didn't all come, alone or after its own. Translated from the Windows app's RadiographSavePlanner.
pub const INCOMPLETE: &str = "Incomplete image";

/// Its description, as the Windows app's `GetDescription` has it.
fn described(own: &str, is_incomplete: bool) -> String {
    match own.trim() {
        _ if !is_incomplete => own.to_owned(),
        "" => INCOMPLETE.to_owned(),
        own => format!("{own} - {INCOMPLETE}"),
    }
}

/// It was taken after the last slot, to lie beside the mount: nothing is unsure about it.
pub fn is_extra(image: &Image) -> bool {
    image.mount.is_some() && image.slot.is_none() && !image.is_unassigned
}

/// As the Windows app's `GetExtraLabel` names it.
fn extra(number: usize) -> String {
    format!("Extra {number}")
}

/// The description of an image that doesn't go where it was taken for. Translated from the Windows app's `GetRecoveredLabel` and `GetSlotLabel`.
fn recovered(slot: Option<&pixels::Slot>) -> String {
    match slot.map(|slot| (slot.order, slot.teeth.trim())) {
        None => "Recovered: slot unknown".into(),
        Some((order, "")) => format!("Recovered: Slot {order}"),
        Some((order, teeth)) => format!("Recovered: Slot {order} (teeth {teeth})"),
    }
}

/// The kind of a [`Recovery`] for another patient.
pub const REASSIGNED: &str = "Reassigned";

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
    /// It goes into a slot, and the API takes no description with it: its document is to be named incomplete after that.
    lacks_word: bool,
    files: Vec<Ready>,
    capture: Capture,
}

/// Where a person files an image that waited.
#[derive(Debug, Clone)]
pub struct Chosen {
    /// It goes there only if nobody has to guess: a person has looked at it.
    pub to: To,
    /// It doesn't go where it was taken for: its description says so.
    pub is_recovered: bool,
    /// Should it have fewer rows than it should, the person knows.
    pub is_part_enough: bool,
    pub recovery: Recovery,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum To {
    /// The slot it was taken for.
    Slot(u64),
    /// Beside the mount; with the slot it was meant for, if that is known.
    Beside(Option<u64>),
    /// By itself.
    Single,
}

impl To {
    /// The slot it is for.
    fn item(self) -> Option<u64> {
        match self {
            Self::Slot(item) => Some(item),
            Self::Beside(item) => item,
            Self::Single => None,
        }
    }
}

/// So often a person may file the same image again after its document was deleted.
const AGAIN: u32 = 20;

/// Under which key it is filed. After its document was deleted a person may file it once more: that is another document, and sent twice still one.
fn key(image: ImageKey, again: u32) -> String {
    if again == 0 {
        return image.to_string();
    }
    let mut of = image.bytes().to_vec();
    of.extend(again.to_be_bytes());
    half(&of)
}

/// All keys it may have been filed under, in the order in which they are tried.
pub fn keys(image: ImageKey) -> Vec<String> {
    (0..=AGAIN).map(|again| key(image, again)).collect()
}

/// A UUID for these bytes, always the same.
pub fn half(of: &[u8]) -> String {
    let mut key = [0; 16];
    key.copy_from_slice(&digest(&SHA256, of).as_ref()[..16]);
    uuid(key)
}

/// Makes the files. `takes_word`: the API takes a description with an image for a slot. It takes the processor for a moment, so it isn't done beside other work.
fn make(image: &Image, files: &Files, order: &Order, chosen: Option<&Chosen>, key: &str, takes_word: bool) -> Result<Made, NotWritten> {
    let of = |role: Role| files.iter().find(|(one, _)| *one == role).map(|(_, bytes)| &bytes[..]);
    let mut samples = samples(image);
    let is_incomplete = image.samples.missing() != Some(0);
    // By itself too: it goes into its slot and is named incomplete.
    let came = of(Role::Picture).unwrap_or_default();
    let bytes = match chosen {
        Some(chosen) if !chosen.is_part_enough => Cow::Borrowed(came),
        _ => helper_stripes::filled(&mut samples, came),
    };
    let source = of(Role::Description).and_then(|text| Source::read(&String::from_utf8_lossy(text))).unwrap_or_default();
    let item = chosen.map_or_else(|| image.slot.map(|slot| slot.item), |chosen| chosen.to.item());
    let slot = item.map(|item| order.slots.get(&item).cloned().ok_or(NotWritten::Place("the slot isn't in the mount")));
    let slot = slot.transpose()?;
    let taken = practice_time(image.taken_at, &order.zone);
    let series = image.series.map_or([0; 16], |key| *key.bytes());
    let place = order.study.zip(slot.clone()).map(|(mount, slot)| Place { mount, slot });
    let capture = pixels::Capture {
        samples: &samples,
        bytes: &bytes,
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
    let mut ready = ready(key, order, file, &taken_at);
    let to = chosen.map(|chosen| chosen.to);
    let of_slot = slot.clone();
    let place = match (slot, to) {
        (Some(slot), Some(To::Beside(_))) => format!("beside the mount, for slot {}", slot.order),
        (Some(slot), _) => format!("slot {}", slot.order),
        (None, Some(To::Beside(_))) => "beside the mount".into(),
        (None, None) if order.mount.is_some() => format!("beside the mount, extra {}", order.extra.unwrap_or_default()),
        (None, _) => "a single image".into(),
    };
    if let Some(chosen) = chosen.filter(|chosen| chosen.recovery.kind == REASSIGNED) {
        ready.about.reassign = Some(Reassign { received_at: chosen.recovery.received_at.clone() });
    }
    let is_in_slot = item.is_some() && !matches!(to, Some(To::Beside(_)));
    let lacks_word = is_in_slot && is_incomplete && !takes_word;
    let own = match chosen {
        None => order.extra.filter(|_| item.is_none()).map(extra).unwrap_or_default(),
        Some(chosen) if is_extra(image) && matches!(chosen.to, To::Beside(_)) => {
            format!("Recovered: {}", order.extra.map_or_else(|| "Extra, number unknown".into(), extra))
        }
        Some(chosen) if chosen.is_recovered && !is_in_slot => recovered(of_slot.as_ref()),
        // Of a whole one the API says it by itself.
        Some(chosen) if is_incomplete && chosen.recovery.kind == REASSIGNED => "Reassigned capture".into(),
        _ => String::new(),
    };
    let description = if lacks_word { String::new() } else { described(&own, is_incomplete) };
    Ok(Made {
        lacks_word,
        capture: Capture {
            capture_key: key.to_owned(),
            pat_num: order.patient,
            mount_num: order.mount.filter(|_| to != Some(To::Single)),
            mount_item_num: item,
            extra: matches!(to, Some(To::Beside(_))) || to.is_none() && item.is_none() && order.mount.is_some(),
            description,
            tooth_numbers: if item.is_none() && order.mount.is_none() { order.teeth.clone() } else { String::new() },
            images: vec![ready.as_filed.clone()],
            date_created: taken_at,
            prov_num: order.provider,
            img_type: if is_gray { "Radiograph" } else { "Photo" },
            imaging_device_num: order.device,
            capture_id: short(&source.capture_id, 255),
            rendering: String::new(),
            adjustments: String::new(),
            log_text: sentence(image, order, &source, &place),
            recovery: chosen.map(|chosen| chosen.recovery.clone()),
        },
        files: vec![ready],
    })
}

pub fn samples(image: &Image) -> pixels::Samples {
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

fn ready(key: &str, order: &Order, file: Written, taken_at: &str) -> Ready {
    let content = Bytes::from(file.bytes);
    let sha256 = hex(digest(&SHA256, &content).as_ref());
    // Of the image and of what is in the file: should another version of this program make other bytes of the same image, that is another file.
    let mut of = key.as_bytes().to_vec();
    of.extend(sha256.as_bytes());
    of.extend(order.patient.to_be_bytes());
    let file_key = half(&of);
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
        about: NewFile { pat_num: order.patient, extension, file_key, sha256, label: "Xray", date_created: taken_at.to_owned(), reassign: None },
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
fn practice_time(ms: i64, zone: &Zone) -> Local {
    let text = zone.clock(ms).unwrap_or_else(|| utc(ms));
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

pub fn short(text: &str, most: usize) -> String {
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
    match image.samples.missing() {
        Some(0) => {}
        Some(rows) => parts.push(format!("incomplete ({rows} of {} rows missing)", image.samples.height.unwrap_or_default())),
        None => parts.push("incomplete (unknown number of rows missing)".into()),
    }
    parts.push(format!("target {place}"));
    if !image.is_time_sure {
        parts.push("time by that computer's own clock".into());
    }
    parts.extend(image.series.map(|series| format!("series {series}")));
    format!("Capture: {}.", parts.join(", "))
}

/// Why it isn't filed.
#[derive(Debug)]
pub enum Unfiled {
    NotWritten(NotWritten),
    Api(Failure),
}

/// Files it in the name of this session, as it was ordered.
pub async fn file(app: &App, session: &Session, image: Image, files: Files, order: Order) -> Result<Recorded, NotFiled> {
    give(app, session, Arc::new((image, files)), order, None).await.map(|given| given.recorded).map_err(|unfiled| match unfiled {
        Unfiled::NotWritten(_) => NotFiled::Person,
        Unfiled::Api(failure) => why(&failure),
    })
}

/// Where an image is now.
pub struct Given {
    pub recorded: Recorded,
    /// Whose chart it is in.
    pub patient: u64,
    /// For whom it was filed: another than the order's patient, if that one was merged. Is it in a third one's chart, it was filed before.
    pub asked: u64,
}

/// Files it in the name of this session, as it was ordered or as a person has chosen.
pub async fn give(app: &App, session: &Session, shown: Shown, mut order: Order, chosen: Option<Chosen>) -> Result<Given, Unfiled> {
    let api = &app.api;
    // Of a whole one nothing is to be said.
    let takes_word = shown.0.samples.missing() != Some(0) && takes_word(api, session).await.map_err(Unfiled::Api)?;
    let chosen = Arc::new(chosen);
    let (mut is_first, mut again) = (true, 0);
    loop {
        let (shown, for_this, chosen_now) = (Arc::clone(&shown), order.clone(), Arc::clone(&chosen));
        let made =
            tokio::task::spawn_blocking(move || make(&shown.0, &shown.1, &for_this, (*chosen_now).as_ref(), &key(shown.0.image, again), takes_word));
        let made = made.await.unwrap_or(Err(NotWritten::Failed)).map_err(|not_written| {
            log::note("helper", &format!("no file is made of an image: {not_written}"));
            Unfiled::NotWritten(not_written)
        })?;
        let failure = match send(api, session, &made).await {
            Ok(filed) => {
                let Filed { document, patient } = filed;
                let lacks_word = made.lacks_word && patient == order.patient && !name_incomplete(api, session, document).await;
                return Ok(Given { recorded: Recorded { document, lacks_word }, patient, asked: order.patient });
            }
            Err(failure) => failure,
        };
        log::note("helper", &format!("an image isn't filed: {failure}"));
        let is_reassigned = chosen.as_ref().as_ref().is_some_and(|chosen| chosen.recovery.kind == REASSIGNED);
        let is_deleted = matches!(&failure, Failure::Refused(problem) if problem.code == "capture_deleted");
        match kept(&failure).filter(|_| is_first && !is_reassigned) {
            Some(patient) => (order.patient, is_first) = (patient, false),
            None if is_deleted && chosen.is_some() && again < AGAIN => again += 1,
            None => return Err(Unfiled::Api(failure)),
        }
    }
}

/// Whether the API takes a description with an image for a slot. It does from the version that serves `listSpeechRecordings`; one before it refuses the image.
async fn takes_word(api: &Api, session: &Session) -> Result<bool, Failure> {
    match session.ask(api, |token| async move { api.get_by_itself::<Value>(&token, "/capabilities").await }).await {
        Ok(said) => Ok(is_listed(&said, "Operations", "listSpeechRecordings")),
        // Tried again later, as the filing would be: what goes under one key must be the same each time.
        Err(failure) if why(&failure) == NotFiled::Later => Err(failure),
        Err(_) => Ok(false),
    }
}

/// Gives the document its description, and says whether it has one now. Nothing is written over what stands there. The image is in the chart either way, so
/// this never holds it up: the audit trail says that rows are missing, and the page that the chart doesn't.
async fn name_incomplete(api: &Api, session: &Session, document: u64) -> bool {
    // After a lost answer once more: it reads first, and finds what it has written.
    for _ in 0..2 {
        let done = session.ask(api, |token| async move { api.describe_document(&token, document, INCOMPLETE).await }).await;
        let Err(failure) = done else { return true };
        log::note("helper", &format!("an incomplete image isn't named so: {failure}"));
        if why(&failure) != NotFiled::Later {
            break;
        }
    }
    false
}

async fn send(api: &Api, session: &Session, made: &Made) -> Result<Filed, Failure> {
    for file in &made.files {
        session.ask(api, |token| async move { api.upload_document_file(&token, &file.about, &file.content).await }).await?;
    }
    let answer = session.ask(api, |token: Arc<str>| async move { api.file_capture(&token, &made.capture).await }).await;
    let is_taken_back = match &answer {
        // It was there already, as another patient's: these files have no use.
        Ok(filed) => filed.patient != made.capture.pat_num,
        Err(failure) => why(failure) == NotFiled::Person && matches!(failure, Failure::Refused(_)),
    };
    for file in made.files.iter().filter(|_| is_taken_back) {
        // Left there, the API would make a document of it some day, in the chart of a patient whom it perhaps doesn't show.
        let (file, once) = (file.about.file_key.as_str(), random::<16>());
        let once = once.as_str();
        let done = session.ask(api, |token| async move { api.discard_document_file(&token, file, once).await }).await;
        if let Err(failure) = done {
            log::note("helper", &format!("the file of an image that wasn't filed isn't taken back: {failure}"));
        }
    }
    answer
}

/// Whether it is tried again by itself. 412: only its description was changed by somebody in that moment. When in doubt a person looks; the helper keeps the image either way.
fn why(failure: &Failure) -> NotFiled {
    match failure {
        // Perhaps it was filed. Sent again it is answered with the same document.
        Failure::Unreachable | Failure::Broken | Failure::TimedOut => NotFiled::Later,
        Failure::Refused(problem) if matches!(problem.status, 408 | 412 | 429 | 502..=504) || problem.code == "record_busy" => NotFiled::Later,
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
