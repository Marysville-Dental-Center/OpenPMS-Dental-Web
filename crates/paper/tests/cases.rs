// SPDX-License-Identifier: AGPL-3.0-or-later
//! The cases that this crate and the page have in common (`cases.json`): where each line of a text stands, what grows, and on which page it is. The
//! page works the same file out with `web/src/app/sheets/measure.ts`. Both must come to the same, to a hundredth of an inch.
//!
//! What is expected is written by this test and by nothing else: `PAPER_CASES=write cargo test -p paper --test cases`. Then the change of the file
//! shows what has moved.
//!
//! The fonts: the folders of `OPENPMS_WEB_FONTS`, otherwise those of Ubuntu's packages `fonts-liberation` and `fonts-crosextra-carlito`.

use paper::{Align, Color, Content, Field, Font, Fonts, Grid, Growth, Layout, MICROSOFT_SANS_SERIF, Mark, StandIn, pages};
use serde_json::{Value, json};
use std::{env, fs, path::PathBuf};

/// The most that two places may differ.
const LIMIT: f64 = 0.01;
/// A box for a signature is drawn as a line from corner to corner in this color.
const SIGNATURE: Color = Color(0, 0, 255);
const FILE: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/cases.json");

fn fonts() -> Fonts {
    let folders =
        env::var_os("OPENPMS_WEB_FONTS").unwrap_or_else(|| "/usr/share/fonts/truetype/liberation:/usr/share/fonts/truetype/crosextra".into());
    let there: Vec<PathBuf> = env::split_paths(&folders).filter(|folder| folder.is_dir()).collect();
    Fonts::read(&there).expect("the folders with the fonts").with_stand_in(StandIn {
        named: "Microsoft Sans Serif".to_owned(),
        drawn: "Liberation Sans".to_owned(),
        heights: Some(MICROSOFT_SANS_SERIF),
    })
}

fn whole(value: &Value) -> i32 {
    value.as_i64().and_then(|n| i32::try_from(n).ok()).expect("a whole number")
}

fn words(value: &Value) -> &str {
    value.as_str().unwrap_or_default()
}

fn field(given: &Value) -> Field {
    let content = match words(&given["kind"]) {
        "line" => Content::Line(Color::BLACK),
        "signature" => {
            let (width, height) = (whole(&given["width"]), whole(&given["height"]));
            Content::Signature(vec![Field { x: 0, y: 0, width, height, growth: Growth::None, content: Content::Line(SIGNATURE) }])
        }
        "emptyTable" => Content::Grid(Grid { may_vanish: true, ..Grid::default() }),
        "" => Content::Text {
            text: words(&given["text"]).to_owned(),
            font: Font { family: words(&given["font"]).to_owned(), size: given["size"].as_f64().expect("a size"), bold: given["bold"] == true },
            align: match words(&given["align"]) {
                "Center" => Align::Center,
                "Right" => Align::Right,
                _ => Align::Left,
            },
            color: Color::BLACK,
            whole: None,
        },
        other => panic!("a field of an unknown kind: {other}"),
    };
    let growth = match words(&given["growth"]) {
        "DownLocal" => Growth::DownLocal,
        "DownGlobal" => Growth::DownGlobal,
        _ => Growth::None,
    };
    Field { x: whole(&given["x"]), y: whole(&given["y"]), width: whole(&given["width"]), height: whole(&given["height"]), growth, content }
}

/// Each page, each mark of it as a line of words.
fn worked_out(case: &Value, fonts: &Fonts) -> Vec<Vec<String>> {
    let fields = case["fields"].as_array().expect("fields").iter().map(field).collect();
    let layout = Layout {
        width: whole(&case["width"]),
        height: whole(&case["height"]),
        one_page: case["onePage"] == true,
        landscape: case["landscape"] == true,
        fields,
    };
    let pages = pages(&layout, fonts).unwrap_or_else(|why| panic!("{}: {why}", case["name"]));
    let mark = |mark: &Mark| match mark {
        Mark::Text { x, baseline, size, text, clip, .. } => {
            Some(format!("text {x:.4} {baseline:.4} {size:.4} {}: {text}", if clip.is_some() { "cut" } else { "whole" }))
        }
        Mark::Line { from, to, color, .. } => {
            Some(format!("{} {:.4} {:.4} {:.4} {:.4}", if *color == SIGNATURE { "signature" } else { "line" }, from.0, from.1, to.0, to.1))
        }
        // Only the margins between two pages.
        _ => None,
    };
    pages.iter().map(|page| page.marks.iter().filter_map(mark).collect()).collect()
}

/// Whether two marks say the same: numbers up to the limit, everything else exactly.
fn is_same(one: &str, other: &str) -> bool {
    let (numbers, text) = one.split_once(": ").unwrap_or((one, ""));
    let (others, other_text) = other.split_once(": ").unwrap_or((other, ""));
    let (numbers, others): (Vec<&str>, Vec<&str>) = (numbers.split(' ').collect(), others.split(' ').collect());
    text == other_text
        && numbers.len() == others.len()
        && numbers.iter().zip(others).all(|(one, other)| match (one.parse::<f64>(), other.parse::<f64>()) {
            (Ok(one), Ok(other)) => (one - other).abs() <= LIMIT,
            _ => *one == other,
        })
}

#[test]
fn this_crate_and_the_page_break_and_move_texts_alike() {
    let fonts = fonts();
    let mut file: Value = serde_json::from_str(&fs::read_to_string(FILE).expect("cases.json")).expect("JSON");
    let is_writing = env::var_os("PAPER_CASES").is_some_and(|what| what == "write");
    let mut wrong = Vec::new();
    for case in file["cases"].as_array_mut().expect("cases") {
        let name = words(&case["name"]).to_owned();
        let needed = words(&case["font"]);
        if !needed.is_empty() && !fonts.missing(&[Font::new(needed, 9.0)]).is_empty() {
            assert!(env::var_os("CI").is_none(), "{needed} isn't installed");
            println!("SKIPPED, as {needed} isn't here: {name}");
            continue;
        }
        let made = worked_out(case, &fonts);
        if is_writing {
            case["pages"] = json!(made);
            continue;
        }
        let expected: Vec<Vec<String>> = serde_json::from_value(case["pages"].clone()).expect("pages");
        if made.len() != expected.len() {
            wrong.push(format!("{name}: {} pages, not {}", made.len(), expected.len()));
        }
        for (page, (made, expected)) in made.iter().zip(&expected).enumerate() {
            if made.len() != expected.len() {
                wrong.push(format!("{name}, page {}: {} marks, not {}", page + 1, made.len(), expected.len()));
            }
            let off = made.iter().zip(expected).find(|(one, other)| !is_same(one, other));
            wrong.extend(off.map(|(one, other)| format!("{name}, page {}:\n    here     {one}\n    expected {other}", page + 1)));
        }
    }
    if is_writing {
        fs::write(FILE, format!("{}\n", serde_json::to_string_pretty(&file).expect("JSON"))).expect("cases.json");
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}
