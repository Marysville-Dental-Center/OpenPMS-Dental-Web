// SPDX-License-Identifier: AGPL-3.0-or-later
use super::*;
use serde_json::json;

const SOURCE: &str = "Example Sensor";

type Change = (&'static str, fn(&mut Test));

fn items(all: &[(&str, &str)]) -> Vec<Item> {
    all.iter().map(|(key, value)| Item { key: (*key).into(), value: (*value).into() }).collect()
}

fn read(all: &[(&str, &str)]) -> Read {
    Read::of(&items(all)).expect("readable").expect("shared")
}

pub fn hash(number: u64, all: &[(&str, &str)]) -> String {
    read(all).hash(number)
}

/// Settings that were saved as they are, and a test that was good with them.
pub fn good(all: &[(&str, &str)]) -> Settings {
    let items = items(all);
    let hash = read(all).hash(12);
    let value = |key: &str| read(all).get(key).to_owned();
    let (bits, is_turned) = (value("bits").parse().unwrap_or(16), value("polarity").eq_ignore_ascii_case("invert"));
    let order = if value("byteorder16").eq_ignore_ascii_case("be") { ByteOrder::Big } else { ByteOrder::Little };
    let test = Test {
        source_name: SOURCE.into(),
        driver_product_name: SOURCE.into(),
        driver_version: "2.5".into(),
        driver_version_info: "2.5.1 build 7".into(),
        image_settings_hash: image_hash(12, bits, order, is_turned),
        device_settings_hash: Some(hash.clone()),
        bits_requested: bits,
        bit_depth_in_effect: Some(bits),
        bits_delivered: 16,
        transfer_mechanism: "Memory".into(),
        byte_order_check: "LooksRight".into(),
        is_byte_order_confirmed: true,
        polarity: if is_turned { "Invert" } else { "AsDelivered" }.into(),
        pixel_flavor: "Chocolate".into(),
        is_polarity_confirmed: true,
        max_value: Some(16_000),
    };
    Settings { items, checks: Some(Checks { device_settings_saved: Some(Saved { device_settings_hash: hash }), test: Some(test) }) }
}

fn of(settings: &Settings) -> Result<Usable, Unusable> {
    usable(12, SOURCE, settings, false)
}

fn tested_bits(settings: &Settings) -> Option<u8> {
    of(settings).expect("usable").device.tested.map(|t| t.bits)
}

/// The same settings, and something else in the test.
fn with(all: &[(&str, &str)], change: impl FnOnce(&mut Test)) -> Settings {
    let mut settings = good(all);
    change(settings.checks.as_mut().and_then(|c| c.test.as_mut()).expect("a test"));
    settings
}

/// The texts stand in the Windows app's tests: with another byte nothing that was saved there would count here.
#[test]
fn what_is_hashed_is_what_the_windows_app_hashes() {
    let all = [
        ("Stored", "1"),
        ("Source.Sensor.XRaySource", "Wall"),
        ("ByteOrder16", "le"),
        ("Source.Capture.Timeout", "180"),
        ("PerComputerKeys", "Source.Sensor.UsbDevice"),
    ];
    assert_eq!(
        read(&all).text(12),
        "capture-device-settings/1\nDevice=12\nDevice.Bits=16\nDevice.ByteOrder16=le\nDevice.Polarity=\nDevice.source.capture.timeout=180\n\
         Device.source.sensor.xraysource=Wall\nPerComputerKeys=source.sensor.usbdevice\n"
    );
    assert_eq!(image_text(12, 16, ByteOrder::Little, false), "capture-image-settings/1\nDevice=12\nBits=16\nByteOrder16=LE\nPolarity=AsDelivered\n");
    assert_eq!(sha256(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    let display = read(&[("Stored", "1"), ("DisplayItem", " 0x80AB "), ("RawCategory", "17")]);
    let text = display.text(3);
    assert!(text.ends_with("Device.Polarity=\nDevice.DisplayItem=0x80ab\nDevice.RawCategory=17\nPerComputerKeys=\n"), "{text}");
}

#[test]
fn a_sensor_with_checked_settings_and_a_good_test_is_used_as_tested() {
    let settings = good(&[("Stored", "1"), ("ByteOrder16", "BE"), ("Polarity", "Invert"), ("DisplayItem", "8001"), ("RawCategory", "17")]);
    let usable = of(&settings).expect("usable");
    assert_eq!((usable.turning, usable.originals), (Turning::Confirmed, Some(17)));
    let device = usable.device;
    assert_eq!((device.device, device.is_32_bit), (12, false));
    assert_eq!(device.tested, Some(Tested { version: "2.5".into(), version_text: "2.5.1 build 7".into(), bits: 16 }));
    assert_eq!((device.settings.source.as_str(), device.settings.byte_order, device.settings.display_item), (SOURCE, ByteOrder::Big, Some(0x8001)));
    assert!(device.settings.window && device.settings.safe_capability.is_none(), "never believed without a setting");
}

#[test]
fn settings_that_nobody_checked_are_not_used() {
    let shared = [("Stored", "1")];
    let mut settings = good(&shared);
    settings.items.push(Item { key: "Bits".into(), value: "8".into() });
    assert_eq!(of(&settings), Err(Unusable::NotChecked), "changed after the save");
    settings = good(&shared);
    settings.checks.as_mut().expect("checks").device_settings_saved = None;
    assert_eq!(of(&settings), Err(Unusable::NotChecked));
    settings.checks = None;
    assert_eq!(of(&settings), Err(Unusable::NotChecked), "not asked for");
    assert_eq!(usable(13, SOURCE, &good(&shared), false), Err(Unusable::NotChecked), "of another device");
    assert_eq!(usable(12, " ", &good(&shared), false), Err(Unusable::NoSource));
    settings = good(&shared);
    settings.items.clear();
    assert_eq!(of(&settings), Err(Unusable::NotShared));
}

#[test]
fn what_the_helper_can_not_set_is_said_before_anybody_is_exposed() {
    for one in [("Source.Sensor.XRaySource", "Wall"), ("PerComputerKeys", "Source.Sensor.UsbDevice")] {
        assert_eq!(of(&good(&[("Stored", "1"), one])), Err(Unusable::OfItsSoftware), "{one:?}");
    }
}

#[test]
fn one_wrong_row_and_none_is_used() {
    let long = "x".repeat(MAX_VALUE + 1);
    for wrong in [
        ("Bits", "12"),
        ("stored", "1"),
        ("ByteOrder16", "middle"),
        ("Polarity", "0"),
        ("DisplayItem", "0x7FFF"),
        ("DisplayItem", "0x+800"),
        ("DisplayItem", "18001"),
        ("RawCategory", "0"),
        ("RawCategory", "-4"),
        ("SafeDisableCap", "0x8001"),
        ("Source.Sensor", "1"),
        ("Source.Sensor.1st", "1"),
        ("Source.Sensor.Kind", "a;b"),
        ("Source.Sensor.Kind", "a\nb"),
        ("Source.Sensor.Kind", &long),
        ("PerComputerKeys", "Bits"),
    ] {
        let read = Read::of(&items(&[("Stored", "1"), wrong]));
        assert!(matches!(read, Err(Unusable::Unreadable(_))), "{:?}", wrong.0);
    }
    let both = [("Stored", "1"), ("Source.Sensor.Port", "1"), ("PerComputerKeys", "source.sensor.PORT")];
    assert!(matches!(Read::of(&items(&both)), Err(Unusable::Unreadable(_))));
    assert!(matches!(Read::of(&items(&[("Stored", "0")])), Err(Unusable::Unreadable(_))));
    assert!(matches!(Read::of(&items(&[("Bits", "8"); 201])), Err(Unusable::Unreadable(_))));
}

#[test]
fn a_test_counts_only_for_what_it_tested() {
    let shared = [("Stored", "1")];
    assert_eq!(tested_bits(&good(&shared)), Some(16));
    let changes: [Change; 13] = [
        ("another source", |t| t.source_name = "Example Sensor Pro".into()),
        ("another driver", |t| t.driver_product_name = "Another".into()),
        ("other settings of the image", |t| t.image_settings_hash = image_hash(12, 14, ByteOrder::Little, false)),
        ("other settings of the device", |t| t.device_settings_hash = Some("0".repeat(64))),
        ("its version can't be read", |t| t.driver_version = "2".into()),
        ("not over memory", |t| t.transfer_mechanism = "Native".into()),
        ("8 bits came", |t| t.bits_delivered = 8),
        ("depth not known", |t| t.bit_depth_in_effect = None),
        ("bytes swapped", |t| t.byte_order_check = "LooksSwapped".into()),
        ("byte order not confirmed", |t| t.is_byte_order_confirmed = false),
        ("black and white not confirmed", |t| t.is_polarity_confirmed = false),
        ("0 is white and isn't turned", |t| t.pixel_flavor = "Vanilla".into()),
        ("14 bits not at the low end", |t| (t.bit_depth_in_effect, t.max_value) = (Some(14), Some(40_000))),
    ];
    for (what, change) in changes {
        assert_eq!(tested_bits(&with(&shared, change)), None, "{what}");
    }
    assert_eq!(tested_bits(&with(&shared, |t| t.device_settings_hash = None)), Some(16), "there were none then, so they aren't compared");
    assert_eq!(tested_bits(&with(&shared, |t| t.bit_depth_in_effect = Some(14))), Some(14), "16 was asked for, and 14 is what the driver has");
    assert_eq!(tested_bits(&with(&shared, |t| (t.bits_requested, t.bit_depth_in_effect) = (14, Some(14)))), None, "asked for 14 alone");
    assert_eq!(tested_bits(&good(&[("Stored", "1"), ("Bits", "14")])), Some(14));
    assert_eq!(tested_bits(&good(&[("Stored", "1"), ("Bits", "8")])), None);
}

#[test]
fn what_is_turned_round_waits_for_a_test() {
    let turned = [("Stored", "1"), ("Polarity", "Invert")];
    assert_eq!(of(&good(&turned)).map(|u| u.turning), Ok(Turning::Confirmed));
    let untested = with(&turned, |t| t.is_polarity_confirmed = false);
    assert_eq!(of(&untested), Err(Unusable::NotTested));
    let for_test = usable(12, "Made-up (32-bit TWAIN)", &untested, true).expect("how else would it be tested");
    assert_eq!((for_test.turning, for_test.device.tested, for_test.device.is_32_bit), (Turning::Unconfirmed, None, true));
}

#[test]
fn more_than_8_bits_only_where_the_view_is_known() {
    let tested = Tested { version: "2.5".into(), version_text: String::new(), bits: 14 };
    let slot = |teeth: &str, degrees| pixels::Slot { teeth: teeth.into(), order: 1, degrees };
    assert_eq!(bits(&slot("2,3,30,31", 90), true, Some(&tested)), (14, None));
    assert_eq!(bits(&slot("2,3", 0), false, None).0, 8);
    for (teeth, degrees) in [("", 0), ("2,15", 0), ("6,3", 0), ("2,x", 0), ("2", 45)] {
        let (bits, why) = bits(&slot(teeth, degrees), false, Some(&tested));
        assert!(bits == 8 && why.is_some(), "{teeth} {degrees}");
    }
}

/// As the API answers, with more in it than is needed here.
#[test]
fn the_answer_of_the_api_is_read() {
    let answer = json!({
        "Items": [{ "ImagingDeviceSettingNum": 1, "SettingKey": "Stored", "SettingValue": "1", "DateTEdit": null }],
        "Checks": {
            "SettingsSaved": [],
            "DeviceSettingsSaved": {
                "ComputerName": "ROOM2", "DeviceSettingsHash": read(&[("Stored", "1")]).hash(12), "Values": [], "PerComputerKeys": [],
                "LogDateTime": "2026-12-31T09:12:00-08:00", "UserNum": 3
            },
            "Test": {
                "ComputerName": "ROOM2", "SourceName": SOURCE, "DriverProductName": SOURCE, "DriverVersion": "2.5", "DriverVersionInfo": "7",
                "ImageSettingsHash": image_hash(12, 16, ByteOrder::Little, false), "DeviceSettingsHash": null, "BitsRequested": 16,
                "BitDepthInEffect": 16, "BitsDelivered": 16, "TransferMechanism": "Memory", "ByteOrderCheck": "Inconclusive",
                "IsByteOrderConfirmed": true, "Polarity": "AsDelivered", "PixelFlavor": "Chocolate", "IsPolarityConfirmed": true, "MaxValue": null
            }
        }
    });
    let settings: Settings = serde_json::from_value(answer).expect("read");
    assert_eq!(tested_bits(&settings), Some(16));
    let without: Settings =
        serde_json::from_value(json!({ "Items": [], "Checks": { "SettingsSaved": [], "DeviceSettingsSaved": null, "Test": null } })).expect("read");
    assert_eq!(of(&without), Err(Unusable::NotShared));
}
