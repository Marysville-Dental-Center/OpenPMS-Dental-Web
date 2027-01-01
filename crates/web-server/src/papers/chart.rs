// SPDX-License-Identifier: AGPL-3.0-or-later
//! The chart on paper: progress notes, and the day report for a hospital (docs/web-server.md, "The chart"). The page sends the entries as they stand on the screen,
//! each with its record. Here they are compared with the chart as it is stored, so that nobody can have any other text printed under a patient's name.

use super::{
    deposit::{cents, day, money},
    unable,
};
use crate::refusal::Refusal;
use axum::http::StatusCode;
use paper::{Align, ChartColumn, ChartRow, Color};
use serde::Deserialize;
use serde_json::{Map, Value, json};
use std::collections::{HashMap, HashSet};

/// So many letters of a cell may be the page's own words, beside what the record has.
const OWN_WORDS: usize = 100;
/// The longest description of a procedure's code. The record has only the code's number.
const LONGEST_DESCRIPTION: usize = 255;
/// The longest text that somebody can search for, and the longest name of a view.
const LONGEST_WORDS: usize = 300;
pub const MOST_ROWS: usize = 20_000;
/// The boxes of the chart's list, in their order.
const BOXES: [&str; 14] = [
    "Appointments",
    "Commlog",
    "Family",
    "Super Family",
    "Tasks",
    "Email",
    "Lab Cases",
    "Rx",
    "Sheets",
    "Treat Plan",
    "Completed",
    "Existing",
    "Referred",
    "Conditions",
];

#[derive(Clone, Copy, PartialEq, Eq, Debug, Deserialize)]
pub enum Kind {
    ProgressNotes,
    HospitalDayReport,
}

/// What the page sends.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Wanted {
    pub pat_num: i64,
    pub kind: Kind,
    /// Of the progress notes.
    #[serde(default)]
    pub filter: Option<Filter>,
    /// Of the day report.
    #[serde(default)]
    pub day: Option<String>,
    /// How many entries the page knows of in all.
    pub known: usize,
    /// Somebody goes on without the entries before this day.
    #[serde(default)]
    pub older_from: Option<String>,
    columns: Vec<Column>,
    rows: Vec<Row>,
    /// A person has chosen the day report without the patient's picture.
    #[serde(default)]
    pub without_picture: bool,
}

