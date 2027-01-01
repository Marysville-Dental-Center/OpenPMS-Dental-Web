// SPDX-License-Identifier: AGPL-3.0-or-later
//! Papers through the whole web server, of made-up answers of the API. Where each text stands is tested in `crates/paper`.

use super::chart::tests as chart;
use crate::tests::{Trial, code, colored, content, is, signed_in};
use axum::{
    body::to_bytes,
    http::{Method, StatusCode, header},
    response::Response,
};
use base64::{Engine, prelude::BASE64_STANDARD};
use lopdf::{Document, Object};
use serde_json::{Value, json};

impl Trial {
    async fn paper(&self, address: &str, held: Option<&str>) -> Response {
        let change = |headers: &mut axum::http::HeaderMap| {
            if let Some(held) = held {
                headers.insert(header::IF_NONE_MATCH, held.parse().expect("a mark"));
            }
        };
        self.ask_with(Method::GET, address, &json!({}), change).await
    }

    fn says(&self, path: &str, answer: Value) {
        self.asked().says.insert(path.into(), answer);
    }
}

/// The sizes of the pages, in points, and the mark.
async fn read(answer: Response) -> (Vec<(f32, f32)>, String) {
    assert_eq!(answer.status(), StatusCode::OK);
    assert_eq!(answer.headers()[header::CONTENT_TYPE], "application/pdf");
    assert_eq!(answer.headers()[header::CACHE_CONTROL], "no-store");
    let mark = answer.headers()[header::ETAG].to_str().expect("a mark").to_owned();
    let pdf = Document::load_mem(&to_bytes(answer.into_body(), usize::MAX).await.expect("a whole file")).expect("a PDF");
    let size = |page| {
        let (mut at, mut found) = (Some(page), None);
        while let (Some(here), None) = (at, found) {
            let here = pdf.get_dictionary(here).expect("a page");
            found = here.get(b"MediaBox").and_then(Object::as_array).ok();
            at = here.get(b"Parent").and_then(Object::as_reference).ok();
        }
        let all: Vec<_> = found.expect("a size").iter().map(|n| n.as_float().expect("a number")).collect();
        (all[2] - all[0], all[3] - all[1])
    };
    (pdf.get_pages().into_values().map(size).collect(), mark)
}

fn claim(pages: usize, picture: &str, prints: bool) -> Value {
    let item = |name: &str, picture: &str| json!({ "ImageFileName": picture, "FieldName": name, "FormatString": "", "XPos": 50.5, "YPos": 100, "Width": 0, "Height": 0 });
    json!({
        "Forms": [{ "ClaimFormNum": 3, "FontName": "Arial", "FontSize": 9, "PrintImages": prints, "OffsetX": 0, "OffsetY": 0, "Width": 850, "Height": 1100,
            "Items": [item("", picture), item("P1Fee", "")] }],
        "Claims": [{ "ClaimNum": 71, "PatNum": 912, "ClaimFormNum": 3, "Pages": vec![json!(["", "85.00"]); pages] }],
        "Refused": [],
    })
}

#[tokio::test]
async fn claims_are_drawn_on_their_forms() {
    let trial = signed_in().await;
    trial.says("/claims/FillForms", claim(2, "ADA2024_J430.gif", true));
    let (pages, mark) = read(trial.paper("/app/papers/Claims?ClaimNum=71&ClaimNum=72", None).await).await;
    assert_eq!(pages, [(612.0, 792.0); 2]);
    assert_eq!(trial.asked().filled.last().expect("a request").1, json!({ "ClaimNums": [71, 72] }));
    let again = trial.paper("/app/papers/Claims?ClaimNum=71&ClaimNum=72", Some(&mark)).await;
    assert_eq!((again.status(), again.headers()[header::ETAG].to_str().ok()), (StatusCode::NOT_MODIFIED, Some(&*mark)));
    trial.says("/claims/FillForms", claim(1, "", true));
    assert_ne!(read(trial.paper("/app/papers/Claims?ClaimNum=71", Some(&mark)).await).await.1, mark, "the claim has changed");
}

#[tokio::test]
async fn a_box_of_a_claim_that_cuts_its_text_is_named() {
    let trial = signed_in().await;
    let mut claims = claim(1, "", true);
    claims["Forms"][0]["Items"][1] = json!({ "FieldName": "Remarks", "XPos": 50, "YPos": 100, "Width": 200, "Height": 30 });
    claims["Claims"][0]["Pages"] = json!([["", "Short"]]);
    let mut other = claims["Claims"][0].clone();
    (other["ClaimNum"], other["Pages"]) = (json!(72), json!([["", "A remark that is much longer than its box on this form. ".repeat(5)]]));
    claims["Claims"].as_array_mut().expect("claims").push(other);
    trial.says("/claims/FillForms", claims.clone());
    let answer = trial.paper("/app/papers/Claims?ClaimNum=71&ClaimNum=72", None).await;
    assert_eq!(answer.status(), StatusCode::OK, "the claim has to go out");
    let cut: Value = serde_json::from_slice(answer.headers()["openpms-cut"].as_bytes()).expect("JSON");
    assert_eq!(cut, json!([{ "ClaimNum": 72, "Fields": ["Remarks"] }]));
    claims["Claims"].as_array_mut().expect("claims").pop();
    trial.says("/claims/FillForms", claims);
    assert!(!trial.paper("/app/papers/Claims?ClaimNum=71", None).await.headers().contains_key("openpms-cut"));
}

/// The form's own picture is as large as its points to an inch make it, and moved as the texts are.
#[tokio::test]
async fn a_claim_has_the_picture_of_its_form() {
    let trial = signed_in().await;
    trial.says("/claims/FillForms", claim(2, "ours.png", true));
    let claims = "/app/papers/Claims?ClaimNum=71";
    assert_eq!(pictures(trial.paper(claims, None).await).await, (vec![1, 1], "Claim".to_owned()));
    trial.says("/claims/FillForms", claim(1, "ours.png", false));
    assert_eq!(pictures(trial.paper(claims, None).await).await.0, [0]);
    let mark = |answer: Response| answer.headers()[header::ETAG].clone();
    trial.says("/claims/FillForms", claim(1, "ours.png", true));
    let (with, without) = (trial.paper(claims, None).await, trial.paper("/app/papers/Claims?ClaimNum=71&Pictures=false", None).await);
    assert_ne!(mark(with), mark(without));
}

#[tokio::test]
async fn a_claim_that_would_lack_something_is_no_paper() {
    let trial = signed_in().await;
    trial.says("/claims/FillForms", claim(1, "gone.gif", true));
    assert_eq!(code(trial.paper("/app/papers/Claims?ClaimNum=71", None).await).await, is(422, "paper_picture"));
    trial.says("/claims/FillForms", claim(1, "gone.gif", false));
    assert_eq!(read(trial.paper("/app/papers/Claims?ClaimNum=71", None).await).await.0.len(), 1, "the form is printed without its pictures");
    trial.says("/claims/FillForms", claim(1, "gone.gif", true));
    assert_eq!(read(trial.paper("/app/papers/Claims?ClaimNum=71&Pictures=false", None).await).await.0.len(), 1, "a person has chosen so");
    trial.says("/claims/FillForms", json!({ "Forms": [], "Claims": [], "Refused": [{ "ClaimNum": 71, "Reason": "no_claim_form" }] }));
    let refused = content(trial.paper("/app/papers/Claims?ClaimNum=71", None).await).await;
    assert_eq!((&refused["code"], &refused["ClaimNum"], &refused["Reason"]), (&json!("claim_not_filled"), &json!(71), &json!("no_claim_form")));
    for address in [
        "/app/papers/Claims",
        "/app/papers/Claims?ClaimNum=x",
        "/app/papers/Claims?PatNum=1",
        &format!("/app/papers/Claims?{}", "ClaimNum=1&".repeat(101)),
    ] {
        assert_eq!(code(trial.paper(address, None).await).await, is(400, "bad_request"), "{address}");
    }
}

fn field(kind: &str, name: &str, value: &str, place: [i32; 4]) -> Value {
    let [x, y, width, height] = place;
    json!({ "FieldType": kind, "FieldName": name, "FieldValue": value, "FontSize": 12, "FontName": "Arial", "FontIsBold": false, "XPos": x, "YPos": y,
        "Width": width, "Height": height, "GrowthBehavior": "DownGlobal", "TextAlign": "Left", "ItemColor": -16_777_216 })
}

fn sheet(kind: &str, [width, height]: [i32; 2], is_landscape: bool, fields: &[Value]) -> Value {
    let sheet = json!({ "SheetType": kind, "Width": width, "Height": height, "IsLandscape": is_landscape, "FontSize": 12, "FontName": "Arial" });
    json!({ "Sheet": sheet, "Fields": fields, "Grids": [] })
}

impl Trial {
    async fn sheet(&self, wanted: &Value) -> Response {
        self.sheet_at("/app/papers/Sheets", wanted).await
    }

    async fn sheet_at(&self, address: &str, wanted: &Value) -> Response {
        let change = |headers: &mut axum::http::HeaderMap| {
            headers.insert(header::CONTENT_TYPE, "application/json".parse().expect("a value"));
        };
        self.ask_with(Method::POST, address, wanted, change).await
    }
}

