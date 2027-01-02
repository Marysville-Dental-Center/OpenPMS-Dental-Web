// SPDX-License-Identifier: AGPL-3.0-or-later
//! The images that wait for a person (docs/helper.md, "Images that couldn't be filed"): the list, a picture of each, where one would go, and the three ways
//! out: to the patient it was taken for, to another one, or away. Until one of them is done and known to be done, the helper keeps the image.

use crate::{
    App,
    door::{Door, Shared, noted},
    guard, helper_device,
    helper_file::{self, Chosen, Given, REASSIGNED, To, Unfiled, give, half},
    helper_hub::{Recorded, Waiting},
    helper_start::{Device, MountView, Order, of_device, study},
    log, pictures,
    practice::{self, Zone},
    refusal::Refusal,
    sessions::Session,
    utc::utc,
};
use api_client::{Failure, InChart, Recovery};
use axum::{
    Json, Router,
    extract::{Path, RawQuery, State},
    http::{HeaderMap, Method, StatusCode, header},
    response::Response,
    routing::{get, post},
};
use helper_protocol::{Image, ImageKey, Role, SeriesKey, pipe::ImageKind};
use pixels::Turning;
use serde::{Deserialize, de::DeserializeOwned};
use serde_json::{Value, json};
use std::{collections::HashMap, sync::Arc};

const CREATE: &str = "ImageCreate";
const EDIT: &str = "ImageEdit";
const DELETE: &str = "ImageDelete";
/// The longest reason, in the API's measure.
const REASON: usize = 1000;
/// The same where it stands in one text with the words of the image.
const SHORT_REASON: usize = 600;

pub fn routes() -> Router<Arc<Door>> {
    Router::new()
        .route("/app/captures", get(list))
        .route("/app/captures/{image}/Small", get(small))
        .route("/app/captures/{image}/Plan", get(planned))
        .route("/app/captures/{image}/Assign", post(assign))
        .route("/app/captures/{image}/Reassign", post(reassign))
        .route("/app/captures/{image}/Discard", post(discard))
}

/// It doesn't wait any more, somebody else has it just now, or its computer is away.
fn gone() -> Refusal {
    Refusal::new(StatusCode::NOT_FOUND, "no_capture", "This image isn't waiting any more, or its computer isn't connected.")
}

/// Who can do none of the three has no use for the list.
async fn may_look(app: &App, session: &Session) -> Result<(), Refusal> {
    let api = &app.api;
    let permissions = session.ask(api, |token| async move { api.permissions(&token).await }).await?;
    if permissions.iter().any(|one| [CREATE, EDIT, DELETE].contains(&one.as_str())) {
        return Ok(());
    }
    Err(Refusal::new(StatusCode::FORBIDDEN, "permission_denied", "This needs the permission Image Create, Image Edit or Image Delete."))
}

/// Whose it is, as far as anybody knows. One that was handed over again may be of the patient before.
fn owner(image: &Image) -> Option<u64> {
    image.patient.filter(|_| image.came != ImageKind::Again)
}

fn shown(one: &Waiting) -> Value {
    let (image, s) = (&one.image, &one.image.samples);
    json!({
        "Image": image.image,
        "Helper": one.helper,
        "Computer": one.computer,
        // The patient of the series, also where it is in doubt that the image is theirs.
        "PatNum": image.patient,
        "IsPatientSure": owner(image).is_some(),
        "MountNum": image.mount,
        "MountItemNum": image.slot.map(|slot| slot.item),
        "SlotNumber": image.slot.map(|slot| slot.number),
        "IsAfterLastSlot": helper_file::is_extra(image),
        "DateTaken": utc(image.taken_at),
        "IsTimeSure": image.is_time_sure,
        "UserNum": image.user,
        "ProvNum": image.provider,
        "ImagingDeviceNum": image.device,
        "Came": format!("{:?}", image.came),
        "Width": s.width,
        "Height": whole(image),
        "Bits": s.bits_per_sample,
        "MissingRows": image.samples.missing(),
    })
}

/// The rows of the picture, with those that are missing in between.
fn whole(image: &Image) -> u32 {
    image.samples.gaps.iter().fold(image.samples.rows, |all, [_, missing]| all.saturating_add(*missing))
}

