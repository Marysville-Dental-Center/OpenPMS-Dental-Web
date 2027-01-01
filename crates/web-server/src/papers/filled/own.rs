// SPDX-License-Identifier: AGPL-3.0-or-later
//! A built-in prescription that the API has filled: the texts are the API's, the places are the newest layout's (`prescriptions.json`), as `OwnPrescriptionLayout` of the
//! Windows app has it. The API has a copy of the built-in layouts of its own, which can be older and have less room for the directions: 1.0.0 has two lines.

use super::Filled;
use std::{
    collections::{BTreeMap, HashMap},
    sync::LazyLock,
};

static LAYOUTS: LazyLock<HashMap<String, Vec<Filled>>> =
    LazyLock::new(|| serde_json::from_str(include_str!("prescriptions.json")).unwrap_or_default());

/// Which fields are alike: a fixed text has no name and is known by its words. Of several alike, as the four times "Refills:", the order on the sheet is the same.
fn alike<'a>(fields: impl Iterator<Item = &'a Filled>) -> BTreeMap<[String; 3], Vec<usize>> {
    let mut all: Vec<(usize, &Filled)> = fields.enumerate().filter(|(_, field)| field.field_type != "Parameter").collect();
    all.sort_by_key(|(_, field)| (field.y_pos, field.x_pos));
    let mut alike: BTreeMap<[String; 3], Vec<usize>> = BTreeMap::new();
    for (at, field) in all {
        let words = if field.field_type == "StaticText" { field.field_value.replace("\r\n", "\n") } else { String::new() };
        alike.entry([field.field_type.clone(), field.field_name.clone(), words]).or_default().push(at);
    }
    alike
}

/// Puts the fields where the newest built-in layout of this name has them. If the two don't have the same fields, all stays as it came: a mixture of both could
/// lack a part of the prescription.
pub fn put_in_place(fields: &mut [Filled], built_in: &str) -> bool {
    let Some(layout) = LAYOUTS.get(built_in) else { return false };
    let (given, own) = (alike(fields.iter()), alike(layout.iter()));
    let is_same = given.len() == own.len() && given.iter().all(|(key, all)| own.get(key).is_some_and(|places| places.len() == all.len()));
    if !is_same {
        return false;
    }
    for (at, place) in given.iter().flat_map(|(key, all)| all.iter().zip(&own[key])) {
        let (field, own) = (&mut fields[*at], &layout[*place]);
        (field.x_pos, field.y_pos, field.width, field.height) = (own.x_pos, own.y_pos, own.width, own.height);
        field.font_name.clone_from(&own.font_name);
        field.font_is_bold = own.font_is_bold;
        field.text_align.clone_from(&own.text_align);
        // The large VOID of an unused place, which the filling makes.
        if field.growth_behavior != "FillDown" || own.growth_behavior == "FillDown" {
            field.font_size = own.font_size;
            field.growth_behavior.clone_from(&own.growth_behavior);
        }
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    fn of_server(kind: &str) -> Vec<Filled> {
        let all: HashMap<String, Vec<Filled>> = serde_json::from_str(include_str!("prescriptions-1.0.0.json")).expect("the layouts of 1.0.0");
        let mut fields = all[kind].clone();
        for field in fields.iter_mut().filter(|field| field.field_type == "OutputText") {
            let is_unused = kind == "RxMulti" && field.field_name.ends_with(['3', '4']);
            field.field_value = if is_unused { String::new() } else { format!("Text of {}", field.field_name) };
            if is_unused && field.field_name.starts_with("Drug") {
                field.field_value = "VOID".into();
                (field.font_size, field.growth_behavior) = (50.0, "FillDown".into());
            }
        }
        fields
    }

    type Place = (String, String, [i32; 4], String, bool);

    /// Where each field stands, and with its text if it is asked for.
    fn places(fields: &[Filled], with_text: bool) -> Vec<Place> {
        let place = |field: &Filled| {
            let is_void = matches!(field.field_name.as_str(), "Drug3" | "Drug4") && fields.len() > 100;
            let (size, growth) = if is_void { (50.0, "FillDown") } else { (field.font_size, field.growth_behavior.as_str()) };
            let growth = if growth.is_empty() { "None" } else { growth };
            let what = if with_text || field.field_type == "StaticText" { field.field_value.clone() } else { String::new() };
            let edges = [field.x_pos, field.y_pos, field.width, field.height];
            let letters = if field.font_name.is_empty() { String::new() } else { format!("{} {size} {growth}", field.font_name) };
            (format!("{} {}", field.field_type, field.field_name), what, edges, letters, field.font_is_bold)
        };
        let mut all: Vec<Place> = fields.iter().map(place).collect();
        all.sort();
        all
    }

    fn texts(fields: &[Filled]) -> Vec<String> {
        let mut all: Vec<String> = fields.iter().map(|field| format!("{}={}", field.field_name, field.field_value)).collect();
        all.sort();
        all
    }

    #[test]
    fn a_built_in_prescription_of_an_older_server_has_its_texts_in_the_newest_places() {
        for kind in ["Rx", "RxMulti", "RxInstruction"] {
            let given = of_server(kind);
            let mut fields = given.clone();
            assert!(put_in_place(&mut fields, kind), "{kind}");
            assert_eq!(texts(&fields), texts(&given), "{kind}");
            assert_eq!(places(&fields, false), places(&LAYOUTS[kind], false), "{kind}");
        }
    }

    #[test]
    fn a_layout_with_other_fields_stays_as_it_came() {
        let changes: [fn(&mut Vec<Filled>); 4] = [
            |fields| fields.push(fields[0].clone()),
            |fields| fields.truncate(fields.len() - 1),
            |fields| fields.iter_mut().filter(|field| field.field_name == "Disp").for_each(|field| field.field_name = "Quantity".into()),
            |fields| fields.iter_mut().filter(|field| field.field_value == "Sig:").for_each(|field| field.field_value = "Directions:".into()),
        ];
        for change in changes {
            let mut fields = of_server("Rx");
            change(&mut fields);
            let given = places(&fields, true);
            assert!(!put_in_place(&mut fields, "Rx"));
            assert_eq!(places(&fields, true), given);
        }
        assert!(!put_in_place(&mut of_server("Rx"), "LabelPatientMail"));
    }
}
