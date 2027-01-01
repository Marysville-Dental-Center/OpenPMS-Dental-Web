// SPDX-License-Identifier: AGPL-3.0-or-later
//! What somebody has typed into a referral letter that is never kept as a sheet but as its PDF (docs/web-server.md, "A letter that is kept as its PDF"). The letter
//! is filled once more here, and only what a person may change is taken from the page.

use super::{Filled, FilledSheet, Signature};
use crate::refusal::Refusal;
use axum::http::StatusCode;
use serde::Deserialize;
use serde_json::{Value, json};

/// As the letter stands on the page.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Typed {
    /// All its fields, in the order in which `fillSheet` gave them, and after them what was drawn on it.
    fields: Vec<TypedField>,
    /// Its tables, as `fillSheet` gave them.
    #[serde(default)]
    grids: Value,
    #[serde(default)]
    signatures: Vec<Drawn>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct TypedField {
    field_type: String,
    #[serde(default)]
    field_name: String,
    #[serde(default)]
    field_value: String,
}

/// A signature by hand.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Drawn {
    /// The place of its box among the fields.
    field: usize,
    strokes: Vec<Vec<(f64, f64)>>,
    box_width: f64,
    box_height: f64,
}

impl FilledSheet {
    /// A referral letter with a tooth chart or with the table of completed procedures. The API keeps its PDF and none of its fields.
    fn is_kept_as_pdf(&self) -> bool {
        let has_table = self.fields.iter().any(|field| field.field_type == "Grid" && field.field_name == "ReferralLetterProceduresCompleted");
        self.sheet.sheet_type == "ReferralLetter" && (has_table || self.has_tooth_chart())
    }

    /// Takes what was typed, ticked, chosen, drawn and signed. `grids` are the tables as they were filled just now.
    pub fn take(&mut self, typed: Typed, grids: &Value) -> Result<(), Refusal> {
        if !self.is_kept_as_pdf() {
            let title = "This sheet is saved first, and its paper is made of what is stored.";
            return Err(Refusal::new(StatusCode::UNPROCESSABLE_ENTITY, "sheet_not_saved", title));
        }
        let Typed { fields: mut typed, grids: shown, signatures } = typed;
        let drawings = typed.split_off(typed.len().min(self.fields.len()));
        let is_whole = typed.len() == self.fields.len() && drawings.iter().all(|one| one.field_type == "Drawing");
        let pairs = self.fields.iter_mut().zip(typed).enumerate();
        let changed: Vec<usize> = pairs.filter_map(|(at, (field, typed))| (!field.takes(typed)).then_some(at)).collect();
        if !is_whole || !changed.is_empty() || shown != *grids {
            let title = "What stands on this letter has changed meanwhile. Open it anew.";
            let refusal = Refusal::new(StatusCode::CONFLICT, "sheet_changed", title);
            return Err(refusal.with("Fields", Some(json!(changed))).with("Grids", Some(shown != *grids)));
        }
        let day = self.sheet.date_time_sheet.clone();
        for Drawn { field: at, strokes, box_width, box_height } in signatures {
            let field = self.fields.get_mut(at).filter(|field| field.field_type.starts_with("SigBox") && field.sheet_field_num.is_none());
            let field = field.ok_or_else(|| Refusal::new(StatusCode::BAD_REQUEST, "bad_request", "A signature has no box."))?;
            // It has no number yet. Its place leads from the box to the signature.
            field.sheet_field_num = i64::try_from(at).ok();
            field.date_time_sig.clone_from(&day);
            self.signatures.push(Signature {
                r#box: String::new(),
                sheet_field_num: field.sheet_field_num,
                is_signed: true,
                valid: Some(true),
                strokes: Some(strokes),
                box_width,
                box_height,
                text: None,
                signed_by: None,
                is_typed_in_web_forms: false,
            });
        }
        // Their points count from the page's corner.
        self.fields.extend(drawings.into_iter().map(|one| Filled { field_type: one.field_type, field_value: one.field_value, ..Filled::default() }));
        Ok(())
    }
}