/// What the list shows.
#[derive(Clone, Default, Deserialize)]
#[serde(default, rename_all = "PascalCase")]
pub struct Filter {
    view: String,
    is_changed: bool,
    from: Option<String>,
    to: Option<String>,
    /// The name of a period, where one was chosen: `Today`, `Yesterday`, `This year`, `Last year`.
    period: Option<String>,
    boxes: Vec<String>,
    shows_notes: bool,
    pub audit: bool,
    pub super_family: bool,
    automatic: bool,
    search: String,
    teeth: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Column {
    name: String,
    heading: String,
    width: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Row {
    object_type: String,
    object_num: i64,
    /// The raw values that the page has made the cells of.
    #[serde(default)]
    seen: Map<String, Value>,
    cells: Vec<String>,
    #[serde(default)]
    note: String,
    #[serde(default)]
    color: String,
    #[serde(default)]
    ground: String,
}

/// The chart as it is stored, by kind and number.
pub struct Stored {
    rows: HashMap<(String, i64), Value>,
    /// The kinds of commlogs that the program writes itself, by their `DefNum`. With `true` also those that a user wrote count.
    automatic: HashMap<i64, bool>,
}

/// The kinds of commlogs that the program uses itself, by what their definition says.
const AUTOMATIC: [&str; 8] = ["APPT", "FIN", "RECALL", "MISC", "TEXT", "ODHQ", "REACT", "FHIR"];

fn bad(title: &str) -> Refusal {
    Refusal::new(StatusCode::BAD_REQUEST, "bad_request", title)
}

impl Stored {
    /// Of the answers of `getChartModule`, the newest first: their `ProgressNotes`, and the notes of procedures that came later.
    /// `kinds` are the definitions of the commlogs' kinds.
    pub fn new(answers: Vec<Value>, kinds: &[Value]) -> Option<Self> {
        let mut rows = HashMap::new();
        let mut late: HashMap<i64, Vec<Value>> = HashMap::new();
        for mut answer in answers {
            for notes in answer["ProcNotes"].as_array_mut().map(std::mem::take).unwrap_or_default() {
                late.entry(notes["ProcNum"].as_i64()?).or_default().extend(notes["Notes"].as_array().cloned().unwrap_or_default());
            }
            for row in answer["ProgressNotes"].as_array_mut().map(std::mem::take).unwrap_or_default() {
                rows.insert((row["ObjectType"].as_str()?.to_owned(), row["ObjectNum"].as_i64()?), row);
            }
        }
        for ((kind, number), row) in &mut rows {
            if let Some(more) = late.remove(number).filter(|_| kind == "Procedure") {
                let mut notes = row["Procedure"]["Notes"].as_array().cloned().unwrap_or_default();
                notes.extend(more);
                row["Procedure"]["Notes"] = notes.into();
            }
        }
        let automatic = kinds.iter().filter_map(|kind| {
            let used_for = kind["ItemValue"].as_str()?.to_uppercase();
            AUTOMATIC.contains(&used_for.as_str()).then_some((kind["DefNum"].as_i64()?, used_for == "FHIR"))
        });
        Some(Self { rows, automatic: automatic.collect() })
    }

    pub fn len(&self) -> usize {
        self.rows.len()
    }

    /// Whether the program wrote a commlog itself. Of such a one the page shows only the beginning.
    fn is_automatic(&self, row: &Value) -> bool {
        let commlog = &row["Commlog"];
        let by_program = commlog["CommSource"].as_str().is_some_and(|source| source != "User");
        commlog["CommType"].as_i64().and_then(|kind| self.automatic.get(&kind)).is_some_and(|also_by_users| by_program || *also_by_users)
    }

    /// The entries of the day report: what was completed that day, and what was completed and then made invalid.
    fn of_day(&self, day: &str) -> HashSet<(&str, i64)> {
        let is_done = |row: &Value| {
            let procedure = &row["Procedure"];
            row["Date"].as_str().is_some_and(|date| date.starts_with(day)) && (procedure["ProcStatus"] == "C" || is_invalid(row))
        };
        self.rows.iter().filter(|((kind, _), row)| kind == "Procedure" && is_done(row)).map(|((kind, number), _)| (kind.as_str(), *number)).collect()
    }
}

fn is_invalid(row: &Value) -> bool {
    row["Procedure"]["ProcStatus"] == "D" && row["Procedure"]["IsLocked"] == true
}

/// A member that has nothing to say is left out of the API's answer.
fn is_nothing(value: &Value) -> bool {
    match value {
        Value::Null | Value::Bool(false) => true,
        Value::Number(number) => number.as_f64() == Some(0.0),
        Value::String(text) => text.is_empty(),
        Value::Array(all) => all.is_empty(),
        _ => false,
    }
}

/// The ends of lines are the same, however they are written.
fn alike(text: &str) -> String {
    text.replace("\r\n", "\n").trim_end().to_owned()
}

fn is_same(one: &Value, other: &Value) -> bool {
    match (one, other) {
        _ if is_nothing(one) && is_nothing(other) => true,
        (Value::String(one), Value::String(other)) => alike(one) == alike(other),
        (Value::Number(one), Value::Number(other)) => one.as_f64().zip(other.as_f64()).is_some_and(|(one, other)| (one - other).abs() < 1e-6),
        (Value::Array(one), Value::Array(other)) => one.len() == other.len() && one.iter().zip(other).all(|(one, other)| is_same(one, other)),
        // Only the members that the page has sent: it takes no more than it shows.
        (Value::Object(one), Value::Object(other)) => one.iter().all(|(name, value)| is_same(value, other.get(name).unwrap_or(&Value::Null))),
        _ => one == other,
    }
}

/// The newest note of a procedure.
fn newest(row: &Value) -> Option<&Value> {
    let when = |note: &&Value| (note["EntryDateTime"].as_str().unwrap_or_default().to_owned(), note["ProcNoteNum"].as_i64());
    row["Procedure"]["Notes"].as_array()?.iter().max_by_key(when)
}

/// What a name among the raw values stands for in the record.
fn fact<'a>(row: &'a Value, name: &str) -> &'a Value {
    const NOTHING: &Value = &Value::Null;
    if row["ObjectType"] == "Procedure" && matches!(name, "Note" | "ProcNoteNum" | "IsSigned" | "IsSigned2" | "UserNum2") {
        return newest(row).map_or(NOTHING, |note| &note[name]);
    }
    if let Some(value) = row.get(name) {
        return value;
    }
    let parts = ["Procedure", "Appointment", "Commlog", "Task", "Email", "LabCase", "Rx", "Sheet", "EForm", "ChartLetter"];
    parts.iter().filter_map(|part| row.get(*part)).find_map(|part| part.get(name)).unwrap_or(NOTHING)
}

/// What a kind of entry is made of. These are compared whether the page names them or not.
fn needed(kind: &str) -> &'static [&'static str] {
    match kind {
        "Procedure" => &["Date", "CodeNum", "ProcStatus", "ToothNum", "Surf", "ProcFee", "Note"],
        "Appointment" => &["Date", "AptStatus", "ProcDescript", "Note"],
        "Commlog" => &["Date", "CommType", "Note"],
        "Task" => &["Date", "TaskStatus", "Note"],
        "Email" => &["Date", "Subject", "Note"],
        "LabCase" => &["Date", "LaboratoryName", "Note"],
        "Rx" => &["Date", "RxType", "Drug", "Disp", "Note"],
        _ => &["Date", "Description", "Note"],
    }
}

