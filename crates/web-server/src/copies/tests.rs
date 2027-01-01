// SPDX-License-Identifier: AGPL-3.0-or-later
use super::*;
use crate::tests::{Trial, before_with, code, content, is, short};
use axum::{
    extract::{Query, Request, State as Of},
    routing::any,
};
use serde_json::Value;
use std::path::Path as File;
use tokio::net::TcpListener;

const DAY: i64 = 86_400_000;
/// The practice's clock is eight hours behind UTC.
const AHEAD: i64 = -8 * 3_600_000;

/// The day there, so many days from now.
fn date(after: i64) -> String {
    utc(utc::now() + AHEAD + after * DAY)[..10].to_owned()
}

/// What the made-up API answers, and what it was asked.
#[derive(Default)]
struct Made {
    permissions: Vec<&'static str>,
    settings: Vec<(&'static str, &'static str)>,
    /// Days with an appointment or with hours, counted from today; holidays.
    booked: Vec<i64>,
    hours: Vec<i64>,
    holidays: Vec<i64>,
    /// None: the API doesn't know the part.
    alerts: Option<bool>,
    asked: Vec<String>,
    told: Vec<(String, Value)>,
    /// What it answers to what it is told.
    answers: Vec<u16>,
}

type Api = Arc<Mutex<Made>>;

fn period(made: &Made, from: &str, to: &str) -> Value {
    let days = |all: &[i64]| all.iter().map(|after| date(*after)).filter(|day| **day >= *from && **day <= *to).collect::<Vec<_>>();
    let appointment = |day: &String| {
        json!([
            { "AptNum": 8, "PatNum": 912, "AptDateTime": format!("{day}T09:30:00-08:00"), "AptStatus": "Scheduled", "Pattern": "/XX/", "Confirmed": 21, "Op": 1,
              "ProvNum": 3, "ProvHyg": 5, "IsHygiene": true, "ProcDescript": "RecExam", "Note": "Call first", "InsPlan1": 77, "Production": 256.0 },
            { "AptNum": 9, "PatNum": 913, "AptDateTime": format!("{day}T08:00:00-08:00"), "AptStatus": "Scheduled", "Pattern": "/X", "Confirmed": 99, "Op": 2, "ProvNum": 3 },
            { "AptNum": 10, "PatNum": 914, "AptDateTime": format!("{day}T08:00:00-08:00"), "AptStatus": "Scheduled", "Pattern": "/X", "Op": 3, "ProvNum": 3 },
        ])
    };
    let appointments: Vec<Value> = days(&made.booked).iter().flat_map(|day| appointment(day).as_array().expect("three").clone()).collect();
    let block = |day: String, kind: &str, status: &str| json!({ "SchedDate": day, "SchedType": kind, "Status": status, "StartTime": "08:00:00", "StopTime": "17:00:00" });
    let hours = days(&made.hours).into_iter().map(|day| block(day, "Provider", "Open"));
    let blocks: Vec<_> = hours.chain(days(&made.holidays).into_iter().map(|day| block(day, "Practice", "Holiday"))).collect();
    let patients = json!([
        { "PatNum": 912, "LName": "Sample", "FName": "Ada", "MiddleI": "", "Preferred": "", "Birthdate": "1980-02-03", "WirelessPhone": "(555)555-0101", "HmPhone": "", "WkPhone": "",
          "MedUrgNote": "", "Premed": true, "HasMedicalAlert": true, "Address": "1 Secret Street", "Email": "ada@example.com", "HasInsurance": true },
        { "PatNum": 913, "LName": "Example", "FName": "Ben" },
        { "PatNum": 914, "LName": "Hidden", "FName": "Room" },
    ]);
    let mut answer = json!({ "DateFrom": from, "DateTo": to, "Appointments": appointments, "Patients": patients, "Schedules": blocks, "OperatoriesNotShown": [4], "Covers": {} });
    if let Some(is_shown) = made.alerts {
        answer["MedicalAlertsShown"] = is_shown.into();
        if is_shown {
            answer["MedicalAlerts"] = json!([{ "PatNum": 912, "AllergiesState": "Listed", "Allergies": [{ "Description": "Penicillin", "Reaction": "Rash", "IsUnknown": false }],
                "ProblemsState": "NotEntered", "Problems": [] }]);
        }
    }
    answer
}

