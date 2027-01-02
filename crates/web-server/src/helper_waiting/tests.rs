// SPDX-License-Identifier: AGPL-3.0-or-later
use super::*;
use crate::{helper_file, helper_start};
use helper_protocol::Samples;

fn mount(change: impl FnOnce(&mut Value)) -> MountView {
    let mut view = helper_start::tests::answers()["Mount"].take();
    change(&mut view);
    serde_json::from_value(view).expect("as the API answers")
}

fn image() -> Image {
    helper_file::tests::image(8, vec![0; 8]).0
}

#[test]
fn it_goes_into_its_slot_only_if_that_is_sure() {
    let view = mount(|_| ());
    let of = |image: &Image, view| {
        let Plan { to, why } = plan(image, view, true, None);
        (to, why)
    };
    assert_eq!(of(&image(), Some(&view)), (To::Slot(702), None));
    let taken = mount(|view| view["Documents"][0]["Document"]["MountItemNum"] = 702.into());
    assert_eq!(of(&image(), Some(&taken)), (To::Beside(Some(702)), Some("SlotTaken")));
    let changed = mount(|view| view["Items"][1]["MountItemNum"] = 710.into());
    assert_eq!(of(&image(), Some(&changed)), (To::Beside(None), Some("SlotGone")));
    assert_eq!(of(&Image { slot: None, is_unassigned: true, ..image() }, Some(&view)), (To::Beside(None), Some("SlotUnknown")));
    assert_eq!(of(&Image { slot: None, is_unassigned: false, ..image() }, Some(&view)), (To::Beside(None), Some("AfterLastSlot")));
    assert_eq!(of(&Image { came: ImageKind::Extra, ..image() }, Some(&view)), (To::Beside(None), Some("OneMore")));
    assert_eq!(of(&image(), None), (To::Single, Some("MountGone")));
    assert_eq!(of(&Image { mount: None, slot: None, ..image() }, None), (To::Single, None));
    assert_eq!(plan(&image(), Some(&view), false, None), Plan { to: To::Single, why: Some("MountOfOtherPatient") });
}

#[test]
fn one_that_is_in_the_chart_already_is_not_in_its_own_way() {
    let taken = mount(|view| view["Documents"][0]["Document"]["MountItemNum"] = 702.into());
    let of = |there| plan(&image(), Some(&taken), true, there);
    let there = |item| Some(InChart { patient: 912, item });
    assert_eq!(of(there(Some(702))), Plan { to: To::Slot(702), why: Some(IN_CHART) });
    // Somebody moved it, and another image is in its slot.
    assert_eq!(of(there(Some(703))), Plan { to: To::Beside(Some(702)), why: Some(IN_CHART) });
    assert_eq!(of(None), Plan { to: To::Beside(Some(702)), why: Some("SlotTaken") });
    assert_eq!(plan(&image(), None, true, there(None)), Plan { to: To::Single, why: Some(IN_CHART) });
}

#[test]
fn one_that_was_handed_over_again_is_nobodys() {
    assert_eq!(owner(&image()), Some(912));
    let again = Image { came: ImageKind::Again, ..image() };
    assert_eq!(owner(&again), None);
    // Until the one whose series asked for it says so.
    assert_eq!(claimed(&again, again.series), Some(912));
    assert_eq!(claimed(&again, None), None);
    assert_eq!(claimed(&Image { series: None, ..again.clone() }, None), None);
    assert_eq!(claimed(&image(), image().series), None);
}

#[test]
fn rows_that_nobody_counted_count_as_missing() {
    let of = |height, gaps: Vec<[u32; 2]>| Image { samples: Samples { height, gaps, ..image().samples }, ..image() };
    assert!(!is_part(&of(Some(2), vec![])));
    assert!(is_part(&of(None, vec![])) && is_part(&of(Some(3), vec![])) && is_part(&of(Some(2), vec![[1, 1]])));
    assert!(words(&of(None, vec![]), "ROOM-3").ends_with("it isn't known whether rows are missing"));
}

#[test]
fn the_words_for_the_audit_trail_fit_whatever_the_computer_is_called() {
    let text = words(&Image { is_time_sure: false, ..image() }, &"\"x\n".repeat(400));
    assert!(text.chars().count() + SHORT_REASON + 60 < REASON && !text.contains('\n'), "{text}");
}
