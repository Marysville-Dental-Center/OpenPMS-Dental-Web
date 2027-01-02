// SPDX-License-Identifier: AGPL-3.0-or-later
use super::*;
use crate::helper_device::Unusable;
use serde_json::{Value, json};

/// An image as `getMountView` has it: the document is a level deeper than what belongs to its display.
fn shown(number: u64, slot: Value) -> Value {
    json!({
        "Document": { "DocNum": number, "PatNum": 912, "MountItemNum": slot, "ImgType": "Radiograph" },
        "ETag": "\"1\"", "IsNoteFile": false, "Adjustments": null, "Pair": null, "Analysis": null,
    })
}

/// As the API answers. The device has settings that were saved as they are, and no test image.
pub fn answers() -> Value {
    json!({
        "Patient": { "PatNum": 912, "LName": "Demo", "FName": "Ines", "Preferred": "", "MiddleI": "B", "Birthdate": "2019-01-13", "PatStatus": "Patient", "Age": 7, "MayOpen": true },
        "Device": { "ImagingDeviceNum": 12, "Description": "Room 3", "ComputerName": "", "DeviceType": "TwainRadiograph", "TwainName": "Example Sensor" },
        "Items": [{ "SettingKey": "Stored", "SettingValue": "1" }],
        "Hash": helper_device::tests::hash(12, &[("Stored", "1")]),
        "Mount": {
            "Mount": { "MountNum": 55, "PatNum": 912, "DocCategory": 135, "DateCreated": "2027-01-01T09:30:00-08:00", "Description": "Bitewings", "FlipOnAcquire": false },
            "Items": [
                { "MountItemNum": 703, "ItemOrder": 2, "ToothNumbers": "13,14,15", "RotateOnAcquire": 0 },
                { "MountItemNum": 702, "ItemOrder": 1, "ToothNumbers": "2,3,4", "RotateOnAcquire": 90 },
                { "MountItemNum": 701, "ItemOrder": 0, "TextShowing": "a text" },
                { "MountItemNum": 704, "ItemOrder": -1 },
                { "MountItemNum": 705, "ItemOrder": 3 },
            ],
            "Documents": [shown(5021, json!(705)), shown(5022, Value::Null)],
        },
        "Category": { "DefNum": 135, "Category": "ImageCats", "ItemName": "X-rays" },
    })
}

fn known(change: impl FnOnce(&mut Value)) -> Known {
    let mut all = answers();
    change(&mut all);
    let hash = all["Hash"].take();
    let settings = json!({ "Items": all["Items"].take(), "Checks": { "DeviceSettingsSaved": { "DeviceSettingsHash": hash } } });
    fn part<T: serde::de::DeserializeOwned>(all: &mut Value, name: &str) -> T {
        serde_json::from_value(all[name].take()).expect("as the API answers")
    }
    Known {
        patient: part(&mut all, "Patient"),
        zone: crate::helper_file::tests::pacific(),
        device: part(&mut all, "Device"),
        settings: serde_json::from_value(settings).expect("settings"),
        mount: part(&mut all, "Mount"),
        category: part(&mut all, "Category"),
    }
}

fn asked(next: &[u64]) -> Asked {
    Asked { pat_num: 912, imaging_device_num: 12, mount_num: Some(55), next: next.to_vec(), doc_category: None, prov_num: Some(3) }
}

fn decided(change: impl FnOnce(&mut Value)) -> Result<Ready, NotReady> {
    ready(&asked(&[703, 702]), known(change), "ROOM-3", 7)
}

#[test]
fn a_mount_is_taken_in_the_order_that_the_page_asks_for() {
    let Ready { wanted, slots, order, why_8_bits } = decided(|_| ()).expect("nothing is in the way");
    assert_eq!(slots.iter().map(|slot| (slot.item, slot.number, slot.bits)).collect::<Vec<_>>(), [(702, 1, 8), (703, 2, 8), (705, 3, 8)]);
    let mount = wanted.mount.expect("a mount");
    assert_eq!((mount.mount, mount.of, mount.next.iter().map(|slot| slot.item).collect::<Vec<_>>()), (55, 3, vec![703, 702]));
    assert_eq!((wanted.user, wanted.patient, wanted.provider, wanted.bits), (7, Some(912), Some(3), 8));
    assert_eq!((&wanted.shown.patient[..], &wanted.shown.birth_date[..], &wanted.shown.mount[..]), ("Demo, Ines B", "1/13/2019", "Bitewings"));
    assert_eq!((order.patient, order.mount, order.category, &order.source[..]), (912, Some(55), 135, "Example Sensor"));
    assert_eq!((&order.slots[&702].teeth[..], order.slots[&702].degrees), ("2,3,4", 90));
    assert!(why_8_bits.is_some(), "the page can say why");
}

