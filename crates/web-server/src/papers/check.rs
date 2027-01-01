// SPDX-License-Identifier: AGPL-3.0-or-later
//! A check of an accounting transaction, filled as `CheckSheets` of the Windows app fills it (NOTICE). It goes on paper that a bank has printed already, so each
//! field stands where the layout has it.

use super::{
    deposit::{LayoutWhole, cents, day, money},
    filled::{Filled, FilledSheet, Sheet},
};
use serde::Deserialize;
use std::collections::BTreeSet;

/// The amount in numbers has asterisks before it up to this length, so that nobody can write anything there.
const AMOUNT: usize = 14;
/// From here on there are no words for it.
const TOO_MUCH: i64 = 1_000_000_000_000;

/// The answer of `getTransactionWhole`.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct TransactionWhole {
    entries: Vec<Entry>,
}

impl TransactionWhole {
    /// The accounts of its entries, each once.
    pub fn accounts(&self) -> BTreeSet<i64> {
        self.entries.iter().filter_map(|entry| entry.account_num).collect()
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Entry {
    account_num: Option<i64>,
    date_displayed: Option<String>,
    #[serde(default)]
    debit_amt: f64,
    #[serde(default)]
    credit_amt: f64,
    #[serde(default)]
    memo: String,
    #[serde(default)]
    check_number: String,
    #[serde(default)]
    payee: String,
    #[serde(default)]
    notes: String,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Account {
    account_num: i64,
    #[serde(default)]
    description: String,
    acct_type: String,
    #[serde(default)]
    bank_number: String,
}

/// Whose name and address stand on it.
pub struct Payer {
    pub title: String,
    pub address: [String; 2],
    pub city: String,
    pub state: String,
    pub zip: String,
}

/// Why there is no check: a name for the page, and the Windows app's words.
pub type Why = (&'static str, &'static str);
const NOT_AN_ASSET: Why = ("NotAnAsset", "Checks can only be printed from asset accounts.");

/// `GetCheckEntry`: the one entry of this account, or of several the only credit.
fn entry_of(entries: &[Entry], account: i64) -> Option<usize> {
    let own: Vec<usize> = (0..entries.len()).filter(|at| entries[*at].account_num == Some(account)).collect();
    let credits: Vec<usize> = own.iter().copied().filter(|at| entries[*at].credit_amt > 0.0).collect();
    match (&own[..], &credits[..]) {
        ([one], _) | (_, [one]) => Some(*one),
        _ => None,
    }
}

/// `GetPrintError`, and what stands on the check by the names of its fields (`GetFieldValues`).
fn values(whole: &TransactionWhole, account: &Account, accounts: &[Account], payer: &Payer) -> Result<Vec<(&'static str, String)>, Why> {
    if account.acct_type != "Asset" {
        return Err(NOT_AN_ASSET);
    }
    let at = entry_of(&whole.entries, account.account_num)
        .ok_or(("NoSingleCredit", "The transaction must have exactly one credit to this account to print a check."))?;
    let entry = &whole.entries[at];
    let amount = cents(entry.credit_amt) - cents(entry.debit_amt);
    if amount <= 0 {
        return Err(("NoAmount", "A check must be a payment out of this account (a credit) of more than zero."));
    }
    if entry.payee.trim().is_empty() {
        return Err(("NoPayee", "A Payee is required to print a check."));
    }
    if entry.check_number.trim().is_empty() {
        return Err(("NoCheckNumber", "A Check Number is required to print a check."));
    }
    let words = in_words(amount).ok_or(("TooMuch", "Amount too large for a check."))?;
    let split = |other: &Entry| {
        let name = accounts.iter().find(|one| Some(one.account_num) == other.account_num).map_or("", |one| &one.description);
        format!("{name}  {}", money(cents(if other.debit_amt == 0.0 { other.credit_amt } else { other.debit_amt }), true))
    };
    let splits: Vec<String> = whole.entries.iter().enumerate().filter(|(other, _)| *other != at).map(|(_, other)| split(other)).collect();
    let [address, second] = &payer.address;
    Ok(vec![
        ("accountName", account.description.clone()),
        ("amount", format!("{:*>AMOUNT$}", money(amount, true))),
        ("amountInWords", words),
        ("bankNumber", account.bank_number.clone()),
        ("checkNumber", entry.check_number.trim().to_owned()),
        ("date", day(entry.date_displayed.as_deref())),
        ("memo", entry.memo.clone()),
        ("notes", entry.notes.clone()),
        ("payee", entry.payee.clone()),
        ("practiceAddress", if second.is_empty() { address.clone() } else { format!("{address}, {second}") }),
        ("practiceCityStateZip", format!("{}, {}  {}", payer.city, payer.state, payer.zip)),
        ("practiceTitle", payer.title.clone()),
        ("splits", splits.join("\r\n")),
    ])
}

/// `One thousand two hundred fifty and 50/100`.
fn in_words(cents: i64) -> Option<String> {
    const SCALES: [(i64, &str); 4] = [(1_000_000_000, " billion"), (1_000_000, " million"), (1000, " thousand"), (1, "")];
    let dollars = cents / 100;
    if dollars >= TOO_MUCH {
        return None;
    }
    let groups = SCALES.iter().map(|(scale, name)| (dollars / scale % 1000, name)).filter(|(group, _)| *group > 0);
    let words = groups.map(|(group, name)| format!("{}{name}", hundreds(group as usize))).collect::<Vec<_>>().join(" ");
    let words = if words.is_empty() { "zero".to_owned() } else { words };
    Some(format!("{}{} and {:02}/100", words[..1].to_uppercase(), &words[1..], cents % 100))
}

fn hundreds(number: usize) -> String {
    const ONES: [&str; 20] = [
        "zero",
        "one",
        "two",
        "three",
        "four",
        "five",
        "six",
        "seven",
        "eight",
        "nine",
        "ten",
        "eleven",
        "twelve",
        "thirteen",
        "fourteen",
        "fifteen",
        "sixteen",
        "seventeen",
        "eighteen",
        "nineteen",
    ];
    const TENS: [&str; 10] = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
    let mut parts = Vec::new();
    if number >= 100 {
        parts.push(format!("{} hundred", ONES[number / 100]));
    }
    match number % 100 {
        0 => {}
        rest if rest < 20 => parts.push(ONES[rest].to_owned()),
        rest if rest % 10 == 0 => parts.push(TENS[rest / 10].to_owned()),
        rest => parts.push(format!("{}-{}", TENS[rest / 10], ONES[rest % 10])),
    }
    parts.join(" ")
}

/// Fills the layout. `today`: the practice's day.
pub fn fill(
    whole: &TransactionWhole,
    account: i64,
    accounts: &[Account],
    payer: &Payer,
    today: &str,
    layout: LayoutWhole,
) -> Result<FilledSheet, Why> {
    let account = accounts.iter().find(|one| one.account_num == account).ok_or(NOT_AN_ASSET)?;
    let values = values(whole, account, accounts, payer)?;
    let LayoutWhole { sheet_def, mut fields } = layout;
    for field in &mut fields {
        match field.field_type.as_str() {
            "StaticText" => {
                field.field_value = field.field_value.replace("[dateToday]", &day(Some(today))).replace("[practiceTitle]", &payer.title);
            }
            "OutputText" => {
                field.field_value = values.iter().find(|(name, _)| *name == field.field_name).map(|(_, value)| value.clone()).unwrap_or_default();
            }
            _ => {}
        }
    }
    Ok(FilledSheet::new(sheet_def, fields))
}

/// The check that comes with the program (`InternalCheck.xml`), for a practice without one of its own: the check, and below it twice what stays with the practice.
pub fn built_in() -> LayoutWhole {
    let field = |kind: &str, name: &str, [x, y, width, height]: [i32; 4], size: f64, align: &str, is_bold: bool| Filled {
        field_type: kind.into(),
        field_name: name.into(),
        field_value: if kind == "StaticText" { name.into() } else { String::new() },
        font_size: size,
        font_name: "Arial".into(),
        font_is_bold: is_bold,
        text_align: align.into(),
        x_pos: x,
        y_pos: y,
        width,
        height,
        ..Filled::default()
    };
    let text = |name: &str, place, size| field("StaticText", name, place, size, "Left", false);
    let value = |name: &str, place, size| field("OutputText", name, place, size, "Left", false);
    let bold = |name: &str, place, size, align: &str| field("OutputText", name, place, size, align, true);
    let line = |x, y, width| field("Line", "", [x, y, width, 0], 0.0, "", false);
    let mut fields = vec![
        bold("practiceTitle", [50, 30, 320, 20], 11.0, "Left"),
        value("practiceAddress", [50, 50, 320, 17], 9.0),
        value("practiceCityStateZip", [50, 67, 320, 17], 9.0),
        field("OutputText", "accountName", [390, 30, 250, 17], 9.0, "Center", false),
        field("OutputText", "bankNumber", [390, 47, 250, 17], 9.0, "Center", false),
        bold("checkNumber", [650, 30, 150, 20], 11.0, "Right"),
        text("Date", [560, 101, 50, 17], 9.0),
        value("date", [610, 100, 140, 18], 10.0),
        line(610, 118, 140),
        text("Pay to the order of", [50, 150, 130, 17], 9.0),
        value("payee", [185, 148, 420, 20], 11.0),
        line(185, 168, 430),
        field("StaticText", "$", [628, 148, 15, 20], 11.0, "Left", true),
        bold("amount", [645, 148, 155, 20], 11.0, "Right"),
        field("Rectangle", "", [640, 144, 165, 28], 0.0, "", false),
        value("amountInWords", [50, 190, 650, 18], 10.0),
        line(50, 208, 650),
        text("Dollars", [705, 192, 80, 17], 9.0),
        text("Memo", [50, 280, 45, 17], 9.0),
        value("memo", [95, 278, 330, 18], 10.0),
        line(95, 296, 330),
        line(480, 296, 320),
        field("StaticText", "Authorized Signature", [480, 300, 320, 15], 8.0, "Center", false),
    ];
    for top in [400, 767] {
        fields.extend([
            bold("practiceTitle", [50, top, 400, 18], 10.0, "Left"),
            text("Check No.", [560, top + 1, 75, 17], 9.0),
            bold("checkNumber", [640, top, 160, 18], 10.0, "Right"),
            text("Date", [50, top + 30, 65, 17], 9.0),
            value("date", [120, top + 30, 150, 17], 9.0),
            text("Amount", [560, top + 30, 75, 17], 9.0),
            field("OutputText", "amount", [640, top + 30, 160, 17], 9.0, "Right", false),
            text("Payee", [50, top + 50, 65, 17], 9.0),
            value("payee", [120, top + 50, 430, 17], 9.0),
            text("Account", [50, top + 70, 65, 17], 9.0),
            value("accountName", [120, top + 70, 430, 17], 9.0),
            text("Memo", [50, top + 90, 65, 17], 9.0),
            value("memo", [120, top + 90, 680, 17], 9.0),
            text("Notes", [50, top + 115, 65, 17], 9.0),
            value("notes", [120, top + 115, 680, 80], 9.0),
            text("Splits", [50, top + 205, 65, 17], 9.0),
            value("splits", [120, top + 205, 680, 100], 9.0),
            line(50, top + 330, 750),
        ]);
    }
    let sheet_def = Sheet { sheet_type: "Check".into(), width: 850, height: 1100, font_name: "Arial".into(), ..Sheet::default() };
    LayoutWhole { sheet_def, fields }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn filled(entries: &Value, account: i64) -> Result<FilledSheet, &'static str> {
        let accounts = json!([
            { "AccountNum": 1, "Description": "Checking", "AcctType": "Asset", "BankNumber": "000111" },
            { "AccountNum": 2, "Description": "Supplies", "AcctType": "Expense" },
            { "AccountNum": 3, "Description": "Rent", "AcctType": "Expense" },
        ]);
        let accounts: Vec<Account> = serde_json::from_value(accounts).expect("as the API writes them");
        let whole = serde_json::from_value(json!({ "Entries": entries })).expect("as the API writes it");
        let payer = Payer {
            title: "Example Dental".into(),
            address: ["1 Invented Way".into(), "Suite 2".into()],
            city: "Sampletown".into(),
            state: "WA".into(),
            zip: "98000".into(),
        };
        fill(&whole, account, &accounts, &payer, "2026-01-05", built_in()).map_err(|why| why.0)
    }

    fn entry(more: &Value) -> Value {
        let mut entry = json!({ "AccountNum": 1, "DateDisplayed": "2026-01-05", "DebitAmt": 0, "CreditAmt": 1250.5, "Memo": "January", "CheckNumber": " 1001 ",
            "Payee": "Made-up Supply Co.", "Notes": "" });
        entry.as_object_mut().expect("an entry").extend(more.as_object().expect("members").clone());
        entry
    }

    #[test]
    fn a_check_says_what_the_transaction_says() {
        let other = |account: i64, amount: f64| json!({ "AccountNum": account, "DebitAmt": amount, "CreditAmt": 0 });
        let sheet = filled(&json!([entry(&json!({})), other(2, 1000.5), other(3, 250.0)]), 1).expect("a check");
        for (name, value) in [
            ("amount", "******1,250.50"),
            ("amountInWords", "One thousand two hundred fifty and 50/100"),
            ("checkNumber", "1001"),
            ("date", "1/5/2026"),
            ("payee", "Made-up Supply Co."),
            ("bankNumber", "000111"),
            ("practiceAddress", "1 Invented Way, Suite 2"),
            ("practiceCityStateZip", "Sampletown, WA  98000"),
            ("splits", "Supplies  1,000.50\r\nRent  250.00"),
        ] {
            assert_eq!(sheet.value(name).as_deref(), Some(value), "{name}");
        }
    }

    #[test]
    fn why_there_is_no_check() {
        let of = |more: Value| filled(&json!([entry(&more)]), 1).err();
        assert_eq!(of(json!({})), None);
        assert_eq!(filled(&json!([entry(&json!({ "AccountNum": 2 }))]), 2).err(), Some("NotAnAsset"));
        assert_eq!(filled(&json!([entry(&json!({})), entry(&json!({}))]), 1).err(), Some("NoSingleCredit"));
        // Of several entries the only credit is the check.
        assert_eq!(filled(&json!([entry(&json!({})), entry(&json!({ "CreditAmt": 0, "DebitAmt": 5 }))]), 1).err(), None);
        assert_eq!(of(json!({ "CreditAmt": 0, "DebitAmt": 5 })), Some("NoAmount"));
        assert_eq!(of(json!({ "Payee": " " })), Some("NoPayee"));
        assert_eq!(of(json!({ "CheckNumber": "" })), Some("NoCheckNumber"));
        assert_eq!(of(json!({ "CreditAmt": 1e12 })), Some("TooMuch"));
    }

    #[test]
    fn amounts_in_words() {
        for (cents, words) in [
            (5, "Zero and 05/100"),
            (1900, "Nineteen and 00/100"),
            (2100, "Twenty-one and 00/100"),
            (10_001, "One hundred and 01/100"),
            (4_000_099, "Forty thousand and 99/100"),
            (100_000_511_500, "One billion five thousand one hundred fifteen and 00/100"),
        ] {
            assert_eq!(in_words(cents).as_deref(), Some(words));
        }
    }
}
