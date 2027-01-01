// SPDX-License-Identifier: AGPL-3.0-or-later
//! The account by date of service on paper, of the API's answers: the rules of `ServiceDateViewGrid` and `FormRpServiceDateView` in the Windows app. The page has
//! them in `web/src/app/service-dates.ts`, and both must say the same. Which rows there are, their order and every amount are the API's.

use super::{
    deposit::{cents, day, money},
    perio,
};
use paper::{Align, Color, Column, Content, Field, Font, Grid, Growth, Layout, Prescribed, Row};
use serde::Deserialize;

/// The page on its side, and how far the table may reach.
const PAGE: (i32, i32) = (1100, 850);
const WIDE: i32 = 1000;
/// Where the title stands, whose it is, the day, and the table.
const TOPS: [i32; 4] = [40, 62, 80, 105];

/// The columns that show until a practice chooses others, each with its usual width. `Clinic` is there to be chosen.
const USUAL: [(&str, i32); 10] = [
    ("Service Date", 90),
    ("Trans Date", 80),
    ("Patient", 150),
    ("Reference", 220),
    ("Charge", 80),
    ("Production", 80),
    ("Prov", 80),
    ("InsBal", 80),
    ("AcctBal", 80),
    ("Clinic", 80),
];

/// The answer of `getAccountModule` with the part `ServiceDateView`.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Account {
    pat_num: i64,
    is_family: bool,
    family: Family,
    service_date_view: View,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Family {
    members: Vec<Member>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Member {
    pat_num: i64,
    #[serde(default)]
    l_name: String,
    #[serde(default)]
    f_name: String,
    #[serde(default)]
    middle_i: String,
    #[serde(default)]
    preferred: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct View {
    items: Vec<Item>,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Deserialize)]
enum Kind {
    Procedure,
    Attached,
    Unattached,
    DayTotal,
    OverallTotal,
    BalanceForward,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Item {
    row_type: Kind,
    pat_num: Option<i64>,
    service_date: Option<String>,
    trans_date: Option<String>,
    #[serde(default)]
    description: String,
    charge: Option<f64>,
    credit: Option<f64>,
    prov_num: Option<i64>,
    clinic_num: Option<i64>,
    ins_bal: Option<f64>,
    acct_bal: Option<f64>,
}

impl Item {
    fn is_transaction(&self) -> bool {
        matches!(self.row_type, Kind::Procedure | Kind::Attached | Kind::Unattached)
    }
}

/// A row of the practice's display fields.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Shown {
    category: String,
    internal_name: String,
    #[serde(default)]
    description: String,
    #[serde(default)]
    description_override: String,
    column_width: i32,
    item_order: i32,
}

/// What the practice has set, and what the person wants to see.
pub struct Choices<'a> {
    pub fields: Vec<Shown>,
    pub has_clinics: bool,
    /// The preference `UseInternationalToothNumbers`.
    pub numbering: i32,
    /// What is still open stands at each procedure too.
    pub has_details: bool,
    /// The practice's day, as `2027-01-31`.
    pub today: &'a str,
    /// The abbreviations of providers and of clinics, by their numbers.
    pub provider: &'a dyn Fn(i64) -> String,
    pub clinic: &'a dyn Fn(i64) -> String,
}

/// `Family.GetNameInFamFL`: `Ines 'Ina' B Demo`.
fn name_of(Member { l_name, f_name, middle_i, preferred, .. }: &Member) -> String {
    let preferred = if preferred.is_empty() { String::new() } else { format!("'{preferred}'") };
    [f_name, &preferred, middle_i, l_name].into_iter().filter(|part| !part.is_empty()).cloned().collect::<Vec<_>>().join(" ")
}

/// A day before 1880 stands for none.
fn date(of: Option<&str>) -> String {
    of.filter(|date| *date >= "1880").map_or_else(String::new, |date| day(Some(date)))
}

fn amount(of: Option<f64>) -> String {
    money(cents(of.unwrap_or(0.0)), false)
}

/// A tooth in a list (`Tooth.Display`): with Palmer's numbers the quarter stands before it.
fn tooth(stored: &str, numbering: i32) -> String {
    const LETTERS: &str = "ABCDEFGHIJKLMNOPQRST";
    let quarter = |is_above: bool, is_right: bool| format!("{}{}", if is_above { 'U' } else { 'L' }, if is_right { 'R' } else { 'L' });
    if let Some(number) = stored.parse::<usize>().ok().filter(|number| (1..=32).contains(number)) {
        let name = perio::name_of(number, numbering);
        return if numbering == 3 { quarter(number <= 16, number <= 8 || number >= 25) + &name } else { name };
    }
    let Some(at) = LETTERS.find(stored).filter(|_| stored.len() == 1) else {
        // An extra tooth has a number only in the American way; Canada writes 99.
        return if numbering == 1 && stored == "51" { "99" } else { "-" }.to_owned();
    };
    let (is_above, is_right) = (at < 10, !(5..15).contains(&at));
    let from_middle = if at / 5 % 2 == 0 { 5 - at % 5 } else { at % 5 + 1 };
    match numbering {
        1 => format!("{}{from_middle}", [5, 6, 7, 8][at / 5]),
        3 => quarter(is_above, is_right) + &LETTERS[from_middle - 1..from_middle],
        _ => stored.to_owned(),
    }
}

