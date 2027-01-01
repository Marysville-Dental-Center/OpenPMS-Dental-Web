// SPDX-License-Identifier: AGPL-3.0-or-later
//! What becomes of a text that has no room in its field, by what it is. After `SheetTextFit` of the Windows app (NOTICE). The page has the same rule
//! (`web/src/app/sheets/whole.ts`), and `whole.json` holds both together.

use super::Filled;
use paper::{Is, Whole};
use serde::Deserialize;
use std::{
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
    sync::LazyLock,
};

/// No text is set smaller than this to make it fit, above all nothing that is prescribed, as it is taken as it is read. In points.
const LEAST: f64 = 8.0;
/// The same for names and addresses.
const LEAST_NAMES: f64 = 6.0;
/// What of a prescription is the patient's, the prescriber's and the practice's.
const NAMES: [&str; 5] = ["pat.", "patient.", "prov.", "clinic.", "practice."];
/// So many letters of a text without a name say which one it is.
const QUOTED: usize = 40;
/// A label without it can't arrive, so it isn't printed, whatever somebody agrees to.
pub const LABEL_CITY: &str = "the city line of the label";

fn is_prescription(kind: &str) -> bool {
    matches!(kind, "Rx" | "RxMulti" | "RxInstruction")
}

/// The table that the page has too, and the Windows app: which fields are names and addresses, and how the staff call them. The fields' names are in small letters,
/// without the number of a prescription at their end.
#[derive(Default, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Table {
    addresses: HashSet<String>,
    /// What can stand behind a last name and belongs to it.
    suffixes: HashSet<String>,
    /// Behind a comma they tell a person from a practice.
    titles: HashSet<String>,
    words: HashMap<String, String>,
}

static TABLE: LazyLock<Table> =
    LazyLock::new(|| serde_json::from_str(include_str!("../../../../../web/src/app/sheets/names.json")).unwrap_or_default());

fn is_label(kind: &str) -> bool {
    matches!(kind, "LabelPatient" | "LabelCarrier" | "LabelReferral")
}

fn bare(name: &str) -> String {
    name.trim_end_matches(|c| matches!(c, '1'..='6')).to_ascii_lowercase()
}

/// A fixed text in a field for one line, such as "Patient: [nameFL]".
fn is_one_line(field: &Filled) -> bool {
    field.field_type == "StaticText" && f64::from(field.height) < 3.0 * field.font_size
}

/// A word as the table has it.
fn plain(word: &str) -> String {
    word.chars().filter(|c| !matches!(c, '.' | ',')).collect::<String>().to_ascii_lowercase()
}

/// Whether a state and a ZIP stand in it ("WA 98000").
fn has_zip(text: &str) -> bool {
    let words: Vec<&str> = text.split_whitespace().collect();
    words.windows(2).any(|two| {
        let is_state = two[0].len() == 2 && two[0].bytes().all(|letter| letter.is_ascii_uppercase());
        is_state && two[1].len() >= 5 && two[1].bytes().take(5).all(|digit| digit.is_ascii_digit())
    })
}

/// Whether a fixed text holds a name or an address. Once it is filled nobody sees the layout's `[nameFL]` in it: so a label's address of several lines, and in a field for
/// one line the patient's last name (`keep_last_name`) or a state with its ZIP. "Instructions:" has neither.
fn holds_address(field: &Filled, kind: &str) -> bool {
    let has_lines = is_label(kind) && field.field_value.trim().contains('\n');
    has_lines || is_one_line(field) && (field.has_last_name || has_zip(&field.field_value))
}

fn kind_of(field: &Filled, kind: &str) -> Is {
    let is_address = match field.field_type.as_str() {
        "OutputText" if is_prescription(kind) => NAMES.iter().any(|name| field.field_name.starts_with(name)),
        "OutputText" => TABLE.addresses.contains(&bare(&field.field_name)),
        "StaticText" => !is_prescription(kind) && holds_address(field, kind),
        _ => false,
    };
    match field.field_type.as_str() {
        _ if is_address => Is::Address,
        "StaticText" => Is::Fixed,
        "OutputText" => Is::Filled,
        _ => Is::Typed,
    }
}

/// The city line of a label, or a fixed text that has all lines of its address.
fn has_city(field: &Filled, kind: &str) -> bool {
    is_label(kind)
        && match field.field_type.as_str() {
            "OutputText" => field.field_name.eq_ignore_ascii_case("cityStateZip"),
            "StaticText" => field.field_value.trim().contains('\n'),
            _ => false,
        }
}