async fn list(State(door): Shared, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&door.app, &Method::GET, &headers)?;
    may_look(&door.app, &session).await?;
    let (waiting, helpers) = door.point.with(|hub, _| ((hub.waiting(), hub.list()), vec![]));
    let away = helpers.into_iter().filter(|one| !one.is_connected).map(|one| json!({ "Number": one.number, "Computer": one.computer }));
    let answer = json!({ "Captures": waiting.iter().map(shown).collect::<Vec<_>>(), "Away": away.collect::<Vec<_>>() });
    Ok(noted(Json(answer), "captures", &session))
}

/// An image that waits, and its computer's name.
fn waits(door: &Door, image: &str) -> Result<(Image, String), Refusal> {
    let key: ImageKey = image.parse().map_err(|_| gone())?;
    let one = door.point.with(|hub, _| (hub.waiting().into_iter().find(|one| one.image.image == key), vec![]));
    one.map(|one| (one.image, one.computer)).ok_or_else(gone)
}

// --- What the API says

/// What the API says; none if it says that there is no such thing.
async fn found<T: DeserializeOwned>(app: &App, session: &Session, path: &str) -> Result<Option<T>, Failure> {
    let api = &app.api;
    match session.ask(api, |token| async move { api.get::<T>(&token, path).await }).await {
        Ok(found) => Ok(Some(found)),
        Err(Failure::Refused(problem)) if problem.status == 404 => Ok(None),
        Err(failure) => Err(failure),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Found {
    items: Vec<Person>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Person {
    pat_num: u64,
    may_open: bool,
}

/// This patient, also an archived one, but not one who was deleted or merged into another.
async fn person(app: &App, session: &Session, patient: u64) -> Result<Option<Person>, Failure> {
    let api = &app.api;
    let search = json!({ "PatNums": [patient], "IncludeInactive": true, "IncludeArchived": true, "AllClinics": true });
    let search = &search;
    let found: Found = session.ask(api, |token| async move { api.find(&token, "/patients/Search", search).await }).await?;
    Ok(found.items.into_iter().find(|one| one.pat_num == patient))
}

/// The sensor with its name, its source, and whether its values are turned round. One that is gone has none of them, and its images are as it gave them.
async fn sensor(app: &App, session: &Session, number: Option<u64>) -> Result<(Option<u64>, String, String, Turning), Refusal> {
    let none = (None, String::new(), String::new(), Turning::Off);
    let Some(number) = number else { return Ok(none) };
    let Some(device) = found::<Device>(app, session, &format!("/imagingdevices/{number}")).await? else { return Ok(none) };
    let Some(settings) = found::<helper_device::Settings>(app, session, &format!("/imagingdevices/{number}/Settings?Checks=true")).await? else {
        return Ok(none);
    };
    let turning = helper_device::turning(number, &device.twain_name, &settings).map_err(of_device)?;
    let (source, _) = helper_device::source(&device.twain_name);
    Ok((Some(number), source.to_owned(), device.description, turning))
}

// --- The picture

/// So that somebody sees what they decide about. It comes from the helper each time, and is kept nowhere.
async fn small(State(door): Shared, Path(image): Path<String>, RawQuery(query): RawQuery, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&door.app, &Method::GET, &headers)?;
    may_look(&door.app, &session).await?;
    let longest = pictures::longest(&query.unwrap_or_default())?;
    let (image, _) = waits(&door, &image)?;
    if let Some(patient) = image.patient
        && let Some(person) = person(&door.app, &session, patient).await?
        && !person.may_open
    {
        return Err(Refusal::new(StatusCode::FORBIDDEN, "permission_denied", "You may not open this patient."));
    }
    // Settings that are out of order don't hide the image. At worst black and white are changed.
    let is_turned = sensor(&door.app, &session, image.device).await.is_ok_and(|(.., turning)| turning != Turning::Off);
    let shown = door.point.show(image.image).await.ok_or_else(gone)?;
    let points = u64::from(image.samples.width) * u64::from(whole(&image));
    let picture = pictures::of_samples(&door.app, points, move || {
        let (image, files) = &*shown;
        let bytes = files.iter().find(|(role, _)| *role == Role::Picture).map(|(_, bytes)| &bytes[..]).unwrap_or_default();
        pixels::preview(&helper_file::samples(image), bytes, is_turned, longest)
    });
    let picture = picture.await?;
    let sizes = [("openpms-image-width", picture.width.to_string()), ("openpms-image-height", picture.height.to_string())];
    Ok(noted(([(header::CONTENT_TYPE, picture.mime)], sizes, picture.bytes), "captures: picture", &session))
}

// --- Where it goes

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Plan {
    to: To,
    /// Why not into its slot; or [`IN_CHART`].
    why: Option<&'static str>,
}

/// An answer was lost: the image is in this patient's chart, and Assign only finds that out. No second one is made.
const IN_CHART: &str = "InChart";

/// Into the slot it was taken for, if that is sure and still empty; else beside the mount; without a mount by itself. `is_mount_theirs`: as far as is known.
/// `there`: the image itself, if it is in this patient's chart already. In its slot it isn't in its own way.
fn plan(image: &Image, mount: Option<&MountView>, is_mount_theirs: bool, there: Option<InChart>) -> Plan {
    let plan = place(image, mount, is_mount_theirs, there.and_then(|there| there.item));
    if there.is_some() { Plan { why: Some(IN_CHART), ..plan } } else { plan }
}

fn place(image: &Image, mount: Option<&MountView>, is_mount_theirs: bool, own: Option<u64>) -> Plan {
    let of = |to, why| Plan { to, why: Some(why) };
    let Some(view) = mount.filter(|_| image.mount.is_some()) else {
        return Plan { to: To::Single, why: image.mount.map(|_| "MountGone") };
    };
    if !is_mount_theirs {
        return of(To::Single, "MountOfOtherPatient");
    }
    if image.came == ImageKind::Extra {
        // Nobody knows what it shows: perhaps the slot, perhaps already the next one.
        return of(To::Beside(None), "OneMore");
    }
    let Some(slot) = image.slot else { return of(To::Beside(None), if helper_file::is_extra(image) { "AfterLastSlot" } else { "SlotUnknown" }) };
    if !view.items.iter().any(|item| item.mount_item_num == slot.item && item.item_order > 0) {
        return of(To::Beside(None), "SlotGone");
    }
    if own != Some(slot.item) && view.is_taken(slot.item) {
        return of(To::Beside(Some(slot.item)), "SlotTaken");
    }
    Plan { to: To::Slot(slot.item), why: None }
}

fn word(to: To) -> &'static str {
    match to {
        To::Slot(_) => "Slot",
        To::Beside(_) => "Beside",
        To::Single => "Single",
    }
}

fn unknown() -> Refusal {
    Refusal::new(StatusCode::CONFLICT, "patient_unknown", "Nobody knows whose image this is. Give it to a patient yourself.")
}

/// Who began the series that asked for it once more has looked at it and says that it is this patient's: from CaptureSessionController.Redelivery.cs
/// of the Windows app. Only as long as that is their series; later nobody remembers what it was asked for.
fn claimed(image: &Image, own: Option<SeriesKey>) -> Option<u64> {
    image.patient.filter(|_| image.came == ImageKind::Again && image.series.is_some() && image.series == own)
}

/// What the API has of the patient it was taken for, and where it would go now.
struct Looked {
    plan: Plan,
    patient: u64,
    zone: Zone,
    mount: Option<MountView>,
}

impl Looked {
    /// The mount's own category. A single image needs one that somebody chooses.
    fn category(&self) -> Option<u64> {
        self.mount.as_ref().filter(|_| self.plan.to != To::Single)?.mount.doc_category
    }

    fn shown(&self) -> Value {
        json!({
            "To": word(self.plan.to),
            "Why": self.plan.why,
            "PatNum": self.patient,
            "MountNum": self.mount.as_ref().filter(|_| self.plan.to != To::Single).map(|view| view.mount.mount_num),
            "MountItemNum": if let To::Slot(item) | To::Beside(Some(item)) = self.plan.to { Some(item) } else { None },
            "DocCategory": self.category(),
        })
    }
}

async fn look(app: &App, session: &Session, image: &Image, patient: u64) -> Result<Looked, Refusal> {
    let found_person = person(app, session, patient).await?;
    let mount = match image.mount {
        Some(number) => found::<MountView>(app, session, &format!("/mounts/{number}/View")).await?,
        None => None,
    };
    let (api, keys) = (&app.api, &helper_file::keys(image.image));
    let there = session.ask(api, |token| async move { api.find_capture(&token, keys).await }).await?;
    // In another's chart: Assign says in whose.
    let there = there.filter(|there| there.patient == patient);
    // The mount of somebody who was merged went along, and the API files the image for the one who was kept.
    let is_theirs = mount.as_ref().is_none_or(|view| view.mount.pat_num == Some(patient)) || found_person.is_none();
    Ok(Looked { plan: plan(image, mount.as_ref(), is_theirs, there), patient, zone: practice::zone(app, session).await?, mount })
}

async fn planned(State(door): Shared, Path(image): Path<String>, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&door.app, &Method::GET, &headers)?;
    guard::may(&door.app, &session, CREATE).await?;
    let (image, _) = waits(&door, &image)?;
    let looked = look(&door.app, &session, &image, owner(&image).ok_or_else(unknown)?).await?;
    Ok(noted(Json(looked.shown()), "captures: plan", &session))
}