#[tokio::test]
async fn a_label_lies_as_one_reads_it() {
    let trial = signed_in().await;
    let fields = [field("Parameter", "PatNum", "912", [0, 0, 0, 0]), field("OutputText", "nameFL", "Maria Muster", [25, 10, 300, 19])];
    trial.says("/sheets/Fill", sheet("LabelPatient", [108, 346], true, &fields));
    let wanted = json!({ "BuiltIn": "LabelPatientMail", "PatNum": 912 });
    let (pages, _) = read(trial.sheet(&wanted).await).await;
    let [(wide, high)] = pages[..] else { panic!("{} pages", pages.len()) };
    assert!((wide - 249.12).abs() < 0.1 && (high - 77.76).abs() < 0.1, "{wide} by {high}");
    assert_eq!(trial.asked().filled.last().expect("a request").1, wanted);
}

#[tokio::test]
async fn what_is_not_drawn_yet_is_refused_and_what_is_empty_is_not() {
    let trial = signed_in().await;
    // Document 1 is shown inverted.
    trial.asked().is_inverted = true;
    let place = [25, 10, 300, 19];
    for (one, refused) in [
        (field("PatImage", "", "1", place), "paper_picture"),
        (field("PatImage", "", "MountNum:5", place), "paper_picture"),
        (field("Image", "broken.png", "", place), "paper_picture"),
        (field("Image", "logo.gif", "", place), "paper_picture"),
        (field("Image", "Patient Info.gif", "", place), "paper_picture"),
        (field("Special", "toothChart", "", place), "paper_picture"),
        (field("SigBox", "", "0abc", place), "paper_picture"),
        (field("Grid", "SomethingNew", "", place), "paper_picture"),
        (field("SomethingNew", "", "", place), "paper_picture"),
        (field("Drawing", "", "1,2;nonsense", place), "paper_layout"),
        (field("StaticText", "", "\u{5e9}\u{5dc}\u{5d5}\u{5dd}", place), "paper_font"),
    ] {
        trial.says("/sheets/Fill", sheet("Consent", [850, 1100], false, std::slice::from_ref(&one)));
        assert_eq!(code(trial.sheet(&json!({ "SheetDefNum": 5, "PatNum": 912 })).await).await, is(422, refused), "{one}");
    }
    let fields = [
        field("PatImage", "", "", place),
        field("SigBox", "", "", place),
        field("CheckBox", "misc", "X", place),
        field("CheckBox", "misc", "", place),
        field("ComboBox", "misc", "one;one|two", place),
        field("Drawing", "", "1,2;30,40;", place),
        field("StaticText", "", "Invented text", place),
    ];
    trial.says("/sheets/Fill", sheet("Consent", [850, 1100], false, &fields));
    assert_eq!(read(trial.sheet(&json!({ "SheetDefNum": 5, "PatNum": 912 })).await).await.0, [(612.0, 792.0)]);
}

fn plan(rows: usize, patient: Value) -> Value {
    let fields = [
        field("OutputText", "Heading", "Invented plan", [50, 50, 700, 30]),
        field("Grid", "TreatPlanMain", "", [100, 100, 600, 30]),
        field("Grid", "TreatPlanBenefitsFamily", "", [100, 200, 300, 30]),
        field("SigBox", "", "", [100, 300, 360, 80]),
        field("SigBoxPractice", "", "", [500, 300, 300, 80]),
    ];
    let column = |text: &str, width: i32, is_right: bool| json!({ "InternalName": text, "Text": text, "ColumnWidth": width, "IsRight": is_right });
    let row = |kind: &str, text: &str| json!({ "Kind": kind, "ProcNum": null, "Color": -65536, "Cells": [text, "85.00"] });
    let mut all = vec![row("Procedure", "Invented service"); rows];
    all.push(row("Total", "Total"));
    let mut plan = sheet("TreatmentPlan", [850, 1100], false, &fields);
    plan["TreatPlanGrids"] = json!([
        { "FieldName": "TreatPlanMain", "Title": "", "Columns": [column("Description", 400, false), column("Fee", 80, true)], "Rows": all },
        { "FieldName": "TreatPlanBenefitsFamily", "Title": "Family Insurance Benefits", "Columns": [column("", 200, false), column("Primary", 75, true)],
          "Rows": [{ "Kind": "Benefit", "ProcNum": null, "Color": -16_777_216, "Cells": ["Family Maximum", ""] }] },
    ]);
    plan["TreatPlanSignatures"] = json!([patient, { "Box": "Practice", "IsSigned": true, "Valid": true, "Text": "Signed by an invented person" }]);
    plan
}

#[tokio::test]
async fn a_treatment_plan_has_its_tables_and_signatures() {
    let trial = signed_in().await;
    trial.says("/treatplans/501", json!({ "TreatPlanNum": 501, "Signature": "" }));
    let drawn =
        json!({ "Box": "Patient", "IsSigned": true, "Valid": true, "Strokes": [[[1, 2], [30.5, 40]], [[5, 5]]], "BoxWidth": 362, "BoxHeight": 79 });
    let wanted = json!({ "PatNum": 912, "TreatPlanNum": 501, "TreatPlanShow": { "ShowToothChart": false } });
    trial.says("/sheets/Fill", plan(3, drawn.clone()));
    assert_eq!(read(trial.sheet(&wanted).await).await.0.len(), 1);
    assert_eq!(trial.asked().filled.last().expect("a request").1, wanted);
    trial.says("/sheets/Fill", plan(90, drawn));
    assert!(read(trial.sheet(&wanted).await).await.0.len() > 1, "a long plan goes on to the next page");
    trial.says("/sheets/Fill", plan(3, json!({ "Box": "Patient", "IsSigned": true, "Valid": false })));
    assert_eq!(read(trial.sheet(&wanted).await).await.0.len(), 1, "an empty box");
    trial.says("/sheets/Fill", plan(3, json!({ "Box": "Patient", "IsSigned": true, "Valid": null })));
    assert_eq!(code(trial.sheet(&wanted).await).await, is(422, "paper_picture"));
}

#[tokio::test]
async fn a_deposit_slip_is_on_the_practices_first_layout() {
    let trial = signed_in().await;
    let list = |items: Value| json!({ "Items": items, "Next": null, "ServerDateTime": "2027-02-01T04:00:00.120Z" });
    trial.says(
        "/deposits/5/Whole",
        json!({ "Deposit": { "DateDeposit": "2026-01-05", "BankAccountInfo": "" }, "Payments": [], "ClaimPayments": [], "People": [] }),
    );
    trial.says("/preferences", list(json!([{ "PrefName": "PracticeTitle", "ValueString": "Example Dental" }])));
    trial.says("/sheetdefs", list(json!([])));
    let (pages, mark) = read(trial.paper("/app/papers/Deposits/5", None).await).await;
    assert_eq!(pages, [(612.0, 792.0)]);
    assert_eq!(trial.paper("/app/papers/Deposits/5", Some(&mark)).await.status(), StatusCode::NOT_MODIFIED);

    trial.says("/sheetdefs", list(json!([{ "SheetDefNum": 9, "Description": "small" }, { "SheetDefNum": 8, "Description": "Large" }])));
    let mut layout = sheet("DepositSlip", [400, 300], false, &[field("OutputText", "depositTotal", "", [10, 10, 200, 20])]);
    layout["SheetDef"] = layout["Sheet"].take();
    trial.says("/sheetdefs/8/Whole", layout);
    let (pages, other) = read(trial.paper("/app/papers/Deposits/5", Some(&mark)).await).await;
    assert_eq!(pages, [(288.0, 216.0)]);
    assert_ne!(other, mark);
}

#[tokio::test]
async fn a_perio_exam_is_one_page() {
    let trial = signed_in().await;
    let list = |items: Value| json!({ "Items": items, "Next": null, "ServerDateTime": "2027-02-01T04:00:00.120Z" });
    trial.says("/perioexams/5", json!({ "PerioExamNum": 5, "PatNum": 912 }));
    trial
        .says("/patients/912", json!({ "Title": "", "FName": "José", "MiddleI": "Å", "LName": "Muster", "Birthdate": "1990-01-05", "ClinicNum": 3 }));
    trial.says("/clinics/3", json!({ "Description": "Example Dental, north" }));
    trial.says(
        "/preferences",
        list(json!([{ "PrefName": "PerioRedProb", "ValueString": "4" }, { "PrefName": "PerioRedAttGing", "ValueString": "" }])),
    );
    trial.says("/definitions", list(json!([{ "ItemOrder": 1, "ItemColor": -1_043_436 }, { "ItemOrder": 0, "ItemColor": 0 }])));
    let measures = json!([{ "SequenceType": "Probing", "IntTooth": 1, "DBvalue": 12, "Bvalue": 3 }, { "SequenceType": "GingMargin", "IntTooth": 1, "DBvalue": 102 }]);
    let chart = json!({ "PatNum": 912, "ImplantTeeth": [], "Exams": [{ "PerioExamNum": 5, "ExamDate": "2026-01-05", "Measures": measures, "SkippedTeeth": [1, 32] }] });
    trial.says("/patients/912/PerioChart", chart);
    let (pages, mark) = read(trial.paper("/app/papers/PerioExams/5?Previous=false", None).await).await;
    assert_eq!(pages, [(612.0, 792.0)]);
    assert_eq!(trial.paper("/app/papers/PerioExams/5", Some(&mark)).await.status(), StatusCode::NOT_MODIFIED, "there is no earlier exam to show");
    assert_eq!(code(trial.paper("/app/papers/PerioExams/5?Previous=1", None).await).await, is(400, "bad_request"));
    trial.says("/perioexams/6", json!({ "PerioExamNum": 6, "PatNum": 912 }));
    assert_eq!(code(trial.paper("/app/papers/PerioExams/6", None).await).await, is(404, "not_found"));
}