/// All texts of a record, for the cells that the page has put into words.
fn texts<'a>(value: &'a Value, all: &mut Vec<&'a str>) {
    match value {
        Value::String(text) if !text.trim().is_empty() => all.push(text),
        Value::Array(values) => values.iter().for_each(|value| texts(value, all)),
        Value::Object(members) => members.values().for_each(|value| texts(value, all)),
        _ => {}
    }
}

/// Whether a text is made of these pieces and no more than so many letters beside them.
fn is_made_of(text: &str, pieces: &[&str], beside: usize) -> bool {
    let mut left = alike(text);
    let mut pieces: Vec<_> = pieces.iter().map(|piece| alike(piece)).filter(|piece| piece.chars().count() > 3).collect();
    // The longest first, so that a short one doesn't take a part out of it.
    pieces.sort_by_key(|piece| std::cmp::Reverse(piece.len()));
    for piece in pieces {
        left = left.replacen(&piece, "", 1);
    }
    left.chars().count() <= beside
}

/// `01/05/2026` and `1/5/2026` are the same day.
fn without_zeros(text: &str) -> String {
    if text.contains('/') { text.split('/').map(|part| part.trim_start_matches('0')).collect::<Vec<_>>().join("/") } else { text.to_owned() }
}

/// `2:30p`.
fn clock(time: &str) -> Option<String> {
    let (hour, minute): (u32, &str) = (time.get(..2)?.parse().ok()?, time.get(3..5)?);
    Some(match (hour, minute) {
        (0, "00") => String::new(),
        _ => format!("{}:{minute}{}", (hour + 11) % 12 + 1, if hour < 12 { 'a' } else { 'p' }),
    })
}

/// A cell that follows from the record by a simple rule. None: it is in the page's words.
fn exact(name: &str, row: &Value, has_american_numbers: bool) -> Option<String> {
    let date = |name: &str| fact(row, name).as_str().filter(|date| *date > "1880").map_or_else(String::new, |date| day(Some(date)));
    let mark = |is_so: bool| if is_so { "X".to_owned() } else { String::new() };
    let is_procedure = row["ObjectType"] == "Procedure";
    Some(match name {
        "Date" => date("Date"),
        "Date TP" if is_procedure => date("DateTP"),
        "Date Entry" if is_procedure => date("DateEntryC"),
        "Time" => fact(row, "Time").as_str().and_then(clock).unwrap_or_default(),
        "Th" if has_american_numbers => fact(row, "ToothNum").as_str().unwrap_or_default().to_owned(),
        "Amount" if is_procedure => {
            let number = |name: &str| fact(row, name).as_f64().unwrap_or(0.0);
            let count = number("UnitQty") + number("BaseUnits");
            money(cents(number("ProcFee") * if count == 0.0 { 1.0 } else { count }), true)
        }
        "Amount" => String::new(),
        "Locked" => mark(fact(row, "IsLocked") == true),
        "HL7 Sent" => mark(fact(row, "IsHL7Sent") == true),
        "Attachment" => mark(fact(row, "AttachmentCount").as_i64().unwrap_or(0) > 0),
        _ => return None,
    })
}

fn is_status(cell: &str, row: &Value) -> bool {
    let status = fact(row, "ProcStatus").as_str().unwrap_or_default();
    let is_going_on = row["Procedure"]["MultiVisit"]["IsInProcess"] == true;
    cell == status || cell.is_empty() && status.is_empty() || cell == "Invalid" && is_invalid(row) || cell == "In Process" && is_going_on
}

/// Whether the note below an entry says what is stored.
fn is_note(shown: &str, row: &Value, audit: bool, is_automatic: bool) -> bool {
    let stored = fact(row, "Note").as_str().unwrap_or_default();
    let (shown, stored) = (alike(shown), alike(stored));
    if shown == stored {
        return true;
    }
    match row["ObjectType"].as_str().unwrap_or_default() {
        // Every version, each with a line of when, who and whether it is signed.
        "Procedure" if audit => is_every_part(&shown, &row["Procedure"]["Notes"], ""),
        // The description, then each reply.
        "Task" => is_every_part(&shown, &row["Task"]["Notes"], &stored),
        "Commlog" => is_automatic && shown == first_line(&stored),
        "Email" => shown == "Raw HTML Email" && row["Email"]["HtmlType"] == "RawHtml",
        _ => false,
    }
}

/// The beginning of an automatic commlog, just as the page shows it (`firstLine` in `web/src/modules/chart/rows.ts`).
fn first_line(note: &str) -> String {
    const LONGEST: usize = 38;
    // The page counts as JavaScript does.
    let length = |text: &str| text.encode_utf16().count();
    match note.split_once('\n') {
        Some((line, _)) if length(line) <= LONGEST => format!("{line}(...)"),
        _ if length(note) > LONGEST => format!("{}(...)", String::from_utf16_lossy(&note.encode_utf16().take(LONGEST).collect::<Vec<_>>())),
        _ => note.to_owned(),
    }
}