impl Filled {
    /// Takes the value from the page if somebody may change it there. False: it isn't the same field, or it has something else that nobody may change.
    fn takes(&mut self, typed: TypedField) -> bool {
        let value = typed.field_value;
        let may_be = match self.field_type.as_str() {
            "InputField" | "OutputText" | "StaticText" => !self.is_locked || is_same(&value, &self.field_value),
            "CheckBox" => matches!(value.as_str(), "" | "X"),
            "ComboBox" => {
                // What is chosen, then all that can be: `March;January|February|March`.
                let choices = |value: &str| value.split_once(';').map(|(_, choices)| choices.to_owned());
                let chosen = value.split(';').next().unwrap_or_default();
                let all = choices(&self.field_value);
                choices(&value) == all && (chosen.is_empty() || all.is_some_and(|all| all.split('|').any(|one| one == chosen)))
            }
            // How it is signed comes by itself.
            "SigBox" | "SigBoxPractice" => value.is_empty(),
            _ => value == self.field_value,
        };
        let takes = may_be && typed.field_type == self.field_type && typed.field_name == self.field_name;
        if takes {
            self.field_value = value;
        }
        takes
    }
}

/// A browser writes the end of a line in its own way.
fn is_same(one: &str, other: &str) -> bool {
    one.chars().filter(|c| *c != '\r').eq(other.chars().filter(|c| *c != '\r'))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn letter() -> FilledSheet {
        let field = |kind: &str, name: &str, value: &str, locked: bool| json!({ "FieldType": kind, "FieldName": name, "FieldValue": value, "IsLocked": locked, "XPos": 10, "YPos": 10, "Width": 300, "Height": 79 });
        let fields = [
            field("InputField", "misc", "", false),
            field("StaticText", "", "Dear\r\ncolleague", true),
            field("OutputText", "nameFL", "Maria Muster", false),
            field("CheckBox", "misc", "", false),
            field("ComboBox", "misc", ";one|two", false),
            field("SigBox", "", "", false),
            field("Special", "toothChart", "", false),
            field("Parameter", "PatNum", "912", false),
        ];
        let sheet = json!({ "SheetType": "ReferralLetter", "Width": 850, "Height": 1100, "IsLandscape": false, "DateTimeSheet": "2026-01-05T15:04:05-08:00" });
        serde_json::from_value(json!({ "Sheet": sheet, "Fields": fields })).expect("as the API gives it")
    }

    /// The letter with these values in place of its own, and the code of the refusal if there is one.
    fn with(changes: &[(usize, &str)], more: &[Value]) -> Result<FilledSheet, Value> {
        let mut letter = letter();
        let values =
            letter.fields.iter().map(|one| json!({ "FieldType": one.field_type, "FieldName": one.field_name, "FieldValue": one.field_value }));
        let mut fields: Vec<Value> = values.collect();
        for (at, value) in changes {
            fields[*at]["FieldValue"] = json!(value);
        }
        fields.extend_from_slice(more);
        let typed = json!({ "Fields": fields, "Grids": [], "Signatures": [{ "Field": 5, "Strokes": [[[1, 2], [30, 40]]], "BoxWidth": 300, "BoxHeight": 79 }] });
        letter.take(serde_json::from_value(typed).expect("as the page sends it"), &json!([])).map_err(Refusal::told)?;
        Ok(letter)
    }

    #[test]
    fn what_a_person_may_change_is_taken() {
        let drawing = json!({ "FieldType": "Drawing", "FieldValue": "1,2;30,40" });
        let letter = with(&[(0, "Typed"), (1, "Dear\ncolleague"), (2, "Marie Muster"), (3, "X"), (4, "two;one|two")], &[drawing]).expect("a letter");
        let values: Vec<_> = letter.fields.iter().map(|one| one.field_value.as_str()).collect();
        assert_eq!(values, ["Typed", "Dear\ncolleague", "Marie Muster", "X", "two;one|two", "", "", "912", "1,2;30,40"]);
        assert_eq!((letter.signatures.len(), letter.fields[5].date_time_sig.as_deref()), (1, Some("2026-01-05T15:04:05-08:00")));
    }

    #[test]
    fn anything_else_is_no_paper() {
        for (at, value) in [(1, "Dear friend"), (3, "yes"), (4, "three;one|two"), (4, "one;one|two|three"), (5, "0abc"), (6, "other"), (7, "913")] {
            let refused = with(&[(at, value)], &[]).err().expect("a refusal");
            assert_eq!((&refused["code"], &refused["Fields"]), (&json!("sheet_changed"), &json!([at])), "{value}");
        }
        let another = json!({ "FieldType": "StaticText", "FieldValue": "One more text" });
        assert_eq!(with(&[], &[another]).err().expect("a refusal")["code"], "sheet_changed");

        let mut other = letter();
        other.sheet.sheet_type = "Consent".into();
        let typed = serde_json::from_value(json!({ "Fields": [] })).expect("as the page sends it");
        assert_eq!(other.take(typed, &json!([])).expect_err("it is kept as a sheet").told()["code"], "sheet_not_saved");
    }
}