#[tokio::test]
async fn service_dates_lie_across_and_go_over_as_many_pages_as_they_need() {
    let trial = signed_in().await;
    let rows = |count: usize| {
        let procedure = json!({ "RowType": "Procedure", "PatNum": 912, "ServiceDate": "2026-09-15", "ProvNum": 7, "Description": "EX001-#3-MO-Sample filling", "Charge": 85 });
        let account = |is_family: bool| {
            json!({ "PatNum": 912, "IsFamily": is_family, "Family": { "Members": [{ "PatNum": 912, "FName": "Ines", "LName": "Demo" }] },
            "ServiceDateView": { "Items": vec![procedure.clone(); count] } })
        };
        for is_family in [false, true] {
            trial.says(&format!("/accountmodules/912?IsFamily={is_family}&Entries=false&Parts=ServiceDateView"), account(is_family));
        }
    };
    let lists =
        [("Clinics", json!([])), ("DisplayFields", json!([])), ("Prefs", json!([])), ("Providers", json!([{ "ProvNum": 7, "Abbr": "SAMP" }]))];
    let lists = lists.map(|(name, rows)| json!({ "Name": name, "Version": "1", "Rows": rows }));
    trial.says("/referencedata", json!({ "Items": lists, "ServerDateTime": "2027-02-01T04:00:00.120Z" }));
    rows(20);
    let (pages, mark) = read(trial.paper("/app/papers/ServiceDates/912", None).await).await;
    assert_eq!(pages, [(792.0, 612.0)]);
    assert_eq!(trial.paper("/app/papers/ServiceDates/912?Family=false&Details=true", Some(&mark)).await.status(), StatusCode::NOT_MODIFIED);
    assert_ne!(read(trial.paper("/app/papers/ServiceDates/912?Family=true", None).await).await.1, mark);
    rows(90);
    assert_eq!(read(trial.paper("/app/papers/ServiceDates/912", None).await).await.0, [(792.0, 612.0); 2]);
    rows(0);
    assert_eq!(code(trial.paper("/app/papers/ServiceDates/912", None).await).await, is(422, "nothing_to_print"));
    assert_eq!(code(trial.paper("/app/papers/ServiceDates/912?Family=1", None).await).await, is(400, "bad_request"));
}

/// How many pictures each page has, and the title.
async fn pictures(answer: Response) -> (Vec<usize>, String) {
    assert_eq!(answer.status(), StatusCode::OK);
    let pdf = Document::load_mem(&to_bytes(answer.into_body(), usize::MAX).await.expect("a whole file")).expect("a PDF");
    let count = |page| pdf.get_page_images(page).map_or(0, |images| images.len());
    let about = pdf.trailer.get(b"Info").and_then(Object::as_reference).and_then(|info| pdf.get_dictionary(info)).expect("what it is");
    let title = about.get(b"Title").and_then(Object::as_str).map(|title| String::from_utf8_lossy(title).replace('\0', "")).expect("a title");
    (pdf.get_pages().into_values().map(count).collect(), title)
}

#[tokio::test]
async fn a_logo_is_on_the_paper_and_never_left_out_by_itself() {
    let trial = signed_in().await;
    let wanted = json!({ "SheetDefNum": 5, "PatNum": 912 });
    let text = field("StaticText", "", "Invented text", [25, 200, 300, 19]);
    let with = |fields: &[Value]| sheet("PatientLetter", [850, 1100], false, &[fields, std::slice::from_ref(&text)].concat());
    trial.says("/sheets/Fill", with(&[field("Image", "logo 1.png", "", [25, 10, 300, 100]), field("PatImage", "", "4", [400, 10, 100, 100])]));
    assert_eq!(pictures(trial.sheet(&wanted).await).await.0, [2], "the practice's and the patient's");
    let with_it = trial.sheet(&wanted).await.headers()[header::ETAG].clone();
    let without = trial.sheet_at("/app/papers/Sheets?Pictures=false", &wanted).await;
    assert_ne!(without.headers()[header::ETAG], with_it);
    assert_eq!(pictures(without).await.0, [0], "a person has chosen so");

    trial.says("/sheets/Fill", with(&[field("Image", "gone.png", "", [25, 10, 300, 100])]));
    assert_eq!(pictures(trial.sheet(&wanted).await).await.0, [0], "the practice has no such file, and the Windows app leaves the place empty too");

    let mut of_clinic = with(&[field("Image", "logo 1.png", "", [25, 10, 300, 100])]);
    of_clinic["Sheet"]["ClinicNum"] = json!(3);
    trial.says("/sheets/Fill", of_clinic);
    assert_eq!(pictures(trial.sheet(&wanted).await).await.0, [1]);
    assert_eq!(code(trial.sheet_at("/app/papers/Sheets?Logo=false", &wanted).await).await, is(400, "bad_request"));
}

#[tokio::test]
async fn the_page_sends_the_tooth_chart_that_it_has_drawn() {
    let trial = signed_in().await;
    trial.says("/treatplans/501", json!({ "TreatPlanNum": 501, "Signature": "" }));
    let mut plan = plan(3, json!({ "Box": "Patient", "IsSigned": false, "Valid": null }));
    let fields = plan["Fields"].as_array_mut().expect("fields");
    fields.push(field("Special", "toothChart", "", [100, 400, 500, 370]));
    fields.push(field("Special", "toothChartLegend", "", [100, 800, 640, 14]));
    trial.says("/sheets/Fill", plan);
    let colors: Vec<_> = (0..5).map(|at| json!({ "ItemOrder": at, "ItemColor": -65536 + at })).collect();
    trial.says("/definitions", json!({ "Items": colors, "Next": null, "ServerDateTime": "2027-02-01T04:00:00.120Z" }));
    let mut wanted = json!({ "PatNum": 912, "TreatPlanNum": 501 });
    assert_eq!(code(trial.sheet(&wanted).await).await, is(422, "paper_picture"), "a paper without it must be asked for");
    wanted["ToothChartPicture"] = BASE64_STANDARD.encode(colored()).into();
    assert_eq!(pictures(trial.sheet(&wanted).await).await, (vec![1], "Sheet with a tooth chart drawn by the page".to_owned()));
    assert_eq!(trial.asked().filled.last().expect("a request").1, json!({ "PatNum": 912, "TreatPlanNum": 501 }), "the API isn't told of it");
    for wrong in ["nonsense!", &BASE64_STANDARD.encode(b"\xff\xd8\xff\xe0 no PNG"), &BASE64_STANDARD.encode(b"\x89PNG and nothing")] {
        wanted["ToothChartPicture"] = wrong.into();
        assert_eq!(code(trial.sheet(&wanted).await).await, is(422, "bad_tooth_chart"), "{wrong}");
    }
    wanted["ToothChartPicture"] = 5.into();
    assert_eq!(code(trial.sheet(&wanted).await).await, is(400, "bad_request"));
}

#[tokio::test]
async fn chosen_procedures_stand_in_their_tables() {
    let trial = signed_in().await;
    for name in ["ProcsWithFee", "ProcsNoFee", "ReferralLetterProceduresCompleted"] {
        let mut letter = sheet("ReferralLetter", [850, 1100], false, &[field("Grid", name, "", [50, 50, 700, 30])]);
        let one = json!({ "ProcNum": 1, "ProcDate": "2026-01-05", "ProvAbbr": "DR1", "ProcCode": "EX001", "Descript": "Invented service", "ToothNum": "3",
            "Surf": "MO", "ProcFee": 1085.5, "Note": "Invented note" });
        // A row is 13 high. So 70 fit on a page with a margin of 60 below, and 90 don't.
        for (rows, pages) in [(70, 1), (90, 2)] {
            letter["Grids"] = json!([{ "FieldName": name, "Rows": vec![one.clone(); rows] }]);
            trial.says("/sheets/Fill", letter.clone());
            let made = read(trial.sheet(&json!({ "SheetDefNum": 5, "PatNum": 912 })).await).await.0;
            assert_eq!(made.len(), pages, "{name} with {rows} rows");
        }
    }
}

#[tokio::test]
async fn a_signed_plan_is_never_made_anew() {
    let trial = signed_in().await;
    trial.says("/sheets/Fill", plan(3, json!({ "Box": "Patient", "IsSigned": false, "Valid": null })));
    let wanted = json!({ "PatNum": 912, "TreatPlanNum": 501, "TreatPlanShow": { "ShowToothChart": false } });
    let copy = |is_there: Value| json!({ "DocNum": 4021, "Description": "Invented copy", "IsFileThere": is_there });
    for (signed, number) in [
        (json!({ "Signature": "0abc", "Document": copy(json!(true)) }), json!(4021)),
        (json!({ "Signature": "0abc", "Document": copy(Value::Null) }), json!(4021)),
        (json!({ "Signature": "0abc", "Document": copy(json!(false)) }), Value::Null),
        (json!({ "Signature": "0abc", "Document": null }), Value::Null),
        (json!({ "Signature": "", "SignaturePractice": "0abc" }), Value::Null),
        (json!({ "Signature": "", "DateTSigned": "2026-01-05T08:00:00-08:00" }), Value::Null),
    ] {
        trial.says("/treatplans/501", signed.clone());
        let refused = content(trial.sheet(&wanted).await).await;
        assert_eq!((&refused["code"], &refused["DocNum"]), (&json!("treat_plan_signed"), &number), "{signed}");
    }
    assert!(trial.asked().filled.is_empty(), "the API isn't even asked to fill it");
    trial.says("/treatplans/501", json!({ "TPStatus": "Saved", "Signature": "", "SignaturePractice": "", "DateTSigned": null, "DocNum": null }));
    assert_eq!(read(trial.sheet(&wanted).await).await.0.len(), 1, "a saved plan that nobody has signed");
}