/// Whether all of these notes are in the text, and little else.
fn is_every_part(shown: &str, notes: &Value, first: &str) -> bool {
    let notes = notes.as_array().map(Vec::as_slice).unwrap_or_default();
    let pieces: Vec<String> = [first].into_iter().chain(notes.iter().filter_map(|note| note["Note"].as_str())).map(alike).collect();
    let mut left = shown.to_owned();
    for piece in pieces.iter().filter(|piece| !piece.is_empty()) {
        let Some(at) = left.find(piece.as_str()) else { return false };
        left.replace_range(at..at + piece.len(), "");
    }
    left.chars().count() <= OWN_WORDS * (pieces.len() + 1)
}

/// What decides how an entry is shown.
#[derive(Clone, Copy)]
struct How {
    shows_notes: bool,
    audit: bool,
    has_american_numbers: bool,
    is_automatic: bool,
}

/// What of an entry isn't as it is stored: names of columns and raw values, and never what stands there.
fn differences(row: &Row, stored: &Value, columns: &[Column], how: How) -> Vec<String> {
    let How { shows_notes, audit, has_american_numbers, is_automatic } = how;
    let mut what: Vec<String> = Vec::new();
    let mut add = |name: &str| {
        if !what.iter().any(|one| one == name) {
            what.push(name.to_owned());
        }
    };
    for (name, value) in &row.seen {
        if !is_same(value, fact(stored, name)) {
            add(name);
        }
    }
    for name in needed(&row.object_type) {
        if !is_same(row.seen.get(*name).unwrap_or(&Value::Null), fact(stored, name)) {
            add(name);
        }
    }
    let mut pieces = Vec::new();
    texts(stored, &mut pieces);
    for (column, cell) in columns.iter().zip(&row.cells) {
        let is_right = match exact(&column.name, stored, has_american_numbers) {
            Some(right) => without_zeros(cell) == without_zeros(&right),
            None if column.name == "Stat" => is_status(cell, stored),
            None if column.name == "Description" && row.object_type == "Procedure" => is_made_of(cell, &pieces, LONGEST_DESCRIPTION),
            None => is_made_of(cell, &pieces, OWN_WORDS),
        };
        if !is_right {
            add(&column.name);
        }
    }
    let is_cut = stored["IsNoteCut"] == true;
    let shown = if is_cut { row.note.trim_end().strip_suffix(CUT).unwrap_or(&row.note) } else { &row.note };
    if row.note.is_empty() {
        // Without notes the top of the paper says so.
        if shows_notes && !is_nothing(fact(stored, "Note")) {
            add("Note");
        }
    } else if !is_note(shown, stored, audit, is_automatic) {
        add("Note");
    }
    what
}

/// What the page puts below an e-mail that goes on.
const CUT: &str = "This e-mail goes on. Only its beginning is here.";

/// `#0000b4`.
fn color(text: &str) -> Option<Color> {
    let digits = text.strip_prefix('#').filter(|digits| digits.len() == 6 && digits.bytes().all(|byte| byte.is_ascii_hexdigit()))?;
    let [_, red, green, blue] = u32::from_str_radix(digits, 16).ok()?.to_be_bytes();
    Some(Color(red, green, blue))
}

/// What is ready to be drawn when everything fits.
pub struct Compared {
    pub columns: Vec<ChartColumn>,
    pub rows: Vec<ChartRow>,
    /// Entries of the chart that aren't on the paper.
    pub left_out: usize,
    /// Of the first procedure that has one.
    pub clinic: Option<i64>,
}

impl Wanted {
    /// Before anything is asked: whether it can be a chart at all.
    pub fn check(&self) -> Result<(), Refusal> {
        let is_date = |text: &str| text.len() == 10 && text.bytes().all(|byte| byte.is_ascii_digit() || byte == b'-');
        let dates =
            [&self.day, &self.older_from].into_iter().flatten().chain(self.filter.iter().flat_map(|filter| [&filter.from, &filter.to]).flatten());
        if self.pat_num <= 0 || !dates.into_iter().all(|date| is_date(date)) {
            return Err(bad("A number or a date of the chart isn't one."));
        }
        match self.kind {
            Kind::ProgressNotes if self.filter.is_none() => {
                return Err(bad("The progress notes need their `Filter`, as the paper says what it shows."));
            }
            Kind::HospitalDayReport if self.day.is_none() => return Err(bad("The day report needs its `Day`.")),
            _ => {}
        }
        let is_line = |text: &str, most: usize| text.chars().count() <= most && !text.contains(['\r', '\n']);
        let columns = (1..=40).contains(&self.columns.len()) && self.columns.iter().all(|one| is_line(&one.name, 60) && is_line(&one.heading, 60));
        let filter = self.filter.as_ref().is_none_or(|filter| {
            let words = [&filter.view, &filter.search].into_iter().chain(&filter.teeth).chain(&filter.period);
            words.into_iter().all(|text| is_line(text, LONGEST_WORDS)) && filter.boxes.iter().all(|one| BOXES.contains(&one.as_str()))
        });
        if !columns || !filter || self.rows.len() > MOST_ROWS || self.rows.iter().any(|row| row.cells.len() != self.columns.len()) {
            return Err(bad("The columns, entries or boxes of the chart aren't as they should be."));
        }
        if self.rows.iter().any(|row| [&row.color, &row.ground].into_iter().any(|one| !one.is_empty() && color(one).is_none())) {
            return Err(bad("A color of the chart isn't written as `#0000b4`."));
        }
        if self.rows.is_empty() {
            return Err(unable("nothing_to_print", "There are no entries to print."));
        }
        Ok(())
    }