// --- The three ways out

/// What became of it, for the helper.
enum Became {
    Filed(Recorded),
    Discarded,
    Waits,
}

type Answered = (Became, Result<Value, Refusal>);

/// Takes the image, so that nobody else does anything with it meanwhile, and does the work to its end, also when the page no longer waits for it.
async fn alone(door: &Arc<Door>, key: ImageKey, work: impl Future<Output = Answered> + Send + 'static) -> Result<Value, Refusal> {
    if !door.point.with(|hub, _| (hub.take(key), vec![])) {
        return Err(gone());
    }
    let door = Arc::clone(door);
    let failed = || Refusal::new(StatusCode::INTERNAL_SERVER_ERROR, "internal", "Something went wrong. The image still waits.");
    let whole = tokio::spawn(async move {
        // In a task of its own: should it panic, the image isn't taken for ever.
        let (became, answer) = tokio::spawn(work).await.unwrap_or_else(|_| (Became::Waits, Err(failed())));
        door.point.with(|hub, now| {
            let todo = match became {
                Became::Filed(recorded) => hub.filed(key, Ok(recorded), now),
                Became::Discarded => hub.discarded(key, now),
                Became::Waits => hub.given_back(key, now),
            };
            ((), todo)
        });
        answer
    });
    whole.await.unwrap_or_else(|_| Err(failed()))
}