/// On a prescription, what is prescribed may not be left out: there is no paper then. Of a long name or address somebody is asked, as on any other sheet: nobody
/// can shorten it, and the patient needs the prescription. `drug`: which of several prescriptions the field belongs to, by its drug.
pub fn whole_of(field: &Filled, kind: &str, drug: Option<&str>) -> Whole {
    let is = kind_of(field, kind);
    let has_city = has_city(field, kind);
    Whole {
        name: if has_city { LABEL_CITY.into() } else { name_of(field, kind, drug) },
        smallest: (field.field_type != "ComboBox").then_some(if is == Is::Address { LEAST_NAMES } else { LEAST }),
        refuses: is_prescription(kind) && is != Is::Address || has_city,
        is,
        tails: is_prescription(kind),
        shorter: field.shorter.clone(),
        needs_shortest: is_label(kind) || kind == "LabSlip",
    }
}

/// For each field of a sheet for several prescriptions the drug that it belongs to. Nothing where there is only one.
pub fn drugs_of(fields: &[Filled], kind: &str) -> Vec<Option<String>> {
    let end = |field: &Filled| field.field_name.chars().last().filter(|last| ('2'..='6').contains(last));
    let of = |field: &Filled| {
        let is_drug = |one: &&Filled| one.field_type == "OutputText" && one.field_name.starts_with("Drug") && end(one) == end(field);
        let drug = fields.iter().find(is_drug).map(|one| one.field_value.trim().to_owned());
        drug.filter(|drug| kind == "RxMulti" && !drug.is_empty())
    };
    fields.iter().map(of).collect()
}

/// What stands on a paper, once somebody has agreed that texts are cut, in place of a name that has no room: each shorter than the one before, and never
/// without the first name. `last`: the patient's last name, empty if the sheet has no patient. Nothing for what is no person's name.
pub fn shorter_of(field: &Filled, last: &str) -> Vec<String> {
    let (text, last) = (field.field_value.as_str(), last.trim());
    if is_one_line(field) {
        // "Patient: Maria Muster"
        let Some(at) = text.rfind(last).filter(|_| !last.is_empty()) else { return Vec::new() };
        let (before, name) = text.split_at(text[..at].rfind(": ").map_or(0, |colon| colon + 2));
        return shorter(name, last).iter().map(|name| format!("{before}{name}")).collect();
    }
    let name = bare(&field.field_name);
    if field.field_type != "OutputText" || !name.contains("name") {
        return Vec::new();
    }
    if !last.is_empty() && text.contains(last) {
        return shorter(text, last);
    }
    // A doctor's, by the title. A practice or an insurance company has no last name.
    let is_person = text.split(',').skip(1).any(|title| TABLE.titles.contains(&plain(title.trim())));
    if is_person { shorter(text, &last_of(text)) } else { Vec::new() }
}

fn is_suffix(word: &str) -> bool {
    TABLE.suffixes.contains(&plain(word))
}

/// The last name where nobody has said it: before a comma with titles the last word that isn't "Jr", with the small ones before it ("van der Berg").
fn last_of(name: &str) -> String {
    let mut words: Vec<&str> = name.split(',').next().unwrap_or_default().split_whitespace().collect();
    while words.len() > 1 && words.last().is_some_and(|word| is_suffix(word)) {
        words.pop();
    }
    let is_small = |word: &&&str| word.chars().next().is_some_and(char::is_lowercase);
    let small = words.iter().rev().skip(1).take_while(is_small).count();
    words[words.len().saturating_sub(small + 1)..].join(" ")
}