/// A stored consent with a box that is signed.
fn stored(signature: &Value) -> Value {
    let mut signed = field("SigBox", "", "0abcdef", [50, 300, 362, 79]);
    signed["SheetFieldNum"] = json!(7);
    signed["DateTimeSig"] = json!("2026-01-05T15:04:05-08:00");
    let mut stored = sheet("Consent", [850, 1100], false, &[field("InputField", "misc", "Typed by an invented person", [50, 50, 400, 20]), signed]);
    stored["Sheet"]["SheetNum"] = json!(5);
    let mut signature = signature.clone();
    signature["SheetFieldNum"] = json!(7);
    stored["Signatures"] = json!([signature]);
    stored
}

#[tokio::test]
async fn a_stored_sheet_is_printed_as_it_is_stored() {
    let trial = signed_in().await;
    let drawn =
        json!({ "IsSigned": true, "Valid": true, "Strokes": [[[10, 20], [60, 60]], [[90, 10], [120, 70]]], "BoxWidth": 362, "BoxHeight": 79 });
    let good = [
        drawn.clone(),
        json!({ "IsSigned": true, "Valid": true, "Text": "Signed by an invented person" }),
        // Changed after it was signed: an empty box, as in the Windows app.
        json!({ "IsSigned": true, "Valid": false }),
        json!({ "IsSigned": false, "Valid": null }),
    ];
    let mut marks = Vec::new();
    for signature in &good {
        trial.says("/sheets/5/Whole", stored(signature));
        let (pages, mark) = read(trial.paper("/app/papers/Sheets/5", None).await).await;
        assert_eq!(pages.len(), 1);
        assert_eq!(trial.paper("/app/papers/Sheets/5", Some(&mark)).await.status(), StatusCode::NOT_MODIFIED);
        marks.push(mark);
    }
    assert!((1..marks.len()).all(|at| !marks[..at].contains(&marks[at])), "each signature is another paper");
    assert!(trial.asked().filled.is_empty(), "nothing is filled anew");

    for signature in [
        // A pad's, which only the pad's own software reads; and a server that doesn't give the strokes yet.
        json!({ "IsSigned": true, "Valid": null }),
        json!({ "IsSigned": true, "Valid": true }),
    ] {
        trial.says("/sheets/5/Whole", stored(&signature));
        assert_eq!(code(trial.paper("/app/papers/Sheets/5", None).await).await, is(422, "paper_picture"), "{signature}");
    }

    let mut by_somebody = stored(&drawn);
    by_somebody["Fields"][1]["UserSigned"] = json!(7);
    trial.says("/sheets/5/Whole", by_somebody.clone());
    assert_eq!(code(trial.paper("/app/papers/Sheets/5", None).await).await, is(422, "paper_picture"), "who signed it isn't left out");
    by_somebody["Signatures"][0]["SignedBy"] = json!("anna");
    trial.says("/sheets/5/Whole", by_somebody);
    assert_eq!(read(trial.paper("/app/papers/Sheets/5", None).await).await.0.len(), 1);
}

#[tokio::test]
async fn what_a_stored_sheet_lacks_is_said() {
    let trial = signed_in().await;
    let signature = json!({ "IsSigned": false, "Valid": null });
    let changed = |change: &dyn Fn(&mut Value)| {
        let mut sheet = stored(&signature);
        change(&mut sheet);
        sheet
    };
    let add = |field: Value| move |sheet: &mut Value| sheet["Fields"].as_array_mut().expect("fields").push(field.clone());
    for (sheet, status, why) in [
        (changed(&|sheet| sheet["Sheet"]["IsDeleted"] = json!(true)), 409, "sheet_deleted"),
        (changed(&|sheet| sheet["Sheet"]["DocNum"] = json!(4021)), 409, "sheet_filed"),
        (changed(&|sheet| sheet["Sheet"]["SheetType"] = json!("PaymentPlan")), 422, "paper_layout"),
        (changed(&add(field("ScreenChart", "", "1;2", [1, 1, 9, 9]))), 422, "paper_picture"),
    ] {
        trial.says("/sheets/5/Whole", sheet);
        assert_eq!(code(trial.paper("/app/papers/Sheets/5", None).await).await, is(status, why));
    }
}

#[tokio::test]
async fn a_picture_that_is_gone_leaves_a_word_where_it_matters() {
    let trial = signed_in().await;
    let gone = || field("Image", "gone.png", "", [25, 500, 300, 100]);
    let of_patient = || field("PatImage", "", "99", [25, 500, 300, 100]);
    let has_word = async |fields: &[Value]| {
        trial.says("/sheets/Fill", sheet("Consent", [850, 1100], false, fields));
        let answer = trial.sheet(&json!({ "SheetDefNum": 5, "PatNum": 912 })).await;
        assert_eq!(answer.status(), StatusCode::OK);
        assert_eq!(answer.headers()["openpms-missing-pictures"], "1", "the page says it before anybody prints");
        let pdf = Document::load_mem(&to_bytes(answer.into_body(), usize::MAX).await.expect("a whole file")).expect("a PDF");
        pdf.extract_text(&[1]).expect("its text").replace(char::is_whitespace, "").contains("Thispictureismissing.")
    };
    assert!(!has_word(&[gone()]).await, "a logo on a sheet that nobody has signed");
    assert!(has_word(&[of_patient()]).await, "the patient's own picture");
    // Signed: what is on its page is what was signed.
    let mut signed = stored(&json!({ "IsSigned": true, "Valid": false }));
    signed["Fields"].as_array_mut().expect("fields").push(gone());
    trial.says("/sheets/5/Whole", signed);
    let text = async |address: &str| {
        let answer = trial.paper(address, None).await;
        assert_eq!(answer.status(), StatusCode::OK);
        let pdf = Document::load_mem(&to_bytes(answer.into_body(), usize::MAX).await.expect("a whole file")).expect("a PDF");
        pdf.extract_text(&[1]).expect("its text").replace(char::is_whitespace, "")
    };
    assert!(text("/app/papers/Sheets/5").await.contains("Thispictureismissing."));
    assert!(!text("/app/papers/Sheets/5?Pictures=false").await.contains("missing"), "a person has chosen so");
    assert!(!trial.paper("/app/papers/Sheets/5?Pictures=false", None).await.headers().contains_key("openpms-missing-pictures"));

    // One that is there and can't be read is another thing: nobody knows then what was signed.
    let mut signed = stored(&json!({ "IsSigned": true, "Valid": false }));
    signed["Fields"].as_array_mut().expect("fields").push(field("Image", "broken.png", "", [25, 500, 300, 100]));
    trial.says("/sheets/5/Whole", signed);
    assert_eq!(code(trial.paper("/app/papers/Sheets/5", None).await).await, is(422, "paper_picture"));
}

#[tokio::test]
async fn who_sets_up_a_form_or_layout_sees_it_drawn() {
    let trial = signed_in().await;
    trial.says("/claimforms/3/Whole", claim(1, "ADA2024_J430.gif", true)["Forms"][0].clone());
    let (pages, mark) = read(trial.paper("/app/papers/ClaimForms/3", None).await).await;
    assert_eq!(pages, [(612.0, 792.0)]);
    assert_eq!(trial.paper("/app/papers/ClaimForms/3", Some(&mark)).await.status(), StatusCode::NOT_MODIFIED);
    // One that the store hasn't, one that is built into the Windows app, and a drawing.
    for picture in ["gone.gif", "1500_02_12.gif", "ours.EMF"] {
        trial.says("/claimforms/3/Whole", claim(1, picture, true)["Forms"][0].clone());
        assert_eq!(code(trial.paper("/app/papers/ClaimForms/3", None).await).await, is(422, "paper_picture"), "{picture}");
        assert_eq!(read(trial.paper("/app/papers/ClaimForms/3?Pictures=false", None).await).await.0.len(), 1);
    }
    let mut ours = claim(1, "ours.gif", true)["Forms"][0].clone();
    (ours["Items"][0]["Width"], ours["Items"][0]["Height"]) = (json!(850), json!(1100));
    trial.says("/claimforms/3/Whole", ours.clone());
    let preview = (vec![1], "Claim form, a preview".to_owned());
    assert_eq!(pictures(trial.paper("/app/papers/ClaimForms/3", None).await).await, preview);
    // To be filled in by hand: the picture and no text, not even a fixed one.
    ours["Items"][1]["FieldName"] = json!("FixedText");
    ours["Items"][1]["FormatString"] = json!("Invented words");
    trial.says("/claimforms/3/Whole", ours);
    let words = async |address: &str| {
        let pdf = to_bytes(trial.paper(address, None).await.into_body(), usize::MAX).await.expect("a whole file");
        Document::load_mem(&pdf).expect("a PDF").extract_text(&[1]).expect("its texts").trim().to_owned()
    };
    assert_eq!(words("/app/papers/ClaimForms/3").await, "Invented words");
    assert_eq!(words("/app/papers/ClaimForms/3?Blank=true").await, "");
    assert_eq!(pictures(trial.paper("/app/papers/ClaimForms/3?Blank=true", None).await).await, (vec![1], "Claim form".to_owned()));
    assert_eq!(code(trial.paper("/app/papers/ClaimForms/3?Blank=yes", None).await).await, is(400, "bad_request"));

    let place = [25, 10, 300, 19];
    let mut spanish = field("StaticText", "", "Texto inventado", place);
    spanish["Language"] = json!("spa");
    let kinds = [
        "OutputText",
        "InputField",
        "CheckBox",
        "ComboBox",
        "SigBox",
        "SigBoxPractice",
        "Grid",
        "PatImage",
        "Special",
        "ScreenChart",
        "Parameter",
        "Line",
    ];
    let mut fields: Vec<Value> = kinds.iter().map(|kind| field(kind, "invented", "", place)).collect();
    fields.extend([field("Image", "logo 1.png", "", place), field("StaticText", "", "[nameFL]", place), spanish]);
    let mut layout = sheet("Consent", [850, 1100], false, &fields);
    layout["SheetDef"] = layout["Sheet"].take();
    trial.says("/sheetdefs/5/Whole", layout);
    assert_eq!(pictures(trial.paper("/app/papers/SheetDefs/5", None).await).await, (vec![1], "Sheet layout, a preview".to_owned()));
    let mark = |answer: Response| answer.headers()[header::ETAG].clone();
    assert_ne!(mark(trial.paper("/app/papers/SheetDefs/5", None).await), mark(trial.paper("/app/papers/SheetDefs/5?Language=spa", None).await));
    assert_eq!(code(trial.paper("/app/papers/SheetDefs/5?Language=%20", None).await).await, is(400, "bad_request"));
}