    fn audit(&self) -> bool {
        self.filter.as_ref().is_some_and(|filter| filter.audit)
    }

    /// Compares each entry with the record it names. One difference, and there is no paper.
    pub fn compare(self, stored: &Stored, has_american_numbers: bool) -> Result<Compared, Refusal> {
        let procedures = self.rows.iter().filter(|row| row.object_type == "Procedure");
        let clinic_of = |row: &Row| stored.rows.get(&(row.object_type.clone(), row.object_num))?["ClinicNum"].as_i64();
        let clinic = procedures.filter_map(clinic_of).find(|clinic| *clinic > 0);
        let (audit, shows_notes) = (self.audit(), self.filter.as_ref().is_none_or(|filter| filter.shows_notes));
        let (mut changed, mut gone, mut named) = (Vec::new(), Vec::new(), HashSet::new());
        for row in &self.rows {
            let name = (row.object_type.clone(), row.object_num);
            let about = |what: Option<Vec<String>>| {
                let mut about = json!({ "ObjectType": row.object_type, "ObjectNum": row.object_num });
                if let Some(what) = what {
                    about["What"] = what.into();
                }
                about
            };
            if !named.insert(name.clone()) {
                return Err(bad("An entry is there twice."));
            }
            match stored.rows.get(&name) {
                None => gone.push(about(None)),
                Some(record) => {
                    let how = How { shows_notes, audit, has_american_numbers, is_automatic: stored.is_automatic(record) };
                    let what = differences(row, record, &self.columns, how);
                    if !what.is_empty() {
                        changed.push(about(Some(what)));
                    }
                }
            }
        }
        let mut new = stored.len().saturating_sub(self.known);
        if let (Kind::HospitalDayReport, Some(day)) = (self.kind, &self.day) {
            let of_day = stored.of_day(day);
            // All that was completed that day, whatever the boxes say, and nothing else.
            new = new.max(of_day.iter().filter(|(kind, number)| !named.contains(&((*kind).to_owned(), *number))).count());
            gone.extend(
                named
                    .iter()
                    .filter(|(kind, number)| !of_day.contains(&(kind.as_str(), *number)))
                    .map(|(kind, number)| json!({ "ObjectType": kind, "ObjectNum": number })),
            );
        }
        if !changed.is_empty() || !gone.is_empty() || new > 0 {
            let title = "The chart has changed while it was about to be printed.";
            let refusal = Refusal::new(StatusCode::CONFLICT, "chart_changed", title);
            return Err(refusal.with("Changed", Some(changed)).with("Gone", Some(gone)).with("New", Some(new)));
        }
        let columns = self.columns.into_iter().map(|one| ChartColumn {
            align: match one.name.as_str() {
                "Amount" => Align::Right,
                "Proc Code" => Align::Center,
                _ => Align::Left,
            },
            heading: one.heading,
            width: one.width,
        });
        let rows = self.rows.into_iter().map(|row| ChartRow {
            color: color(&row.color).unwrap_or(Color::BLACK),
            ground: color(&row.ground).filter(|ground| *ground != Color::WHITE),
            note: row.note,
            cells: row.cells,
        });
        let rows: Vec<_> = rows.collect();
        Ok(Compared { columns: columns.collect(), left_out: stored.len() - rows.len(), rows, clinic })
    }
}