/// What a trial's API answered, with made-up people, as it came.
pub fn answered<T: serde::de::DeserializeOwned>(text: &str) -> T {
    serde_json::from_str(text).expect("as the API answers")
}

/// Three of its four slots have an image.
const ONE_EMPTY: &str = include_str!("answers/mount-one-empty.json");
/// All four have one, and there is one beside them.
const ONE_BESIDE: &str = include_str!("answers/mount-one-beside.json");

/// Made-up answers agree with whoever made them up. These don't.
#[test]
fn what_a_real_api_answered_is_read_as_it_is_meant() {
    let found: Value = answered(include_str!("answers/patients-found.json"));
    let of = |mount: &str, settings: &str, next: &[u64]| {
        let mount: MountView = answered(mount);
        let (pat_num, number) = (mount.mount.pat_num.expect("somebody's"), mount.mount.mount_num);
        let mut patient: Patient = serde_json::from_value(found["Items"][0].clone()).expect("a patient");
        assert_eq!((patient.pat_num, name_of(&patient)), (1001, "Sample, Pat".to_owned()));
        patient.pat_num = pat_num;
        let known = Known {
            patient,
            zone: crate::helper_file::tests::pacific(),
            device: answered(include_str!("answers/device.json")),
            settings: answered(settings),
            category: mount.mount.doc_category.map(|_| answered(r#"{ "Category": "ImageCats", "DefNum": 179, "ItemName": "X-rays" }"#)),
            mount: Some(mount),
        };
        let asked = Asked { pat_num, imaging_device_num: 901, mount_num: Some(number), next: next.to_vec(), doc_category: None, prov_num: None };
        ready(&asked, known, "TRIAL-ROOM", 104)
    };
    let (tested, not_tested) = (include_str!("answers/sensor-settings-tested.json"), include_str!("answers/sensor-settings-not-tested.json"));
    let slots = |view: &str| -> Vec<u64> {
        let view: MountView = answered(view);
        view.items.iter().filter(|item| item.item_order > 0).map(|item| item.mount_item_num).collect()
    };
    for settings in [tested, not_tested] {
        let [first, second, third, fourth] = slots(ONE_EMPTY)[..] else { panic!("four slots") };
        let Ready { slots, .. } = of(ONE_EMPTY, settings, &[fourth]).expect("it is empty");
        assert_eq!(slots.len(), 4);
        for taken in [first, second, third] {
            assert_eq!(of(ONE_EMPTY, settings, &[taken]).expect_err("it has an image"), NotReady::SlotTaken);
        }
    }
    let slots = slots(ONE_BESIDE);
    assert_eq!(slots.len(), 4);
    for taken in slots {
        assert_eq!(of(ONE_BESIDE, tested, &[taken]).expect_err("it has an image"), NotReady::SlotTaken);
    }
}

#[test]
fn a_mount_that_doesnt_say_where_its_images_are_cant_be_read() {
    let mut view = answers()["Mount"].take();
    assert!(serde_json::from_value::<MountView>(view.clone()).is_ok());
    view["Documents"][0]["Document"].as_object_mut().expect("a document").remove("MountItemNum");
    assert!(serde_json::from_value::<MountView>(view.clone()).is_err(), "its slot would pass for an empty one");
    view["Documents"] = json!([{ "DocNum": 5021, "MountItemNum": 705 }]);
    assert!(serde_json::from_value::<MountView>(view).is_err());
}

#[test]
fn nobody_is_exposed_for_an_image_that_could_not_be_filed() {
    type Case = (&'static str, fn(&mut Value), NotReady);
    let cases: [Case; 12] = [
        ("deleted", |k| k["Patient"]["PatStatus"] = json!("Deleted"), NotReady::PatientDeleted),
        ("a scanner", |k| k["Device"]["DeviceType"] = json!("TwainMulti"), NotReady::NoSensor),
        ("another computer's", |k| k["Device"]["ComputerName"] = json!("ROOM-4"), NotReady::Elsewhere),
        ("another patient's", |k| k["Mount"]["Mount"]["PatNum"] = json!(913), NotReady::AnothersMount),
        ("nobody's", |k| k["Mount"]["Mount"]["PatNum"] = json!(null), NotReady::AnothersMount),
        ("without a category", |k| k["Mount"]["Mount"]["DocCategory"] = json!(null), NotReady::NoCategory),
        ("of something else", |k| k["Category"]["Category"] = json!("AdjTypes"), NotReady::NoCategory),
        ("filled meanwhile", |k| k["Mount"]["Documents"][1]["Document"]["MountItemNum"] = json!(702), NotReady::SlotTaken),
        ("no slot any more", |k| k["Mount"]["Items"][1]["ItemOrder"] = json!(-1), NotReady::UnknownSlot),
        ("no source", |k| k["Device"]["TwainName"] = json!(" "), NotReady::Device(Unusable::NoSource)),
        ("not shared", |k| k["Items"] = json!([]), NotReady::Device(Unusable::NotShared)),
        ("changed", |k| k["Hash"] = json!("ab"), NotReady::Device(Unusable::NotChecked)),
    ];
    for (name, change, expected) in cases {
        assert_eq!(decided(change).expect_err(name), expected, "{name}");
    }
    for (next, expected) in
        [(vec![], NotReady::HowMany), (vec![702, 702], NotReady::UnknownSlot), (vec![701], NotReady::UnknownSlot), (vec![705], NotReady::SlotTaken)]
    {
        assert_eq!(ready(&asked(&next), known(|_| ()), "ROOM-3", 7).expect_err("no"), expected, "{next:?}");
    }
    assert!(decided(|k| k["Device"]["ComputerName"] = json!("room-3 ")).is_ok(), "this one's");
}

#[test]
fn a_slot_that_was_changed_meanwhile_counts_for_its_next_image() {
    let mut order = decided(|_| ()).expect("nothing is in the way").order;
    let mut now = known(|k| k["Mount"]["Items"][0]["RotateOnAcquire"] = json!(270)).mount.expect("a mount");
    let item = now.items[0].mount_item_num;
    let (before, count) = (order.slots[&item].degrees, order.slots.len());
    now.mount.mount_num += 1;
    order.renew(&now);
    assert_eq!(order.slots[&item].degrees, before, "another mount");
    now.mount.mount_num -= 1;
    order.renew(&now);
    assert_eq!((order.slots[&item].degrees, order.slots.len()), (270, count));
}

#[test]
fn single_images_go_into_the_category_that_the_page_names() {
    let single = Asked { mount_num: None, doc_category: Some(135), ..asked(&[]) };
    let Ready { wanted, slots, order, .. } = ready(&single, known(|k| k["Mount"] = json!(null)), "ROOM-3", 7).expect("nothing is in the way");
    assert_eq!((wanted.mount, slots, wanted.bits, order.category, order.mount), (None, vec![], 8, 135, None));
    let without = Asked { doc_category: None, ..single.clone() };
    assert_eq!(ready(&without, known(|k| k["Mount"] = json!(null)), "ROOM-3", 7).expect_err("no"), NotReady::NoCategory);
    let with_slot = Asked { next: vec![702], ..single };
    assert_eq!(ready(&with_slot, known(|k| k["Mount"] = json!(null)), "ROOM-3", 7).expect_err("no"), NotReady::UnknownSlot);
}

#[test]
fn more_bits_need_the_name_of_the_study_and_a_test_image() {
    // With the name alone: no test image has passed.
    let named = |k: &mut Value| k["Mount"]["Mount"]["StudyKey"] = json!("01020304-0506-4708-890a-0b0c0d0e0f10");
    let Ready { order, wanted, .. } = decided(named).expect("nothing is in the way");
    let study = order.study.expect("a study");
    assert_eq!((study.key[0], study.key[15], study.created.hour, wanted.bits), (1, 16, 9, 8));
    // With both.
    let mut all = known(named);
    all.settings = helper_device::tests::good(&[("Stored", "1")]);
    let both = ready(&asked(&[703, 702]), all, "ROOM-3", 7).expect("nothing is in the way");
    assert_eq!(
        (both.wanted.bits, both.slots.iter().map(|slot| slot.bits).collect::<Vec<_>>()),
        (8, vec![16, 16, 8]),
        "the last has no teeth, and an extra says none"
    );
    assert_eq!(both.why_8_bits, None, "the last isn't to be taken");
    for wrong in ["", "0102", "zz020304-0506-4708-890a-0b0c0d0e0f10"] {
        let bad = decided(|k| k["Mount"]["Mount"]["StudyKey"] = json!(wrong)).expect("nothing is in the way");
        assert!(bad.order.study.is_none() && bad.wanted.bits == 8, "{wrong}");
    }
}

#[test]
fn a_time_keeps_the_clock_that_it_was_read_from() {
    let (local, ahead) = moment("2027-01-01T01:30:07.5-08:00").expect("a time");
    assert_eq!((local.year, local.month, local.hour, local.second, local.millisecond, ahead), (2027, 1, 1, 7, 500, -480));
    assert_eq!(moment("2027-07-01T01:30:07Z").map(|(_, ahead)| ahead), Some(0));
    assert_eq!(moment("2027-07-01T01:30:07.123456+05:30").map(|(at, ahead)| (at.millisecond, ahead)), Some((123, 330)));
    for wrong in ["", "2027-01-01", "2027-01-01T01:30:07", "now and then, for ever"] {
        assert!(moment(wrong).is_none(), "{wrong}");
    }
}