#[tokio::test]
async fn a_layout_that_is_not_saved_yet_is_drawn_as_a_stored_one() {
    let trial = signed_in().await;
    let place = [25, 10, 300, 19];
    let mut layout = sheet("Consent", [850, 1100], false, &[field("OutputText", "nameFL", "", place), field("SigBox", "", "", [25, 1000, 362, 79])]);
    layout["SheetDef"] = layout["Sheet"].take();
    trial.says("/sheetdefs/5/Whole", layout.clone());
    let bytes = async |answer: Response| {
        assert_eq!(answer.status(), StatusCode::OK);
        to_bytes(answer.into_body(), usize::MAX).await.expect("a whole file")
    };
    let text = |pdf: &[u8]| Document::load_mem(pdf).and_then(|pdf| pdf.extract_text(&[1])).expect("its text").replace(char::is_whitespace, "");
    let stored = text(&bytes(trial.paper("/app/papers/SheetDefs/5", None).await).await);
    assert!(stored.contains("nameFL") && stored.contains("SigBox"), "{stored}");
    assert_eq!(text(&bytes(trial.sheet_at("/app/papers/SheetDefs", &layout).await).await), stored);
    layout["Fields"][0]["FieldName"] = json!("birthdate");
    assert!(text(&bytes(trial.sheet_at("/app/papers/SheetDefs", &layout).await).await).contains("birthdate"));
    assert!(trial.asked().filled.is_empty() && trial.asked().documents.is_empty(), "the API has nothing to fill and nothing to keep");
    assert_eq!(code(trial.sheet_at("/app/papers/SheetDefs", &json!({ "Fields": [] })).await).await, is(400, "bad_request"));
}

#[tokio::test]
async fn the_page_gets_the_fonts_with_their_measures() {
    let trial = signed_in().await;
    let answer = trial.paper("/app/papers/Fonts", None).await;
    assert_eq!(answer.headers()[header::CONTENT_TYPE], "application/json");
    let mark = answer.headers()[header::ETAG].to_str().expect("a mark").to_owned();
    assert_eq!(trial.paper("/app/papers/Fonts", Some(&mark)).await.status(), StatusCode::NOT_MODIFIED);
    let all = content(answer).await;
    let named = |name: &str, bold: bool| {
        let fonts = all["Fonts"].as_array().expect("fonts");
        let font = fonts.iter().find(|one| one["Name"] == name && one["Bold"] == bold).expect("it is there");
        let file = &all["FontFiles"][font["FontFile"].as_u64().expect("a place") as usize];
        (font.clone(), file.clone())
    };
    let (arial, file) = named("Arial", false);
    assert_eq!((&arial["IsStandIn"], &file["Family"], &file["Units"]), (&json!(false), &json!("Liberation Sans"), &json!(2048)));
    assert_eq!(arial["Ascent"].as_f64().expect("a height") * 2048.0, 1854.0);
    // The space and the letters after it: Arial's own widths.
    assert_eq!((&file["Widths"][0][0], &file["Widths"][0][1][0], &file["Widths"][0][1][33]), (&json!(32), &json!(569), &json!(1366)));
    let (sans, _) = named("Microsoft Sans Serif", true);
    assert_eq!((&sans["IsStandIn"], sans["Ascent"].as_f64().expect("a height") * 2048.0), (&json!(true), 1888.0));

    let address = format!("/app/papers/Fonts/{}", file["File"].as_str().expect("everybody may have it"));
    let answer = trial.paper(&address, None).await;
    assert_eq!(answer.headers()[header::CONTENT_TYPE], "font/ttf");
    let mark = answer.headers()[header::ETAG].to_str().expect("a mark").to_owned();
    assert!(to_bytes(answer.into_body(), usize::MAX).await.expect("a whole file").starts_with(&[0, 1, 0, 0]));
    assert_eq!(trial.paper(&address, Some(&mark)).await.status(), StatusCode::NOT_MODIFIED);
    for other in ["/app/papers/Fonts/0000000000000000", "/app/papers/Fonts/..%2F..%2Fetc%2Fpasswd"] {
        assert_eq!(code(trial.paper(other, None).await).await, is(404, "not_found"), "{other}");
    }
}

