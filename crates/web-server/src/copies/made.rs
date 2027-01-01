// SPDX-License-Identifier: AGPL-3.0-or-later
//! What is in the copy of the schedule: rows, made from the API's answers. A member that isn't named here is never kept (docs/pages/schedule-copy.md, "How it is built").

use crate::{
    App, practice,
    sessions::Session,
    utc::{self, utc},
};
use api_client::Failure;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

/// The next open day is looked for up to here.
const SEARCHED: i64 = 14;
/// The longest question, in days after its first.
const ASKED: i64 = 6;
const DAY: i64 = 86_400_000;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Copy {
    pub user_num: i64,
    /// The practice's time at which it was asked for: what was changed later isn't in it.
    pub read_at: String,
    /// Today first.
    pub days: Vec<Day>,
    /// Operatories that this person may not see, by their names.
    pub not_shown: Vec<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Day {
    pub date: String,
    pub rows: Vec<Row>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Row {
    /// "08:55"
    time: String,
    minutes: usize,
    operatory: String,
    /// Its place in the book.
    operatory_order: i64,
    provider: String,
    status: String,
    confirmation: String,
    pub pat_num: u64,
    l_name: String,
    f_name: String,
    middle_i: String,
    preferred: String,
    birthdate: Option<String>,
    wireless_phone: String,
    hm_phone: String,
    wk_phone: String,
    procedures: String,
    note: String,
    med_urg_note: String,
    premed: bool,
    /// A mark in the book: something medical is there, which the lists below may not name.
    has_medical_alert: bool,
    /// None: the API didn't say, which isn't the same as none.
    medical: Option<Medical>,
}

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "PascalCase")]
struct Medical {
    /// This person may see them.
    is_shown: bool,
    allergies_state: String,
    allergies: Vec<Allergy>,
    problems_state: String,
    problems: Vec<Problem>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "PascalCase")]
struct Allergy {
    description: String,
    reaction: String,
    is_unknown: bool,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "PascalCase")]
struct Problem {
    disease_name: String,
    is_unknown: bool,
}

impl Copy {
    /// When its last day is over by the practice's clock, in milliseconds since 1970.
    pub fn ends(&self) -> Option<i64> {
        let last = &self.days.last()?.date;
        Some(midnight(last)? + DAY - ahead(&self.read_at)?)
    }

    /// When the day after the one on which it was read begins.
    pub fn next_day(&self) -> Option<i64> {
        Some(midnight(self.read_at.get(..10)?)? + DAY - ahead(&self.read_at)?)
    }

    pub fn day(&self, date: &str) -> Option<&Day> {
        self.days.iter().find(|day| day.date == date)
    }
}

fn midnight(date: &str) -> Option<i64> {
    utc::read(&format!("{date}T00:00:00Z"))
}

/// How far the practice's clock is ahead of UTC.
fn ahead(time: &str) -> Option<i64> {
    Some(utc::read(&format!("{}Z", time.get(..19)?))? - utc::read(time)?)
}

fn later(date: &str, days: i64) -> Option<String> {
    Some(utc(midnight(date)? + days * DAY).get(..10)?.to_owned())
}

/// The practice's settings of it.
pub struct Wish {
    /// Between two copies.
    pub minutes: u64,
}