/// What a name becomes where it has no room: without the preferred name, without titles and middle names, and with the first name's initial, never less. "Jr" stays
/// with the last name. Nothing if this last name isn't in it.
pub fn shorter(name: &str, last: &str) -> Vec<String> {
    let last = last.trim();
    let Some(at) = name.rfind(last).filter(|_| !last.is_empty()) else { return Vec::new() };
    let (before, behind) = (&name[..at], &name[at + last.len()..]);
    // " Jr" or ", Jr." belongs to the last name.
    let start = behind.len() - behind.trim_start_matches([' ', ',']).len();
    let end = behind[start..].find([' ', ',']).map_or(behind.len(), |end| start + end);
    let suffix = if is_suffix(&behind[start..end]) { end } else { 0 };
    let (last, behind) = (format!("{last}{}", &behind[..suffix]), &behind[suffix..]);
    if before.ends_with(char::is_alphanumeric) {
        return Vec::new();
    }
    let given = |text: &str| -> Vec<String> {
        text.split_whitespace().filter(|word| !word.starts_with(['\'', '"', '('])).map(|word| word.trim_matches(',').to_owned()).collect()
    };
    // "Dr." is a title, and "Q" or "Q." is no first name if there is another one.
    let is_short = |word: &&String| word.ends_with('.') || word.chars().count() < 2;
    let first_of = |given: &[String]| given.iter().find(|word| !is_short(word)).or(given.last()).cloned();
    let initial = |first: &str| first.chars().next().map(|letter| format!("{letter}.")).unwrap_or_default();
    let mut names = Vec::new();
    if before.trim().is_empty() {
        // "Muster, Maria"
        let Some(given) = behind.strip_prefix(',').map(given) else { return Vec::new() };
        let (suffixes, given): (Vec<String>, Vec<String>) = given.into_iter().partition(|word| is_suffix(word));
        // "Muster, DDS" has no first name.
        let given: Vec<String> = given.into_iter().filter(|word| !TABLE.titles.contains(&plain(word))).collect();
        let Some(first) = first_of(&given) else { return Vec::new() };
        let all = [given.join(" "), first.clone(), initial(&first)];
        names.extend(all.map(|given| [vec![format!("{last}, {given}")], suffixes.clone()].concat().join(" ")));
    } else {
        let given = given(before);
        let Some(first) = first_of(&given) else { return Vec::new() };
        names.extend([format!("{} {last}{behind}", given.join(" ")), format!("{first} {last}"), format!("{} {last}", initial(&first))]);
    }
    names.retain(|one| one != name);
    names.dedup();
    names
}

/// Which prescription each field of a sheet belongs to: by the number at the end of a filled field's name (`Sig2`), and everything else, such as lines and headings,
/// to the one whose filled fields it stands in or nearest to. Nothing for any other kind of sheet.
pub fn rooms_of(fields: &[Filled], kind: &str) -> Vec<usize> {
    match kind {
        "Rx" => return vec![0; fields.len()],
        "RxMulti" => {}
        _ => return Vec::new(),
    }
    let number = |field: &Filled| {
        let number = field.field_name.chars().last().and_then(|last| last.to_digit(10)).filter(|number| (2..=6).contains(number));
        (field.field_type == "OutputText").then(|| number.map_or(0, |number| number as usize - 1))
    };
    // Left and right edge, top and foot of what is filled for each.
    let mut edges: BTreeMap<usize, [i32; 4]> = BTreeMap::new();
    for field in fields {
        let Some(number) = number(field) else { continue };
        let own = [field.x_pos, field.x_pos + field.width, field.y_pos, field.y_pos + field.height];
        let [left, right, top, foot] = edges.entry(number).or_insert(own);
        (*left, *right, *top, *foot) = ((*left).min(own[0]), (*right).max(own[1]), (*top).min(own[2]), (*foot).max(own[3]));
    }
    let nearest = |field: &Filled| {
        // Twice the middle, so that it is a whole number.
        let (x, y) = (2 * field.x_pos + field.width, 2 * field.y_pos + field.height);
        let far = |[left, right, top, foot]: &[i32; 4]| {
            let (across, down) = ((2 * left - x).max(x - 2 * right).max(0), (2 * top - y).max(y - 2 * foot).max(0));
            i64::from(across).pow(2) + i64::from(down).pow(2)
        };
        edges.iter().min_by_key(|(_, edges)| far(edges)).map_or(0, |(number, _)| *number)
    };
    fields.iter().map(|field| number(field).unwrap_or_else(|| nearest(field))).collect()
}

/// Whether each field of a sheet for several prescriptions is in a place that is used: one with a drug, or with the word that the API writes into an empty one. In
/// any other place nothing is drawn. Somebody could write above a signature line that stands there alone.
pub fn used(fields: &[Filled], rooms: &[usize], kind: &str) -> Vec<bool> {
    let is_drug = |field: &Filled| {
        let name = field.field_name.trim_end_matches(|c: char| c.is_ascii_digit());
        field.field_type == "OutputText" && name == "Drug" && !field.field_value.trim().is_empty()
    };
    let with_drug: BTreeSet<usize> = fields.iter().zip(rooms).filter(|(field, _)| is_drug(field)).map(|(_, room)| *room).collect();
    (0..fields.len()).map(|at| kind != "RxMulti" || rooms.get(at).is_none_or(|room| with_drug.contains(room))).collect()
}

