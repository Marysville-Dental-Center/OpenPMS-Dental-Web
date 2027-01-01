// SPDX-License-Identifier: AGPL-3.0-or-later
//! What a helper is told of the sensor, from the settings that the practice keeps for it and from what was checked with them (docs/helper.md, "The
//! settings of a sensor"). No network here: an answer of `getImagingDeviceSettings` goes in, and out comes the device, or why X-rays can't be taken
//! with it. Translated from the Windows app's `DeviceSettingsState`, `CaptureImageSettingsHash`, `CaptureVerificationRecord` and
//! `CaptureBitDepthDecision`.

use helper_protocol::{
    Device, Tested,
    pipe::{self, ByteOrder},
};
use pixels::Turning;
use ring::digest::{SHA256, digest};
use serde::Deserialize;
use std::collections::{BTreeMap, BTreeSet};

/// As the Windows app and the API have them.
const MAX_ROWS: usize = 200;
const MAX_VALUE: usize = 4000;
/// Of the image itself. They are in the hash also when they aren't set.
const IMAGE_KEYS: [&str; 3] = ["Bits", "ByteOrder16", "Polarity"];
/// In the hash only when they are set.
const DISPLAY_KEYS: [&str; 2] = ["DisplayItem", "RawCategory"];

/// The answer of `getImagingDeviceSettings` with `Checks`.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Settings {
    pub items: Vec<Item>,
    /// None: it wasn't asked for, and then nothing is known to be checked.
    pub checks: Option<Checks>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Item {
    #[serde(rename = "SettingKey")]
    pub key: String,
    #[serde(rename = "SettingValue")]
    pub value: String,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Checks {
    pub device_settings_saved: Option<Saved>,
    pub test: Option<Test>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Saved {
    pub device_settings_hash: String,
}

/// The last test image, whatever computer took it.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Test {
    pub source_name: String,
    pub driver_product_name: String,
    pub driver_version: String,
    pub driver_version_info: String,
    pub image_settings_hash: String,
    /// None: the device had no shared settings then, and they aren't compared.
    pub device_settings_hash: Option<String>,
    pub bits_requested: u8,
    pub bit_depth_in_effect: Option<u8>,
    pub bits_delivered: u8,
    pub transfer_mechanism: String,
    pub byte_order_check: String,
    pub is_byte_order_confirmed: bool,
    pub polarity: String,
    pub pixel_flavor: String,
    pub is_polarity_confirmed: bool,
    pub max_value: Option<u32>,
}

/// A sensor that may be used.
#[derive(Debug, PartialEq, Eq)]
pub struct Usable {
    /// For the helper.
    pub device: Device,
    /// For the file that is made of an image.
    pub turning: Turning,
    /// The image category that the originals go to, if the practice keeps a pair.
    pub originals: Option<u64>,
}

/// Why no X-ray is taken with it. Nobody is exposed for an image that was made with settings nobody checked.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Unusable {
    /// The device has no source to open.
    NoSource,
    /// Each computer has its settings in a file of its own, which neither the helper nor this server sees.
    NotShared,
    /// What is stored can't be read as settings.
    Unreadable(&'static str),
    /// These aren't the settings that were saved last, or it isn't known.
    NotChecked,
    /// Something is set in the sensor's own software, and the helper has no way yet to set it.
    OfItsSoftware,
    /// The values are to be turned round, and no test image has shown that they come out right. No file is made then, so no X-ray is taken either.
    NotTested,
}

/// The settings as they are in effect.
struct Read {
    values: BTreeMap<String, String>,
    of_each_computer: BTreeSet<String>,
}

/// Ends the name of a source that only the 32-bit manager knows.
const ONLY_32: &str = " (32-bit TWAIN)";

/// The name of the source, and whether its driver is for 32 bit only.
pub fn source(stored: &str) -> (&str, bool) {
    let stored = stored.trim();
    let split = stored.len().checked_sub(ONLY_32.len()).filter(|at| *at > 0 && stored.is_char_boundary(*at)).map(|at| stored.split_at(at));
    match split {
        Some((name, end)) if end.eq_ignore_ascii_case(ONLY_32) && !name.trim().is_empty() => (name.trim(), true),
        _ => (stored, false),
    }
}

/// `stored` is the device's `TwainName`. `is_test`: for a test image, which nothing vouches for yet.
pub fn usable(number: u64, stored: &str, settings: &Settings, is_test: bool) -> Result<Usable, Unusable> {
    let (source, is_32_bit) = source(stored);
    if source.is_empty() {
        return Err(Unusable::NoSource);
    }
    let read = Read::of(&settings.items)?.ok_or(Unusable::NotShared)?;
    let hash = read.hash(number);
    let saved = settings.checks.as_ref().and_then(|c| c.device_settings_saved.as_ref());
    if !saved.is_some_and(|saved| is_same(&saved.device_settings_hash, &hash)) {
        return Err(Unusable::NotChecked);
    }
    if !read.of_each_computer.is_empty() || read.values.keys().any(|key| is_of_the_source(key)) {
        return Err(Unusable::OfItsSoftware);
    }
    let bits = read.get("bits").parse().unwrap_or(16);
    let byte_order = if read.get("byteorder16").eq_ignore_ascii_case("BE") { ByteOrder::Big } else { ByteOrder::Little };
    let is_turned = read.get("polarity").eq_ignore_ascii_case("Invert");
    let test = settings.checks.as_ref().and_then(|c| c.test.as_ref()).filter(|test| {
        test.is_of(stored, source, &image_hash(number, bits, byte_order, is_turned))
            && test.device_settings_hash.as_ref().is_none_or(|h| is_same(h, &hash))
    });
    let tested = test.and_then(|test| test.tested(bits)).filter(|_| !is_test);
    let turning = match (is_turned, &tested) {
        (false, _) => Turning::Off,
        (true, None) if is_test => Turning::Unconfirmed,
        (true, None) => return Err(Unusable::NotTested),
        (true, Some(_)) => Turning::Confirmed,
    };
    let settings = pipe::Device {
        source: source.to_owned(),
        // These four aren't among the settings that the practice shares. So the helper never believes that disabling is safe, and the window of the
        // sensor's software is always shown: it may be the only place where a fault stands.
        safe_capability: None,
        again_capability: None,
        background_capability: None,
        finishing_codes: vec![],
        own_capability: None,
        own: vec![],
        display_item: display_item(read.get("displayitem")),
        reports: false,
        byte_order,
        window: true,
    };
    let originals = read.get("rawcategory").parse().ok();
    Ok(Usable { device: Device { device: number, is_32_bit, settings, tested }, turning, originals })
}

/// The turning alone, for an image that is there already and that a person files. What else is wrong with the settings doesn't hold it up.
pub fn turning(number: u64, stored: &str, settings: &Settings) -> Result<Turning, Unusable> {
    let read = Read::of(&settings.items)?.ok_or(Unusable::NotShared)?;
    if read.get("polarity").eq_ignore_ascii_case("Invert") { Ok(usable(number, stored, settings, false)?.turning) } else { Ok(Turning::Off) }
}

/// How many bits an image for this slot may have: as many as were tested, if it can be told from the teeth and the turning which way up it is. Else
/// 8, and why.
pub fn bits(slot: &pixels::Slot, is_flipped: bool, tested: Option<&Tested>) -> (u8, Option<&'static str>) {
    match (tested, pixels::view(slot, is_flipped)) {
        (None, _) => (8, Some("no test image has passed with these settings")),
        (Some(_), Err(why)) => (8, Some(why)),
        (Some(tested), Ok(())) => (tested.bits, None),
    }
}

/// Hashes, and the names of sources.
fn is_same(one: &str, other: &str) -> bool {
    one.trim().to_lowercase() == other.trim().to_lowercase()
}

/// `Source.Section.Key`, as a driver may name its settings.
fn is_of_the_source(key: &str) -> bool {
    let is_name = |part: &str| {
        let is_plain = part.chars().all(|c| c.is_ascii_alphanumeric());
        is_plain && part.len() <= 32 && part.starts_with(|c: char| c.is_ascii_alphabetic())
    };
    let mut parts = key.split('.');
    parts.next().is_some_and(|first| first.eq_ignore_ascii_case("Source")) && parts.clone().count() == 2 && parts.all(is_name)
}

/// Only the numbers that are free for a source's own use.
fn display_item(value: &str) -> Option<u16> {
    let digits = value.strip_prefix("0x").or_else(|| value.strip_prefix("0X")).unwrap_or(value);
    let is_number = (1..=4).contains(&digits.len()) && digits.chars().all(|c| c.is_ascii_hexdigit());
    is_number.then(|| u16::from_str_radix(digits, 16).ok()).flatten().filter(|item| *item >= 0x8000)
}

fn sha256(text: &str) -> String {
    digest(&SHA256, text.as_bytes()).as_ref().iter().map(|byte| format!("{byte:02x}")).collect()
}

/// Of what changes the values of an image.
fn image_hash(number: u64, bits: u8, byte_order: ByteOrder, is_turned: bool) -> String {
    sha256(&image_text(number, bits, byte_order, is_turned))
}

fn image_text(number: u64, bits: u8, byte_order: ByteOrder, is_turned: bool) -> String {
    let order = if byte_order == ByteOrder::Big { "BE" } else { "LE" };
    let polarity = if is_turned { "Invert" } else { "AsDelivered" };
    format!("capture-image-settings/1\nDevice={number}\nBits={bits}\nByteOrder16={order}\nPolarity={polarity}\n")
}

impl Read {
    /// None: the device has no shared settings. One row that can't be right, and none is used.
    fn of(items: &[Item]) -> Result<Option<Self>, Unusable> {
        if items.len() > MAX_ROWS {
            return Err(Unusable::Unreadable("too many rows"));
        }
        let (mut is_shared, mut seen) = (false, BTreeSet::new());
        let mut read = Self { values: BTreeMap::new(), of_each_computer: BTreeSet::new() };
        for item in items {
            let (key, value) = (item.key.trim(), item.value.trim());
            let low = key.to_lowercase();
            if !seen.insert(low.clone()) {
                return Err(Unusable::Unreadable("a setting twice"));
            }
            if value.chars().any(char::is_control) || value.chars().count() > MAX_VALUE {
                return Err(Unusable::Unreadable("a value with a control character, or too long"));
            }
            let is_right = match low.as_str() {
                "stored" => {
                    is_shared = true;
                    value == "1"
                }
                "percomputerkeys" => {
                    let keys: BTreeSet<_> = value.split('|').map(|key| key.trim().to_lowercase()).filter(|key| !key.is_empty()).collect();
                    let are_right = keys.iter().all(|key| is_of_the_source(key));
                    read.of_each_computer = keys;
                    are_right
                }
                "bits" => ["", "8", "14", "16"].contains(&value),
                "byteorder16" => ["", "le", "be"].contains(&value.to_lowercase().as_str()),
                "polarity" => ["", "asdelivered", "invert"].contains(&value.to_lowercase().as_str()),
                "displayitem" => value.is_empty() || display_item(value).is_some(),
                "rawcategory" => {
                    let is_number = value.len() <= 18 && value.bytes().all(|b| b.is_ascii_digit());
                    value.is_empty() || is_number && value.parse::<u64>().is_ok_and(|n| n > 0)
                }
                _ => is_of_the_source(key) && !value.contains([';', '=']),
            };
            if !is_right {
                return Err(Unusable::Unreadable("a setting that isn't one, or a value that it can't have"));
            }
            if !value.is_empty() && !["stored", "percomputerkeys"].contains(&low.as_str()) {
                read.values.insert(low, value.to_owned());
            }
        }
        if read.of_each_computer.iter().any(|key| read.values.contains_key(key)) {
            return Err(Unusable::Unreadable("a setting both shared and of each computer"));
        }
        Ok(is_shared.then_some(read))
    }

    /// By the key in small letters; empty if it isn't set.
    fn get(&self, key: &str) -> &str {
        self.values.get(key).map_or("", String::as_str)
    }

    fn hash(&self, number: u64) -> String {
        sha256(&self.text(number))
    }

    /// What the hash is made of, byte for byte as the Windows app writes it.
    fn text(&self, number: u64) -> String {
        let mut text = format!("capture-device-settings/1\nDevice={number}\n");
        let mut add = |key: &str, value: &str| text.push_str(&format!("Device.{key}={value}\n"));
        for key in IMAGE_KEYS {
            let value = self.get(&key.to_lowercase()).to_lowercase();
            add(key, if key == "Bits" && value.is_empty() { "16" } else { &value });
        }
        for key in DISPLAY_KEYS {
            let value = self.get(&key.to_lowercase()).to_lowercase();
            if !value.is_empty() {
                add(key, &value);
            }
        }
        // As written: a driver gets it so, and a change of case is a change.
        self.values.iter().filter(|(key, _)| is_of_the_source(key)).for_each(|(key, value)| add(key, value));
        let of_each: Vec<&str> = self.of_each_computer.iter().map(String::as_str).collect();
        text.push_str(&format!("PerComputerKeys={}\n", of_each.join("|")));
        text
    }
}

impl Test {
    /// It was taken with this source, as the device names it, and these settings of the image. The version of the driver the helper compares when the source is open.
    fn is_of(&self, stored: &str, source: &str, image_hash: &str) -> bool {
        is_same(&self.source_name, stored) && is_same(&self.driver_product_name, source) && is_same(&self.image_settings_hash, image_hash)
    }

    /// The depth that it vouches for: of a picture that came so, over memory transfer.
    fn depth(&self) -> u8 {
        let is_memory = self.transfer_mechanism.eq_ignore_ascii_case("Memory");
        self.bit_depth_in_effect.filter(|depth| matches!(depth, 14 | 16) && is_memory && self.bits_delivered > 8).unwrap_or(8)
    }

    /// What the helper is told of it, if it was found good for this depth.
    fn tested(&self, bits: u8) -> Option<Tested> {
        let depth = self.depth();
        let is_turned = self.polarity.eq_ignore_ascii_case("Invert");
        let is_good = depth > 8
            && !self.byte_order_check.eq_ignore_ascii_case("LooksSwapped")
            && self.is_byte_order_confirmed
            && self.is_polarity_confirmed
            && (is_turned || !self.pixel_flavor.eq_ignore_ascii_case("Vanilla"))
            // Values beyond 14 bits: they don't lie at the low end.
            && !(depth == 14 && self.max_value.is_some_and(|max| max > 16_383));
        // A driver that has 14 but not 16 was asked for 16 and gave 14: then 14 is asked for.
        let is_for = depth == bits || (bits, self.bits_requested, depth) == (16, 16, 14);
        let (major, minor) = self.driver_version.trim().split_once('.')?;
        let version = format!("{}.{}", major.parse::<u16>().ok()?, minor.parse::<u16>().ok()?);
        (is_good && is_for).then(|| Tested { version, version_text: self.driver_version_info.trim().to_owned(), bits: depth })
    }
}

#[cfg(test)]
pub mod tests;
