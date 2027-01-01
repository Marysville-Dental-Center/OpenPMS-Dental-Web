// SPDX-License-Identifier: AGPL-3.0-or-later
//! What becomes of a text that has no room in its field, by what it is. After `SheetTextFit` of the Windows app (NOTICE). The page has the same rule
//! (`web/src/app/sheets/whole.ts`), and `whole.json` holds both together.

use super::Filled;
use paper::Whole;

/// What is prescribed is never set smaller than this to make it fit, as it is taken as it is read. In points.
const LEAST_PRESCRIBED: f64 = 8.0;
/// The same for the names and addresses of the patient, the prescriber and the practice.
const LEAST_NAMES: f64 = 6.0;
const NAMES: [&str; 5] = ["pat.", "patient.", "prov.", "clinic.", "practice."];
/// So many letters of a text without a name say which one it is.
const QUOTED: usize = 40;

/// On a prescription, what is prescribed may not be left out: there is no paper then. Of a long name or address somebody is asked, as on any other sheet: nobody
/// can shorten it, and the patient needs the prescription.
pub fn whole_of(field: &Filled, kind: &str) -> Whole {
    let is_prescription = matches!(kind, "Rx" | "RxMulti" | "RxInstruction");
    let is_name = field.field_type == "OutputText" && NAMES.iter().any(|name| field.field_name.starts_with(name));
    let least = if is_name { LEAST_NAMES } else { LEAST_PRESCRIBED };
    Whole {
        name: name_of(field),
        smallest: (is_prescription && field.field_type != "ComboBox").then_some(least),
        refuses: is_prescription && !is_name,
        tails: is_prescription,
        shorter: field.shorter.clone(),
    }
}

/// Whether a field is a person's name that the API has filled.
pub fn is_name(field: &Filled) -> bool {
    field.field_type == "OutputText" && field.field_name.to_ascii_lowercase().contains("name")
}

/// What a name becomes where it has no room, each shorter than the one before: without the preferred name, with initials, with the first one only, and the last name
/// alone. Nothing if this last name isn't in it or stands at its beginning, as then it isn't what is cut.
pub fn shorter(name: &str, last: &str) -> Vec<String> {
    let last = last.trim();
    let Some(at) = name.rfind(last).filter(|_| !last.is_empty()) else { return Vec::new() };
    let (before, rest) = name.split_at(at);
    let given: Vec<&str> = before.split_whitespace().filter(|word| !word.starts_with(['\'', '"', '('])).collect();
    if before.ends_with(char::is_alphanumeric) || before.trim().is_empty() {
        return Vec::new();
    }
    // `Dr.` and `Q` are as short as they can be.
    let initial = |word: &&str| match word.chars().next() {
        Some(first) if word.chars().count() > 1 && !word.ends_with('.') => format!("{first}."),
        _ => (*word).to_owned(),
    };
    let first = given.iter().find(|word| !word.ends_with('.')).map(initial).unwrap_or_default();
    let all = [given.join(" "), given.iter().map(initial).collect::<Vec<_>>().join(" "), first, String::new()];
    let mut names: Vec<String> = all.iter().map(|given| format!("{given} {rest}").trim().to_owned()).collect();
    names.push(last.to_owned());
    names.retain(|one| one != name);
    names.dedup();
    names
}

/// As the staff know it: a prescription's by what it holds, others by their name in the setup, and one without a name by how its text begins.
fn name_of(field: &Filled) -> String {
    let name = field.field_name.as_str();
    let prescribed = match name.trim_end_matches(|c| matches!(c, '1'..='6')) {
        "Sig" => Some("Directions (Sig)"),
        "Drug" => Some("Drug"),
        "Disp" => Some("Quantity (Disp)"),
        _ => None,
    };
    if let Some(words) = prescribed.filter(|_| field.field_type == "OutputText") {
        // Sig2 is of the second prescription on the page.
        return match name.chars().last().filter(char::is_ascii_digit) {
            Some(number) => format!("{words} {number}"),
            None => words.to_owned(),
        };
    }
    if field.field_type != "StaticText" {
        let given = [&field.reportable_name, &field.ui_label_mobile].into_iter().find(|name| !name.trim().is_empty());
        if let Some(given) = given {
            return given.clone();
        }
        if !matches!(name, "" | "misc") {
            return name.to_owned();
        }
    }
    let first = field.field_value.split(';').next().unwrap_or_default();
    let words = first.split(['\r', '\n', '\t', ' ']).filter(|word| !word.is_empty()).collect::<Vec<_>>().join(" ");
    let short: String = words.chars().take(QUOTED).collect();
    format!("“{short}{}”", if short.len() < words.len() { "…" } else { "" })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    #[test]
    fn a_name_gives_way_but_for_its_last_one() {
        let cases: Vec<(String, String, Vec<String>)> = serde_json::from_str(include_str!("names.json")).expect("the cases");
        for (name, last, expected) in cases {
            assert_eq!(shorter(&name, &last), expected, "{name}");
        }
    }

    #[test]
    fn a_text_is_named_and_treated_as_the_page_does_it() {
        let cases: Vec<Value> = serde_json::from_str(include_str!("whole.json")).expect("the cases");
        for case in cases {
            let mut field = case["field"].clone();
            for place in ["XPos", "YPos", "Width", "Height"] {
                field[place] = json!(1);
            }
            let (made, expected) =
                (whole_of(&serde_json::from_value(field).expect("a field"), case["kind"].as_str().expect("a kind")), &case["whole"]);
            assert_eq!(json!([made.name, made.refuses, made.tails]), json!([expected["name"], expected["refuses"], expected["tails"]]), "{case}");
            assert!(made.smallest == expected["smallest"].as_f64(), "{case}");
        }
    }
}
