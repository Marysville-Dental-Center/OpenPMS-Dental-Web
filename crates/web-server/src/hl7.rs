// SPDX-License-Identifier: AGPL-3.0-or-later
//! The HL7 definitions that the program has built in, for Setup > HL7 (docs/web-server.md, "HL7"). The database has them only while they are enabled, and then without
//! their messages, so the API answers them to nobody. The file is made from the program's code by tools/hl7_definitions.py.

use crate::{
    App,
    guard::{self, Done},
    refusal::Refusal,
};
use axum::{
    Router,
    extract::State,
    http::{HeaderMap, Method, header},
    response::{IntoResponse, Response},
    routing::get,
};
use serde_json::{Map, Value, json};
use std::sync::{Arc, LazyLock};

const FILE: &str = include_str!("hl7/definitions.tsv");
/// Stands for the definition's own description.
const DESCRIPTION: &str = "@Description";
/// Of the columns of a new one, those that are yes or no.
const SWITCHES: [&str; 5] = ["ShowAppts", "ShowAccount", "IsQuadAsToothNum", "HasLongDCodes", "IsProcApptEnforced"];

pub fn routes() -> Router<Arc<App>> {
    Router::new().route("/app/hl7/definitions", get(definitions))
}

/// Everybody who is signed in may read a definition, as in the API.
async fn definitions(State(app): State<Arc<App>>, headers: HeaderMap) -> Result<Response, Refusal> {
    static ANSWER: LazyLock<String> = LazyLock::new(|| read(FILE).expect("a test reads it").to_string());
    let session = guard::from_page(&app, &Method::GET, &headers)?;
    let mut answer = ([(header::CONTENT_TYPE, "application/json")], ANSWER.as_str()).into_response();
    answer.extensions_mut().insert(Done { what: "built-in HL7 definitions", user: Some(session.user.user_num) });
    Ok(answer)
}

/// As `getHL7DefWhole` answers one, without keys; and all fields that there are. None: a row isn't understood.
fn read(file: &str) -> Option<Value> {
    let (mut definitions, mut fields): (Vec<Value>, Vec<Value>) = (Vec::new(), Vec::new());
    for line in file.lines().filter(|line| !line.starts_with('#')) {
        let mut cells = line.split('\t');
        let (row, mut cell) = (cells.next()?, || cells.next().unwrap_or_default());
        match row {
            "N" => fields.push(json!({ "Name": cell(), "DataType": cell(), "TableId": cell() })),
            "D" => definitions.push(json!({ "InternalType": cell(), "Description": cell(), "Messages": [] })),
            "H" => {
                let (column, value) = (cell(), cell());
                let value = if SWITCHES.contains(&column) { Value::Bool(value == "1") } else { value.into() };
                definitions.last_mut()?.as_object_mut()?.insert(column.into(), value);
            }
            "M" => {
                let mut message = Map::new();
                for name in ["MessageType", "MessageStructure", "InOrOut"] {
                    message.insert(name.into(), cell().into());
                }
                message.insert("ItemOrder".into(), cell().parse::<i64>().ok()?.into());
                message.insert("Segments".into(), json!([]));
                last(definitions.last_mut()?, &[])?.push(message.into());
            }
            "S" => {
                let (name, order, repeats, optional) = (cell(), cell().parse::<i64>().ok()?, cell() == "1", cell() == "1");
                let segment = json!({ "SegmentName": name, "ItemOrder": order, "CanRepeat": repeats, "IsOptional": optional, "Fields": [] });
                last(definitions.last_mut()?, &["Segments"])?.push(segment);
            }
            "F" | "X" => {
                let (position, text, kind, table) = (cell().parse::<i64>().ok()?, cell(), cell(), cell());
                let definition = definitions.last_mut()?;
                let text = if text == DESCRIPTION { definition["Description"].clone() } else { text.into() };
                let (name, fixed) = if row == "F" { (text, "".into()) } else { ("".into(), text) };
                let field = json!({ "OrdinalPos": position, "FieldName": name, "FixedText": fixed, "DataType": kind, "TableId": table });
                last(definition, &["Segments", "Fields"])?.push(field);
            }
            _ => return None,
        }
    }
    Some(json!({ "Definitions": definitions, "Fields": fields }))
}

/// The list `Messages`, or with a path the list in its last row, and so on.
fn last<'a>(definition: &'a mut Value, path: &[&str]) -> Option<&'a mut Vec<Value>> {
    path.iter().try_fold(definition["Messages"].as_array_mut()?, |rows, name| rows.last_mut()?[*name].as_array_mut())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_six_are_there_with_all_that_is_below_them() {
        let all = read(FILE).expect("each row is understood");
        let definitions = all["Definitions"].as_array().expect("a list");
        let names: Vec<_> = definitions.iter().map(|one| one["InternalType"].as_str().expect("a name")).collect();
        assert_eq!(names, ["eCWFull", "eCWStandalone", "eCWTight", "Centricity", "HL7v2_6", "MedLabv2_3"]);
        let rows = |name: &str| FILE.lines().filter(|line| line.split('\t').next() == Some(name)).count();
        let below = |all: Vec<&Value>, name: &str| all.iter().flat_map(|one| one[name].as_array().expect("a list").clone()).collect::<Vec<_>>();
        let messages = below(definitions.iter().collect(), "Messages");
        let segments = below(messages.iter().collect(), "Segments");
        let fields = below(segments.iter().collect(), "Fields");
        assert_eq!([messages.len(), segments.len(), fields.len()], [rows("M"), rows("S"), rows("F") + rows("X")]);
        // Each says one thing of the two, what it is, and a name that the program knows.
        let known: Vec<_> = all["Fields"].as_array().expect("a list").iter().map(|one| &one["Name"]).collect();
        for field in &fields {
            let (name, fixed) = (&field["FieldName"], &field["FixedText"]);
            assert!((name == "") != (fixed == "") && field["DataType"] != "" && (name == "" || known.contains(&name)), "{field}");
        }
        assert!(messages.iter().all(|one| one["Segments"][0]["SegmentName"] == "MSH"));
    }

    #[test]
    fn a_new_one_begins_with_the_programs_settings() {
        let all = read(FILE).expect("each row is understood");
        let of =
            |name: &str| all["Definitions"].as_array().expect("a list").iter().find(|one| one["InternalType"] == name).expect("it is there").clone();
        let (ecw, lab) = (of("eCWFull"), of("MedLabv2_3"));
        assert_eq!([&ecw["Description"], &ecw["ModeTx"], &ecw["ShowDemographics"]], ["eCW Full", "File", "Show"]);
        assert_eq!([&ecw["ShowAppts"], &ecw["ShowAccount"]], [&json!(false), &json!(true)]);
        assert_eq!([&ecw["FieldSeparator"], &ecw["EscapeCharacter"], &lab["ModeTx"]], ["|", "\\", "Sftp"]);
        assert!(!all.to_string().contains(DESCRIPTION));
        assert!(read("F\t1\tpat.PatNum\tCX").is_none() && read("Q\t1").is_none());
    }
}
