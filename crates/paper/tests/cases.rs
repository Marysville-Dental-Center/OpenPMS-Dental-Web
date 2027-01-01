// SPDX-License-Identifier: AGPL-3.0-or-later
//! One file of cases holds this crate and the page together: `cases/measure.json` has layouts, and where each line of their texts stands. The page breaks texts
//! by itself, so that one sees while typing what paper will have, and its own test takes the same file.
//!
//! The file is written anew only on purpose: `PAPER_WRITE_CASES=1 cargo test -p paper --test cases`.

use paper::{Align, Color, Content, Field, Font, Fonts, Growth, Layout, MICROSOFT_SANS_SERIF, Mark, Page, StandIn, pages};
use serde_json::{Value, json};
use std::{collections::BTreeSet, env, fmt::Write, fs, path::PathBuf};

/// The most that a place may be off, in hundredths of an inch.
const LIMIT: f64 = 0.01;

fn fonts() -> Fonts {
    let folder = env::var_os("OPENPMS_WEB_FONTS").map_or_else(|| PathBuf::from("/usr/share/fonts/truetype/liberation"), PathBuf::from);
    let stand_in = StandIn { named: "Microsoft Sans Serif".into(), drawn: "Liberation Sans".into(), heights: Some(MICROSOFT_SANS_SERIF) };
    Fonts::read(&[folder]).expect("the folder with the Liberation fonts").with_stand_in(stand_in)
}

fn whole(value: &Value) -> i32 {
    value.as_i64().and_then(|number| number.try_into().ok()).expect("a whole number")
}

fn word(value: &Value) -> &str {
    value.as_str().expect("a word")
}

fn field(said: &Value) -> Field {
    let width = whole(&said["Width"]);
    let content = match word(&said["FieldType"]) {
        // Its upper edge is enough to see where it is.
        "SigBox" => {
            let edge = Field { x: 0, y: 0, width, height: 0, growth: Growth::None, content: Content::Line(Color::BLACK) };
            Content::Signature(vec![edge])
        }
        "StaticText" => Content::Text {
            text: word(&said["FieldValue"]).into(),
            font: Font {
                family: word(&said["FontName"]).into(),
                size: said["FontSize"].as_f64().expect("a size"),
                bold: said["FontIsBold"].as_bool().expect("yes or no"),
            },
            align: match word(&said["TextAlign"]) {
                "Center" => Align::Center,
                "Right" => Align::Right,
                _ => Align::Left,
            },
            color: Color::BLACK,
        },
        other => panic!("no case has a {other}"),
    };
    let growth = match said["GrowthBehavior"].as_str() {
        Some("DownLocal") => Growth::DownLocal,
        Some("DownGlobal") => Growth::DownGlobal,
        _ => Growth::None,
    };
    Field { x: whole(&said["XPos"]), y: whole(&said["YPos"]), width, height: whole(&said["Height"]), growth, content }
}

/// A place as the file has it.
fn short(place: f64) -> f64 {
    (place * 1000.0).round() / 1000.0
}

fn found(page: &Page) -> Value {
    let (mut texts, mut signatures) = (Vec::new(), Vec::new());
    for mark in &page.marks {
        match mark {
            Mark::Text { x, baseline, size, text, clip, .. } => {
                let end = clip.map(|area| short(area.y + area.height));
                texts.push(json!({ "X": short(*x), "Baseline": short(*baseline), "Size": short(*size), "CutAt": end, "Text": text }));
            }
            Mark::Line { from: (x, y), .. } => signatures.push(json!({ "X": short(*x), "Y": short(*y) })),
            _ => {}
        }
    }
    json!({ "Texts": texts, "Signatures": signatures })
}

