// SPDX-License-Identifier: AGPL-3.0-or-later
//! A deposit slip, filled as `SheetFiller.FillFieldsForDepositSlip` of the Windows app fills it: words of one width in columns, so that they stand in the bank's
//! boxes.

use super::filled::{Filled, FilledSheet, Sheet};
use serde::Deserialize;
use std::fmt::Write;

/// How wide the columns of the list are: date, name, number of the check, bank and branch. The amounts are as wide as the longest.
const WIDTHS: [usize; 4] = [11, 33, 15, 14];

/// The answer of `getDepositWhole`.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct DepositWhole {
    deposit: Deposit,
    payments: Vec<Payment>,
    claim_payments: Vec<ClaimPayment>,
    #[serde(default)]
    people: Vec<Person>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Deposit {
    date_deposit: Option<String>,
    #[serde(default)]
    bank_account_info: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Payment {
    pat_num: i64,
    pay_date: Option<String>,
    pay_type: i64,
    pay_amt: f64,
    #[serde(default)]
    check_num: String,
    #[serde(default)]
    bank_branch: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct ClaimPayment {
    check_date: Option<String>,
    pay_type: i64,
    check_amt: f64,
    #[serde(default)]
    carrier_name: String,
    #[serde(default)]
    check_num: String,
    #[serde(default)]
    bank_branch: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Person {
    pat_num: i64,
    l_name: String,
    f_name: String,
    middle_i: String,
    preferred: String,
}

/// A layout with its fields, as `getSheetDefWhole` gives it.
#[derive(Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct LayoutWhole {
    pub sheet_def: Sheet,
    pub fields: Vec<Filled>,
}

/// What the slip says besides the deposit.
pub struct Around<'a> {
    /// The practice's day, as `2027-01-31`.
    pub today: &'a str,
    pub practice: &'a str,
    /// The definition for cash, from the preference `AccountingCashPaymentType`.
    pub cash: i64,
}

/// One line of the list, and whether it is counted as cash and not as a check.
struct Line {
    words: [String; 4],
    cents: i64,
    is_cash: bool,
}

pub fn cents(amount: f64) -> i64 {
    (amount * 100.0).round() as i64
}

/// `1234.50`, and with `is_grouped` `1,234.50`.
pub fn money(cents: i64, is_grouped: bool) -> String {
    let (whole, rest) = (cents.unsigned_abs() / 100, cents.unsigned_abs() % 100);
    let digits = whole.to_string();
    let mut text = String::from(if cents < 0 { "-" } else { "" });
    for (at, digit) in digits.chars().enumerate() {
        if is_grouped && at > 0 && (digits.len() - at).is_multiple_of(3) {
            text.push(',');
        }
        text.push(digit);
    }
    let _ = write!(text, ".{rest:02}");
    text
}

/// `1/5/2026` for `2026-01-05`. A day that isn't there is written as the Windows app writes its empty date.
pub fn day(date: Option<&str>) -> String {
    let date = date.and_then(|date| date.get(..10)).unwrap_or("0001-01-01");
    let (year, month, day) = (date.get(..4), date.get(5..7), date.get(8..));
    let short = |part: Option<&str>| part.unwrap_or_default().trim_start_matches('0').to_owned();
    format!("{}/{}/{}", short(month), short(day), year.unwrap_or_default())
}

/// `Patients.GetNameLF`: `Muster, 'Maja' Maria M`.
fn name_of(person: &Person) -> String {
    let preferred = if person.preferred.is_empty() { String::new() } else { format!("'{}'", person.preferred) };
    let others: Vec<_> = [preferred.as_str(), &person.f_name, &person.middle_i].into_iter().filter(|part| !part.is_empty()).collect();
    if others.is_empty() { person.l_name.clone() } else { format!("{}, {}", person.l_name, others.join(" ")) }
}

/// Cut or filled up to the width of its column.
fn column(text: &str, width: usize) -> String {
    format!("{:<width$.width$}", text)
}

fn lines(whole: &DepositWhole, cash: i64) -> Vec<Line> {
    let name = |number| whole.people.iter().find(|person| person.pat_num == number).map(name_of).unwrap_or_default();
    let line = |date: Option<&str>, name: &str, check: &str, bank: &str, amount, kind| Line {
        words: [column(&day(date), WIDTHS[0]), column(name, WIDTHS[1]), column(check, WIDTHS[2]), column(bank, WIDTHS[3])],
        cents: cents(amount),
        is_cash: kind == cash,
    };
    let ours = whole
        .payments
        .iter()
        .map(|one| line(one.pay_date.as_deref(), &name(one.pat_num), &one.check_num, &one.bank_branch, one.pay_amt, one.pay_type));
    let claims = whole
        .claim_payments
        .iter()
        .map(|one| line(one.check_date.as_deref(), &one.carrier_name, &one.check_num, &one.bank_branch, one.check_amt, one.pay_type));
    ours.chain(claims).collect()
}

/// Fills the layout.
pub fn fill(whole: &DepositWhole, layout: LayoutWhole, around: &Around) -> FilledSheet {
    let LayoutWhole { sheet_def, mut fields } = layout;
    let all = lines(whole, around.cash);
    // With a field for the sum of cash, cash isn't among the single amounts.
    let sums_cash = fields.iter().any(|field| field.field_name == "cashSumTotal");
    let single: Vec<&Line> = all.iter().filter(|line| !(sums_cash && line.is_cash)).collect();
    let cash: i64 = if sums_cash { all.iter().take(whole.payments.len()).filter(|line| line.is_cash).map(|line| line.cents).sum() } else { 0 };
    let total: i64 = all.iter().map(|line| line.cents).sum();
    let widest = all.iter().map(|line| money(line.cents, false).len()).max().unwrap_or(0);

    for field in &mut fields {
        if field.field_type == "StaticText" {
            let (today, practice) = (day(Some(around.today)), around.practice);
            field.field_value = field.field_value.replace("[dateToday]", &today).replace("[practiceTitle]", practice);
            continue;
        }
        let numbered = |name: &str| field.field_name.strip_prefix(name).filter(|rest| rest.len() == 2)?.parse::<usize>().ok()?.checked_sub(1);
        let value = match field.field_name.as_str() {
            "cashSumTotal" => format!("{:>12}", money(cash, true)),
            "deposit.BankAccountInfo" => whole.deposit.bank_account_info.clone(),
            "deposit.DateDeposit" => day(whole.deposit.date_deposit.as_deref()),
            "depositTotal" => format!("{:>12}", money(total, true)),
            "depositItemCount" => format!("{:02}", single.len() + usize::from(cash > 0)),
            "depositList" => {
                let mut list = format!("{:<12}{:<34}{:<16}{:<15}Amount", "Date", "Name", "Check Number", "Bank-Branch");
                for Line { words: [date, name, check, bank], cents, .. } in &all {
                    let _ = write!(list, "\r\n{date} {name} {check} {bank} {:>widest$}", money(*cents, false));
                }
                list
            }
            _ => match (numbered("depositItem"), numbered("checkNumber")) {
                (Some(at), _) => single.get(at).map(|line| format!("{:>12}", money(line.cents, false))).unwrap_or_default(),
                (_, Some(at)) => single.get(at).map(|line| format!("{} ", line.words[2])).unwrap_or_default(),
                _ => continue,
            },
        };
        field.field_value = value;
    }
    FilledSheet::new(sheet_def, fields)
}

/// The slip that comes with the program (`DepositSlip.xml`), for a practice without one of its own.
pub fn built_in() -> LayoutWhole {
    let text = |name: &str, [x, y, width, height]: [i32; 4], size: f64, is_bold: bool| Filled {
        field_type: if name.contains(' ') || name.starts_with('[') { "StaticText" } else { "OutputText" }.into(),
        field_name: name.into(),
        field_value: name.into(),
        font_size: size,
        font_name: "Courier New".into(),
        font_is_bold: is_bold,
        x_pos: x,
        y_pos: y,
        width,
        height,
        ..Filled::default()
    };
    let mut fields = Vec::new();
    for y in [489, 519, 547] {
        fields.push(Filled { field_type: "Line".into(), x_pos: 50, y_pos: y, width: 750, ..Filled::default() });
    }
    // The bank's boxes, from top to bottom in three columns; the first box of the first column is for cash and stays empty.
    let rows = [34, 62, 90, 118, 146, 173, 201];
    let boxes = [338].into_iter().flat_map(|x| rows[1..].iter().map(move |y| (x, *y)));
    let boxes = boxes.chain([530, 720].into_iter().flat_map(|x| rows.iter().map(move |y| (x, *y))));
    for (at, (x, y)) in boxes.take(18).enumerate() {
        fields.push(text(&format!("depositItem{:02}", at + 1), [x, y, 100, 20], 8.0, false));
    }
    fields.extend([
        text("depositTotal", [720, 173, 100, 20], 8.0, false),
        text("depositTotal", [720, 275, 130, 20], 8.0, false),
        text("depositTotal", [562, 523, 200, 20], 8.0, true),
        text("depositItemCount", [556, 275, 50, 20], 8.0, false),
        text("deposit.DateDeposit", [352, 449, 200, 20], 10.0, false),
        text("deposit.DateDeposit", [89, 156, 120, 17], 11.0, false),
        text("Deposit Slip", [323, 399, 300, 30], 16.0, true),
        text("[practiceTitle]", [323, 429, 300, 20], 10.0, true),
        text("Date: [dateToday]", [50, 469, 160, 20], 8.0, false),
        Filled { growth_behavior: "DownGlobal".into(), ..text("depositList", [75, 493, 700, 20], 8.0, false) },
        Filled { growth_behavior: "DownGlobal".into(), ..text("deposit.BankAccountInfo", [50, 551, 700, 0], 8.0, true) },
    ]);
    let sheet_def = Sheet {
        sheet_type: "DepositSlip".into(),
        width: 850,
        height: 1100,
        is_landscape: false,
        font_name: "Courier New".into(),
        ..Sheet::default()
    };
    LayoutWhole { sheet_def, fields }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn whole() -> DepositWhole {
        let whole = json!({
            "Deposit": { "DateDeposit": "2026-01-05", "BankAccountInfo": "Invented Bank\r\n0000" },
            "Payments": [
                { "PatNum": 912, "PayDate": "2026-01-04", "PayType": 7, "PayAmt": 1250.5, "CheckNum": "1001", "BankBranch": "00-00" },
                { "PatNum": 913, "PayDate": "2026-12-31", "PayType": 9, "PayAmt": 20, "CheckNum": "", "BankBranch": "" },
            ],
            "ClaimPayments": [
                { "CheckDate": null, "CarrierName": "Example Dental Plan with a name that is much too long", "PayType": 7, "CheckAmt": 85.1, "CheckNum": "a number that is too long", "BankBranch": "" },
            ],
            "People": [
                { "PatNum": 912, "LName": "Muster", "FName": "Maria", "MiddleI": "A", "Preferred": "Maja" },
                { "PatNum": 913, "LName": "Example", "FName": "José", "MiddleI": "", "Preferred": "" },
            ],
        });
        serde_json::from_value(whole).expect("as the API writes it")
    }

    fn filled(layout: LayoutWhole) -> impl Fn(&str) -> String {
        let sheet = fill(&whole(), layout, &Around { today: "2026-01-05", practice: "Example Dental", cash: 9 });
        move |name| sheet.value(name).unwrap_or_else(|| panic!("no {name}"))
    }

    #[test]
    fn the_slip_has_all_in_columns() {
        let value = filled(built_in());
        let lines = [
            "Date        Name                              Check Number    Bank-Branch    Amount",
            "1/4/2026    Muster, 'Maja' Maria A            1001            00-00          1250.50",
            "12/31/2026  Example, José                                                      20.00",
            "1/1/0001    Example Dental Plan with a name t a number that i                  85.10",
        ];
        assert_eq!(value("depositList"), lines.join("\r\n"));
        assert_eq!((&*value("depositTotal"), &*value("depositItemCount")), ("    1,355.60", "03"));
        assert_eq!((&*value("depositItem01"), &*value("depositItem02"), &*value("depositItem04")), ("     1250.50", "       20.00", ""));
        assert_eq!((&*value("deposit.DateDeposit"), &*value("Date: [dateToday]")), ("1/5/2026", "Date: 1/5/2026"));
        assert_eq!(value("[practiceTitle]"), "Example Dental");
    }

    #[test]
    fn a_layout_with_a_field_for_cash_has_it_apart() {
        let mut layout = built_in();
        let mut add = |name: &str| layout.fields.push(Filled { field_type: "OutputText".into(), field_name: name.into(), ..Filled::default() });
        ["cashSumTotal", "checkNumber01", "checkNumber02"].into_iter().for_each(&mut add);
        let value = filled(layout);
        assert_eq!((&*value("cashSumTotal"), &*value("depositItemCount")), ("       20.00", "03"));
        assert_eq!((&*value("depositItem01"), &*value("depositItem02")), ("     1250.50", "       85.10"));
        assert_eq!((&*value("checkNumber01"), &*value("checkNumber02")), ("1001            ", "a number that i "));
        assert_eq!(value("depositTotal"), "    1,355.60", "cash is part of the total");
    }

    #[test]
    fn amounts_are_exact() {
        for (amount, plain, grouped) in [
            (0.0, "0.00", "0.00"),
            (1_234_567.895_f64, "1234567.90", "1,234,567.90"),
            (-1234.5, "-1234.50", "-1,234.50"),
            (0.1 + 0.2, "0.30", "0.30"),
        ] {
            assert_eq!((&*money(cents(amount), false), &*money(cents(amount), true)), (plain, grouped));
        }
    }

    #[test]
    fn the_built_in_slip_stands_as_in_the_windows_app() {
        let layout = built_in();
        let place =
            |name: &str| layout.fields.iter().find(|field| field.field_name == name).map(|field| (field.x_pos, field.y_pos)).expect("a field");
        for (name, x, y) in [
            ("depositItem01", 338, 62),
            ("depositItem06", 338, 201),
            ("depositItem07", 530, 34),
            ("depositItem13", 530, 201),
            ("depositItem14", 720, 34),
            ("depositItem18", 720, 146),
        ] {
            assert_eq!(place(name), (x, y), "{name}");
        }
    }
}
