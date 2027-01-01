// SPDX-License-Identifier: AGPL-3.0-or-later
//! Papers through the whole web server, of made-up answers of the API. Where each text stands is tested in `crates/paper`.

use crate::tests::{Trial, code, content, is, signed_in};
use axum::{
    body::to_bytes,
    http::{Method, StatusCode, header},
    response::Response,
};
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
async fn a_claim_that_would_lack_something_is_no_paper() {
    let trial = signed_in().await;
    trial.says("/claims/FillForms", claim(1, "ours.gif", true));
    assert_eq!(code(trial.paper("/app/papers/Claims?ClaimNum=71", None).await).await, is(422, "paper_picture"));
    trial.says("/claims/FillForms", claim(1, "ours.gif", false));
    assert_eq!(read(trial.paper("/app/papers/Claims?ClaimNum=71", None).await).await.0.len(), 1, "the form is printed without its pictures");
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
        let change = |headers: &mut axum::http::HeaderMap| {
            headers.insert(header::CONTENT_TYPE, "application/json".parse().expect("a value"));
        };
        self.ask_with(Method::POST, "/app/papers/Sheets", wanted, change).await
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
    let place = [25, 10, 300, 19];
    for (one, refused) in [
        (field("PatImage", "", "4021", place), "paper_picture"),
        (field("Image", "logo.png", "", place), "paper_picture"),
        (field("Special", "toothChart", "", place), "paper_picture"),
        (field("SigBox", "", "0abc", place), "paper_picture"),
        (field("Grid", "ProcsWithFee", "", place), "paper_picture"),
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
    let list = |items: Value| json!({ "Items": items, "Next": null, "ServerDateTime": "2027-01-31T08:00:00-08:00" });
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
    let list = |items: Value| json!({ "Items": items, "Next": null, "ServerDateTime": "2027-01-31T08:00:00-08:00" });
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
