// SPDX-License-Identifier: AGPL-3.0-or-later
//! The start of a series of X-rays (docs/helper.md, "Before a series begins"): what the API says about the patient, the mount and the sensor goes in, and out comes
//! the order for the helper and what is needed to file its images, or why none begins. All of it is looked at before anybody is exposed: an image that can't
//! be filed afterwards is an exposure too many.

use crate::{
    App,
    helper_device::{self, Settings, Unusable, Usable},
    helper_hub::{NoStart, Wanted},
    practice::{self, Zone},
    refusal::Refusal,
    sessions::Session,
};
use axum::http::StatusCode;
use futures_util::future::{OptionFuture, try_join};
use helper_protocol::{MAX_SLOTS, Mount, Shown, Slot};
use pixels::{Local, Turning};
use serde::Deserialize;
use serde_json::json;
use std::collections::HashMap;

/// What the page asks for.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "PascalCase", deny_unknown_fields)]
pub struct Asked {
    pub pat_num: u64,
    pub imaging_device_num: u64,
    /// None: single images, one after another, which go into `doc_category`.
    pub mount_num: Option<u64>,
    /// The `MountItemNum`s to take, in order. Each must be empty.
    #[serde(default)]
    pub next: Vec<u64>,
    /// Only without a mount, whose own it is otherwise.
    pub doc_category: Option<u64>,
    /// As the page shows it; the mount keeps its own without.
    pub prov_num: Option<u64>,
}