/// The image in words, for the audit trail. Nothing of the patient.
fn words(image: &Image, computer: &str) -> String {
    let s = &image.samples;
    let mut text =
        format!("X-ray {}, taken {} on computer \"{}\"", image.image, utc(image.taken_at), helper_file::short(computer, 100).replace('"', "'"));
    if !image.is_time_sure {
        text += " (by that computer's own clock)";
    }
    text += &format!(", {} x {} points, {}-bit", s.width, whole(image), s.bits_per_sample);
    match image.slot {
        Some(slot) => text += &format!(", for slot {} of its mount", slot.number),
        None if helper_file::is_extra(image) => text += ", beside its mount after the last slot",
        None if image.mount.is_some() => text += ", for a mount, slot unknown",
        None => {}
    }
    match image.samples.missing() {
        Some(0) => {}
        Some(rows) => text += &format!(", {rows} rows are missing"),
        None => text += ", it isn't known whether rows are missing",
    }
    text
}

/// Rows are missing, and nobody has said that they know. None: nobody knows, which the page says too.
fn is_part(image: &Image) -> bool {
    image.samples.missing() != Some(0) || !image.samples.gaps.is_empty()
}

fn incomplete(image: &Image) -> Refusal {
    Refusal::new(StatusCode::CONFLICT, "incomplete", "Rows of this image are missing. Look at it, and say that it is to be filed as it is.")
        .with("MissingRows", image.samples.missing())
}

fn no_category() -> Refusal {
    Refusal::new(StatusCode::UNPROCESSABLE_ENTITY, "category_missing", "The image category is missing. Choose one.")
}