/// The fonts of the cases, with the letters that stand in them, so that the page's test needs no font.
fn measures(cases: &[Value], fonts: &Fonts) -> Vec<Value> {
    let texts = || cases.iter().flat_map(|case| case["Fields"].as_array().expect("fields")).filter(|field| field["FieldType"] == "StaticText");
    let used: BTreeSet<_> = texts().map(|field| (word(&field["FontName"]), field["FontIsBold"] == true)).collect();
    let (names, files) = (fonts.names(), fonts.files());
    let measure = |(name, bold): (&str, bool)| {
        let of_it = texts().filter(|field| field["FontName"] == name && (field["FontIsBold"] == true) == bold);
        let letters: BTreeSet<char> = of_it.flat_map(|field| word(&field["FieldValue"]).chars()).collect();
        let font = names.iter().find(|one| one.name == name && one.bold == bold).expect("it is there");
        let file = &files[font.file];
        let widths = file.widths.iter().filter(|(letter, _)| letters.contains(letter)).map(|(letter, width)| (letter.to_string(), json!(width)));
        let heights = font.heights;
        json!({ "Name": name, "Bold": bold, "Units": file.units, "Ascent": heights.ascent, "Descent": heights.descent, "Pitch": heights.pitch,
            "Widths": widths.collect::<serde_json::Map<_, _>>() })
    };
    used.into_iter().map(measure).collect()
}

/// Each field and each line of a text on a line of its own, so that a change is easy to see.
fn written(all: &Value) -> String {
    let list = |values: &Value, room: &str| {
        let lines: Vec<_> = values.as_array().expect("a list").iter().map(|one| format!("{room}{one}")).collect();
        if lines.is_empty() { "[]".to_owned() } else { format!("[\n{}\n{}]", lines.join(",\n"), &room[1..]) }
    };
    let mut cases = Vec::new();
    for case in all["Cases"].as_array().expect("cases") {
        let mut text = String::from("  {\n");
        for name in ["Name", "Width", "Height", "IsLandscape", "IsOnePage"] {
            let _ = writeln!(text, "   \"{name}\": {},", case[name]);
        }
        let _ = writeln!(text, "   \"Fields\": {},", list(&case["Fields"], "    "));
        let page = |page: &Value| {
            format!(
                "    {{\n     \"Texts\": {},\n     \"Signatures\": {}\n    }}",
                list(&page["Texts"], "      "),
                list(&page["Signatures"], "      ")
            )
        };
        let pages: Vec<_> = case["Pages"].as_array().expect("pages").iter().map(page).collect();
        let _ = write!(text, "   \"Pages\": [\n{}\n   ]\n  }}", pages.join(",\n"));
        cases.push(text);
    }
    format!(
        "{{\n \"About\": {},\n \"Fonts\": {},\n \"Cases\": [\n{}\n ]\n}}\n",
        list(&all["About"], "  "),
        list(&all["Fonts"], "  "),
        cases.join(",\n")
    )
}

/// The same but for what counting makes of it.
fn is_same(one: &Value, other: &Value) -> bool {
    match (one, other) {
        (Value::Number(one), Value::Number(other)) => (one.as_f64().unwrap_or(f64::NAN) - other.as_f64().unwrap_or(f64::NAN)).abs() <= LIMIT,
        (Value::Array(one), Value::Array(other)) => one.len() == other.len() && one.iter().zip(other).all(|(one, other)| is_same(one, other)),
        (Value::Object(one), Value::Object(other)) => {
            one.len() == other.len() && one.iter().all(|(name, one)| other.get(name).is_some_and(|other| is_same(one, other)))
        }
        _ => one == other,
    }
}

#[test]
fn every_line_stands_where_the_file_of_cases_says() {
    let file = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/cases/measure.json");
    let mut all: Value = serde_json::from_slice(&fs::read(&file).expect("the cases")).expect("JSON");
    let fonts = fonts();
    let writes = env::var_os("PAPER_WRITE_CASES").is_some();
    let cases = all["Cases"].as_array_mut().expect("cases");
    for case in cases.iter_mut() {
        let layout = Layout {
            width: whole(&case["Width"]),
            height: whole(&case["Height"]),
            one_page: case["IsOnePage"] == true,
            landscape: case["IsLandscape"] == true,
            fields: case["Fields"].as_array().expect("fields").iter().map(field).collect(),
        };
        let made: Value = pages(&layout, &fonts).expect("it can be drawn").iter().map(found).collect();
        assert!(writes || is_same(&made, &case["Pages"]), "{}:\n{made:#}\ninstead of\n{:#}", case["Name"], case["Pages"]);
        case["Pages"] = made;
    }
    let measures: Value = measures(cases, &fonts).into();
    assert!(writes || is_same(&measures, &all["Fonts"]), "the fonts are others than those of the cases");
    if writes {
        all["Fonts"] = measures;
        fs::write(&file, written(&all)).expect("the cases are written");
    }
}