fn reference(item: &Item, is_family: bool, numbering: i32) -> String {
    let text = item.description.as_str();
    match item.row_type {
        Kind::DayTotal => "Total for Date".into(),
        Kind::OverallTotal => if is_family { "Family Total:" } else { "Patient Total:" }.into(),
        Kind::BalanceForward => "Balance Forward".into(),
        _ if text == "PayPlan Credit" => "PayPlan Production".into(),
        Kind::Procedure if numbering != 0 => {
            let found = text.split_once('#').and_then(|(before, rest)| Some((before, rest.split_once('-')?)));
            match found.filter(|(_, (stored, _))| !stored.is_empty()) {
                Some((before, (stored, after))) => format!("{before}#{}-{after}", tooth(stored, numbering)),
                None => text.to_owned(),
            }
        }
        _ => text.to_owned(),
    }
}

/// The columns by their names inside the program, and as they stand on the paper: no wider together than it is.
fn columns(mut fields: Vec<Shown>, has_clinics: bool) -> (Vec<String>, Vec<Column>) {
    fields.retain(|field| field.category == "AccountModuleServiceDateView");
    fields.sort_by_key(|field| field.item_order);
    let usual = |name: &str| USUAL.iter().find(|(known, _)| *known == name).map_or(80, |(_, width)| *width);
    let mut chosen: Vec<(String, String, i32)> = if fields.is_empty() {
        USUAL[..9].iter().map(|(name, width)| ((*name).to_owned(), (*name).to_owned(), *width)).collect()
    } else {
        let heading = |field: &Shown| {
            [&field.description_override, &field.description, &field.internal_name].into_iter().find(|text| !text.trim().is_empty()).cloned()
        };
        let width = |field: &Shown| if field.column_width > 0 { field.column_width.min(WIDE) } else { usual(&field.internal_name) };
        fields.iter().map(|field| (field.internal_name.clone(), heading(field).unwrap_or_default(), width(field))).collect()
    };
    chosen.retain(|(name, ..)| has_clinics || name != "Clinic");
    let sum: i32 = chosen.iter().map(|(.., width)| width).sum();
    let align = |name: &str| if matches!(name, "Charge" | "Production" | "InsBal" | "AcctBal") { Align::Right } else { Align::Left };
    let fitted = |width: i32| if sum > WIDE { width * WIDE / sum } else { width };
    chosen
        .into_iter()
        .map(|(name, heading, width)| {
            let column = Column { heading, width: fitted(width), align: align(&name) };
            (name, column)
        })
        .unzip()
}