async fn answer(Of(made): Of<Api>, Query(query): Query<HashMap<String, String>>, request: Request) -> Response {
    let (head, body) = request.into_parts();
    let path = head.uri.path().trim_start_matches("/api/v1").to_owned();
    let body = axum::body::to_bytes(body, 1 << 20).await.expect("all of it");
    let mut made = lock(&made);
    made.asked.push(format!("{} {}", head.uri, head.headers.contains_key("openpms-background")));
    Json(match path.as_str() {
        "/auth/me" => json!({ "Permissions": made.permissions.iter().map(|one| json!({ "PermType": one })).collect::<Vec<_>>() }),
        "/capabilities" => json!({ "TimeZone": "Etc/GMT+8", "Parts": [] }),
        "/referencedata" => {
            let settings: Vec<_> = made.settings.iter().map(|(key, value)| json!({ "SettingKey": key, "SettingValue": value })).collect();
            let rooms = json!([
                { "OperatoryNum": 1, "OpName": "Operatory 1", "Abbrev": "Op 1", "ItemOrder": 5 }, { "OperatoryNum": 2, "OpName": "Operatory 2", "Abbrev": "", "ItemOrder": 2 },
                { "OperatoryNum": 3, "OpName": "Old", "Abbrev": "", "ItemOrder": 1, "IsHidden": true }, { "OperatoryNum": 4, "OpName": "Room 4", "Abbrev": "", "ItemOrder": 9 },
            ]);
            json!({ "Items": [
                { "Name": "Defs", "Rows": [{ "Category": "ApptConfirmed", "DefNum": 21, "ItemName": "Confirmed" }, { "Category": "Diagnosis", "DefNum": 99, "ItemName": "Not this" }] },
                { "Name": "ForkSettings", "Rows": settings }, { "Name": "Operatories", "Rows": rooms }, { "Name": "Prefs", "Rows": [{ "PrefName": "PatientDOBMasked", "ValueString": "0" }] },
                { "Name": "Providers", "Rows": [{ "ProvNum": 3, "Abbr": "DOC" }, { "ProvNum": 5, "Abbr": "HYG" }] },
            ] })
        }
        "/health" => {
            assert!(!head.headers.contains_key("authorization"), "nobody's name");
            let status = made.answers.pop().unwrap_or(200);
            return (StatusCode::from_u16(status).expect("a status"), Json(json!({ "Status": "Up" }))).into_response();
        }
        "/appointments/Period" => period(&made, &query["DateFrom"], &query["DateTo"]),
        "/appointments/LogScheduleCopyUse" => {
            let key = head.headers["idempotency-key"].to_str().expect("text").to_owned();
            made.told.push((key, serde_json::from_slice(&body).expect("JSON")));
            let status = made.answers.pop().unwrap_or(204);
            return (StatusCode::from_u16(status).expect("a status"), Json(json!({ "code": "no", "title": "No", "status": status }))).into_response();
        }
        other => panic!("{other} isn't asked for"),
    })
    .into_response()
}

struct Practice {
    trial: Trial,
    api: Api,
    folder: PathBuf,
}

impl Drop for Practice {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.folder);
    }
}

fn place(folder: &File, practice: &str, end_with_session: bool) -> Place {
    Place { folder: folder.to_owned(), key: vec![7; 32], practice: practice.into(), end_with_session }
}

async fn practice(change: impl FnOnce(&mut Made), end_with_session: bool) -> Practice {
    let mut made = Made { permissions: vec!["AppointmentsModule", "PatientDOBView"], booked: vec![0, 3], alerts: Some(true), ..Made::default() };
    change(&mut made);
    let api: Api = Arc::new(Mutex::new(made));
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
    let address = format!("http://{}", listener.local_addr().expect("an address"));
    let router = Router::new().fallback(any(answer)).with_state(Arc::clone(&api));
    tokio::spawn(async move { axum::serve(listener, router).await });
    let folder = std::env::temp_dir().join(format!("copies-{}", random::<8>()));
    let copies = Copies::open(place(&folder, "one", end_with_session)).expect("a folder");
    let trial = before_with(|app| (app.api, app.copies) = (short(&address), copies)).await;
    Practice { trial, api, folder }
}

impl Practice {
    fn session(&self) -> Arc<Session> {
        self.trial.app.sessions.all().remove(0)
    }

    async fn renew(&self) {
        self.trial.app.copies.renew(&self.trial.app, &self.session()).await;
    }

    async fn get(&self, address: &str) -> Response {
        self.trial.ask(Method::GET, address, |_| ()).await
    }

