// SPDX-License-Identifier: AGPL-3.0-or-later
//! What becomes of a text that has no room in its field, by what it is. After `SheetTextFit` of the Windows app (NOTICE). The page has the same rule
//! (`web/src/app/sheets/whole.ts`), and `whole.json` holds both together.

use super::{Filled, Person};
use paper::{Is, Part, Whole};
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
    /// Without one of these whole there is no paper that a patient signs.
    last_names: HashSet<String>,
    /// What can stand behind a last name and belongs to it.
    suffixes: HashSet<String>,
    /// What can stand before a first name.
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
/// one line the patient's last name (`FilledSheet::know`) or a state with its ZIP. "Instructions:" has neither.
fn holds_address(field: &Filled, kind: &str) -> bool {
    let has_lines = is_label(kind) && field.field_value.trim().contains('\n');
    has_lines || is_one_line(field) && (field.has_last_name || has_zip(&field.field_value))
}

fn kind_of(field: &Filled, kind: &str) -> Is {
    let is_address = match field.field_type.as_str() {
        "OutputText" | "InputField" if !is_prescription(kind) => TABLE.addresses.contains(&bare(&field.field_name)),
        "OutputText" => NAMES.iter().any(|name| field.field_name.starts_with(name)),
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

/// Which of several prescriptions a filled field belongs to, by the number at the end of its name: none is the first, and 1 or more than 6 are no number.
fn part_of(field: &Filled) -> Option<Part> {
    let name = field.field_name.as_str();
    let place = match name.chars().last().filter(|_| field.field_type == "OutputText")? {
        last @ '2'..='6' => last as usize - '0' as usize,
        last if last.is_ascii_digit() => return None,
        _ => 1,
    };
    let is_drug = name.strip_prefix("Drug").is_some_and(|number| number.len() < 2);
    Some(Part { place, is_drug })
}

/// What else is known of a field.
#[derive(Clone, Copy, Default)]
pub struct About<'a> {
    /// Which of several prescriptions it belongs to, by its drug.
    pub drug: Option<&'a str>,
    /// Its sheet has a box for the patient's signature.
    pub is_to_sign: bool,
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
/// can shorten it, and the patient needs the prescription.
pub fn whole_of(field: &Filled, kind: &str, About { drug, is_to_sign }: About) -> Whole {
    let is = kind_of(field, kind);
    let has_city = has_city(field, kind);
    // On a paper that is signed half a last name is another person's.
    let is_last_name = is_to_sign && is == Is::Address && TABLE.last_names.contains(&bare(&field.field_name));
    Whole {
        name: if has_city { LABEL_CITY.into() } else { name_of(field, kind, drug) },
        smallest: (field.field_type != "ComboBox").then_some(if is == Is::Address { LEAST_NAMES } else { LEAST }),
        refuses: is_prescription(kind) && is != Is::Address || has_city || is_last_name,
        is,
        part: (kind == "RxMulti").then(|| part_of(field)).flatten(),
        tails: is_prescription(kind),
        shorter: field.shorter.clone(),
        needs_shortest: field.is_looked_up && (is_label(kind) || kind == "LabSlip") && is_of_person(field),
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

/// Whether a person's name stands in it. An insurance company or a laboratory is none.
fn is_of_person(field: &Filled) -> bool {
    let name = bare(&field.field_name);
    let is_name = ["namefl", "namelf", "nameformal", "flname", "provname"].iter().any(|word| name.contains(word));
    is_one_line(field) && field.has_last_name || field.field_type == "OutputText" && is_name
}

/// What stands on a paper, once somebody has agreed that texts are cut, in place of a name that has no room: each shorter than the one before, and never
/// without the first name. Nothing for a name that isn't known to be this person's. The work of a laboratory slip is made for one patient, and "M. Muster" can be
/// two: there the first name stays whole.
pub fn shorter_of(field: &Filled, person: &Person, kind: &str) -> Vec<String> {
    let (text, last) = (field.field_value.as_str(), person.l_name.trim());
    let is_slip = kind == "LabSlip";
    if is_one_line(field) {
        // "Patient: Maria Muster"
        let Some(at) = text.rfind(last).filter(|_| !last.is_empty()) else { return Vec::new() };
        let (before, name) = text.split_at(text[..at].rfind(": ").map_or(0, |colon| colon + 2));
        return shorter(name, person, is_slip).iter().map(|name| format!("{before}{name}")).collect();
    }
    if is_of_person(field) { shorter(text, person, is_slip) } else { Vec::new() }
}

/// The words of a given name without the preferred one, which stands in quotes.
fn given_in(text: &str) -> Vec<String> {
    let mut is_inside = false;
    let mut words = Vec::new();
    for word in text.split_whitespace() {
        let begins = word.starts_with(['\'', '"', '(']);
        if !is_inside && !begins {
            words.push(word.trim_matches(',').to_owned());
        }
        is_inside = (is_inside || begins) && !word.trim_end_matches(',').ends_with(['\'', '"', ')']);
    }
    words
}

/// What a name becomes where it has no room: without the preferred name; the first and the last name; and unless `is_first_whole`, the last name with the first
/// one's initial. "Jr" stays with the last name. Nothing if the name is another person's or has more in it than this one's: "Mary Ann Lee" isn't Ann Lee.
fn shorter(name: &str, person: &Person, is_first_whole: bool) -> Vec<String> {
    let none = Vec::new;
    let Person { f_name, middle_i, l_name } = person;
    let (first, last): (Vec<&str>, &str) = (f_name.split_whitespace().collect(), l_name.trim());
    let Some(at) = name.rfind(last).filter(|_| !last.is_empty() && !first.is_empty()) else { return none() };
    let (before, behind) = (&name[..at], &name[at + last.len()..]);
    if before.ends_with(char::is_alphanumeric) {
        return none();
    }
    // " Jr" or ", Jr." belongs to the last name.
    let start = behind.len() - behind.trim_start_matches([' ', ',']).len();
    let end = behind[start..].find([' ', ',']).map_or(behind.len(), |end| start + end);
    let is_suffix = |word: &str| TABLE.suffixes.contains(&plain(word));
    let suffix = if is_suffix(&behind[start..end]) { end } else { 0 };
    let (last, behind) = (format!("{last}{}", &behind[..suffix]), &behind[suffix..]);
    // "Muster, Maria"
    let is_turned = before.trim().is_empty();
    if !behind.starts_with(',') && (is_turned || !behind.trim().is_empty()) {
        return none();
    }
    let all = given_in(if is_turned { &behind[1..] } else { before });
    let (suffixes, given): (Vec<String>, Vec<String>) = all.into_iter().partition(|word| is_turned && is_suffix(word));
    let titles = given.iter().take_while(|word| TABLE.titles.contains(&plain(word))).count();
    let own = &given[titles..];
    let is_same = |one: &str, other: &str| plain(one) == plain(other);
    if own.len() < first.len() || !own.iter().zip(&first).all(|(one, other)| is_same(one, other)) {
        return none();
    }
    let (first, middle) = (own[..first.len()].join(" "), &own[first.len()..]);
    let known: Vec<&str> = middle_i.split_whitespace().collect();
    let is_middle = |(one, other): (&String, &&str)| is_same(one, other) || plain(one).chars().eq(plain(other).chars().take(1));
    if !middle.is_empty() && (middle.len() != known.len() || !middle.iter().zip(&known).all(is_middle)) {
        return none();
    }
    let initial = first.chars().next().map(|letter| format!("{letter}.")).filter(|_| !is_first_whole);
    let form = |given: String, behind: &str| {
        if is_turned { [vec![format!("{last}, {given}")], suffixes.clone()].concat().join(" ") } else { format!("{given} {last}{behind}") }
    };
    let mut names = vec![form(given.join(" "), behind), form(first, "")];
    names.extend(initial.map(|initial| form(initial, "")));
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
        match name.trim_start_matches("rxpat.").trim_end_matches(|c| matches!(c, '1'..='6')) {
            "Sig" => return format!("the directions{of}"),
            "Disp" => return format!("the quantity{of}"),
            "Drug" => return drug.map_or_else(|| "the drug".into(), |drug| format!("the drug {drug}")),
            _ => {}
        }
    }
    if field.field_type != "StaticText" {
        let (bare, words) = (bare(name), &TABLE.words);
        let words = words.get(&format!("{}:{bare}", kind.to_ascii_lowercase())).or_else(|| words.get(&bare));
        if let Some(words) = words {
            return words.clone();
        }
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

    /// A case's field, with the person that its sheet is about.
    fn field_of(case: &Value) -> (Filled, Person) {
        let mut field = case["field"].clone();
        for place in ["XPos", "YPos", "Width", "Height"] {
            field[place] = json!(field[place].as_i64().unwrap_or(1));
        }
        let mut field: Filled = serde_json::from_value(field).expect("a field");
        let person: Person = serde_json::from_value(case.get("person").cloned().unwrap_or_else(|| json!({}))).expect("a person");
        field.is_looked_up = case.get("person").is_some();
        field.has_last_name = !person.l_name.is_empty() && field.field_value.contains(&person.l_name);
        (field, person)
    }

    #[test]
    fn a_name_gives_way_by_whose_it_is() {
        let cases: Vec<Value> = serde_json::from_str(include_str!("shorter.json")).expect("the cases");
        for case in cases {
            let (field, person) = field_of(&case);
            assert_eq!(json!(shorter_of(&field, &person, case["kind"].as_str().expect("a kind"))), case["tried"], "{case}");
        }
    }

    #[test]
    fn a_text_is_named_and_treated_as_the_page_does_it() {
        let cases: Vec<Value> = serde_json::from_str(include_str!("whole.json")).expect("the cases");
        for case in cases {
            let (field, _) = field_of(&case);
            let (kind, expected) = (case["kind"].as_str().expect("a kind"), &case["whole"]);
            let about = About { drug: case["drug"].as_str(), is_to_sign: case["isToSign"] == true };
            let made = whole_of(&field, kind, about);
            let said = ["name", "refuses", "is", "tails", "needsShortest"].map(|one| expected[one].clone());
            assert_eq!(json!([made.name, made.refuses, format!("{:?}", made.is), made.tails, made.needs_shortest]), json!(said), "{case}");
            assert!(made.smallest == expected["smallest"].as_f64(), "{case}");
            let part = made.part.map(|part| json!({ "place": part.place, "isDrug": part.is_drug }));
            assert_eq!(json!(part), expected["part"], "{case}");
        }
    }
}
