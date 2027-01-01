// SPDX-License-Identifier: AGPL-3.0-or-later
//! An electronic form as it is stored, for paper (docs/web-server.md, "Electronic forms"): which questions show with these answers, and how each is drawn. After
//! `EFormFields`, `EFormMinorRules`, `EFormInsPick` and `CtrlEFormFill` of the Windows app. What shows is held together with the page by one file of cases,
//! `crates/paper/tests/eform-cases.json`.

mod rich;

use super::{deposit::day, filled::moment, unable};
use crate::refusal::Refusal;
use paper::{FieldWidth, FormContent, FormField, FormLabel, FormPaper, FormRow, LabelPlace, Look, Paragraph, Signed, WIDEST_FORM, Words};
use rich::{NORMAL, paragraphs};
use serde::Deserialize;
use serde_json::Value;
use std::collections::HashMap;

/// A condition that has no question: the patient is a minor.
const MINOR: &str = "{PatientIsMinor}";
/// A question is named in a condition with so many of its letters.
const NAMED: usize = 255;
/// Labels that the form wants bold are a little smaller.
const BOLD: f64 = 0.95;

/// The answer of `getEFormWhole`.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Whole {
    e_form: Form,
    fields: Vec<Field>,
    #[serde(default)]
    signatures: Vec<Signature>,
    /// Outside: whether the API says it. Inside: whether it is known.
    #[serde(default, deserialize_with = "said")]
    is_minor: Option<Option<bool>>,
}