    async fn day(&self, after: i64) -> Response {
        self.get(&format!("/app/schedule-copy/{}", date(after))).await
    }

    fn files(&self) -> Vec<PathBuf> {
        std::fs::read_dir(&self.folder).expect("a folder").map(|one| one.expect("a file").path()).collect()
    }

    fn made<T>(&self, look: impl FnOnce(&mut Made) -> T) -> T {
        look(&mut lock(&self.api))
    }
}

#[tokio::test]
async fn a_copy_has_today_and_the_next_open_day_and_only_what_is_named() {
    let practice = practice(|_| (), false).await;
    assert_eq!(code(practice.get("/app/schedule-copy").await).await, is(404, "no_copy"));
    practice.renew().await;
    assert!(
        practice.made(|made| made.asked.iter().filter(|one| !one.contains("/auth/me")).all(|one| one.ends_with("true"))),
        "asked by itself, and no record is opened by it"
    );

    let there = content(practice.get("/app/schedule-copy").await).await;
    assert_eq!(there["Days"], json!([date(0), date(3)]));
    let day = content(practice.day(0).await).await;
    assert_eq!((&day["Date"], &day["NotShown"]), (&json!(date(0)), &json!(["Room 4"])));
    let medical = json!({ "IsShown": true, "AllergiesState": "Listed", "Allergies": [{ "Description": "Penicillin", "Reaction": "Rash", "IsUnknown": false }], "ProblemsState": "NotEntered", "Problems": [] });
    let (early, late) = (&day["Rows"][0], &day["Rows"][1]);
    assert_eq!(day["Rows"].as_array().map(Vec::len), Some(2), "nobody of a hidden room");
    assert_eq!(
        *late,
        json!({ "Time": "09:30", "Minutes": 20, "Operatory": "Op 1", "OperatoryOrder": 5, "Provider": "HYG (DOC)", "Status": "Scheduled", "Confirmation": "Confirmed", "PatNum": 912,
            "LName": "Sample", "FName": "Ada", "MiddleI": "", "Preferred": "", "Birthdate": "1980-02-03", "WirelessPhone": "(555)555-0101", "HmPhone": "", "WkPhone": "",
            "Procedures": "RecExam", "Note": "Call first", "MedUrgNote": "", "Premed": true, "HasMedicalAlert": true, "Medical": medical })
    );
    assert_eq!(
        (&early["Operatory"], &early["Confirmation"], &early["Medical"]),
        (&json!("Operatory 2"), &json!(""), &Value::Null),
        "nobody said that Ben has none"
    );
    assert_eq!(code(practice.day(1).await).await, is(404, "no_copy"), "a closed day");
    assert_eq!(code(practice.get("/app/schedule-copy/../../etc").await).await.0, 404);

    // On the disk nothing can be read, and no name says whose it is.
    let files = practice.files();
    let text = files
        .iter()
        .map(|file| String::from_utf8_lossy(&std::fs::read(file).expect("a file")).into_owned() + &file.to_string_lossy())
        .collect::<String>();
    for word in ["Sample", "Penicillin", "PatNum", &date(0)] {
        assert!(!text.contains(word), "{word}");
    }
}

#[tokio::test]
async fn the_next_open_day_is_looked_for_and_a_holiday_is_none() {
    let practice = practice(|made| (made.booked, made.hours, made.holidays) = (vec![], vec![2, 9], vec![2]), false).await;
    practice.renew().await;
    assert_eq!(content(practice.get("/app/schedule-copy").await).await["Days"], json!([date(0), date(9)]));
    practice.made(|made| (made.hours, made.settings) = (vec![1, 2, 3, 4], vec![("ScheduleCopyDaysAhead", "3")]));
    practice.renew().await;
    let days = content(practice.get("/app/schedule-copy").await).await["Days"].clone();
    assert_eq!(days, json!([date(0), date(1), date(3), date(4)]), "the second day is still a holiday");
    practice.made(|made| (made.hours, made.settings) = (vec![15], vec![]));
    practice.renew().await;
    assert_eq!(content(practice.get("/app/schedule-copy").await).await["Days"], json!([date(0)]), "nothing within 14 days");
}