/// As the staff say it: a prescription's by what it holds, others by the table that the page has too (`web/src/app/sheets/names.json`) or their name in the setup, and one
/// without a name by how its text begins.
fn name_of(field: &Filled, kind: &str, drug: Option<&str>) -> String {
    let name = field.field_name.as_str();
    if field.field_type == "OutputText" && is_prescription(kind) {
        // Of several on one sheet, which one.
        let of = drug.map(|drug| format!(" of {drug}")).unwrap_or_default();
        match name.trim_end_matches(|c| matches!(c, '1'..='6')) {
            "Sig" => return format!("the directions{of}"),
            "Disp" => return format!("the quantity{of}"),
            "Drug" => return drug.map_or_else(|| "the drug".into(), |drug| format!("the drug {drug}")),
            _ => {}
        }
    }
    if field.field_type != "StaticText" {
        let given = [&field.reportable_name, &field.ui_label_mobile].into_iter().find(|name| !name.trim().is_empty());
        if let Some(given) = given {
            return given.clone();
        }
        if !matches!(name, "" | "misc") {
            let (bare, words) = (bare(name), &TABLE.words);
            let words = words.get(&format!("{}:{bare}", kind.to_ascii_lowercase())).or_else(|| words.get(&bare));
            return words.cloned().unwrap_or_else(|| name.to_owned());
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
    fn what_belongs_to_a_prescription_is_found_as_the_page_finds_it() {
        let rows: Vec<(String, String, i32, i32, i32, i32, usize)> = serde_json::from_str(include_str!("rooms.json")).expect("the cases");
        let field = |(field_type, field_name, x_pos, y_pos, width, height, _): &(String, String, i32, i32, i32, i32, usize)| Filled {
            field_type: field_type.clone(),
            field_name: field_name.clone(),
            x_pos: *x_pos,
            y_pos: *y_pos,
            width: *width,
            height: *height,
            ..Filled::default()
        };
        let fields: Vec<Filled> = rows.iter().map(field).collect();
        let rooms = rooms_of(&fields, "RxMulti");
        assert_eq!(rooms, rows.iter().map(|row| row.6).collect::<Vec<_>>());
        // A drug in the first place, the word in the second. In the others there is nothing, and no line to sign on.
        let drug = |name: &str, value: &str| Filled {
            field_type: "OutputText".into(),
            field_name: name.into(),
            field_value: value.into(),
            ..Filled::default()
        };
        let mut all = vec![drug("Drug", "Made-up 5 mg"), drug("Drug2", "VOID"), drug("Drug3", " ")];
        all.extend(fields.iter().cloned());
        let of: Vec<usize> = [0, 1, 2].into_iter().chain(rooms).collect();
        assert_eq!(used(&all, &of, "RxMulti"), of.iter().map(|room| *room < 2).collect::<Vec<_>>());
        assert!(used(&all, &of, "Rx").into_iter().all(|is| is));
        assert_eq!(rooms_of(&fields, "Rx"), vec![0; rows.len()]);
        assert!(rooms_of(&fields, "RxInstruction").is_empty());
    }

    #[test]
    fn a_text_gives_way_by_what_it_is() {
        let cases: Vec<(String, String, String, String, Vec<String>)> = serde_json::from_str(include_str!("shorter.json")).expect("the cases");
        for (field_type, field_name, field_value, last, expected) in cases {
            let field = Filled { field_type, field_name, field_value, height: 18, font_size: 10.0, ..Filled::default() };
            assert_eq!(shorter_of(&field, &last), expected, "{}", field.field_value);
        }
    }

    #[test]
    fn a_text_is_named_and_treated_as_the_page_does_it() {
        let cases: Vec<Value> = serde_json::from_str(include_str!("whole.json")).expect("the cases");
        for case in cases {
            let mut field = case["field"].clone();
            for place in ["XPos", "YPos", "Width", "Height"] {
                field[place] = json!(field[place].as_i64().unwrap_or(1));
            }
            let (kind, expected) = (case["kind"].as_str().expect("a kind"), &case["whole"]);
            let mut field: Filled = serde_json::from_value(field).expect("a field");
            field.has_last_name = case["last"].as_str().is_some_and(|last| field.field_value.contains(last));
            let made = whole_of(&field, kind, case["drug"].as_str());
            let said = ["name", "refuses", "is", "tails", "needsShortest"].map(|one| expected[one].clone());
            assert_eq!(json!([made.name, made.refuses, format!("{:?}", made.is), made.tails, made.needs_shortest]), json!(said), "{case}");
            assert!(made.smallest == expected["smallest"].as_f64(), "{case}");
        }
    }
}