/// What the API knows of it. Only what is used here.
#[derive(Debug)]
pub struct Known {
    pub patient: Patient,
    /// An image says by the practice's clock when it was taken, also one that is filed weeks later.
    pub zone: Zone,
    pub device: Device,
    pub settings: Settings,
    pub mount: Option<MountView>,
    /// The category that the images go to.
    pub category: Option<Category>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Patient {
    pub pat_num: u64,
    pub l_name: String,
    pub f_name: String,
    #[serde(default)]
    pub preferred: String,
    #[serde(default)]
    pub middle_i: String,
    pub birthdate: Option<String>,
    #[serde(default)]
    pub pat_status: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Device {
    #[serde(default)]
    pub description: String,
    /// Empty: any computer.
    #[serde(default)]
    pub computer_name: String,
    pub device_type: String,
    #[serde(default)]
    pub twain_name: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct MountView {
    pub mount: TheMount,
    pub items: Vec<Item>,
    pub documents: Vec<DocumentShown>,
}

impl MountView {
    /// Whether an image is in this slot.
    pub fn is_taken(&self, item: u64) -> bool {
        self.documents.iter().any(|shown| shown.document.mount_item_num == Some(item))
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct TheMount {
    pub mount_num: u64,
    pub pat_num: Option<u64>,
    pub doc_category: Option<u64>,
    pub date_created: Option<String>,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub flip_on_acquire: bool,
    /// The name of its study in files of more than 8 bits: a UUID. An API that doesn't give it yet has none, and then X-rays are taken with 8 bits.
    pub study_key: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Item {
    pub mount_item_num: u64,
    /// From 1. Texts have 0, images beside the mount -1.
    pub item_order: i32,
    #[serde(default)]
    pub rotate_on_acquire: i32,
    #[serde(default)]
    pub tooth_numbers: String,
}

impl Item {
    /// What a file says of an image in it.
    pub fn for_file(&self) -> pixels::Slot {
        pixels::Slot { teeth: self.tooth_numbers.clone(), order: self.item_order, degrees: self.rotate_on_acquire }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct DocumentShown {
    pub document: Document,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Document {
    /// None: beside the mount. An answer that doesn't say it can't be read: a slot that is thought empty would cost the patient an exposure.
    #[serde(deserialize_with = "Option::deserialize")]
    pub mount_item_num: Option<u64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Category {
    pub def_num: u64,
    pub category: String,
}

/// What the web server keeps of a series, to file its images.
#[derive(Debug, Clone)]
pub struct Order {
    pub patient: u64,
    /// None: it isn't known, or is gone.
    pub device: Option<u64>,
    pub device_name: String,
    pub source: String,
    pub provider: Option<u64>,
    pub category: u64,
    pub turning: Turning,
    /// An image says by the practice's clock when it was taken, also one that is filed weeks later.
    pub zone: Zone,
    pub mount: Option<u64>,
    /// The mount as a file of more than 8 bits names it.
    pub study: Option<pixels::Mount>,
    /// By `MountItemNum`.
    pub slots: HashMap<u64, pixels::Slot>,
    /// Of a single image, as somebody has chosen them for it.
    pub teeth: String,
    /// Of an extra, which was taken after the last slot and goes beside the mount: its number in the series, from 1.
    pub extra: Option<usize>,
}

impl Order {
    /// The slots as they are now: how an image lies in the next file, and which teeth it shows. Where each image goes stays as it was ordered.
    pub fn renew(&mut self, mount: &MountView) {
        for item in mount.items.iter().filter(|_| self.mount == Some(mount.mount.mount_num)) {
            if let Some(slot) = self.slots.get_mut(&item.mount_item_num) {
                *slot = item.for_file();
            }
        }
    }
}

/// A series that may begin.
#[derive(Debug)]
pub struct Ready {
    pub wanted: Wanted,
    /// All slots of the mount.
    pub slots: Vec<Slot>,
    pub order: Order,
    /// Why one of the slots that are to be taken is taken with 8 bits, for the page.
    pub why_8_bits: Option<&'static str>,
}

/// Why no series begins.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NotReady {
    Helper(NoStart),
    Device(Unusable),
    /// It is no sensor for X-rays.
    NoSensor,
    /// It belongs to another computer.
    Elsewhere,
    PatientDeleted,
    /// It isn't this patient's.
    AnothersMount,
    UnknownSlot,
    /// No slot is to be taken, or too many.
    HowMany,
    /// Its image came meanwhile.
    SlotTaken,
    /// Neither the mount nor the page names one that is there.
    NoCategory,
}

impl From<NotReady> for Refusal {
    fn from(why: NotReady) -> Self {
        let (conflict, wrong) = (StatusCode::CONFLICT, StatusCode::UNPROCESSABLE_ENTITY);
        let (status, code, title) = match why {
            NotReady::Helper(NoStart::NoHelper) => (conflict, "no_helper", "No helper is paired with this browser."),
            NotReady::Helper(NoStart::NotConnected) => (conflict, "helper_not_connected", "The helper on this computer isn't running."),
            NotReady::Helper(NoStart::MustUpdate) => (conflict, "helper_must_update", "The helper on this computer is too old."),
            NotReady::Helper(NoStart::Busy) => (conflict, "helper_busy", "X-rays are being taken on this computer already."),
            NotReady::Device(why) => return of_device(why),
            NotReady::NoSensor => (wrong, "not_a_sensor", "This device isn't a sensor for X-rays."),
            NotReady::Elsewhere => (wrong, "device_elsewhere", "This sensor is set up for another computer."),
            NotReady::PatientDeleted => (conflict, "patient_deleted", "This patient was deleted."),
            NotReady::AnothersMount => (conflict, "mount_of_other_patient", "The mount belongs to another patient."),
            NotReady::UnknownSlot => (wrong, "unknown_slot", "A slot isn't in this mount."),
            NotReady::HowMany => (wrong, "how_many_slots", "No slot is to be taken, or too many at once."),
            NotReady::SlotTaken => (conflict, "slot_taken", "A slot has an image already."),
            NotReady::NoCategory => (wrong, "category_missing", "The image category is missing. Choose one."),
        };
        Self::new(status, code, title)
    }
}

pub fn of_device(why: Unusable) -> Refusal {
    let (code, title) = match why {
        Unusable::NoSource => ("device_without_source", "The sensor has no source. See Setup > Imaging > Devices."),
        Unusable::NotShared => {
            ("settings_not_shared", "The settings of the sensor are kept on each computer by itself. Save them for all computers in Setup.")
        }
        Unusable::Unreadable(_) => ("settings_unreadable", "The settings of the sensor can't be read. Save them again in Setup."),
        Unusable::NotChecked => ("settings_not_checked", "The settings of the sensor were changed outside Setup. Look at them there and save them."),
        Unusable::OfItsSoftware => ("settings_of_its_software", "The sensor needs settings in its own software, which the helper can't set yet."),
        Unusable::NotTested => ("not_tested", "The sensor needs a test image with these settings first. Take one in Setup."),
    };
    let more = if let Unusable::Unreadable(what) = why { Some(what) } else { None };
    Refusal::new(StatusCode::UNPROCESSABLE_ENTITY, code, title).with("Why", more)
}

/// Decides. `computer` is the one the helper runs on, `user` who is signed in.
pub fn ready(asked: &Asked, known: Known, computer: &str, user: u64) -> Result<Ready, NotReady> {
    let Known { patient, zone, device, settings, mount, category } = known;
    if patient.pat_status.eq_ignore_ascii_case("Deleted") {
        return Err(NotReady::PatientDeleted);
    }
    if device.device_type != "TwainRadiograph" {
        return Err(NotReady::NoSensor);
    }
    let own = device.computer_name.trim();
    if !own.is_empty() && own.to_lowercase() != computer.trim().to_lowercase() {
        return Err(NotReady::Elsewhere);
    }
    if mount.as_ref().is_some_and(|m| m.mount.pat_num != Some(asked.pat_num)) {
        return Err(NotReady::AnothersMount);
    }
    let chosen = if let Some(m) = &mount { m.mount.doc_category } else { asked.doc_category };
    let category = category.filter(|c| Some(c.def_num) == chosen && c.category == "ImageCats").ok_or(NotReady::NoCategory)?.def_num;
    let Usable { device: mut for_helper, turning, .. } =
        helper_device::usable(asked.imaging_device_num, &device.twain_name, &settings, false).map_err(NotReady::Device)?;

    let mut order = Order {
        patient: asked.pat_num,
        device: Some(asked.imaging_device_num),
        device_name: device.description,
        source: for_helper.settings.source.clone(),
        provider: asked.prov_num,
        category,
        turning,
        zone,
        mount: asked.mount_num,
        study: mount.as_ref().and_then(|m| study(&m.mount)),
        slots: HashMap::new(),
        teeth: String::new(),
        extra: None,
    };
    let (slots, for_mount, why_8_bits) = match &mount {
        None if asked.next.is_empty() => (vec![], None, Some("a single image doesn't say which teeth it shows")),
        None => return Err(NotReady::UnknownSlot),
        Some(mount) => {
            let (slots, whys) = slots(mount, order.study.as_ref(), for_helper.tested.as_ref(), &mut order.slots);
            let next = next(mount, &slots, &asked.next)?;
            let why = next.iter().find_map(|slot| whys.get(&slot.item).copied());
            let for_mount = Mount { mount: mount.mount.mount_num, of: u16::try_from(slots.len()).unwrap_or(u16::MAX), next, extras: true };
            (slots, Some(for_mount), why)
        }
    };
    // A picture for display is filed beside an original only as a pair, which isn't made here yet. What isn't filed isn't asked for.
    for_helper.settings.display_item = None;
    let mount_name = mount.map(|m| m.mount.description).unwrap_or_default();
    let shown = Shown { patient: name_of(&patient), birth_date: patient.birthdate.as_deref().and_then(date).unwrap_or_default(), mount: mount_name };
    // Without a slot no file of more than 8 bits can be made: of a single image, and of an extra.
    let wanted = Wanted { user, device: for_helper, patient: Some(asked.pat_num), mount: for_mount, bits: 8, provider: asked.prov_num, shown };
    Ok(Ready { wanted, slots, order, why_8_bits })
}

/// All slots of a mount for pictures, in its order, and why one is taken with 8 bits.
fn slots(
    view: &MountView,
    study: Option<&pixels::Mount>,
    tested: Option<&helper_protocol::Tested>,
    all: &mut HashMap<u64, pixels::Slot>,
) -> (Vec<Slot>, HashMap<u64, &'static str>) {
    let mut whys = HashMap::new();
    let mut items: Vec<&Item> = view.items.iter().filter(|item| item.item_order > 0).collect();
    items.sort_by_key(|item| (item.item_order, item.mount_item_num));
    let slots = items.into_iter().map(|item| {
        let slot = item.for_file();
        let (bits, why) = match study {
            None => (8, Some("the server gives no name yet under which its images belong together")),
            Some(_) => helper_device::bits(&slot, view.mount.flip_on_acquire, tested),
        };
        whys.extend(why.map(|why| (item.mount_item_num, why)));
        all.insert(item.mount_item_num, slot);
        Slot { item: item.mount_item_num, number: u16::try_from(item.item_order).unwrap_or(u16::MAX), bits }
    });
    (slots.collect(), whys)
}

/// The slots that are to be taken. Each is empty: for one with an image there is Retake.
fn next(view: &MountView, slots: &[Slot], asked: &[u64]) -> Result<Vec<Slot>, NotReady> {
    if asked.is_empty() || asked.len() > MAX_SLOTS {
        return Err(NotReady::HowMany);
    }
    let mut next: Vec<Slot> = Vec::with_capacity(asked.len());
    for item in asked {
        let slot = slots.iter().find(|slot| slot.item == *item).filter(|slot| !next.contains(slot)).ok_or(NotReady::UnknownSlot)?;
        if view.is_taken(*item) {
            return Err(NotReady::SlotTaken);
        }
        next.push(*slot);
    }
    Ok(next)
}

pub fn study(mount: &TheMount) -> Option<pixels::Mount> {
    let digits: String = mount.study_key.as_ref()?.chars().filter(|c| *c != '-').collect();
    let key = u128::from_str_radix(&digits, 16).ok().filter(|_| digits.len() == 32)?.to_be_bytes();
    let created = mount.date_created.as_deref().and_then(moment).map(|(local, _)| local)?;
    Some(pixels::Mount { key, created, is_flipped: mount.flip_on_acquire })
}

/// As the Windows app writes a name.
fn name_of(p: &Patient) -> String {
    let preferred = Some(p.preferred.trim()).filter(|name| !name.is_empty()).map(|name| format!("'{name}'"));
    let rest: Vec<&str> =
        [preferred.as_deref().unwrap_or(""), p.f_name.trim(), p.middle_i.trim()].into_iter().filter(|one| !one.is_empty()).collect();
    if rest.is_empty() { p.l_name.trim().to_owned() } else { format!("{}, {}", p.l_name.trim(), rest.join(" ")) }
}

/// "2019-01-13" as "1/13/2019".
fn date(text: &str) -> Option<String> {
    let mut parts = text.get(..10)?.split('-').map(|part| part.parse::<u32>().ok());
    let (year, month, day) = (parts.next()??, parts.next()??, parts.next()??);
    (year > 1880).then(|| format!("{month}/{day}/{year}"))
}

/// "2027-01-01T01:30:00.5-08:00": what the clock there shows, and its minutes ahead of UTC.
pub fn moment(text: &str) -> Option<(Local, i16)> {
    let (clock, rest) = text.split_at_checked(19)?;
    let number = |range: std::ops::Range<usize>| clock.get(range)?.parse::<u16>().ok();
    let small = |range| number(range).and_then(|n| u8::try_from(n).ok());
    let at = rest.find(['Z', '+', '-'])?;
    let (fraction, zone) = rest.split_at(at);
    let millisecond = format!("{:0<3.3}", fraction.trim_start_matches('.')).parse().ok()?;
    let ahead = if zone == "Z" {
        0
    } else {
        let (hours, minutes) = zone.get(1..)?.split_once(':')?;
        let minutes = hours.parse::<i16>().ok()? * 60 + minutes.parse::<i16>().ok()?;
        if zone.starts_with('-') { -minutes } else { minutes }
    };
    let local = Local {
        year: number(0..4)?,
        month: small(5..7)?,
        day: small(8..10)?,
        hour: small(11..13)?,
        minute: small(14..16)?,
        second: small(17..19)?,
        millisecond,
    };
    Some((local, ahead))
}

/// Asks the API for all of it, in the name of who is signed in.
pub async fn known(app: &App, session: &Session, asked: &Asked) -> Result<Known, Refusal> {
    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    struct Found {
        items: Vec<Patient>,
    }
    let api = &app.api;
    let number = asked.imaging_device_num;
    let search = json!({ "PatNums": [asked.pat_num], "IncludeInactive": true, "AllClinics": true });
    let search = &search;
    let found = session.ask(api, |token| async move { api.find::<Found>(&token, "/patients/Search", search).await });
    let device = session.ask(api, |token| async move { api.get::<Device>(&token, &format!("/imagingdevices/{number}")).await });
    let settings =
        session.ask(api, |token| async move { api.get::<Settings>(&token, &format!("/imagingdevices/{number}/Settings?Checks=true")).await });
    let mount = OptionFuture::from(
        asked
            .mount_num
            .map(|number| session.ask(api, move |token| async move { api.get::<MountView>(&token, &format!("/mounts/{number}/View")).await })),
    );
    let of_sensor = try_join(device, settings);
    let of_patient = try_join(found, async { mount.await.transpose() });
    let ((device, settings), (found, mount)) = try_join(of_sensor, of_patient).await?;
    let chosen = if let Some(m) = &mount { m.mount.doc_category } else { asked.doc_category };
    let category = match chosen {
        None => None,
        Some(number) => Some(session.ask(api, |token| async move { api.get::<Category>(&token, &format!("/definitions/{number}")).await }).await?),
    };
    let nobody = || Refusal::new(StatusCode::NOT_FOUND, "not_found", "There is no such patient, or they are archived or deleted.");
    let patient = found.items.into_iter().find(|one| one.pat_num == asked.pat_num).ok_or_else(nobody)?;
    Ok(Known { patient, zone: practice::zone(app, session).await?, device, settings, mount, category })
}

/// The mount as it is now.
pub async fn mount(app: &App, session: &Session, number: u64) -> Result<MountView, Refusal> {
    Ok(session.ask(&app.api, |token| async move { app.api.get(&token, &format!("/mounts/{number}/View")).await }).await?)
}

#[cfg(test)]
pub mod tests;