/// The paper. None: the account has nothing to show.
pub fn fill(account: &Account, choices: Choices<'_>) -> Option<Layout> {
    let items = &account.service_date_view.items;
    if items.is_empty() {
        return None;
    }
    let Choices { fields, has_clinics, numbering, has_details, today, provider, clinic } = choices;
    let (names, columns) = columns(fields, has_clinics);
    let first_name = |number: i64| account.family.members.iter().find(|one| one.pat_num == number).map_or("", |one| one.f_name.as_str());

    let cell = |name: &str, item: &Item| -> String {
        let (is_transaction, is_procedure) = (item.is_transaction(), item.row_type == Kind::Procedure);
        let has_open = !is_transaction || has_details && is_procedure;
        match name {
            "Service Date" if is_procedure || item.row_type == Kind::DayTotal => date(item.service_date.as_deref()),
            "Trans Date" if is_transaction && !is_procedure => date(item.trans_date.as_deref()),
            "Patient" if is_transaction => first_name(item.pat_num.unwrap_or(0)).to_owned(),
            "Reference" => reference(item, account.is_family, numbering),
            "Charge" if item.row_type != Kind::BalanceForward => amount(item.charge),
            "Production" if item.row_type != Kind::BalanceForward => amount(item.credit),
            "Prov" if is_transaction => provider(item.prov_num.unwrap_or(0)),
            "InsBal" if has_open => amount(item.ins_bal),
            "AcctBal" if has_open => amount(item.acct_bal),
            "Clinic" if is_transaction => clinic(item.clinic_num.unwrap_or(0)),
            _ => String::new(),
        }
    };
    let mut rows = Vec::with_capacity(items.len() + 1);
    let mut was_unattached = false;
    for item in items {
        let is_unattached = item.row_type == Kind::Unattached;
        if is_unattached && !was_unattached {
            let heading = |name: &String| match name.as_str() {
                "Service Date" => date(item.service_date.as_deref()),
                "Reference" => "Unallocated Trans".to_owned(),
                _ => String::new(),
            };
            rows.push(Row { cells: names.iter().map(heading).collect(), ..Row::default() });
        }
        was_unattached = is_unattached;
        let bold = matches!(item.row_type, Kind::DayTotal | Kind::OverallTotal);
        rows.push(Row { cells: names.iter().map(|name| cell(name, item)).collect(), bold, ..Row::default() });
    }

    let name = account.family.members.iter().find(|one| one.pat_num == account.pat_num).map(name_of).unwrap_or_default();
    let whose = if account.is_family { format!("Entire Family: {name}") } else { name };
    let wide: i32 = columns.iter().map(|column| column.width).sum();
    let text = |at: usize, text: String, size: f64| Field {
        x: (PAGE.0 - WIDE) / 2,
        y: TOPS[at],
        width: WIDE,
        height: TOPS[at + 1] - TOPS[at],
        growth: Growth::None,
        content: Content::Text { text, font: Font::bold("Arial", size), align: Align::Center, color: Color::BLACK, whole: None },
    };
    let table = Field {
        x: (PAGE.0 - wide) / 2,
        y: TOPS[3],
        width: wide,
        height: 15,
        growth: Growth::DownGlobal,
        content: Content::Grid(Grid { columns, rows, ..Grid::default() }),
    };
    let fields = vec![text(0, "Service Date View".into(), 13.0), text(1, whose, 10.0), text(2, format!("Date {}", day(Some(today))), 10.0), table];
    Some(Layout { width: PAGE.0, height: PAGE.1, one_page: false, landscape: true, may_cut: false, prescribed: Prescribed::No, fields })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn account(is_family: bool, items: Value) -> Account {
        let members = json!([{ "PatNum": 911, "FName": "Jon", "LName": "Demo" }, { "PatNum": 912, "FName": "Ines", "Preferred": "Ina", "MiddleI": "B", "LName": "Demo" }]);
        let account = json!({ "PatNum": 912, "IsFamily": is_family, "Family": { "Members": members }, "ServiceDateView": { "Items": items } });
        serde_json::from_value(account).expect("an account")
    }

    fn items() -> Value {
        let row = |kind: &str, more: Value| {
            let mut row = json!({ "RowType": kind, "PatNum": 912, "ServiceDate": "2026-09-05", "TransDate": "2026-09-29", "ProvNum": 7, "ClinicNum": 2, "Charge": 0, "Credit": 0 });
            row.as_object_mut().expect("a row").extend(more.as_object().expect("more").clone());
            row
        };
        json!([
            { "RowType": "BalanceForward", "Charge": 5, "Credit": 2, "InsBal": 0, "AcctBal": 3 },
            row("Procedure", json!({ "Description": "EX001-#19-MO-Sample filling", "Charge": 1320, "InsBal": 0, "AcctBal": 38.8 })),
            row("Attached", json!({ "Description": "InsPay", "Credit": 195.2 })),
            row("Unattached", json!({ "Description": "PayPlan Credit", "Credit": 60 })),
            row("Unattached", json!({ "Description": "Adjust", "Charge": 14.35 })),
            { "RowType": "DayTotal", "ServiceDate": "2026-09-05", "Charge": 1334.35, "Credit": 255.2, "InsBal": 0, "AcctBal": 53.15 },
            { "RowType": "OverallTotal", "Charge": 1334.35, "Credit": 255.2, "InsBal": 0, "AcctBal": 56.15 },
        ])
    }

    fn choices(fields: Value) -> Choices<'static> {
        Choices {
            fields: serde_json::from_value(fields).expect("fields"),
            has_clinics: false,
            numbering: 0,
            has_details: true,
            today: "2027-01-05",
            provider: &|number| format!("P{number}"),
            clinic: &|number| format!("C{number}"),
        }
    }

    /// The three lines above the table, and the table.
    fn read(layout: &Layout) -> ([&str; 3], &Grid) {
        let text = |at: usize| match &layout.fields[at].content {
            Content::Text { text, .. } => text.as_str(),
            _ => panic!("no text"),
        };
        let Content::Grid(grid) = &layout.fields[3].content else { panic!("no table") };
        ([text(0), text(1), text(2)], grid)
    }

    fn cells(grid: &Grid, heading: &str) -> Vec<String> {
        let at = grid.columns.iter().position(|column| column.heading == heading).expect("a column");
        grid.rows.iter().map(|row| row.cells[at].clone()).collect()
    }

    /// The same words as in `web/src/modules/account/service-dates.test.ts`.
    #[test]
    fn each_row_says_what_the_page_says() {
        let layout = fill(&account(false, items()), choices(json!([]))).expect("a paper");
        let (above, grid) = read(&layout);
        assert_eq!(above, ["Service Date View", "Ines 'Ina' B Demo", "Date 1/5/2027"]);
        let headings: Vec<_> = grid.columns.iter().map(|column| column.heading.as_str()).collect();
        assert_eq!(headings, ["Service Date", "Trans Date", "Patient", "Reference", "Charge", "Production", "Prov", "InsBal", "AcctBal"]);
        assert_eq!(
            cells(grid, "Reference"),
            [
                "Balance Forward",
                "EX001-#19-MO-Sample filling",
                "InsPay",
                "Unallocated Trans",
                "PayPlan Production",
                "Adjust",
                "Total for Date",
                "Patient Total:"
            ]
        );
        assert_eq!(cells(grid, "Service Date"), ["", "9/5/2026", "", "9/5/2026", "", "", "9/5/2026", ""]);
        assert_eq!(cells(grid, "Trans Date"), ["", "", "9/29/2026", "", "9/29/2026", "9/29/2026", "", ""]);
        assert_eq!(cells(grid, "Patient"), ["", "Ines", "Ines", "", "Ines", "Ines", "", ""]);
        assert_eq!(cells(grid, "Charge"), ["", "1320.00", "0.00", "", "0.00", "14.35", "1334.35", "1334.35"]);
        assert_eq!(cells(grid, "AcctBal"), ["3.00", "38.80", "", "", "", "", "53.15", "56.15"]);
        assert_eq!(cells(grid, "Prov")[1], "P7");
        let bold: Vec<_> = grid.rows.iter().map(|row| row.bold).collect();
        assert_eq!(bold, [false, false, false, false, false, false, true, true]);
    }

    #[test]
    fn a_family_without_the_details() {
        let layout = fill(&account(true, items()), Choices { has_details: false, ..choices(json!([])) }).expect("a paper");
        let (above, grid) = read(&layout);
        assert_eq!(above[1], "Entire Family: Ines 'Ina' B Demo");
        assert_eq!(cells(grid, "Reference").last().map(String::as_str), Some("Family Total:"));
        assert_eq!(cells(grid, "AcctBal"), ["3.00", "", "", "", "", "", "53.15", "56.15"]);
        assert!(fill(&account(true, json!([])), choices(json!([]))).is_none());
    }

    #[test]
    fn the_practices_own_columns_fit_on_the_paper() {
        let field = |order: i32, name: &str, called: &str, width: i32| json!({ "Category": "AccountModuleServiceDateView", "InternalName": name, "Description": "", "DescriptionOverride": called, "ColumnWidth": width, "ItemOrder": order });
        let mut other = field(0, "Patient", "", 90);
        other["Category"] = "AccountModule".into();
        let fields = json!([field(3, "Clinic", "", 0), field(2, "AcctBal", "Open", 600), field(1, "Reference", "", 900), other]);
        let with = |has_clinics: bool| {
            let layout = fill(&account(false, items()), Choices { has_clinics, ..choices(fields.clone()) }).expect("a paper");
            read(&layout).1.columns.iter().map(|column| (column.heading.clone(), column.width)).collect::<Vec<_>>()
        };
        assert_eq!(with(false), [("Reference".to_owned(), 600), ("Open".to_owned(), 400)]);
        assert_eq!(with(true).iter().map(|(heading, _)| heading.as_str()).collect::<Vec<_>>(), ["Reference", "Open", "Clinic"]);
        assert!(with(true).iter().map(|(_, width)| width).sum::<i32>() <= WIDE);
    }

    /// The cases of `web/src/app/teeth.test.ts`.
    #[test]
    fn a_tooth_in_the_practices_numbers() {
        let all = |stored: &str| [1, 2, 3].map(|numbering| tooth(stored, numbering));
        assert_eq!(all("3"), ["16", "6+", "UR6"]);
        assert_eq!(all("24"), ["31", "-1", "LL1"]);
        assert_eq!(all("A"), ["55", "A", "URE"]);
        assert_eq!(all("K"), ["75", "K", "LLE"]);
        assert_eq!(all("51"), ["99", "-", "-"]);
        let layout = fill(&account(false, items()), Choices { numbering: 1, ..choices(json!([])) }).expect("a paper");
        assert_eq!(cells(read(&layout).1, "Reference")[1], "EX001-#36-MO-Sample filling");
    }
}