impl Filter {
    /// What stands above the entries, where one begins to read: what is shown, and what isn't.
    pub fn lines(&self, shown: usize, left_out: usize, older_from: Option<&str>) -> Vec<String> {
        let mut lines = Vec::new();
        if !self.view.is_empty() {
            lines.push(format!("View: {}{}", self.view, if self.is_changed { ", changed" } else { "" }));
        }
        let date = |date: &Option<String>| date.as_deref().map(|date| day(Some(date)));
        let days = match (date(&self.from), date(&self.to)) {
            (None, None) => "All dates".into(),
            (Some(from), None) => format!("from {from}"),
            (None, Some(to)) => format!("to {to}"),
            (Some(from), Some(to)) => format!("from {from} to {to}"),
        };
        lines.push(match &self.period {
            Some(period) if !period.is_empty() => format!("{period} ({days})"),
            _ => days,
        });
        let names = |is_on: bool| BOXES.into_iter().filter(|name| self.boxes.iter().any(|one| one == name) == is_on).collect::<Vec<_>>().join(", ");
        for (words, names) in [("Shown", names(true)), ("Not shown", names(false))] {
            if !names.is_empty() {
                lines.push(format!("{words}: {names}"));
            }
        }
        if !self.search.trim().is_empty() {
            lines.push(format!("Only entries with the words: {}", self.search.trim()));
        }
        if !self.teeth.is_empty() {
            lines.push(format!("Only the teeth {}", self.teeth.join(", ")));
        }
        let words = [
            (!self.shows_notes, "Without the notes"),
            (!self.automatic, "Without automatic commlogs"),
            (self.audit, "With deleted entries and every version of each note"),
        ];
        lines.extend(words.into_iter().filter(|(is_so, _)| *is_so).map(|(_, words)| words.to_owned()));
        if let Some(from) = older_from {
            lines.push(format!("Older entries weren't loaded: nothing but procedures before {}", day(Some(from))));
        }
        lines.push(match left_out {
            0 => format!("All {shown} entries"),
            left_out => format!("{shown} of {} entries. {left_out} {} left out.", shown + left_out, if left_out == 1 { "is" } else { "are" }),
        });
        lines
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;

    /// The three entries of the description, as the API gives them.
    pub fn stored() -> Vec<Value> {
        vec![json!({
            "ProgressNotes": [
                { "ObjectType": "Procedure", "ObjectNum": 4471, "Date": "2026-12-11", "Procedure": { "CodeNum": 17, "ProcStatus": "C", "ToothNum": "14", "Surf": "MV",
                    "ProcFee": 212.4, "UnitQty": 1, "Notes": [
                        { "ProcNoteNum": 8000, "EntryDateTime": "2026-12-11T09:00:00-08:00", "Note": "An older version." },
                        { "ProcNoteNum": 9001, "EntryDateTime": "2026-12-11T10:00:00-08:00", "Note": "Made-up note.\r\nTwo tablets every six hours." },
                    ] } },
                { "ObjectType": "Commlog", "ObjectNum": 318, "Date": "2026-12-12", "Time": "09:10:00", "Note": "Asked for a later time.", "Commlog": { "CommType": 251 } },
                { "ObjectType": "Rx", "ObjectNum": 88, "Date": "2026-12-12", "Rx": { "RxType": "Rx", "Drug": "Sample drug 200 mg", "Disp": "20" } },
                { "ObjectType": "Procedure", "ObjectNum": 88, "Date": "2026-12-11", "Procedure": { "CodeNum": 18, "ProcStatus": "TP", "ProcFee": 10 } },
            ],
            "NotesNext": null,
        })]
    }

    /// 251 is a phone call, 252 what the program sends, 253 what comes by FHIR.
    pub fn kinds() -> Vec<Value> {
        [(251, ""), (252, "Text"), (253, "FHIR")].map(|(number, used_for)| json!({ "DefNum": number, "ItemValue": used_for })).into()
    }

    /// The body of the description.
    pub fn wanted() -> Value {
        let column = |name: &str, heading: &str, width: i32| json!({ "Name": name, "Heading": heading, "Width": width });
        json!({
            "PatNum": 912,
            "Kind": "ProgressNotes",
            "Filter": { "View": "Everything", "IsChanged": true, "From": "2026-01-01", "To": "2026-12-31", "Boxes": ["Commlog", "Rx", "Completed"], "ShowsNotes": true,
                "Audit": false, "SuperFamily": false, "Automatic": true, "Search": "", "Teeth": [] },
            "Known": 4,
            "OlderFrom": null,
            "Columns": [column("Date", "Date", 72), column("Th", "Th", 27), column("Surf", "Surf", 46), column("Description", "Description", 300), column("Stat", "Stat", 50),
                column("Amount", "Amount", 54), column("Proc Code", "Code", 64)],
            "Rows": [
                { "ObjectType": "Procedure", "ObjectNum": 4471,
                  "Seen": { "Date": "2026-12-11", "CodeNum": 17, "ProcStatus": "C", "ToothNum": "14", "Surf": "MV", "ProcFee": 212.4, "UnitQty": 1, "ProcNoteNum": 9001,
                      "Note": "Made-up note.\nTwo tablets every six hours." },
                  "Cells": ["12/11/2026", "14", "MB5", "Sample filling", "C", "212.40", "EX001"], "Note": "Made-up note.\nTwo tablets every six hours.", "Color": "#0000b4" },
                { "ObjectType": "Commlog", "ObjectNum": 318, "Seen": { "Date": "2026-12-12", "Time": "09:10:00", "CommType": 251, "Note": "Asked for a later time." },
                  "Cells": ["12/12/2026", "", "", "Comm - Sample type", "", "", ""], "Note": "Asked for a later time.", "Color": "#000000" },
                { "ObjectType": "Rx", "ObjectNum": 88, "Seen": { "Date": "2026-12-12", "RxType": "Rx", "Drug": "Sample drug 200 mg", "Disp": "20", "Note": "" },
                  "Cells": ["12/12/2026", "", "", "Rx - Sample drug 200 mg - #20", "", "", ""], "Note": "", "Color": "#7a3e00" },
            ],
        })
    }

    fn compare(wanted: Value) -> Result<Compared, Value> {
        let wanted: Wanted = serde_json::from_value(wanted).expect("as the page sends it");
        wanted
            .check()
            .and_then(|()| wanted.compare(&Stored::new(stored(), &kinds()).expect("as the API writes it"), true))
            .map_err(|refusal| refusal.told())
    }

    #[test]
    fn what_is_stored_is_printed_and_what_is_left_out_is_counted() {
        let good = compare(wanted()).unwrap_or_else(|why| panic!("{why}"));
        assert_eq!((good.rows.len(), good.left_out), (3, 1));
        assert_eq!(good.rows[0].color, Color(0, 0, 180));
    }

    #[test]
    fn nothing_else_is_printed_under_a_patients_name() {
        let change = |change: &dyn Fn(&mut Value)| {
            let mut wanted = wanted();
            change(&mut wanted);
            compare(wanted).err().expect("no paper")
        };
        let what = |refusal: &Value| refusal["Changed"][0]["What"].clone();
        let note = change(&|one| one["Rows"][0]["Note"] = json!("Another note.\nFour tablets every six hours."));
        assert_eq!((&note["code"], what(&note)), (&json!("chart_changed"), json!(["Note"])));
        assert!(!note.to_string().contains("tablets"), "the refusal has no texts");
        // The page has an older version, or says that it has.
        assert_eq!(what(&change(&|one| one["Rows"][0]["Seen"]["ProcNoteNum"] = json!(8000))), json!(["ProcNoteNum"]));
        assert_eq!(what(&change(&|one| one["Rows"][0]["Cells"][5] = json!("2,120.40"))), json!(["Amount"]));
        assert_eq!(what(&change(&|one| one["Rows"][0]["Cells"][4] = json!("EO"))), json!(["Stat"]));
        assert_eq!(what(&change(&|one| one["Rows"][0]["Cells"][0] = json!("12/11/2025"))), json!(["Date"]));
        assert_eq!(what(&change(&|one| one["Rows"][2]["Cells"][3] = json!("x".repeat(200)))), json!(["Description"]));
        // What the page leaves out of the raw values counts as empty.
        assert_eq!(what(&change(&|one| drop(one["Rows"][2]["Seen"].as_object_mut().map(|seen| seen.remove("Drug"))))), json!(["Drug"]));
        // A note that isn't on the paper though notes are shown.
        assert_eq!(what(&change(&|one| one["Rows"][1]["Note"] = json!(""))), json!(["Note"]));
        let gone = change(&|one| one["Rows"][1]["ObjectNum"] = json!(5));
        assert_eq!(gone["Gone"], json!([{ "ObjectType": "Commlog", "ObjectNum": 5 }]));
        assert_eq!(change(&|one| one["Known"] = json!(2))["New"], 2);
        assert_eq!(change(&|one| one["Rows"][1] = one["Rows"][0].clone())["code"], "bad_request");
        assert_eq!(change(&|one| one["Filter"] = Value::Null)["code"], "bad_request");
        assert_eq!(change(&|one| one["Filter"]["Boxes"] = json!(["Something"]))["code"], "bad_request");
        assert_eq!(change(&|one| one["Rows"][0]["Ground"] = json!("yellow"))["code"], "bad_request");
        assert_eq!(change(&|one| one["Rows"] = json!([]))["code"], "nothing_to_print");
    }

    #[test]
    fn the_day_report_has_all_of_its_day_and_nothing_else() {
        let of_day = |rows: &[usize]| {
            let mut wanted = wanted();
            let all = wanted["Rows"].as_array().expect("rows").clone();
            (wanted["Kind"], wanted["Day"], wanted["Filter"]) = (json!("HospitalDayReport"), json!("2026-12-11"), Value::Null);
            wanted["Rows"] = rows.iter().map(|at| all[*at].clone()).collect();
            compare(wanted)
        };
        assert_eq!(of_day(&[0]).unwrap_or_else(|why| panic!("{why}")).rows.len(), 1);
        assert_eq!(of_day(&[0, 1]).err().expect("no paper")["Gone"][0]["ObjectType"], "Commlog");
        assert_eq!(of_day(&[1]).err().expect("no paper")["New"], 1, "the procedure of that day is missing");
    }

    #[test]
    fn notes_in_several_parts_are_all_there() {
        let task = json!({ "ObjectType": "Task", "ObjectNum": 1, "Note": "Call the laboratory.", "Task": { "Notes": [{ "TaskNoteNum": 1, "Note": "Done at noon." }, { "TaskNoteNum": 2, "Note": "Thanks." }] } });
        assert!(is_note("anna - Call the laboratory.\n==anna - 1/5/2026 - Done at noon.\n==bob - 1/6/2026 - Thanks.", &task, false, false));
        assert!(!is_note("anna - Call the laboratory.\n==anna - 1/5/2026 - Done at noon.", &task, false, false), "a reply is missing");
        assert!(
            !is_note(&format!("anna - Call the laboratory.\n{}\nDone at noon.\nThanks.", "x".repeat(500)), &task, false, false),
            "there is more than was stored"
        );
        let procedure = &stored()[0]["ProgressNotes"][0];
        let both = "12/11/2026 anna\nMade-up note.\nTwo tablets every six hours.\n-----\n12/11/2026 anna\nAn older version.";
        assert!(is_note(both, procedure, true, false) && !is_note(both, procedure, false, false));
    }

    /// The two notes that are shorter on purpose, by exactly these rules.
    #[test]
    fn a_short_note_is_the_first_line_of_an_automatic_commlog_or_a_raw_email() {
        let stored = Stored::new(Vec::new(), &kinds()).expect("no entries");
        let commlog = |kind: i64, source: Value, note: &str| json!({ "ObjectType": "Commlog", "ObjectNum": 1, "Note": note, "Commlog": { "CommType": kind, "CommSource": source } });
        let fits = |shown: &str, row: &Value| is_note(shown, row, false, stored.is_automatic(row));
        let long = "x".repeat(40);
        for (shown, note) in [("Sent(...)", "Sent\r\nall of it"), (&*format!("{}(...)", "x".repeat(38)), &*long), ("Sent", "Sent")] {
            assert!(fits(shown, &commlog(252, json!("ApptReminder"), note)), "{shown}");
        }
        for (shown, note) in [
            ("Sent all(...)", "Sent\nall of it"),
            ("Sen(...)", "Sent\nall of it"),
            ("Sent(...)", "Sent"),
            (&*format!("{}(...)", "x".repeat(37)), &*long),
        ] {
            assert!(!fits(shown, &commlog(252, json!("ApptReminder"), note)), "{shown}");
        }
        // One that somebody wrote is there whole, whatever its kind.
        assert!(
            !fits("Sent(...)", &commlog(252, json!("User"), "Sent\nall of it")) && !fits("Sent(...)", &commlog(252, Value::Null, "Sent\nall of it"))
        );
        assert!(!fits("Sent(...)", &commlog(251, json!("ApptReminder"), "Sent\nall of it")));
        assert!(fits("Sent(...)", &commlog(253, json!("User"), "Sent\nall of it")));
        let email = |kind: &str| json!({ "ObjectType": "Email", "ObjectNum": 1, "Note": "<b>x</b>", "Email": { "HtmlType": kind } });
        assert!(fits("Raw HTML Email", &email("RawHtml")) && !fits("Raw HTML Email", &email("Html")));
    }

    #[test]
    fn the_top_says_what_is_left_out() {
        let filter: Filter = serde_json::from_value(wanted()["Filter"].clone()).expect("a filter");
        assert_eq!(
            filter.lines(3, 228, Some("2024-03-14")),
            [
                "View: Everything, changed",
                "from 1/1/2026 to 12/31/2026",
                "Shown: Commlog, Rx, Completed",
                "Not shown: Appointments, Family, Super Family, Tasks, Email, Lab Cases, Sheets, Treat Plan, Existing, Referred, Conditions",
                "Older entries weren't loaded: nothing but procedures before 3/14/2024",
                "3 of 231 entries. 228 are left out.",
            ]
        );
        let bare = Filter { search: " crown night ".into(), teeth: vec!["3".into(), "14".into()], audit: true, ..Filter::default() };
        let lines = bare.lines(5, 0, None);
        for line in [
            "All dates",
            "Only entries with the words: crown night",
            "Only the teeth 3, 14",
            "Without the notes",
            "Without automatic commlogs",
            "All 5 entries",
        ] {
            assert!(lines.iter().any(|one| one == line), "{line}");
        }
    }

    #[test]
    fn times_and_colors() {
        for (time, shown) in [("14:30:00", "2:30p"), ("09:10:00", "9:10a"), ("00:00:00", ""), ("12:00:00", "12:00p"), ("00:15:00", "12:15a")] {
            assert_eq!(clock(time).as_deref(), Some(shown));
        }
        assert_eq!((color("#7a3e00"), color("red"), color("#12345")), (Some(Color(122, 62, 0)), None, None));
    }
}