pub enum Made {
    Copy(Box<Copy>, Wish),
    /// The practice has turned it off, or this person may not see the schedule.
    NotWanted,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Lists {
    items: Vec<List>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct List {
    name: String,
    #[serde(default)]
    rows: Vec<serde_json::Value>,
}

impl Lists {
    /// The rows of a list, by what makes each of them. One without it is left out.
    fn by<K: std::hash::Hash + Eq, V>(&self, name: &str, of: impl Fn(&serde_json::Value) -> Option<(K, V)>) -> Result<HashMap<K, V>, Failure> {
        let list = self.items.iter().find(|list| list.name == name).ok_or(Failure::Unreadable)?;
        Ok(list.rows.iter().filter_map(of).collect())
    }
}

struct Operatory {
    name: String,
    order: i64,
}

/// What the numbers of an answer mean.
struct Names {
    operatories: HashMap<u64, Operatory>,
    providers: HashMap<u64, String>,
    confirmations: HashMap<u64, String>,
    shows_birthdates: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Period {
    appointments: Vec<Appointment>,
    patients: Vec<Patient>,
    schedules: Vec<Block>,
    medical_alerts_shown: Option<bool>,
    medical_alerts: Option<Vec<Alerts>>,
    #[serde(default)]
    operatories_not_shown: Vec<u64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Appointment {
    apt_num: u64,
    pat_num: Option<u64>,
    apt_date_time: String,
    apt_status: String,
    #[serde(default)]
    pattern: String,
    confirmed: Option<u64>,
    op: Option<u64>,
    prov_num: Option<u64>,
    prov_hyg: Option<u64>,
    #[serde(default)]
    is_hygiene: bool,
    #[serde(default)]
    proc_descript: String,
    #[serde(default)]
    note: String,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "PascalCase", default)]
struct Patient {
    pat_num: u64,
    l_name: String,
    f_name: String,
    middle_i: String,
    preferred: String,
    birthdate: Option<String>,
    wireless_phone: String,
    hm_phone: String,
    wk_phone: String,
    med_urg_note: String,
    premed: bool,
    has_medical_alert: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Block {
    sched_date: Option<String>,
    #[serde(default)]
    start_time: String,
    #[serde(default)]
    stop_time: String,
    sched_type: String,
    #[serde(default)]
    status: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Alerts {
    pat_num: u64,
    allergies_state: String,
    allergies: Vec<Allergy>,
    problems_state: String,
    problems: Vec<Problem>,
}

/// Asks the API in the name of this person, by itself: nobody opens a patient's record by it.
pub async fn make(app: &App, session: &Session) -> Result<Made, Failure> {
    let api = &app.api;
    let permissions = session.ask(api, |token| async move { api.permissions(&token).await }).await?;
    let may = |what: &str| permissions.iter().any(|one| one == what);
    let zone = practice::zone(app, session).await?;
    let lists: Lists = ask(app, session, "/referencedata?Lists=Defs,ForkSettings,Operatories,Prefs,Providers").await?;
    let settings = lists.by("ForkSettings", |row| Some((text(row, "SettingKey")?, text(row, "SettingValue").unwrap_or_default())))?;
    if !may("AppointmentsModule") || settings.get("ScheduleCopyOn").is_some_and(|on| on.trim() == "0") {
        return Ok(Made::NotWanted);
    }
    let number = |name: &str, usual: i64, least: i64, most: i64| {
        settings.get(name).and_then(|text| text.trim().parse::<i64>().ok()).unwrap_or(usual).clamp(least, most)
    };
    let (minutes, days_ahead) = (number("ScheduleCopyMinutes", 15, 5, 240), number("ScheduleCopyDaysAhead", 1, 1, 5));
    let preferences = lists.by("Prefs", |row| Some((text(row, "PrefName")?, text(row, "ValueString")?)))?;
    let names = Names {
        operatories: lists.by("Operatories", |row| {
            let is_hidden = row["IsHidden"] == true;
            let name = text(row, "Abbrev").filter(|name| !name.is_empty()).or_else(|| text(row, "OpName")).unwrap_or_default();
            (!is_hidden).then_some((row["OperatoryNum"].as_u64()?, Operatory { name, order: row["ItemOrder"].as_i64().unwrap_or(i64::MAX) }))
        })?,
        providers: lists.by("Providers", |row| Some((row["ProvNum"].as_u64()?, text(row, "Abbr")?)))?,
        confirmations: lists.by("Defs", |row| (row["Category"] == "ApptConfirmed").then_some((row["DefNum"].as_u64()?, text(row, "ItemName")?)))?,
        shows_birthdates: may("PatientDOBView") && preferences.get("PatientDOBMasked").is_none_or(|masked| masked.trim() != "1"),
    };

    // The server's time in UTC would be the next day already in the afternoon.
    let read_at = zone.clock(utc::now()).ok_or(Failure::Unreadable)?;
    let today = read_at.get(..10).ok_or(Failure::Unreadable)?.to_owned();
    let day = |after: i64| later(&today, after).ok_or(Failure::Unreadable);
    let wanted = usize::try_from(days_ahead).unwrap_or(1) + 1;
    let (mut days, mut not_shown): (Vec<Day>, HashSet<u64>) = (Vec::new(), HashSet::new());
    let (mut from, mut to) = (0, days_ahead);
    while from <= SEARCHED && days.len() < wanted {
        to = to.min(from + ASKED).min(SEARCHED);
        let question =
            format!("/appointments/Period?DateFrom={}&DateTo={}&ApptViewNum=0&Parts=Appointments,Schedules,MedicalAlerts", day(from)?, day(to)?);
        let period: Period = ask(app, session, &question).await?;
        not_shown.extend(&period.operatories_not_shown);
        let open = open_days(&period);
        let mut rows = rows(period, &names)?;
        for after in from..=to {
            let date = day(after)?;
            if days.len() < wanted && (after == 0 || open.contains(&date)) {
                days.push(Day { rows: rows.remove(&date).unwrap_or_default(), date });
            }
        }
        (from, to) = (to + 1, SEARCHED);
    }
    let mut not_shown: Vec<_> = not_shown.iter().filter_map(|number| names.operatories.get(number)).map(|one| one.name.clone()).collect();
    not_shown.sort();
    let copy = Copy { user_num: session.user.user_num, read_at, days, not_shown };
    Ok(Made::Copy(Box::new(copy), Wish { minutes: minutes.unsigned_abs() }))
}

async fn ask<T: serde::de::DeserializeOwned>(app: &App, session: &Session, path: &str) -> Result<T, Failure> {
    let api = &app.api;
    session.ask(api, |token| async move { api.get_by_itself(&token, path).await }).await
}

fn text(row: &serde_json::Value, name: &str) -> Option<String> {
    row[name].as_str().map(str::to_owned)
}

/// The days on which the practice works: with an appointment, or with hours of a provider and no holiday.
fn open_days(period: &Period) -> HashSet<String> {
    let date = |block: &Block| block.sched_date.as_deref().and_then(|date| date.get(..10)).map(str::to_owned);
    let is_holiday = |block: &&Block| block.sched_type == "Practice" && block.status == "Holiday";
    let holidays: HashSet<_> = period.schedules.iter().filter(is_holiday).filter_map(date).collect();
    let hours = period.schedules.iter().filter(|block| block.sched_type == "Provider" && block.stop_time > block.start_time);
    let booked = period.appointments.iter().filter(|one| one.apt_status == "Scheduled" || one.apt_status == "Complete");
    let booked = booked.filter_map(|one| Some(one.apt_date_time.get(..10)?.to_owned()));
    hours.filter_map(date).filter(|date| !holidays.contains(date)).chain(booked).collect()
}

fn rows(period: Period, names: &Names) -> Result<HashMap<String, Vec<Row>>, Failure> {
    let patients: HashMap<_, _> = period.patients.into_iter().map(|patient| (patient.pat_num, patient)).collect();
    let is_shown = period.medical_alerts_shown;
    // Without the part nobody is said to have none. Two entries of one patient: which is right nobody can say.
    let mut alerts = HashMap::new();
    if is_shown == Some(true) {
        for one in period.medical_alerts.ok_or(Failure::Unreadable)? {
            let Alerts { pat_num, allergies_state, allergies, problems_state, problems } = one;
            let medical = Medical { is_shown: true, allergies_state, allergies, problems_state, problems };
            if alerts.insert(pat_num, medical).is_some() {
                return Err(Failure::Unreadable);
            }
        }
    }
    let mut appointments = period.appointments;
    appointments.sort_by(|one, other| (&one.apt_date_time, one.apt_num).cmp(&(&other.apt_date_time, other.apt_num)));
    let nobody = Patient::default();
    let mut days: HashMap<String, Vec<Row>> = HashMap::new();
    for one in appointments {
        // An answer also has what stands in rooms that are hidden.
        let Some(operatory) = one.op.and_then(|number| names.operatories.get(&number)) else { continue };
        let (Some(date), Some(time)) = (one.apt_date_time.get(..10), one.apt_date_time.get(11..16)) else { return Err(Failure::Unreadable) };
        let pat_num = one.pat_num.unwrap_or_default();
        let patient = patients.get(&pat_num).unwrap_or(&nobody);
        let (first, second) = if one.is_hygiene { (one.prov_hyg, one.prov_num) } else { (one.prov_num, one.prov_hyg) };
        let provider = |number: Option<u64>| number.and_then(|number| names.providers.get(&number)).map_or("", String::as_str);
        let provider = match (provider(first), provider(second)) {
            (first, second) if second.is_empty() || first == second => first.to_owned(),
            ("", second) => second.to_owned(),
            (first, second) => format!("{first} ({second})"),
        };
        days.entry(date.to_owned()).or_default().push(Row {
            time: time.to_owned(),
            minutes: one.pattern.len() * 5,
            operatory: operatory.name.clone(),
            operatory_order: operatory.order,
            provider,
            status: one.apt_status,
            confirmation: one.confirmed.and_then(|number| names.confirmations.get(&number)).cloned().unwrap_or_default(),
            pat_num,
            l_name: patient.l_name.clone(),
            f_name: patient.f_name.clone(),
            middle_i: patient.middle_i.clone(),
            preferred: patient.preferred.clone(),
            birthdate: patient.birthdate.clone().filter(|_| names.shows_birthdates),
            wireless_phone: patient.wireless_phone.clone(),
            hm_phone: patient.hm_phone.clone(),
            wk_phone: patient.wk_phone.clone(),
            procedures: one.proc_descript,
            note: one.note,
            med_urg_note: patient.med_urg_note.clone(),
            premed: patient.premed,
            has_medical_alert: patient.has_medical_alert,
            medical: if is_shown == Some(false) { Some(Medical::default()) } else { alerts.get(&pat_num).cloned() },
        });
    }
    Ok(days)
}