/// Files it, and says it in both directions.
async fn filed(door: Arc<Door>, session: Arc<Session>, image: Arc<(Image, crate::helper_routes::Files)>, order: Order, chosen: Chosen) -> Answered {
    match give(&door.app, &session, image, order, Some(chosen)).await {
        Ok(Given { recorded, patient, asked }) if patient == asked => {
            let said = json!({ "DocNum": recorded.document, "PatNum": patient, "LacksWord": recorded.lacks_word });
            (Became::Filed(recorded), Ok(said))
        }
        // An answer was lost, or it was moved since. It is in a chart, so it waits no more; but not where this person thinks.
        Ok(Given { recorded, patient, .. }) => {
            let refusal =
                Refusal::new(StatusCode::CONFLICT, "filed_elsewhere", "This image is in the chart of another patient already. Move it there.");
            (Became::Filed(recorded), Err(refusal.with("PatNum", Some(patient)).with("DocNum", Some(recorded.document))))
        }
        // Without its answer it may be in the chart. The helper keeps it, and the same once more finds out.
        Err(Unfiled::Api(failure)) => (Became::Waits, Err(Refusal::of_save(failure))),
        Err(Unfiled::NotWritten(why)) => {
            let refusal = Refusal::new(StatusCode::UNPROCESSABLE_ENTITY, "no_file", "No file can be made of this image. It still waits.");
            (Became::Waits, Err(refusal.with("Why", Some(why.to_string()))))
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase", deny_unknown_fields)]
struct Assign {
    /// What the person saw: `Slot`, `Beside` or `Single`.
    to: String,
    /// Needed where the plan has none.
    doc_category: Option<u64>,
    /// Rows are missing, and the person knows.
    #[serde(default)]
    as_it_is: bool,
    /// It was handed over again, and the person who takes the series says that it is this patient's.
    #[serde(default)]
    is_theirs: bool,
}

/// To the patient it was taken for.
async fn assign(State(door): Shared, Path(image): Path<String>, headers: HeaderMap, Json(asked): Json<Assign>) -> Result<Response, Refusal> {
    let session = guard::from_page(&door.app, &Method::POST, &headers)?;
    guard::may(&door.app, &session, CREATE).await?;
    let (image, computer) = waits(&door, &image)?;
    let patient = owner(&image).or_else(|| claimed(&image, door.taking.series(&session.id)).filter(|_| asked.is_theirs));
    let looked = look(&door.app, &session, &image, patient.ok_or_else(unknown)?).await?;
    if asked.to != word(looked.plan.to) {
        let refusal = Refusal::new(StatusCode::CONFLICT, "plan_changed", "The image goes to another place now. Look at it again.");
        return Err(refusal.with("Plan", Some(looked.shown())));
    }
    if is_part(&image) && !asked.as_it_is {
        return Err(incomplete(&image));
    }
    let category = looked.category().or(asked.doc_category).ok_or_else(no_category)?;
    let (device, source, device_name, turning) = sensor(&door.app, &session, image.device).await?;
    let (to, mount) = (looked.plan.to, looked.mount.as_ref().filter(|_| looked.plan.to != To::Single));
    let slots = mount.iter().flat_map(|view| &view.items).filter(|item| item.item_order > 0).map(|item| (item.mount_item_num, item.for_file()));
    let order = Order {
        patient: looked.patient,
        device,
        device_name,
        source,
        provider: image.provider,
        category,
        turning,
        zone: looked.zone.clone(),
        mount: mount.map(|view| view.mount.mount_num),
        study: mount.and_then(|view| study(&view.mount)),
        slots: slots.collect::<HashMap<_, _>>(),
        // Known as long as the one who took it is signed in.
        teeth: door.taking.teeth_of(&image).unwrap_or_default(),
        extra: door.taking.extra_of(&image),
    };
    let is_recovered = looked.plan.why.is_some() && !matches!(to, To::Slot(_));
    let chosen = Chosen { to, is_recovered, is_part_enough: asked.as_it_is, recovery: recovery(&image, &computer, None) };
    let shown = door.point.show(image.image).await.ok_or_else(gone)?;
    let answer = alone(&door, image.image, filed(Arc::clone(&door), Arc::clone(&session), shown, order, chosen)).await?;
    Ok(noted(Json(answer), "captures: assign", &session))
}

/// `reason`: it goes to another patient.
fn recovery(image: &Image, computer: &str, reason: Option<String>) -> Recovery {
    Recovery {
        kind: if reason.is_some() { REASSIGNED } else { "Assigned" },
        pat_num_from: reason.as_ref().and(owner(image)),
        reason,
        received_at: utc(image.taken_at),
        taken_by_user_num: image.user,
        text: words(image, computer),
    }
}

/// What somebody typed, without what stands around it. Nothing isn't a reason.
fn reason(typed: &str, longest: usize) -> Result<String, Refusal> {
    let typed = typed.trim();
    if (1..=longest).contains(&typed.chars().count()) {
        return Ok(typed.to_owned());
    }
    let refusal = Refusal::new(StatusCode::UNPROCESSABLE_ENTITY, "reason_missing", "Type the reason. It may not be longer than this.");
    Err(refusal.with("MaxLength", Some(longest)))
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase", deny_unknown_fields)]
struct Reassign {
    pat_num: u64,
    reason: String,
    doc_category: u64,
    prov_num: Option<u64>,
    #[serde(default)]
    as_it_is: bool,
}

/// To a patient whom a person names. By itself and without teeth, as the slot was another patient's.
async fn reassign(State(door): Shared, Path(image): Path<String>, headers: HeaderMap, Json(asked): Json<Reassign>) -> Result<Response, Refusal> {
    let session = guard::from_page(&door.app, &Method::POST, &headers)?;
    guard::may(&door.app, &session, EDIT).await?;
    let (image, computer) = waits(&door, &image)?;
    if owner(&image) == Some(asked.pat_num) {
        return Err(Refusal::new(StatusCode::UNPROCESSABLE_ENTITY, "same_patient", "The image was taken for this patient. Assign it."));
    }
    let reason = reason(&asked.reason, REASON)?;
    if is_part(&image) && !asked.as_it_is {
        return Err(incomplete(&image));
    }
    // Whether the patient is there the API says when it files it.
    let (device, source, device_name, turning) = sensor(&door.app, &session, image.device).await?;
    let order = Order {
        patient: asked.pat_num,
        device,
        device_name,
        source,
        provider: asked.prov_num,
        category: asked.doc_category,
        turning,
        zone: practice::zone(&door.app, &session).await?,
        mount: None,
        study: None,
        slots: HashMap::new(),
        teeth: String::new(),
        extra: None,
    };
    let recovery = recovery(&image, &computer, Some(reason));
    let chosen = Chosen { to: To::Single, is_recovered: false, is_part_enough: asked.as_it_is, recovery };
    let shown = door.point.show(image.image).await.ok_or_else(gone)?;
    let answer = alone(&door, image.image, filed(Arc::clone(&door), Arc::clone(&session), shown, order, chosen)).await?;
    Ok(noted(Json(answer), "captures: reassign", &session))
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase", deny_unknown_fields)]
struct Discard {
    reason: String,
}

/// Away with it. It is written down first, and only then does the helper delete the last copy.
async fn discard(State(door): Shared, Path(image): Path<String>, headers: HeaderMap, Json(asked): Json<Discard>) -> Result<Response, Refusal> {
    let session = guard::from_page(&door.app, &Method::POST, &headers)?;
    guard::may(&door.app, &session, DELETE).await?;
    let (image, computer) = waits(&door, &image)?;
    let reason = reason(&asked.reason, SHORT_REASON)?;
    let words = words(&image, &computer);
    let text = format!("{words}. Discarded, and deleted on that computer. Reason: {reason}");
    let (to_log, by) = (Arc::clone(&door), Arc::clone(&session));
    let key = image.image;
    let work = async move {
        let (api, at, whose) = (&to_log.app.api, utc(image.taken_at), owner(&image));
        // The same words are the same line, however often they are sent.
        let once = half([image.image.bytes().as_slice(), text.as_bytes()].concat().as_slice());
        let (text, at, once) = (text.as_str(), at.as_str(), once.as_str());
        match by.ask(api, |token| async move { api.log_capture_discarded(&token, whose, at, text, once).await }).await {
            Ok(()) => (Became::Discarded, Ok(Value::Null)),
            Err(failure) => {
                log::note("helper", &format!("an image isn't discarded: {failure}"));
                (Became::Waits, Err(Refusal::of_save(failure)))
            }
        }
    };
    alone(&door, key, work).await?;
    Ok(noted(StatusCode::NO_CONTENT, "captures: discard", &session))
}

#[cfg(test)]
mod tests;