#[tokio::test]
async fn what_somebody_may_not_see_is_not_in_it() {
    let practice = practice(|made| (made.permissions, made.alerts) = (vec!["AppointmentsModule"], Some(false)), false).await;
    practice.renew().await;
    let row = content(practice.day(0).await).await["Rows"][1].clone();
    assert_eq!((&row["Birthdate"], &row["Medical"]["IsShown"], &row["Medical"]["Allergies"]), (&Value::Null, &json!(false), &json!([])));
    practice.made(|made| made.alerts = None);
    practice.renew().await;
    assert_eq!(content(practice.day(0).await).await["Rows"][1]["Medical"], Value::Null);

    // The right is taken away, or the practice turns it off: the copy is gone with the next try.
    practice.made(|made| made.permissions.clear());
    practice.renew().await;
    assert_eq!(code(practice.day(0).await).await, is(404, "no_copy"));
    practice.made(|made| (made.permissions, made.settings) = (vec!["AppointmentsModule"], vec![("ScheduleCopyOn", "0")]));
    practice.renew().await;
    assert_eq!(code(practice.day(0).await).await, is(404, "no_copy"));
    assert!(practice.files().iter().all(|file| file.extension().is_some_and(|kind| kind == "use")));
}

#[tokio::test]
async fn it_is_there_while_the_api_is_away_and_after_a_restart() {
    let practice = practice(|_| (), false).await;
    practice.renew().await;
    let app = &practice.trial.app;
    // Away: the one that is there stays, and can be read.
    let nobody = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
    let away = before_with(|other| {
        other.api = short(&format!("http://{}", nobody.local_addr().expect("an address")));
        other.copies = Copies::open(place(&practice.folder, "one", false)).expect("the same folder");
    })
    .await;
    drop(nobody);
    away.app.copies.renew(&away.app, &away.app.sessions.all()[0]).await;
    assert_eq!(away.ask(Method::GET, &format!("/app/schedule-copy/{}", date(0)), |_| ()).await.status(), StatusCode::OK);

    // Another practice's, and one that was changed: gone.
    let file = practice.files().into_iter().find(|file| file.extension().is_some_and(|kind| kind == "copy")).expect("one");
    let content = std::fs::read(&file).expect("a file");
    let mut changed = content.clone();
    *changed.last_mut().expect("long") ^= 1;
    std::fs::write(&file, changed).expect("written");
    assert!(app.copies.copy(3).is_none());
    std::fs::write(&file, content).expect("written");
    assert!(app.copies.copy(3).is_some() && app.copies.copy(4).is_none(), "nobody has another one's");
    assert!(Copies::open(place(&practice.folder, "two", false)).expect("a folder").copy(3).is_none());
    assert!(!file.exists());
}

#[tokio::test]
async fn it_says_whether_the_api_is_back() {
    let asks = |practice: &Practice| practice.made(|made| made.asked.iter().filter(|one| one.starts_with("/api/v1/health")).count());
    // The API is there and its database isn't: not back. One answer holds for everybody for a while.
    let practice = practice(|made| made.answers = vec![503], false).await;
    for _ in 0..3 {
        assert_eq!(content(practice.get("/app/schedule-copy/Back").await).await, json!({ "IsBack": false }));
    }
    assert_eq!(asks(&practice), 1);
    let long_ago = Instant::now().checked_sub(HEARD).expect("the computer runs longer than that");
    *practice.trial.app.copies.heard.lock().await = Some((long_ago, false));
    assert_eq!(content(practice.get("/app/schedule-copy/Back").await).await, json!({ "IsBack": true }));
    assert_eq!(asks(&practice), 2);

    // Nothing answers at all.
    let nobody = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
    let address = format!("http://{}", nobody.local_addr().expect("an address"));
    drop(nobody);
    let away = before_with(|app| app.api = short(&address)).await;
    assert_eq!(content(away.ask(Method::GET, "/app/schedule-copy/Back", |_| ()).await).await, json!({ "IsBack": false }));
}

#[tokio::test]
async fn a_copy_ends_with_its_last_day() {
    let practice = practice(|_| (), false).await;
    practice.renew().await;
    let app = &practice.trial.app;
    let copy = app.copies.copy(3).expect("a copy");
    assert_eq!(copy.ends().map(|ends| utc(ends + AHEAD)), Some(format!("{}T00:00:00Z", date(4))));
    lock(&app.copies.of).get_mut(&3).expect("known").ends = utc::now();
    assert!(app.copies.copy(3).is_none());
    app.copies.tidy(&app.sessions.all());
    assert!(practice.files().is_empty());
}