/// `null` is something else than nothing said.
fn said<'de, D: serde::Deserializer<'de>>(from: D) -> Result<Option<Option<bool>>, D::Error> {
    Option::deserialize(from).map(Some)
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Form {
    #[serde(default)]
    description: String,
    #[serde(default)]
    date_time_shown: Option<String>,
    #[serde(default)]
    max_width: f64,
    #[serde(default)]
    show_labels_bold: bool,
    #[serde(default = "usual")]
    space_below_each_field: f64,
    #[serde(default = "usual")]
    space_to_right_each_field: f64,
}

/// What the form or the practice says counts.
fn usual() -> f64 {
    -1.0
}

fn normal_scale() -> f64 {
    100.0
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Field {
    #[serde(default)]
    e_form_field_num: i64,
    field_type: String,
    #[serde(default)]
    db_link: String,
    #[serde(default)]
    value_label: String,
    #[serde(default)]
    value_label_english: String,
    #[serde(default)]
    value_string: String,
    #[serde(default)]
    pick_list_vis: String,
    #[serde(default)]
    pick_list_vis_english: String,
    #[serde(default)]
    pick_list_db: String,
    #[serde(default)]
    is_horiz_stacking: bool,
    #[serde(default)]
    is_text_wrap: bool,
    #[serde(default)]
    width: f64,
    #[serde(default)]
    is_width_percentage: bool,
    #[serde(default)]
    min_width: f64,
    #[serde(default)]
    width_label: f64,
    #[serde(default = "normal_scale")]
    font_scale: f64,
    #[serde(default)]
    is_required: bool,
    #[serde(default)]
    conditional_parent: String,
    #[serde(default)]
    conditional_value: String,
    #[serde(default)]
    label_align: String,
    #[serde(default = "usual")]
    space_below: f64,
    #[serde(default = "usual")]
    space_to_right: f64,
    #[serde(default)]
    border: String,
    #[serde(default)]
    date_time_sig: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Signature {
    e_form_field_num: i64,
    is_signed: bool,
    valid: Option<bool>,
    #[serde(default)]
    strokes: Option<Vec<Vec<(f64, f64)>>>,
    #[serde(default)]
    box_width: f64,
    #[serde(default)]
    box_height: f64,
    #[serde(default)]
    text: Option<String>,
}

/// What a form names by its number and the API has to say.
#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub enum ByNumber {
    /// Somebody of the family.
    Person(i64),
    /// An insurance that the family has.
    Insurance(i64),
    /// One that was given in and waits.
    Pending(i64),
}

/// What is known around the form.
pub struct Around<'a> {
    /// The practice's day, `2027-01-31`.
    pub today: &'a str,
    /// The practice's usual room below and right of a field.
    pub space: (f64, f64),
    /// What was named.
    pub names: HashMap<ByNumber, String>,
}

impl Whole {
    /// What has to be looked up for it.
    pub fn named(&self) -> Vec<ByNumber> {
        let one = |field: &Field| match field.field_type.as_str() {
            "PatientList" => field.value_string.trim().parse().ok().filter(|number: &i64| *number > 0).map(ByNumber::Person),
            "InsPick" => insurance(&field.value_string),
            _ => None,
        };
        self.fields.iter().filter_map(one).collect()
    }

    /// The day by which ages count: that of the form once it is signed, so that it shows what was signed.
    fn day<'a>(&'a self, today: &'a str) -> &'a str {
        let is_signed = self.signatures.iter().any(|one| one.is_signed);
        let own = self.e_form.date_time_shown.as_deref().and_then(|day| day.get(..10)).filter(|day| *day > "1880");
        own.filter(|_| is_signed).unwrap_or(today)
    }

    pub fn paper(&self, around: &Around<'_>) -> Result<FormPaper, Refusal> {
        let form = &self.e_form;
        let hidden = hidden(&self.fields, self.is_minor, self.day(around.today));
        let or = |own: f64, next: f64| if own < 0.0 { next } else { own };
        let (below, right) = (or(form.space_below_each_field, around.space.0), or(form.space_to_right_each_field, around.space.1));
        let width = if form.max_width > 0.0 { form.max_width.clamp(50.0, WIDEST_FORM) } else { 450.0 };
        let mut made = Vec::new();
        for row in rows(&self.fields) {
            let mut fields = Vec::with_capacity(row.len());
            // Percent and units don't mix in a row: what most of it has counts for all.
            let shares = row.iter().filter(|at| self.fields[**at].is_width_percentage).count();
            let is_shared = shares * 2 >= row.len() && shares > 0;
            for at in &row {
                let (field, is_hidden) = (&self.fields[*at], hidden[*at]);
                let is_full = FULL.contains(&field.field_type.as_str());
                let space_right = if is_full { right } else { or(field.space_to_right, right) };
                let free = width - 5.0 - space_right - 10.0;
                fields.push(FormField {
                    width: match (is_full, is_shared, field.width) {
                        (true, ..) => FieldWidth::Free,
                        (_, true, share) => FieldWidth::Share(share, field.min_width),
                        (_, _, width) if width > 0.0 => FieldWidth::Fixed(width),
                        _ => FieldWidth::Free,
                    },
                    space_right,
                    is_boxed: field.border == "ThreeD" && field.field_type != "PageBreak",
                    is_hidden,
                    content: if is_hidden { FormContent::PageBreak } else { self.content(field, free, around)? },
                });
            }
            let last = row.last().map(|at| &self.fields[*at]);
            let space_below = last.map_or(0.0, |last| if last.field_type == "PageBreak" { 0.0 } else { or(last.space_below, below) });
            made.push(FormRow { fields, space_below });
        }
        let foot = [form.description.clone(), form.date_time_shown.as_deref().map_or_else(String::new, |shown| day(Some(shown)))];
        Ok(FormPaper { width, rows: made, foot: foot.into_iter().filter(|part| !part.is_empty()).collect::<Vec<_>>().join(", ") })
    }

    fn label(&self, field: &Field, text: &str) -> FormLabel {
        let size = NORMAL * field.font_scale / 100.0;
        let bold = self.e_form.show_labels_bold;
        let look = Look { bold, ..Look::plain(if bold { size * BOLD } else { size }) };
        FormLabel { words: Words { text: text.into(), look }, is_required: field.is_required }
    }

    fn content(&self, field: &Field, free: f64, around: &Around<'_>) -> Result<FormContent, Refusal> {
        let size = NORMAL * field.font_scale / 100.0;
        let plain = |text: &str| Words { text: text.into(), look: Look::plain(size) };
        let label = self.label(field, &field.value_label);
        let is_boxed = field.border == "ThreeD";
        Ok(match field.field_type.as_str() {
            "Label" => {
                let unread = || {
                    unable(
                        "paper_layout",
                        "A text of this form has something that the web app can't print yet, such as a table. The Windows app can.",
                    )
                };
                let text: Vec<Paragraph> = paragraphs(&field.value_label).ok_or_else(unread)?;
                FormContent::Text(text)
            }
            "TextField" => FormContent::Answer { label, answer: plain(&field.value_string), is_framed: field.is_text_wrap || !is_boxed },
            "DateField" => FormContent::Answer { label, answer: plain(&field.value_string), is_framed: !is_boxed },
            "CheckBox" => FormContent::Check { label, is_ticked: field.value_string == "X" },
            "RadioButtons" => {
                let stored = split(if field.db_link.is_empty() { &field.pick_list_vis } else { &field.pick_list_db });
                let choices = split(&field.pick_list_vis).into_iter().enumerate();
                FormContent::Choices {
                    label,
                    place: match field.label_align.as_str() {
                        "LeftLeft" => LabelPlace::Left,
                        "Right" => LabelPlace::Right,
                        _ => LabelPlace::Above,
                    },
                    label_width: field.width_label.max(0.0),
                    choices: choices.map(|(at, text)| (plain(text), stored.get(at) == Some(&field.value_string.as_str()))).collect(),
                    about: None,
                }
            }
            "InsPick" => {
                let (chosen, named) = (insurance_choice(&field.value_string), insurance(&field.value_string));
                let choices = insurance_items(&field.pick_list_vis).into_iter().enumerate();
                FormContent::Choices {
                    label,
                    place: LabelPlace::Above,
                    label_width: 0.0,
                    choices: choices.map(|(at, text)| (plain(text), at == chosen)).collect(),
                    about: named.and_then(|named| around.names.get(&named)).filter(|name| !name.is_empty()).map(|name| plain(name)),
                }
            }
            "PatientList" => {
                let text = match serde_json::from_str::<Value>(&field.value_label) {
                    Ok(Value::Object(layout)) => layout.get("Label").map_or("Subscriber", |label| label.as_str().unwrap_or_default()).to_owned(),
                    _ if field.value_label.trim().is_empty() => "Subscriber".into(),
                    _ => field.value_label.clone(),
                };
                let number = field.value_string.trim().parse().ok().map(ByNumber::Person);
                let name = number.and_then(|number| around.names.get(&number)).map_or("", String::as_str);
                FormContent::Answer { label: self.label(field, &text), answer: plain(name), is_framed: !is_boxed }
            }
            "MedicationList" => self.medications(field, free, &plain),
            "SigBox" => {
                let signature = self.signatures.iter().find(|one| one.e_form_field_num == field.e_form_field_num);
                let is_signed = field.value_string.len() > 1 || signature.is_some_and(|one| one.is_signed);
                let when = field.date_time_sig.as_deref().filter(|_| is_signed).and_then(moment);
                FormContent::Signature {
                    label,
                    signed: signature.map_or(Ok(None), Signature::drawn)?,
                    caption: when.map(|when| format!("Signed {}", short(&when))),
                }
            }
            "PageBreak" => FormContent::PageBreak,
            _ => return Err(unable("paper_layout", "This form has a field of a kind that the web app can't print yet.")),
        })
    }

    /// The title, the headings and the widths stand in the label, as JSON.
    fn medications(&self, field: &Field, free: f64, plain: &dyn Fn(&str) -> Words) -> FormContent {
        let layout = match serde_json::from_str::<Value>(&field.value_label) {
            Ok(Value::Object(layout)) => layout,
            _ if field.value_label.trim().is_empty() => serde_json::Map::new(),
            _ => [("Title".to_owned(), Value::from(field.value_label.trim()))].into_iter().collect(),
        };
        let word = |name: &str, usual: &str| layout.get(name).and_then(Value::as_str).unwrap_or(usual).to_owned();
        let width = |name: &str| layout.get(name).and_then(Value::as_f64).unwrap_or(0.0).clamp(0.0, free.max(0.0));
        let has_strength = layout.get("IsCol2Visible").and_then(Value::as_bool).unwrap_or(true);
        let (first, second) = match (width("WidthCol1"), width("WidthCol2")) {
            (first, _) if !has_strength => (if first > 0.0 { first } else { free }, 0.0),
            (0.0, 0.0) => (free / 2.0, free / 2.0),
            (0.0, second) => (free - second, second),
            (first, 0.0) => (first, free - first),
            both => both,
        };
        let heading = |words: Words| Words { look: Look { bold: true, ..words.look }, ..words };
        let mut columns = vec![(heading(plain(&word("HeaderCol1", "Medication"))), first.max(20.0))];
        if has_strength {
            columns.push((heading(plain(&word("HeaderCol2", "Strength/Freq"))), second.max(20.0)));
        }
        let row = |(name, strength): (String, String)| {
            let mut row = vec![plain(&name)];
            if has_strength {
                row.push(plain(&strength));
            }
            row
        };
        FormContent::Table {
            title: self.label(field, &word("Title", "Medication List")),
            columns,
            rows: medications(&field.value_string).into_iter().map(row).collect(),
        }
    }
}

impl Signature {
    /// None: an empty box, also where the answers were changed after it was signed.
    fn drawn(&self) -> Result<Option<Signed>, Refusal> {
        let no = |what: &str| unable("paper_picture", &format!("This form has {what}, which the web app can't print yet. The Windows app can."));
        match (self.is_signed, self.valid) {
            (false, _) | (_, Some(false)) => return Ok(None),
            (true, None) => return Err(no("a signature that only the signature pad's own software can read")),
            (true, Some(true)) => {}
        }
        if let Some(text) = self.text.as_ref().filter(|text| !text.is_empty()) {
            return Ok(Some(Signed::Written(text.clone())));
        }
        let strokes = self.strokes.clone().ok_or_else(|| no("a signature that the server doesn't give as it is drawn yet"))?;
        Ok(Some(Signed::Drawn(strokes, (self.box_width, self.box_height))))
    }
}

/// `1/5/2026 3:04:05 PM` without its seconds.
fn short(moment: &str) -> String {
    match (moment.rfind(':'), moment.rfind(' ')) {
        (Some(seconds), Some(half)) if seconds < half => format!("{}{}", &moment[..seconds], &moment[half..]),
        _ => moment.to_owned(),
    }
}

fn split(list: &str) -> Vec<&str> {
    list.split('|').collect()
}

// Rows.

/// What is as wide as the form, whatever the field says.
const FULL: [&str; 3] = ["SigBox", "PageBreak", "MedicationList"];
/// What can stand beside another of these. Anything else has its row for itself (`EFormFieldDefs.IsHorizStackableType`).
const BESIDE: [&str; 5] = ["TextField", "DateField", "CheckBox", "RadioButtons", "Label"];

/// The places of the fields that stand side by side. A hidden one keeps its place in its row, so what stood beside it stays where it is.
fn rows(fields: &[Field]) -> Vec<Vec<usize>> {
    let may_share = |field: &Field| BESIDE.contains(&field.field_type.as_str());
    let mut rows: Vec<Vec<usize>> = Vec::new();
    for (at, field) in fields.iter().enumerate() {
        let is_beside = field.is_horiz_stacking && at > 0 && may_share(field) && may_share(&fields[at - 1]);
        match rows.last_mut() {
            Some(row) if is_beside => row.push(at),
            _ => rows.push(vec![at]),
        }
    }
    rows
}

// What shows.

/// Whether each field is hidden. Conditions are written in English, whatever language the form is in.
fn hidden(fields: &[Field], is_minor: Option<Option<bool>>, on: &str) -> Vec<bool> {
    let is_no_minor = is_minor.is_some_and(|is| is != Some(true));
    let mut hidden: Vec<bool> = fields.iter().map(|field| is_no_minor && field.conditional_parent == MINOR).collect();
    let mut leads: HashMap<String, Vec<usize>> = HashMap::new();
    for (at, field) in fields.iter().enumerate() {
        let label = if field.value_label_english.is_empty() { &field.value_label } else { &field.value_label_english };
        let may_lead = matches!(field.field_type.as_str(), "CheckBox" | "RadioButtons" | "DateField" | "InsPick");
        if may_lead && !label.is_empty() && !label.trim().eq_ignore_ascii_case(MINOR) {
            leads.entry(start_of(label)).or_default().push(at);
        }
    }
    // Each round hides what hangs on what the one before has hidden. There are never more rounds than fields.
    loop {
        let mut has_changed = false;
        for (at, field) in fields.iter().enumerate() {
            if hidden[at] || field.conditional_parent.is_empty() {
                continue;
            }
            let parents = leads.get(&field.conditional_parent).map_or(&[][..], Vec::as_slice);
            let shows = |parent: &usize| *parent == at || (!hidden[*parent] && is_met(&fields[*parent], &field.conditional_value, on));
            if !parents.iter().all(shows) {
                hidden[at] = true;
                has_changed = true;
            }
        }
        if !has_changed {
            return hidden;
        }
    }
}

/// The first letters, counted as Windows counts them.
fn start_of(label: &str) -> String {
    let mut count = 0;
    label
        .chars()
        .take_while(|c| {
            count += c.len_utf16();
            count <= NAMED
        })
        .collect()
}

fn is_met(parent: &Field, condition: &str, on: &str) -> bool {
    match parent.field_type.as_str() {
        "RadioButtons" => split(condition).contains(&chosen(parent)),
        "InsPick" => {
            let list = if parent.pick_list_vis_english.is_empty() { &parent.pick_list_vis } else { &parent.pick_list_vis_english };
            split(condition).contains(&insurance_items(list)[insurance_choice(&parent.value_string)])
        }
        "CheckBox" => parent.value_string == condition,
        // An age, `<18`. Where it can't be told, the field shows.
        _ => {
            let (is_under, years) = match (condition.strip_prefix('<'), condition.strip_prefix('>')) {
                (Some(years), _) => (true, years),
                (_, Some(years)) => (false, years),
                _ => return true,
            };
            let (Ok(years), Some(birth), Some(on)) = (years.trim().parse::<i32>(), date(&parent.value_string), date(on)) else { return true };
            let age = if birth.0 < 1880 { 0 } else { on.0 - birth.0 - i32::from((on.1, on.2) < (birth.1, birth.2)) };
            if is_under { age < years } else { age > years }
        }
    }
}

/// The choice in English, as a condition names it.
fn chosen(field: &Field) -> &str {
    let shown = split(&field.pick_list_vis);
    let english = Some(split(&field.pick_list_vis_english)).filter(|list| !field.pick_list_vis_english.is_empty() && list.len() == shown.len());
    let english = english.as_ref().unwrap_or(&shown);
    let place = |list: &[&str]| list.iter().position(|one| *one == field.value_string);
    if field.db_link.is_empty() {
        return place(&shown).or_else(|| place(english)).map_or("", |at| english[at]);
    }
    let Some(at) = place(&split(&field.pick_list_db)) else { return "" };
    english.get(at).copied().filter(|word| !word.is_empty()).unwrap_or(&field.value_string)
}

/// Year, month and day of `4/25/2024`, `4-25-24` or `2024-04-25`.
fn date(text: &str) -> Option<(i32, u32, u32)> {
    let text = text.trim().split([' ', 'T']).next()?;
    let numbers: Option<Vec<u32>> = text.split(['/', '-', '.']).map(|one| one.parse().ok()).collect();
    let [one, two, three] = numbers?[..] else { return None };
    let (year, month, day) = if one > 999 { (one, two, three) } else { (three, one, two) };
    // Two digits are of the years until 2049, as Windows reads them.
    let year = match year {
        0..50 => year + 2000,
        50..100 => year + 1900,
        _ => year,
    };
    ((1..=12).contains(&month) && (1..=31).contains(&day) && (1..=9999).contains(&year)).then_some((year as i32, month, day))
}

// An insurance: none, a new one, or one that the family has.

fn insurance_items(list: &str) -> [&str; 3] {
    split(list).try_into().unwrap_or(["None", "New", "Existing"])
}

fn insurance(answer: &str) -> Option<ByNumber> {
    let number = |start: &str| answer.strip_prefix(start)?.trim().parse().ok().filter(|number: &i64| *number > 0);
    number("InsSubNum:").map(ByNumber::Insurance).or_else(|| number("InsPendingNum:").map(ByNumber::Pending))
}

fn insurance_choice(answer: &str) -> usize {
    if answer == "New" { 1 } else { insurance(answer).map_or(0, |_| 2) }
}

/// Name and strength of each. A text that is no list is one entry, as if somebody had typed it there.
fn medications(answer: &str) -> Vec<(String, String)> {
    if answer.trim().is_empty() {
        return Vec::new();
    }
    let word = |one: &Value, name: &str| one[name].as_str().unwrap_or_default().to_owned();
    match serde_json::from_str::<Value>(answer) {
        Ok(Value::Array(all)) => all.iter().filter(|one| one.is_object()).map(|one| (word(one, "MedName"), word(one, "StrengthFreq"))).collect(),
        Ok(Value::Null) => Vec::new(),
        _ => vec![(answer.lines().map(str::trim).filter(|line| !line.is_empty()).collect::<Vec<_>>().join(", "), String::new())],
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// The cases that the page has too.
    const CASES: &str = include_str!("../../../paper/tests/eform-cases.json");

    #[test]
    fn what_shows_is_what_the_page_shows() {
        let file: Value = serde_json::from_str(CASES).expect("JSON");
        let cases = file["cases"].as_array().expect("cases");
        assert!(cases.len() > 40);
        for case in cases {
            let fields: Vec<Field> = serde_json::from_value(case["Fields"].clone()).expect("as the API gives them");
            let is_minor = case.get("IsMinor").map(Value::as_bool);
            let hidden = hidden(&fields, is_minor, case["day"].as_str().unwrap_or("2026-12-31"));
            let (mut pages, mut page) = (Vec::new(), (1, Vec::new()));
            for row in rows(&fields) {
                if fields[row[0]].field_type == "PageBreak" {
                    let next = (page.0 + 1, Vec::new());
                    pages.push(std::mem::replace(&mut page, next));
                    continue;
                }
                let shown: Vec<i64> = row.into_iter().filter(|at| !hidden[*at]).map(|at| fields[at].e_form_field_num).collect();
                if !shown.is_empty() {
                    page.1.push(shown);
                }
            }
            pages.push(page);
            let pages: Vec<_> =
                pages.into_iter().filter(|(_, rows)| !rows.is_empty()).map(|(number, rows)| json!({ "number": number, "rows": rows })).collect();
            assert_eq!(Value::from(pages), case["pages"], "{}", case["name"]);
        }
    }

    #[test]
    fn dates_are_read_as_people_write_them() {
        for (text, read) in [
            ("4/25/2024", Some((2024, 4, 25))),
            ("04-25-85", Some((1985, 4, 25))),
            ("1/2/05", Some((2005, 1, 2))),
            ("2024-04-25T00:00:00", Some((2024, 4, 25))),
            ("25/4/2024", None),
            ("soon", None),
            ("", None),
        ] {
            assert_eq!(date(text), read, "{text}");
        }
        assert_eq!(short("1/5/2026 3:04:05 PM"), "1/5/2026 3:04 PM");
    }

    #[test]
    fn a_list_of_medications_is_read_as_it_was_written() {
        let pair = |name: &str, strength: &str| (name.to_owned(), strength.to_owned());
        assert_eq!(medications(r#"[{"MedName":"Sample","StrengthFreq":"5 mg"},null]"#), [pair("Sample", "5 mg")]);
        assert_eq!(medications("one\r\n two"), [pair("one, two", "")]);
        assert!(medications("").is_empty() && medications("null").is_empty() && medications("[]").is_empty());
    }
}
