// SPDX-License-Identifier: AGPL-3.0-or-later
//! What stands on the page of a perio exam, of the API's answers: the rules of `ContrPerio` in the Windows app. The page's own chart has them in
//! `web/src/modules/perio`, and both must say the same.

use super::deposit::day;
use paper::{COLUMNS, Color, PROBING_ROWS, PerioCell, PerioMark, PerioPage, PerioRow, SHORT_ROWS};
use serde::Deserialize;

/// The answer of `getPerioChart`.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct PerioChart {
    /// By date, then by number.
    exams: Vec<Exam>,
    #[serde(default)]
    implant_teeth: Vec<usize>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Exam {
    perio_exam_num: i64,
    exam_date: Option<String>,
    #[serde(default)]
    measures: Vec<Reading>,
    #[serde(default)]
    skipped_teeth: Vec<usize>,
}

/// What was read at one tooth. -1 or left out: not measured.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Reading {
    sequence_type: String,
    int_tooth: usize,
    #[serde(default = "none")]
    tooth_value: i32,
    #[serde(default = "none", rename = "MBvalue")]
    mb: i32,
    #[serde(default = "none", rename = "Bvalue")]
    b: i32,
    #[serde(default = "none", rename = "DBvalue")]
    db: i32,
    #[serde(default = "none", rename = "MLvalue")]
    ml: i32,
    #[serde(default = "none", rename = "Lvalue")]
    l: i32,
    #[serde(default = "none", rename = "DLvalue")]
    dl: i32,
}

fn none() -> i32 {
    -1
}

/// From what number on each kind is red; of MGJ and attached gingiva, from it downwards.
#[derive(Default)]
pub struct Limits {
    pub probing: i32,
    pub mgj: i32,
    pub margin: i32,
    pub cal: i32,
    pub furcation: i32,
    pub mobility: i32,
    /// None: it is never red, and isn't counted.
    pub attached: Option<i32>,
}

/// What the practice has set, and what the person wants to see.
pub struct Choices {
    pub limits: Limits,
    pub uses_recession: bool,
    /// 0 to 3: universal, FDI, Haderup, Palmer.
    pub numbering: i32,
    /// Of plaque, calculus, bleeding, suppuration.
    pub colors: [Color; 4],
    /// Gray numbers of earlier exams where this one has none.
    pub with_previous: bool,
    /// Rows of probing of earlier exams. Only with the former.
    pub with_previous_probing: bool,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Kind {
    Mobility,
    Furcation,
    Cal,
    Margin,
    Attached,
    Mgj,
    Probing,
}

use Kind::{Attached, Cal, Furcation, Margin, Mgj, Mobility, Probing};

/// The rows of each section from the teeth outward. The palate has no MGJ.
const ROWS: [&[Kind]; 4] = [
    &[Mobility, Furcation, Cal, Margin, Attached, Mgj],
    &[Furcation, Cal, Margin],
    &[Furcation, Cal, Margin, Attached, Mgj],
    &[Mobility, Furcation, Cal, Margin, Attached, Mgj],
];

type Numbers = [[Option<i32>; COLUMNS]; 4];

/// The numbers of an exam by kind, section and column, as they are stored: a margin above the enamel is 100 and the millimeters.
#[derive(Clone, Default)]
struct Chart {
    numbers: Vec<(Kind, Numbers)>,
    marks: Vec<(usize, usize, i32)>,
}

impl Chart {
    fn at(&self, kind: Kind, section: usize, column: usize) -> Option<i32> {
        let stored = |kind| self.numbers.iter().find(|(one, _)| *one == kind).and_then(|(_, all)| all[section][column]);
        match kind {
            Cal => Some(signed(stored(Margin)?) + stored(Probing)?),
            Attached if ROWS[section].contains(&Mgj) => Some(stored(Mgj)? - stored(Probing)?),
            Attached => None,
            kind => stored(kind),
        }
    }

    fn set(&mut self, kind: Kind, section: usize, column: usize, number: Option<i32>) {
        if kind != Probing && !ROWS[section].contains(&kind) {
            return;
        }
        if !self.numbers.iter().any(|(one, _)| *one == kind) {
            self.numbers.push((kind, [[None; COLUMNS]; 4]));
        }
        if let Some((_, all)) = self.numbers.iter_mut().find(|(one, _)| *one == kind) {
            all[section][column] = number;
        }
    }