#[tokio::test]
async fn on_a_shared_computer_it_goes_with_the_session() {
    for (end_with_session, left) in [(false, 1), (true, 0)] {
        let practice = practice(|_| (), end_with_session).await;
        practice.renew().await;
        practice.session().end("SignedOut");
        practice.trial.app.copies.tidy(&[]);
        assert_eq!(practice.files().len(), left, "{end_with_session}");
    }
}

#[tokio::test]
async fn each_look_reaches_the_audit_trail_once() {
    let practice = practice(|_| (), false).await;
    practice.renew().await;
    let app = &practice.trial.app;
    for after in [0, 0, 3] {
        assert_eq!(practice.day(after).await.status(), StatusCode::OK);
    }
    let printed = practice.trial.ask(Method::POST, &format!("/app/schedule-copy/{}/printed", date(0)), |_| ()).await;
    assert_eq!(printed.status(), StatusCode::NO_CONTENT);
    assert_eq!(practice.get("/app/schedule-copy").await.status(), StatusCode::OK, "which days there are is no look");

    // The first answer is lost: the same is told again, with the same key.
    practice.made(|made| made.answers = vec![503]);
    let sessions = app.sessions.all();
    app.copies.tell(app, &sessions).await;
    app.copies.tell(app, &sessions).await;
    app.copies.tell(app, &sessions).await;
    let told = practice.made(|made| std::mem::take(&mut made.told));
    assert_eq!(told.len(), 4);
    assert_eq!(told[0], told[1]);
    let uses: Vec<_> = told[1..].iter().map(|(_, body)| (body["Uses"][0]["Use"].clone(), body["Uses"][0]["Date"].clone())).collect();
    let all = [("Opened", date(0)), ("Opened", date(3)), ("Printed", date(0))].map(|(is, date)| (json!(is), json!(date)));
    assert!(uses.len() == 3 && all.iter().all(|one| uses.contains(one)), "{uses:?}");
    let first = &told[0].1["Uses"][0];
    assert_eq!((&first["PatNums"], first.get("CopyUserNum")), (&json!([912, 913]), None));
    assert!(first["ComputerName"].as_str().is_some_and(|name| name.starts_with("Web app ")));
    assert!(practice.files().iter().all(|file| file.extension().is_some_and(|kind| kind == "copy")));

    // Refused: kept, and not told again at once.
    practice.made(|made| made.answers = vec![400]);
    practice.trial.ask(Method::POST, &format!("/app/schedule-copy/{}/printed", date(3)), |_| ()).await;
    app.copies.tell(app, &sessions).await;
    app.copies.tell(app, &sessions).await;
    assert_eq!(practice.made(|made| made.told.len()), 1);
    assert_eq!(app.copies.kept.as_ref().expect("a folder").untold().len(), 1);
}

#[tokio::test]
async fn after_a_week_somebody_else_tells_it() {
    let practice = practice(|_| (), false).await;
    let app = &practice.trial.app;
    let kept = app.copies.kept.as_ref().expect("a folder");
    let one = CopyUse {
        is: "Opened".into(),
        used_at: utc(0),
        copied_at: utc(0),
        date: date(0),
        pat_nums: vec![912],
        computer_name: "Web app 1".into(),
        copy_user_num: None,
    };
    for (user, age) in [(41, OTHERS_TELL + 1000), (42, OTHERS_TELL - 60_000)] {
        kept.note(&Untold { user, at: utc::now() - age, key: format!("k{user}"), uses: vec![one.clone()] }).expect("written");
    }
    app.copies.tell(app, &app.sessions.all()).await;
    let told = practice.made(|made| std::mem::take(&mut made.told));
    assert_eq!(told.len(), 1);
    assert_eq!((told[0].0.as_str(), &told[0].1["Uses"][0]["CopyUserNum"]), ("k41", &json!(41)));
}

#[tokio::test]
async fn nobody_else_gets_it_and_a_patient_neither() {
    let practice = practice(|_| (), false).await;
    practice.renew().await;
    let address = format!("/app/schedule-copy/{}", date(0));
    assert_eq!(code(practice.trial.ask(Method::GET, &address, |headers| drop(headers.remove("cookie"))).await).await, is(401, "not_signed_in"));
    assert_eq!(
        code(practice.trial.ask(Method::GET, &address, |headers| drop(headers.remove("openpms-session"))).await).await,
        is(409, "another_user")
    );
    practice.session().end("Idle");
    assert_eq!(code(practice.get(&address).await).await, is(401, "session_ended"));
}