#[tokio::test]
async fn a_font_that_nobody_has_is_told_with_the_paper() {
    let trial = signed_in().await;
    let wanted = json!({ "BuiltIn": "PaymentPlan", "PatNum": 912 });
    for (font, told) in [("Arial", None), ("Tahoma", Some(r#"["Tahoma"]"#)), ("Nobody \u{e9} Sans", Some(r#"["Nobody ? Sans"]"#))] {
        let mut words = field("StaticText", "", "Words of a plan", [25, 10, 300, 19]);
        words["FontName"] = json!(font);
        trial.says("/sheets/Fill", sheet("PaymentPlan", [850, 1100], false, &[words]));
        let answer = trial.sheet(&wanted).await;
        assert_eq!(answer.status(), StatusCode::OK, "{font}");
        assert_eq!(answer.headers().get("openpms-other-fonts").map(|names| names.to_str().expect("plain letters")), told);
    }
}

#[tokio::test]
async fn nothing_is_cut_off_without_a_word() {
    let trial = signed_in().await;
    let words = |count: usize| (1..=count).map(|at| format!("word{at}")).collect::<Vec<_>>().join(" ");
    let fixed = |name: &str, value: &str, place: [i32; 4]| {
        let mut field = field("OutputText", name, value, place);
        field["GrowthBehavior"] = json!("None");
        field
    };
    let wanted = json!({ "SheetDefNum": 5, "PatNum": 912, "RxNums": [3] });
    let text = async |answer: Response| {
        assert_eq!(answer.status(), StatusCode::OK);
        let pdf = Document::load_mem(&to_bytes(answer.into_body(), usize::MAX).await.expect("a whole file")).expect("a PDF");
        pdf.extract_text(&[1]).expect("its text").replace(char::is_whitespace, "")
    };
    trial.says("/patients/912", json!({ "PatNum": 912, "FName": "Maximiliana", "MiddleI": "Wilhelmina Q", "LName": "Papertrail-Longlastname" }));
    // What is prescribed: smaller if it has room then, otherwise no paper, also if somebody says so.
    for (name, said) in [("Sig", "the directions"), ("Drug2", "the drug"), ("Disp", "the quantity"), ("DaysOfSupply", "the days of supply")] {
        let rx = |count: usize| {
            sheet("Rx", [425, 550], false, &[fixed(name, &words(count), [50, 200, 300, 40]), fixed("prov.nameFL", "Dr. Example", [50, 500, 300, 20])])
        };
        trial.says("/sheets/Fill", rx(19));
        let paper = text(trial.sheet(&wanted).await).await;
        assert!(paper.contains("word18word19") && paper.contains("Dr.Example"), "{paper}");
        trial.says("/sheets/Fill", rx(60));
        for address in ["/app/papers/Sheets", "/app/papers/Sheets?Cut=true"] {
            let refused = content(trial.sheet_at(address, &wanted).await).await;
            assert_eq!((&refused["code"], &refused["Fields"]), (&json!("paper_no_room"), &json!([said])));
            assert!(refused["title"].as_str().expect("words").contains(said), "{refused}");
        }
    }
    // A name on it, and any text of another sheet: somebody is asked first.
    let long = "“word1 word2 word3 word4 word5 word6 word…”";
    for (kind, name, named) in
        [("Rx", "pat.address", "the patient's address"), ("LabelCarrier", "CarrierName", "the carrier's name"), ("Consent", "misc", long)]
    {
        trial.says("/sheets/Fill", sheet(kind, [850, 1100], false, &[fixed(name, &words(60), [25, 10, 300, 19])]));
        let asked = content(trial.sheet(&wanted).await).await;
        assert_eq!((&asked["code"], &asked["Fields"]), (&json!("paper_cut"), &json!([named])), "{kind}");
        let paper = text(trial.sheet_at("/app/papers/Sheets?Cut=true", &wanted).await).await;
        assert!(paper.contains("word1word2") && !paper.contains("word60"), "{paper}");
    }
    // Of the patient's name the initial and the last name are never what is missing.
    let name = "Dr. Maximiliana Wilhelmina Q Papertrail-Longlastname";
    trial.says("/sheets/Fill", sheet("LabelPatient", [850, 1100], false, &[fixed("nameFL", name, [25, 10, 120, 15])]));
    assert_eq!(content(trial.sheet(&wanted).await).await["Fields"], json!(["the patient's name"]));
    assert_eq!(text(trial.sheet_at("/app/papers/Sheets?Cut=true", &wanted).await).await, "M.Papertrail-Longlastname");
    // Where these have no room either, and without the whole city line, there is no label, whatever somebody has agreed to.
    for (field, said) in [
        (fixed("nameFL", name, [25, 10, 40, 15]), "the patient's name"),
        (fixed("cityStateZip", &words(60), [25, 10, 300, 19]), "the city line of the label"),
    ] {
        trial.says("/sheets/Fill", sheet("LabelPatient", [850, 1100], false, &[field]));
        let refused = content(trial.sheet_at("/app/papers/Sheets?Cut=true", &wanted).await).await;
        assert_eq!((&refused["code"], &refused["Fields"]), (&json!("paper_no_room"), &json!([said])));
    }
    // The work of a laboratory slip is made for one patient: "M. Papertrail" can be two.
    let named = |kind: &str| {
        let mut words = field("StaticText", "", "Patient: Maximiliana Papertrail-Longlastname", [25, 10, 160, 15]);
        words["GrowthBehavior"] = json!("None");
        sheet(kind, [850, 1100], false, &[words])
    };
    trial.says("/sheets/Fill", named("RoutingSlip"));
    assert_eq!(code(trial.sheet(&wanted).await).await, is(422, "paper_cut"));
    assert_eq!(text(trial.sheet_at("/app/papers/Sheets?Cut=true", &wanted).await).await, "Patient:M.Papertrail-Longlastname");
    trial.says("/sheets/Fill", named("LabSlip"));
    for address in ["/app/papers/Sheets", "/app/papers/Sheets?Cut=true"] {
        assert_eq!(code(trial.sheet_at(address, &wanted).await).await, is(422, "paper_no_room"), "{address}");
    }
    // Directions that grow would bring the line to sign on to a second paper.
    let mut sig = fixed("Sig", &words(300), [50, 500, 300, 40]);
    sig["GrowthBehavior"] = json!("DownLocal");
    let line = field("Line", "", "", [50, 800, 200, 0]);
    trial.says("/sheets/Fill", sheet("RxMulti", [850, 1100], true, &[fixed("Drug", "Madeupcillin", [50, 450, 300, 20]), sig, line]));
    for address in ["/app/papers/Sheets", "/app/papers/Sheets?Cut=true"] {
        assert_eq!(code(trial.sheet_at(address, &wanted).await).await, is(422, "paper_apart"), "{address}");
    }
    assert_eq!(trial.sheet_at("/app/papers/Sheets?Cut=yes", &wanted).await.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn an_empty_field_makes_no_paper_and_a_last_name_is_whole_where_a_patient_signs() {
    let trial = signed_in().await;
    let wanted = json!({ "SheetDefNum": 5, "PatNum": 912 });
    trial.says("/patients/912", json!({ "PatNum": 912, "FName": "Maria", "LName": "Papertrail-Longlastname" }));
    let fixed = |kind: &str, name: &str, value: &str, place: [i32; 4]| {
        let mut field = field(kind, name, value, place);
        field["GrowthBehavior"] = json!("None");
        field
    };
    // A long address moves the empty notes over the end. A line there is another thing.
    let address = field(
        "OutputText",
        "patient.address",
        "12345 Southwest Extraordinarily Long Example Boulevard\r\nApartment 3\r\nsecond entrance",
        [25, 260, 200, 17],
    );
    let notes = fixed("InputField", "notes", "", [25, 405, 400, 240]);
    trial.says("/sheets/Fill", sheet("ReferralSlip", [550, 650], false, &[address.clone(), notes.clone()]));
    assert_eq!(read(trial.sheet(&wanted).await).await.0.len(), 1);
    trial.says("/sheets/Fill", sheet("ReferralSlip", [550, 650], false, &[address, notes, field("Line", "", "", [25, 640, 200, 0])]));
    assert_eq!(read(trial.sheet(&wanted).await).await.0.len(), 2);

    let last = |name: &str, more: &[Value]| {
        let form = [&[fixed("InputField", "LName", name, [175, 123, 155, 18])], more].concat();
        sheet("Consent", [850, 1100], false, &form)
    };
    let sign = [field("SigBox", "", "", [243, 325, 364, 81])];
    let too_long = "Papertrail-Longlastname-Hyphenated-Overlongname-Specialistson-Thirdname-Fourthname-Fifthname";
    trial.says("/sheets/Fill", last("Papertrail-Longlastname-Hyphenated", &sign));
    assert_eq!(trial.sheet(&wanted).await.status(), StatusCode::OK, "smaller, and whole");
    trial.says("/sheets/Fill", last(too_long, &sign));
    for address in ["/app/papers/Sheets", "/app/papers/Sheets?Cut=true"] {
        let refused = content(trial.sheet_at(address, &wanted).await).await;
        assert_eq!((&refused["code"], &refused["Fields"]), (&json!("paper_no_room"), &json!(["the last name"])), "{address}");
    }
    trial.says("/sheets/Fill", last(too_long, &[]));
    assert_eq!(code(trial.sheet(&wanted).await).await, is(422, "paper_cut"), "nobody signs this one");
}

/// The API 1.0.0 fills the built-in prescriptions with room for two lines of directions. They come on paper in the newest places, and a practice's own layout as it is.
#[tokio::test]
async fn a_built_in_prescription_of_an_older_server_has_room_for_its_directions() {
    let trial = signed_in().await;
    trial.says("/patients/912", json!({ "PatNum": 912, "FName": "Jane", "LName": "Sample" }));
    let layouts: Value = serde_json::from_str(include_str!("filled/prescriptions-1.0.0.json")).expect("the layouts");
    let address = "12345 North Sample Boulevard Extension, Building 12\r\nApartment 3456, care of Sampletown Family Services";
    let sig = "Take one tablet by mouth every six hours with food as needed for pain. Do not take more than four tablets in one day. Do not drive while \
               you take it. Call us if it does not help.";
    for (kind, places) in [("Rx", 1), ("RxMulti", 4)] {
        let mut fields = layouts[kind].as_array().expect("fields").clone();
        for field in fields.iter_mut().filter(|field| field["FieldType"] == "OutputText") {
            let name = field["FieldName"].as_str().unwrap_or_default().trim_end_matches(|c: char| c.is_ascii_digit()).to_owned();
            field["FieldValue"] = json!(match name.as_str() {
                "pat.address" | "clinic.address" => address,
                "Sig" => sig,
                "Drug" => "Synthetic 500 mg tab",
                _ => "1",
            });
        }
        let (width, height) = if kind == "Rx" { (425, 550) } else { (850, 1100) };
        trial.says("/sheets/Fill", sheet(kind, [width, height], true, &fields));
        let built_in = trial.sheet(&json!({ "BuiltIn": kind, "PatNum": 912, "RxNums": [3] })).await;
        assert_eq!(built_in.status(), StatusCode::OK, "{kind}");
        let pdf = Document::load_mem(&to_bytes(built_in.into_body(), usize::MAX).await.expect("a whole file")).expect("a PDF");
        let text = pdf.extract_text(&[1]).expect("its text").split_whitespace().collect::<Vec<_>>().join(" ");
        assert_eq!((pdf.get_pages().len(), text.matches("it does not help.").count()), (1, places), "{text}");
        let refused = content(trial.sheet(&json!({ "SheetDefNum": 5, "PatNum": 912, "RxNums": [3] })).await).await;
        assert_eq!(refused["code"], "paper_no_room", "{kind}");
    }
}

#[tokio::test]
async fn an_electronic_signature_on_a_letter_is_written_by_the_server() {
    let trial = signed_in().await;
    let mut signing = field("SigBox", "", "", [50, 300, 400, 79]);
    signing["CanElectronicallySign"] = json!(true);
    let table = field("Grid", "ReferralLetterProceduresCompleted", "", [50, 50, 700, 30]);
    let mut letter = sheet("ReferralLetter", [850, 1100], false, &[table, signing]);
    letter["Grids"] = json!([{ "FieldName": "ReferralLetterProceduresCompleted", "Rows": [] }]);
    trial.says("/sheets/Fill", letter.clone());
    trial.says("/providers/3", json!({ "ProvNum": 3, "Abbr": "DOC", "LName": "Muster", "FName": "Maria", "IsHidden": false }));
    trial.says(
        "/preferences?PrefNames=EasyHideDentalSchools",
        json!({ "Items": [{ "PrefName": "EasyHideDentalSchools", "ValueString": "1" }], "ServerDateTime": "2026-01-06T00:04:05Z" }),
    );
    let fields = [
        json!({ "FieldType": "Grid", "FieldName": "ReferralLetterProceduresCompleted", "FieldValue": "" }),
        json!({ "FieldType": "SigBox", "FieldName": "", "FieldValue": "" }),
    ];
    let signed = |at: &str| {
        let signature = json!({ "Field": 1, "Digital": true, "DigitalAt": at });
        json!({ "BuiltIn": "ReferralLetter", "PatNum": 912, "Typed": { "Fields": fields, "Grids": letter["Grids"], "Signatures": [signature] } })
    };
    for (linked, who) in [(json!(3), "DOC- Muster, Maria"), (json!(null), "(UserNum:")] {
        trial.says("/auth/me", json!({ "User": { "UserNum": 1, "ProvNum": linked } }));
        let answer = trial.sheet(&signed("2026-01-05T23:04:05Z")).await;
        assert_eq!(answer.status(), StatusCode::OK);
        let pdf = Document::load_mem(&to_bytes(answer.into_body(), usize::MAX).await.expect("a whole file")).expect("a PDF");
        let text = pdf.extract_text(&[1]).expect("its text").split_whitespace().collect::<Vec<_>>().join(" ");
        for part in ["Digitally Signed by", who, "Date Signed: 1/5/2026 3:04:05 PM", "Signed: 1/5/2026 3:04:05 PM"] {
            assert!(text.contains(part), "{part}: {text}");
        }
    }
    assert_eq!(trial.sheet(&signed("2026-01-04T23:04:05Z")).await.status(), StatusCode::BAD_REQUEST, "more than a day ago");
}

#[tokio::test]
async fn a_check_is_printed_as_the_transaction_is_stored() {
    let trial = signed_in().await;
    let entry = |account: i64, debit: f64, credit: f64, payee: &str| json!({ "AccountNum": account, "DateDisplayed": "2026-01-05", "DebitAmt": debit, "CreditAmt": credit, "Memo": "", "CheckNumber": "1001", "Payee": payee });
    let payee = |payee: &str| json!({ "Entries": [entry(1, 0.0, 1250.5, payee), entry(2, 1250.5, 0.0, "")] });
    trial.says("/transactions/7/Whole", payee("Made-up Supply Co."));
    trial.says("/accounts/1", json!({ "AccountNum": 1, "Description": "Checking", "AcctType": "Asset", "BankNumber": "000111" }));
    trial.says("/accounts/2", json!({ "AccountNum": 2, "Description": "Supplies", "AcctType": "Expense" }));
    trial.says("/sheetdefs?SheetType=Check", json!({ "Items": [], "ServerDateTime": "2026-01-05T20:00:00Z" }));
    let said = json!({ "Items": [{ "PrefName": "PracticeTitle", "ValueString": "Example Dental" }], "ServerDateTime": "2026-01-05T20:00:00Z" });
    trial.says(
        "/preferences?PrefNames=PracticeTitle&PrefNames=PracticeAddress&PrefNames=PracticeAddress2&PrefNames=PracticeCity&PrefNames=PracticeST&PrefNames=PracticeZip",
        said,
    );
    let ask = async |more: &str| trial.ask(Method::GET, &format!("/app/papers/Checks/7?AccountNum={more}"), |_| ()).await;
    let answer = ask("1").await;
    assert_eq!(answer.status(), StatusCode::OK);
    let pdf = Document::load_mem(&to_bytes(answer.into_body(), usize::MAX).await.expect("a whole file")).expect("a PDF");
    assert_eq!(pdf.get_pages().len(), 1);
    let text = pdf.extract_text(&[1]).expect("its text").split_whitespace().collect::<Vec<_>>().join(" ");
    for part in ["Example Dental", "******1,250.50", "One thousand two hundred fifty and 50/100", "Made-up Supply Co.", "Supplies 1,250.50"] {
        assert!(text.contains(part), "{part}: {text}");
    }

    let refused = content(ask("2").await).await;
    assert_eq!((&refused["code"], &refused["Reason"]), (&json!("check_not_printed"), &json!("NotAnAsset")));
    trial.says("/transactions/7/Whole", payee(&"Made-up Supply Co. ".repeat(6)));
    assert_eq!(content(ask("1").await).await["Fields"], json!(["the payee"]), "nobody gets a check whose payee is cut without being asked");
    assert_eq!(ask("1&Cut=true").await.status(), StatusCode::OK);
    let two = json!([{ "SheetDefNum": 5, "Description": "One" }, { "SheetDefNum": 6, "Description": "Other" }]);
    trial.says("/sheetdefs?SheetType=Check", json!({ "Items": two, "ServerDateTime": "2026-01-05T20:00:00Z" }));
    assert_eq!(content(ask("1").await).await["code"], "layout_not_chosen");
}

/// An electronic form with one of each kind of field, in two columns where it says so.
fn eform(signatures: &Value) -> Value {
    let field = |number: i32, kind: &str, label: &str, answer: &str, more: Value| {
        let mut field = json!({ "EFormFieldNum": number, "FieldType": kind, "ValueLabel": label, "ValueString": answer, "ItemOrder": number, "FontScale": 100,
            "SpaceBelow": -1, "SpaceToRight": -1, "Border": "ThreeD" });
        field.as_object_mut().expect("a field").extend(more.as_object().expect("members").clone());
        field
    };
    let half = || json!({ "IsWidthPercentage": true, "Width": 50 });
    let beside = || json!({ "IsWidthPercentage": true, "Width": 50, "IsHorizStacking": true });
    let text = "<FlowDocument><Paragraph TextAlignment=\"Center\"><Run FontWeight=\"Bold\" FontSize=\"16.33\">Invented form</Run></Paragraph><Paragraph>Please \
                <Italic>read</Italic> this.</Paragraph></FlowDocument>";
    let fields = [
        field(1, "Label", text, "", json!({ "Border": "None" })),
        field(2, "TextField", "First name", "Maria", half()),
        field(3, "TextField", "Last name", "Muster", beside()),
        field(4, "CheckBox", "Do you smoke?", "", json!({ "IsRequired": true })),
        field(5, "TextField", "Cigarettes a day", "Twenty", json!({ "ConditionalParent": "Do you smoke?", "ConditionalValue": "X" })),
        field(
            6,
            "RadioButtons",
            "Contact",
            "WirelessPh",
            json!({ "DbLink": "PreferContactMethod", "PickListVis": "Cell|Home", "PickListDb": "WirelessPh|HmPhone" }),
        ),
        field(7, "PageBreak", "", "", json!({})),
        field(8, "MedicationList", "{\"Title\":\"Medicines\"}", "[{\"MedName\":\"Sample\",\"StrengthFreq\":\"5 mg\"}]", json!({})),
        field(9, "InsPick", "Insurance", "InsSubNum:31", json!({})),
        field(10, "PatientList", "{\"Label\":\"Guardian\"}", "913", json!({})),
        field(11, "DateField", "Since", "1/5/2020", json!({})),
        field(
            12,
            "SigBox",
            "Sign here",
            if signatures[0]["IsSigned"] == true { "0abc" } else { "" },
            json!({ "DateTimeSig": "2026-01-05T15:04:05-08:00" }),
        ),
    ];
    let form = json!({ "EFormNum": 5, "Description": "Medical History", "DateTimeShown": "2026-01-05T08:00:00-08:00", "MaxWidth": 600, "ShowLabelsBold": true,
        "SpaceBelowEachField": -1, "SpaceToRightEachField": -1 });
    json!({ "EForm": form, "Fields": fields, "Signatures": signatures, "IsAutoImportDue": false, "IsMinor": false })
}

#[tokio::test]
async fn an_electronic_form_is_printed_as_it_shows() {
    let trial = signed_in().await;
    trial.says(
        "/preferences",
        json!({ "Items": [{ "PrefName": "EformsSpaceBelowEachField", "ValueString": "10" }], "ServerDateTime": "2027-02-01T04:00:00.120Z" }),
    );
    trial.says("/patients/913", json!({ "FName": "Pat", "LName": "Example" }));
    trial.says("/inssubs/31", json!({ "InsSubNum": 31, "PlanNum": 7, "Subscriber": 913 }));
    trial.says("/insplans/7", json!({ "PlanNum": 7, "CarrierNum": 8 }));
    trial.says("/carriers/8", json!({ "CarrierName": "Invented Insurance" }));
    let signed = |more: Value| {
        let mut one = json!({ "EFormFieldNum": 12, "IsSigned": true, "Valid": true });
        one.as_object_mut().expect("a signature").extend(more.as_object().expect("members").clone());
        json!([one])
    };
    trial.says("/eforms/5/Whole", eform(&signed(json!({ "Strokes": [[[1, 2], [30, 40]]], "BoxWidth": 362, "BoxHeight": 79 }))));
    let answer = trial.paper("/app/papers/EForms/5", None).await;
    assert_eq!(answer.status(), StatusCode::OK);
    let mark = answer.headers()[header::ETAG].to_str().expect("a mark").to_owned();
    let pdf = Document::load_mem(&to_bytes(answer.into_body(), usize::MAX).await.expect("a whole file")).expect("a PDF");
    assert_eq!(pdf.get_pages().len(), 1, "a page's end on the screen is a line on paper");
    let text = pdf.extract_text(&[1]).expect("its text").replace(char::is_whitespace, "");
    let there = [
        "Inventedform",
        "Pleasereadthis.",
        "Firstname",
        "Maria",
        "Muster",
        "Doyousmoke?*",
        "Cell",
        "Medicines",
        "Sample",
        "5mg",
        "InventedInsurance(subscriber:PatExample)",
        "Guardian",
        "1/5/2020",
        "Signed1/5/20263:04PM",
        "MedicalHistory,1/5/2026",
        "Page1/1",
    ];
    for words in there {
        assert!(text.contains(words), "{words} in {text}");
    }
    assert!(!text.contains("Cigarettes") && !text.contains("Twenty"), "what another answer has hidden isn't printed");
    assert_eq!(trial.paper("/app/papers/EForms/5", Some(&mark)).await.status(), StatusCode::NOT_MODIFIED);

    for (signature, refused) in
        [(signed(json!({})), true), (signed(json!({ "Valid": null })), true), (signed(json!({ "Valid": false })), false), (json!([]), false)]
    {
        trial.says("/eforms/5/Whole", eform(&signature));
        let answer = trial.paper("/app/papers/EForms/5", None).await;
        if refused {
            assert_eq!(code(answer).await, is(422, "paper_picture"), "{signature}");
        } else {
            assert_eq!(answer.status(), StatusCode::OK, "{signature}");
        }
    }
    let mut other = eform(&json!([]));
    other["Fields"][1]["FieldType"] = json!("SomethingNew");
    trial.says("/eforms/5/Whole", other);
    assert_eq!(code(trial.paper("/app/papers/EForms/5", None).await).await, is(422, "paper_layout"));
    assert_eq!(code(trial.paper("/app/papers/EForms/6", None).await).await, is(404, "not_found"));
}

#[tokio::test]
async fn an_age_counts_by_the_practices_day_and_once_it_is_signed_by_the_forms() {
    let trial = signed_in().await;
    // In the practice it is still January 31.
    trial.says("/preferences", json!({ "Items": [], "ServerDateTime": "2027-02-01T04:00:00.120Z" }));
    let field = |number: i32, kind: &str, label: &str, answer: &str, condition: &str| {
        let parent = if condition.is_empty() { "" } else { "Birthdate" };
        json!({ "EFormFieldNum": number, "FieldType": kind, "ValueLabel": label, "ValueString": answer, "ConditionalParent": parent, "ConditionalValue": condition })
    };
    let asks_guardian = async |birthdate: &str, is_signed: bool| {
        let fields = [
            field(1, "DateField", "Birthdate", birthdate, ""),
            field(2, "TextField", "Guardian", "Pat Example", "<18"),
            field(3, "SigBox", "Sign here", if is_signed { "0abc" } else { "" }, ""),
        ];
        let form = json!({ "Description": "Consent", "DateTimeShown": "2026-01-05T08:00:00-08:00", "MaxWidth": 600 });
        let signatures = json!([{ "EFormFieldNum": 3, "IsSigned": is_signed, "Valid": if is_signed { json!(false) } else { Value::Null } }]);
        trial.says("/eforms/5/Whole", json!({ "EForm": form, "Fields": fields, "Signatures": signatures }));
        let answer = trial.paper("/app/papers/EForms/5", None).await;
        assert_eq!(answer.status(), StatusCode::OK);
        let pdf = Document::load_mem(&to_bytes(answer.into_body(), usize::MAX).await.expect("a whole file")).expect("a PDF");
        pdf.extract_text(&[1]).expect("its text").contains("Guardian")
    };
    assert!(asks_guardian("2/1/2009", false).await, "18 tomorrow");
    assert!(!asks_guardian("1/31/2009", false).await, "18 today");
    assert!(asks_guardian("1/31/2009", true).await, "17 when it was signed");
}

/// A patient with a chart of four entries, and what is asked around it.
async fn with_chart() -> Trial {
    let trial = signed_in().await;
    let list = |items: Value| json!({ "Items": items, "Next": null, "ServerDateTime": "2027-02-01T04:00:00.120Z" });
    trial.says("/chartmodules/912", chart::stored().remove(0));
    trial.says("/definitions", list(chart::kinds().into()));
    trial.says(
        "/preferences",
        list(json!([{ "PrefName": "PracticeTitle", "ValueString": "Example Dental" }, { "PrefName": "EasyHideHospitals", "ValueString": "0" }])),
    );
    trial.says("/patients/912", json!({ "FName": "Maria", "LName": "Muster", "Birthdate": null, "ClinicNum": null, "Ward": "B" }));
    trial.says("/familymodules/912", json!({ "Picture": { "DocNum": 4 } }));
    trial
}

impl Trial {
    async fn chart(&self, wanted: &Value) -> Response {
        let change = |headers: &mut axum::http::HeaderMap| {
            headers.insert(header::CONTENT_TYPE, "application/json".parse().expect("a value"));
        };
        self.ask_with(Method::POST, "/app/papers/Chart", wanted, change).await
    }
}

#[tokio::test]
async fn progress_notes_leave_their_trace_before_the_paper_is_given_out() {
    let trial = with_chart().await;
    assert_eq!(read(trial.chart(&chart::wanted()).await).await.0, [(612.0, 792.0)]);
    let line = ("/audit/trail/Printing".to_owned(), json!({ "Kind": "ProgressNotes", "Action": "Previewed", "PatNum": 912 }));
    assert_eq!(trial.asked().documents, std::slice::from_ref(&line));

    trial.asked().answers = vec![StatusCode::SERVICE_UNAVAILABLE];
    assert_eq!(trial.chart(&chart::wanted()).await.status(), StatusCode::SERVICE_UNAVAILABLE, "no trace, no paper");

    let mut other = chart::wanted();
    other["Rows"][0]["Note"] = json!("Something that isn't stored.");
    let asked = trial.asked().documents.len();
    assert_eq!(code(trial.chart(&other).await).await, is(409, "chart_changed"));
    assert_eq!(trial.asked().documents.len(), asked, "what isn't printed leaves no line");
}

#[tokio::test]
async fn a_birth_date_is_whole_on_paper_also_when_the_screen_hides_it() {
    let trial = with_chart().await;
    let mut wanted = chart::wanted();
    (wanted["Kind"], wanted["Day"], wanted["Filter"]) = (json!("HospitalDayReport"), json!("2026-12-11"), Value::Null);
    wanted["Rows"] = json!([wanted["Rows"][0]]);
    let person = |birthdate: Value| json!({ "FName": "Maria", "LName": "Muster", "Birthdate": birthdate, "ClinicNum": null, "Ward": "B" });
    let shows = async |words: &str| {
        let pdf = to_bytes(trial.chart(&wanted).await.into_body(), usize::MAX).await.expect("a whole file");
        let text = Document::load_mem(&pdf).and_then(|pdf| pdf.extract_text(&[1])).expect("its text");
        // Whether a space stands between two words is up to the reader of the PDF.
        text.replace(char::is_whitespace, "").contains(&words.replace(' ', ""))
    };
    assert!(shows("Birthdate: not shown").await, "an older API, which doesn't know that it is for a paper");
    trial.says("/patients/912?ForPrint=true", person(json!("1990-01-05")));
    assert!(shows("Birthdate: 1/5/1990").await);
}

#[tokio::test]
async fn the_day_report_names_the_clinic_of_its_work() {
    let trial = with_chart().await;
    let mut wanted = chart::wanted();
    (wanted["Kind"], wanted["Day"], wanted["Filter"]) = (json!("HospitalDayReport"), json!("2026-12-11"), Value::Null);
    wanted["Rows"] = json!([wanted["Rows"][0]]);
    let mut stored = chart::stored().remove(0);
    stored["ProgressNotes"][0]["ClinicNum"] = json!(3);
    trial.says("/chartmodules/912", stored);
    trial.says("/clinics/3", json!({ "Description": "Example Dental, north" }));
    let text = async || {
        let pdf = to_bytes(trial.chart(&wanted).await.into_body(), usize::MAX).await.expect("a whole file");
        Document::load_mem(&pdf).and_then(|pdf| pdf.extract_text(&[1])).expect("its text").replace(char::is_whitespace, "")
    };
    let without = text().await;
    assert!(without.contains("ExampleDental") && !without.contains("north"), "this practice has no clinics");
    let clinics = [("PracticeTitle", "Example Dental"), ("EasyHideHospitals", "0"), ("EasyNoClinics", "0")];
    let clinics: Vec<_> = clinics.into_iter().map(|(name, value)| json!({ "PrefName": name, "ValueString": value })).collect();
    trial.says("/preferences", json!({ "Items": clinics, "ServerDateTime": "2027-02-01T04:00:00.120Z" }));
    assert!(text().await.contains("ExampleDental,north"));
}

#[tokio::test]
async fn the_day_report_is_for_practices_that_use_it() {
    let trial = with_chart().await;
    let mut wanted = chart::wanted();
    (wanted["Kind"], wanted["Day"], wanted["Filter"]) = (json!("HospitalDayReport"), json!("2026-12-11"), Value::Null);
    wanted["Rows"] = json!([wanted["Rows"][0]]);
    assert_eq!(pictures(trial.chart(&wanted).await).await, (vec![1], "Day report for hospital".to_owned()));
    assert_eq!(trial.asked().documents.last().expect("a line").1["Kind"], "HospitalDayReport");
    wanted["WithoutPicture"] = json!(true);
    assert_eq!(pictures(trial.chart(&wanted).await).await.0, [0]);
    trial.says(
        "/preferences",
        json!({ "Items": [{ "PrefName": "EasyHideHospitals", "ValueString": "1" }], "ServerDateTime": "2027-02-01T04:00:00.120Z" }),
    );
    assert_eq!(code(trial.chart(&wanted).await).await, is(422, "nothing_to_print"));
}

#[tokio::test]
async fn a_statement_is_the_apis_own() {
    let trial = signed_in().await;
    let answer = trial.paper("/app/papers/Statements/5?Fresh=true", None).await;
    assert_eq!((answer.status(), answer.headers()[header::CONTENT_TYPE].to_str().ok()), (StatusCode::OK, Some("application/pdf")));
    let mark = answer.headers()[header::ETAG].to_str().expect("a mark").to_owned();
    assert_eq!(to_bytes(answer.into_body(), 99).await.expect("a whole file"), "%PDF-1.4 Fresh=true");
    assert_eq!(trial.paper("/app/papers/Statements/5?Fresh=true", Some(&mark)).await.status(), StatusCode::NOT_MODIFIED);
    assert_eq!(code(trial.paper("/app/papers/Statements/6", None).await).await, is(403, "permission_denied"));
    assert_eq!(code(trial.paper("/app/papers/Statements/5?PatNum=1", None).await).await, is(400, "bad_request"));
}