    fn read(&mut self, readings: &[Reading], takes: impl Fn(&str) -> bool) {
        for reading in readings.iter().filter(|reading| (1..=32).contains(&reading.int_tooth) && takes(&reading.sequence_type)) {
            let kind = match reading.sequence_type.as_str() {
                "Mobility" => {
                    let (section, column) = place(reading.int_tooth, true, 1);
                    self.set(Mobility, section, column, Some(reading.tooth_value).filter(|number| *number >= 0));
                    continue;
                }
                "Furcation" => Furcation,
                "GingMargin" => Margin,
                "MGJ" => Mgj,
                "Probing" => Probing,
                "BleedSupPlaqCalc" => {
                    self.marks.extend(reading.sites().into_iter().filter(|(.., marks)| *marks > 0));
                    continue;
                }
                _ => continue,
            };
            for (section, column, number) in reading.sites() {
                self.set(kind, section, column, Some(number).filter(|number| *number >= 0));
            }
        }
    }

    fn marks_at(&self, section: usize, column: usize) -> i32 {
        self.marks.iter().filter(|(at, of, _)| (*at, *of) == (section, column)).fold(0, |all, (.., marks)| all | marks)
    }
}

impl Reading {
    /// Section, column and number of the six sites.
    fn sites(&self) -> [(usize, usize, i32); 6] {
        // On the patient's right the distal site is the left one.
        let is_right = self.int_tooth <= 8 || self.int_tooth >= 25;
        let site = |is_facial: bool, at: usize, number: i32| {
            let (section, column) = place(self.int_tooth, is_facial, at);
            (section, column, number)
        };
        let (mesial, distal) = if is_right { (2, 0) } else { (0, 2) };
        [
            site(true, mesial, self.mb),
            site(true, 1, self.b),
            site(true, distal, self.db),
            site(false, mesial, self.ml),
            site(false, 1, self.l),
            site(false, distal, self.dl),
        ]
    }
}

/// The section and the column of one of a tooth's three places on a side.
fn place(tooth: usize, is_facial: bool, at: usize) -> (usize, usize) {
    match (tooth <= 16, is_facial) {
        (true, true) => (0, (tooth - 1) * 3 + at),
        (true, false) => (1, (tooth - 1) * 3 + at),
        (false, false) => (2, (32 - tooth) * 3 + at),
        (false, true) => (3, (32 - tooth) * 3 + at),
    }
}

/// 102 is 2 mm above the enamel: -2.
fn signed(number: i32) -> i32 {
    if number > 100 { 100 - number } else { number }
}

fn is_red(kind: Kind, number: i32, limits: &Limits) -> bool {
    let number = signed(number);
    match kind {
        Mobility => number >= limits.mobility,
        Furcation => number >= limits.furcation,
        Cal => number >= limits.cal,
        Margin => number >= limits.margin,
        Probing => number >= limits.probing,
        Mgj => number <= limits.mgj,
        Attached => limits.attached.is_some_and(|limit| number <= limit),
    }
}

/// A tooth's name in the practice's numbering (`Tooth.Display`).
pub fn name_of(tooth: usize, numbering: i32) -> String {
    let from_middle = match tooth {
        1..=8 => 9 - tooth,
        9..=16 => tooth - 8,
        17..=24 => 25 - tooth,
        _ => tooth - 24,
    };
    let (is_above, is_right) = (tooth <= 16, tooth <= 8 || tooth >= 25);
    match numbering {
        1 => {
            let quarter = match (is_above, is_right) {
                (true, true) => 1,
                (true, false) => 2,
                (false, false) => 3,
                (false, true) => 4,
            };
            format!("{quarter}{from_middle}")
        }
        2 => {
            let sign = if is_above { '+' } else { '-' };
            if is_right { format!("{from_middle}{sign}") } else { format!("{sign}{from_middle}") }
        }
        3 => from_middle.to_string(),
        _ => tooth.to_string(),
    }
}

fn cell(kind: Kind, number: Option<i32>, is_old: bool, limits: &Limits) -> PerioCell {
    let Some(number) = number else { return PerioCell::default() };
    let text = signed(number).to_string();
    let text = if kind == Margin { text.replace('-', "+") } else { text };
    PerioCell { text, is_red: is_red(kind, number, limits), is_old, marks: [None; 4] }
}

/// Fills the page. None: the exam isn't there. `practice` is the clinic's or the practice's name, `patient` the patient's line.
pub fn fill(chart: &PerioChart, exam: i64, choices: &Choices, [practice, patient, today]: [String; 3]) -> Option<PerioPage> {
    let at = chart.exams.iter().position(|one| one.perio_exam_num == exam)?;
    let (shown, before) = (&chart.exams[at], &chart.exams[..at]);
    let limits = &choices.limits;
    let mut now = Chart::default();
    now.read(&shown.measures, |_| true);
    // The last earlier exam with a reading of a tooth counts for all its sites, the empty ones too.
    let mut old = Chart::default();
    if choices.with_previous {
        before.iter().for_each(|exam| old.read(&exam.measures, |kind| !matches!(kind, "Probing" | "BleedSupPlaqCalc")));
    }
    let skip = if choices.with_previous && choices.with_previous_probing { before.len().saturating_sub(PROBING_ROWS - 1) } else { before.len() };
    let earlier: Vec<_> = before[skip..]
        .iter()
        .map(|exam| {
            let mut chart = Chart::default();
            chart.read(&exam.measures, |kind| matches!(kind, "Probing" | "BleedSupPlaqCalc"));
            (day(exam.exam_date.as_deref()), chart)
        })
        .collect();

    let has_margin_above = (0..4).any(|section| (0..COLUMNS).any(|column| now.at(Margin, section, column).is_some_and(|number| number > 100)));
    let is_recession = choices.uses_recession && !has_margin_above;
    let label = |kind| match kind {
        Mobility => "Mobility",
        Furcation => "Furc",
        Cal => "auto CAL",
        Margin if is_recession => "Recession",
        Margin => "Ging Marg",
        Attached => "auto Att Ging",
        Mgj => "MGJ",
        Probing => "",
    };
    let probing = |chart: &Chart, section: usize, is_old: bool| {
        let one = |column| {
            let marks = chart.marks_at(section, column);
            // Plaque, calculus, bleeding, suppuration.
            let bits = [4, 8, 1, 2];
            let marks = std::array::from_fn(|at| (marks & bits[at] != 0).then_some(choices.colors[at]));
            PerioCell { marks, ..cell(Probing, chart.at(Probing, section, column), is_old, limits) }
        };
        (0..COLUMNS).map(one).collect()
    };
    let section = |section: usize| {
        debug_assert_eq!(ROWS[section].len(), SHORT_ROWS[section]);
        let short = ROWS[section].iter().map(|kind| {
            let one = |column| match now.at(*kind, section, column) {
                None if !matches!(kind, Cal | Attached) => cell(*kind, old.at(*kind, section, column), true, limits),
                number => cell(*kind, number, false, limits),
            };
            PerioRow { label: label(*kind).into(), cells: (0..COLUMNS).map(one).collect() }
        });
        let before = earlier.iter().map(|(date, chart)| PerioRow { label: date.clone(), cells: probing(chart, section, true) });
        let own = PerioRow { label: day(shown.exam_date.as_deref()), cells: probing(&now, section, false) };
        short.chain(before).chain([own]).collect()
    };

    let index = |bit: i32| {
        let marked = (0..4).flat_map(|section| (0..COLUMNS).map(move |column| (section, column)));
        let marked = marked.filter(|(section, column)| now.marks_at(*section, *column) & bit != 0).count();
        match 32_usize.saturating_sub(shown.skipped_teeth.len()) * 6 {
            _ if marked == 0 => "0".into(),
            0 => String::new(),
            all => (100 * marked / all).to_string(),
        }
    };
    let red_teeth = |kind: Kind| {
        let mut teeth: Vec<String> = Vec::new();
        for section in 0..4 {
            for column in 0..COLUMNS {
                if now.at(kind, section, column).is_some_and(|number| is_red(kind, number, limits)) {
                    let tooth = if section < 2 { column / 3 + 1 } else { 32 - column / 3 };
                    let name = name_of(tooth, choices.numbering);
                    if !teeth.contains(&name) {
                        teeth.push(name);
                    }
                }
            }
        }
        if teeth.is_empty() { "none".into() } else { teeth.join(",") }
    };
    let [plaque, calculus, bleeding, suppuration] = choices.colors;
    let mut below = vec![
        (Some((PerioMark::Plaque, plaque)), format!("Plaque Index: {} %", index(4))),
        (Some((PerioMark::Calculus, calculus)), format!("Calculus Index: {} %", index(8))),
        (Some((PerioMark::Bleeding, bleeding)), format!("Bleeding Index: {} %", index(1))),
        (Some((PerioMark::Suppuration, suppuration)), format!("Suppuration Index: {} %", index(2))),
        (None, format!("Teeth with Probing greater than or equal to {} mm: {}", limits.probing, red_teeth(Probing))),
        (None, format!("Teeth with MGJ less than or equal to {} mm: {}", limits.mgj, red_teeth(Mgj))),
        (
            None,
            format!(
                "Teeth with {} greater than or equal to {} mm: {}",
                if is_recession { "Recession" } else { "Gingival Margin" },
                limits.margin,
                red_teeth(Margin)
            ),
        ),
        (None, format!("Teeth with CAL greater than or equal to {} mm: {}", limits.cal, red_teeth(Cal))),
        (None, format!("Teeth with Furcations greater than or equal to class {}: {}", limits.furcation, red_teeth(Furcation))),
        (None, format!("Teeth with Mobility greater than or equal to {}: {}", limits.mobility, red_teeth(Mobility))),
    ];
    if let Some(limit) = limits.attached {
        below.push((None, format!("Teeth with Att Ging less than or equal to {limit} mm: {}", red_teeth(Attached))));
    }
    let tooth = |tooth| format!("{}{}", name_of(tooth, choices.numbering), if chart.implant_teeth.contains(&tooth) { "i" } else { "" });
    Some(PerioPage {
        heading: ["Periodontal Charting".into(), practice, patient, today],
        teeth: (1..=32).map(tooth).collect(),
        skipped: shown.skipped_teeth.clone(),
        sections: std::array::from_fn(section),
        below,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn choices() -> Choices {
        Choices {
            limits: Limits { probing: 4, mgj: 3, margin: 3, cal: 5, furcation: 2, mobility: 1, attached: None },
            uses_recession: true,
            numbering: 0,
            colors: [Color(1, 0, 0), Color(2, 0, 0), Color(3, 0, 0), Color(4, 0, 0)],
            with_previous: true,
            with_previous_probing: true,
        }
    }

    fn page(exams: &Value, choices: &Choices) -> PerioPage {
        let chart: PerioChart = serde_json::from_value(json!({ "Exams": exams, "ImplantTeeth": [3] })).expect("as the API writes it");
        fill(&chart, 2, choices, ["Example Dental".into(), "Maria Muster".into(), "1/5/2026".into()]).expect("the exam")
    }

    fn exams() -> Value {
        json!([
            { "PerioExamNum": 1, "ExamDate": "2025-01-05", "Measures": [
                { "SequenceType": "Probing", "IntTooth": 1, "DBvalue": 6, "Bvalue": 2, "MBvalue": 3 },
                { "SequenceType": "Mobility", "IntTooth": 30, "ToothValue": 1 },
                { "SequenceType": "GingMargin", "IntTooth": 9, "MBvalue": 1 },
            ] },
            { "PerioExamNum": 2, "ExamDate": "2026-01-05", "SkippedTeeth": [16, 17], "Measures": [
                { "SequenceType": "Probing", "IntTooth": 1, "DBvalue": 4, "Bvalue": 3, "MBvalue": 3, "DLvalue": 12 },
                { "SequenceType": "GingMargin", "IntTooth": 1, "DBvalue": 2, "Bvalue": 102 },
                { "SequenceType": "MGJ", "IntTooth": 1, "DBvalue": 6 },
                { "SequenceType": "Probing", "IntTooth": 32, "MBvalue": 5, "DLvalue": 4 },
                { "SequenceType": "BleedSupPlaqCalc", "IntTooth": 1, "DBvalue": 5, "Bvalue": 1 },
            ] },
            { "PerioExamNum": 3, "ExamDate": "2027-01-05", "Measures": [{ "SequenceType": "Probing", "IntTooth": 1, "DBvalue": 9 }] },
        ])
    }

    #[test]
    fn each_number_stands_at_its_site() {
        let page = page(&exams(), &choices());
        let row = |section: usize, label: &str| page.sections[section].iter().find(|row| row.label == label).unwrap_or_else(|| panic!("no {label}"));
        let probing = row(0, "1/5/2026");
        assert_eq!(probing.cells[..3].iter().map(|cell| (&*cell.text, cell.is_red)).collect::<Vec<_>>(), [("4", true), ("3", false), ("3", false)]);
        assert_eq!(probing.cells[0].marks, [Some(Color(1, 0, 0)), None, Some(Color(3, 0, 0)), None]);
        assert_eq!(row(1, "1/5/2026").cells[0].text, "12", "distal lingual");
        // Tooth 32 is at the left below; its mesial side is the right one.
        assert_eq!((&*row(3, "1/5/2026").cells[2].text, &*row(2, "1/5/2026").cells[0].text), ("5", "4"));
        assert_eq!((&*row(0, "auto CAL").cells[0].text, &*row(0, "auto CAL").cells[1].text), ("6", "1"));
        assert_eq!((&*row(0, "auto Att Ging").cells[0].text, &*row(0, "MGJ").cells[0].text), ("2", "6"));
        assert_eq!(row(0, "Ging Marg").cells[1].text, "+2", "above the enamel, so it isn't called recession");
        assert_eq!((&*page.teeth[2], &*page.teeth[3]), ("3i", "4"));
    }

    #[test]
    fn earlier_exams_are_gray_and_later_ones_are_not_there() {
        let all = page(&exams(), &choices());
        let labels: Vec<_> = all.sections[0].iter().map(|row| row.label.as_str()).collect();
        assert_eq!(labels[6..], ["1/5/2025", "1/5/2026"]);
        let old = &all.sections[0][6].cells[0];
        assert_eq!((&*old.text, old.is_old, old.is_red), ("6", true, true));
        let mobility = &all.sections[3][0].cells[7];
        assert_eq!((&*mobility.text, mobility.is_old), ("1", true), "tooth 30, in the middle");
        assert_eq!(all.sections[0][3].cells[24].text, "1", "tooth 9, mesial is at its left");

        let only_gray = page(&exams(), &Choices { with_previous_probing: false, ..choices() });
        assert_eq!((only_gray.sections[0].len(), &*only_gray.sections[3][0].cells[7].text), (7, "1"));
        let alone = page(&exams(), &Choices { with_previous: false, ..choices() });
        assert_eq!((alone.sections[0].len(), &*alone.sections[3][0].cells[7].text), (7, ""));
    }

    #[test]
    fn at_most_six_rows_of_probing() {
        let mut many: Vec<Value> =
            (0..8).map(|at| json!({ "PerioExamNum": 100 + at, "ExamDate": format!("2025-01-1{at}"), "Measures": [] })).collect();
        many.push(json!({ "PerioExamNum": 2, "ExamDate": "2026-01-05", "Measures": [] }));
        let page = page(&many.into(), &choices());
        assert_eq!((page.sections[0].len(), &*page.sections[0][6].label), (12, "1/13/2025"));
    }

    #[test]
    fn what_stands_below() {
        let text = |page: &PerioPage| page.below.iter().map(|(_, text)| text.clone()).collect::<Vec<_>>();
        let page_of = |choices: &Choices| text(&page(&exams(), choices));
        assert_eq!(
            page_of(&choices()),
            [
                "Plaque Index: 0 %",
                "Calculus Index: 0 %",
                "Bleeding Index: 1 %",
                "Suppuration Index: 0 %",
                "Teeth with Probing greater than or equal to 4 mm: 1,32",
                "Teeth with MGJ less than or equal to 3 mm: none",
                "Teeth with Gingival Margin greater than or equal to 3 mm: none",
                "Teeth with CAL greater than or equal to 5 mm: 1",
                "Teeth with Furcations greater than or equal to class 2: none",
                "Teeth with Mobility greater than or equal to 1: none",
            ]
        );
        let limits = Limits { attached: Some(2), ..choices().limits };
        let last = page_of(&Choices { limits, numbering: 1, ..choices() });
        assert_eq!(last.last().map(String::as_str), Some("Teeth with Att Ging less than or equal to 2 mm: 18"));
    }

    #[test]
    fn teeth_have_the_practices_names() {
        let names = |numbering| [1, 8, 9, 16, 17, 24, 25, 32].map(|tooth| name_of(tooth, numbering));
        assert_eq!(names(0), ["1", "8", "9", "16", "17", "24", "25", "32"]);
        assert_eq!(names(1), ["18", "11", "21", "28", "38", "31", "41", "48"]);
        assert_eq!(names(2), ["8+", "1+", "+1", "+8", "-8", "-1", "1-", "8-"]);
        assert_eq!(names(3), ["8", "1", "1", "8", "8", "1", "1", "8"]);
    }
}
