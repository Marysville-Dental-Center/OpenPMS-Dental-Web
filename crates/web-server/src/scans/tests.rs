// SPDX-License-Identifier: AGPL-3.0-or-later
//! Scanning through the whole web server, from the stand-in scanner of `crates/scanning`. Nothing but 127.0.0.1 is asked.

#[path = "../../../scanning/tests/stand_in/mod.rs"]
#[expect(dead_code, reason = "the tests of the scanning crate use more of it")]
mod stand_in;

use super::{Scans, Sizes, pdf::tests::jpeg};
use crate::tests::{Trial, code, content, is, signed_in_with};
use axum::{
    body::to_bytes,
    http::{Method, StatusCode, header},
};
use scanning::Limits;
use serde_json::{Value, json};
use stand_in::{Reply, StandIn, limits, page, status};
use std::{sync::Arc, time::Duration};
use tokio::{sync::Notify, time::sleep};

const SIZES: Sizes = Sizes { one: 1 << 20, all: 2 << 20 };

/// Somebody is signed in, and the practice has these scanners: `front`, and `back` if there is a second.
async fn with_scanners(scanners: &[&StandIn], scans: Scans) -> Trial {
    let trial = signed_in_with(scans).await;
    let entry = |(id, one): (&str, &&StandIn)| json!({ "Id": id, "Name": format!("The {id}"), "Address": one.address(), "CertificateMark": null });
    let scanners: Vec<_> = ["front", "back"].into_iter().zip(scanners).map(entry).collect();
    trial.has_devices(&json!({ "Scanners": scanners }));
    trial
}

fn feeder() -> Value {
    json!({ "Source": "Feeder", "IsBothSides": true, "Resolution": 300, "Color": "Gray" })
}

impl Trial {
    async fn json(&self, method: Method, address: &str, body: &Value) -> axum::response::Response {
        self.ask_with(method, address, body, |headers| {
            headers.insert(header::CONTENT_TYPE, "application/json".parse().expect("a value"));
        })
        .await
    }

    async fn get(&self, address: &str) -> axum::response::Response {
        self.json(Method::GET, address, &json!({})).await
    }

    /// Begins a scan at the first scanner and gives its address.
    async fn begin(&self, wanted: &Value) -> String {
        let answer = self.json(Method::POST, "/app/scanners/front/scan", wanted).await;
        assert_eq!(answer.status(), StatusCode::ACCEPTED);
        format!("/app/scans/{}", content(answer).await["ScanId"].as_str().expect("a scan"))
    }

    /// How it is once it no longer runs.
    async fn end(&self, scan: &str) -> Value {
        for _ in 0..2000 {
            let shown = content(self.get(scan).await).await;
            if shown["Is"] != "Running" {
                return shown;
            }
            sleep(Duration::from_millis(5)).await;
        }
        panic!("the scan never ended");
    }

    async fn is_gone(&self, scan: &str) {
        for _ in 0..2000 {
            if self.app.scans.open().is_empty() {
                return;
            }
            sleep(Duration::from_millis(5)).await;
        }
        panic!("{scan} is still there");
    }
}

/// Gives two pages, and the third only when somebody says so.
async fn slow(word: &Arc<Notify>) -> StandIn {
    let word = Arc::clone(word);
    StandIn::with(9, move |asked| (asked.for_page() && asked.pages_before() == 2).then(|| Reply::After(Arc::clone(&word), Box::new(status(404)))))
        .await
}

async fn has(trial: &Trial, scan: &str, pages: usize) {
    for _ in 0..2000 {
        if content(trial.get(scan).await).await["Pages"] == pages {
            return;
        }
        sleep(Duration::from_millis(5)).await;
    }
    panic!("{pages} pages never came");
}

#[tokio::test]
async fn pages_come_from_the_scanner_to_who_asked_for_them() {
    let scanner = StandIn::new(3).await;
    let trial = with_scanners(&[&scanner], Scans::new(SIZES, limits())).await;
    assert_eq!(
        content(trial.get("/app/scanners").await).await,
        json!({ "Scanners": [{ "Id": "front", "Name": "The front", "IsEncrypted": false, "FirstFor": [] }] })
    );
    let offered = content(trial.get("/app/scanners/front").await).await;
    assert_eq!(offered["Sources"].as_array().map(Vec::len), Some(3));
    let both = &offered["Sources"][2];
    assert_eq!((&both["Source"], &both["IsBothSides"]), (&json!("Feeder"), &json!(true)));
    assert_eq!(both["Colors"][1], json!({ "Color": "Gray", "Resolutions": [200, 300, 600] }));

    let scan = trial.begin(&feeder()).await;
    let shown = trial.end(&scan).await;
    assert_eq!((&shown["Pages"], &shown["Is"], shown.get("Reason")), (&json!(3), &json!("Done"), None));
    for number in 1..=3 {
        let answer = trial.get(&format!("{scan}/pages/{number}")).await;
        assert_eq!([&answer.headers()["content-type"], &answer.headers()["cache-control"]], ["image/jpeg", "no-store"]);
        assert_eq!(to_bytes(answer.into_body(), 1000).await.expect("a page"), page(number));
    }
    for number in ["0", "4"] {
        assert_eq!(code(trial.get(&format!("{scan}/pages/{number}")).await).await, is(404, "no_such_scan"));
    }

    // Nobody else learns that there are any.
    let other = trial.another();
    for address in [scan.clone(), format!("{scan}/pages/1")] {
        assert_eq!(code(other.get(&address).await).await, is(404, "no_such_scan"));
    }
    assert_eq!(code(other.json(Method::POST, &format!("{scan}/stop"), &json!({})).await).await, is(404, "no_such_scan"));
    other.json(Method::DELETE, &scan, &json!({})).await;
    assert_eq!(trial.end(&scan).await["Pages"], 3);

    assert_eq!(trial.json(Method::DELETE, &scan, &json!({})).await.status(), StatusCode::NO_CONTENT);
    assert_eq!(code(trial.get(&scan).await).await, is(404, "no_such_scan"));
}

#[tokio::test]
async fn what_the_scanner_says_is_the_end_of_the_scan_and_more_can_be_added() {
    let word = Arc::new(Notify::new());
    let scanner = slow(&word).await;
    let trial = with_scanners(&[&scanner], Scans::new(SIZES, limits())).await;
    let scan = trial.begin(&feeder()).await;
    has(&trial, &scan, 2).await;
    // The scanner keeps its third request waiting for ever. If that came only with the next scan, that one would never end.
    while scanner.seen().iter().filter(|line| line.ends_with("/NextDocument")).count() < 3 {
        sleep(Duration::from_millis(1)).await;
    }
    assert_eq!(trial.json(Method::POST, &format!("{scan}/stop"), &json!({})).await.status(), StatusCode::NO_CONTENT);
    scanner.sees_the_end().await;
    let shown = trial.end(&scan).await;
    assert_eq!((&shown["Pages"], &shown["Is"], &shown["Reason"]), (&json!(2), &json!("Stopped"), &json!("Cancelled")));

    // A new scan would leave the pages behind, so only adding to them goes.
    let answer = trial.json(Method::POST, "/app/scanners/front/scan", &feeder()).await;
    assert_eq!(answer.status(), StatusCode::CONFLICT);
    let told = content(answer).await;
    assert_eq!((&told["code"], format!("/app/scans/{}", told["ScanId"].as_str().unwrap_or_default())), (&json!("scan_open"), scan.clone()));
    let mut more = feeder();
    more["ScanId"] = scan.trim_start_matches("/app/scans/").into();
    assert_eq!(trial.begin(&more).await, scan);
    assert!(trial.end(&scan).await["Pages"].as_u64() > Some(2));

    more["ScanId"] = "another".into();
    assert_eq!(code(trial.json(Method::POST, "/app/scanners/front/scan", &more).await).await, is(404, "no_such_scan"));
    let mut glass = feeder();
    glass["Source"] = "Glass".into();
    assert_eq!(code(trial.json(Method::POST, "/app/scanners/front/scan", &glass).await).await, is(422, "scanner_says"));
    assert_eq!(code(trial.json(Method::POST, "/app/scanners/side/scan", &feeder()).await).await, is(404, "no_such_scanner"));
}

#[tokio::test]
async fn an_empty_feeder_is_said() {
    let scanner = StandIn::new(0).await;
    let trial = with_scanners(&[&scanner], Scans::new(SIZES, limits())).await;
    let scan = trial.begin(&feeder()).await;
    let shown = trial.end(&scan).await;
    assert_eq!((&shown["Pages"], &shown["Is"], &shown["Reason"]), (&json!(0), &json!("Stopped"), &json!("FeederEmpty")));
}

#[tokio::test]
async fn one_person_at_a_scanner_and_only_as_many_as_there_is_room_for() {
    let word = Arc::new(Notify::new());
    let (front, back) = (slow(&word).await, slow(&word).await);
    let sizes = Sizes { one: 1 << 20, all: (1 << 20) + 10 };
    let trial = with_scanners(&[&front, &back], Scans::new(sizes, limits())).await;
    let scan = trial.begin(&feeder()).await;
    has(&trial, &scan, 2).await;
    let other = trial.another();
    assert_eq!(code(other.json(Method::POST, "/app/scanners/front/scan", &feeder()).await).await, is(409, "scanner_busy"));
    let answer = other.json(Method::POST, "/app/scanners/back/scan", &feeder()).await;
    assert!(answer.headers().contains_key("retry-after"));
    assert_eq!(code(answer).await, is(503, "no_room"));
    assert_eq!(back.connections(), 0, "no paper is drawn in");
    trial.json(Method::DELETE, &scan, &json!({})).await;
    front.sees_the_end().await;
    other.begin(&feeder()).await;
}

#[tokio::test]
async fn pages_go_with_the_session_and_after_a_time() {
    let word = Arc::new(Notify::new());
    let scanner = slow(&word).await;
    let trial = with_scanners(&[&scanner], Scans::new(SIZES, limits())).await;
    let scan = trial.begin(&feeder()).await;
    has(&trial, &scan, 2).await;
    trial.json(Method::POST, "/app/signout", &json!({})).await;
    trial.is_gone(&scan).await;
    scanner.sees_the_end().await;

    let scanner = StandIn::new(1).await;
    let trial = with_scanners(&[&scanner], Scans::new(SIZES, limits()).kept(Duration::from_millis(300))).await;
    let scan = trial.begin(&feeder()).await;
    trial.end(&scan).await;
    trial.is_gone(&scan).await;
}

#[tokio::test]
async fn an_address_is_tried_only_for_who_may_set_up_and_only_near() {
    let scanner = StandIn::new(1).await;
    let address = json!({ "Address": scanner.address() });
    let trial = signed_in_with(Scans::new(SIZES, limits())).await;
    assert_eq!(code(trial.json(Method::POST, "/app/scanners/test", &address).await).await, is(403, "permission_denied"));
    assert_eq!(scanner.connections(), 0);
    trial.may_set_up();
    let found = content(trial.json(Method::POST, "/app/scanners/test", &address).await).await;
    assert_eq!((&found["CertificateMark"], found["Sources"].as_array().map(Vec::len)), (&Value::Null, Some(3)));
    // What another kind of server says is not passed on.
    let other = StandIn::with(0, |_| Some(stand_in::xml("<html>something inside</html>"))).await;
    let answer = content(trial.json(Method::POST, "/app/scanners/test", &json!({ "Address": other.address() })).await).await;
    assert_eq!((&answer["code"], &answer["Reason"]), (&json!("scanner_says"), &json!("NotUnderstood")));
    assert!(!answer.to_string().contains("inside"), "{answer}");

    let trial = signed_in_with(Scans::new(SIZES, Limits::default())).await;
    trial.may_set_up();
    let before = scanner.connections();
    for address in [scanner.address(), "http://192.0.2.20".into(), "ftp://192.168.1.20".into(), "http://a:b@192.168.1.20".into()] {
        let answer = trial.json(Method::POST, "/app/scanners/test", &json!({ "Address": address })).await;
        assert_eq!(code(answer).await, is(422, "scanner_address"), "{address}");
    }
    assert_eq!(scanner.connections(), before);
    assert_eq!(super::for_log("http://a:b@192.168.1.20"), "left out, as there may be a password in it");
}

/// A scanner with real heads of pictures: 100 by 200 points, and each page one wider than the one before.
async fn with_pictures(pages: usize) -> StandIn {
    StandIn::with(pages, move |asked| {
        let number = asked.pages_before();
        let picture = || jpeg(100 + u16::try_from(number).expect("few"), 200, 1);
        (asked.for_page() && number < pages).then(|| Reply::Full(200, vec![("Content-Type", "image/jpeg".into())], picture()))
    })
    .await
}

fn filing(pages: &Value) -> Value {
    json!({ "PatNum": 912, "DocCategory": 135, "Description": "Invented letter", "Pages": pages })
}

#[tokio::test]
async fn pages_become_one_document_once() {
    let scanner = with_pictures(3).await;
    let trial = with_scanners(&[&scanner], Scans::new(SIZES, limits())).await;
    let scan = trial.begin(&feeder()).await;
    trial.end(&scan).await;
    let address = format!("{scan}/file");
    for bad in [
        json!([]),
        json!([{ "Number": 4 }]),
        json!([{ "Number": 0 }]),
        json!([{ "Number": 1 }, { "Number": 1 }]),
        json!([{ "Number": 1, "Turned": 45 }]),
    ] {
        assert_eq!(code(trial.json(Method::POST, &address, &filing(&bad)).await).await, is(422, "bad_pages"), "{bad}");
    }
    assert!(trial.asked().files.is_empty());

    // The answer is lost on the way; the same is sent again.
    let pages = json!([{ "Number": 3, "Turned": 90 }, { "Number": 1 }]);
    trial.asked().answers = vec![StatusCode::INTERNAL_SERVER_ERROR];
    assert_eq!(trial.json(Method::POST, &address, &filing(&pages)).await.status(), StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(trial.end(&scan).await["Pages"], 3, "nothing is gone");
    for _ in 0..2 {
        assert_eq!(content(trial.json(Method::POST, &address, &filing(&pages)).await).await, json!({ "DocNum": 5021 }));
    }
    {
        let asked = trial.asked();
        assert_eq!((asked.files.len(), asked.documents.len()), (2, 2), "the third time nobody asks the API");
        assert!(asked.files[0] == asked.files[1] && asked.documents[0] == asked.documents[1], "the same request");
        let (head, file) = &asked.files[0];
        let about: Value = head.lines().find(|line| line.starts_with('{')).and_then(|line| serde_json::from_str(line).ok()).expect("what it is");
        assert_eq!((&about["PatNum"], &about["Extension"]), (&json!(912), &json!(".pdf")));
        let end = file.windows(5).rposition(|five| five == b"%%EOF").expect("a whole PDF") + 6;
        assert_eq!(about["Sha256"], super::filing::sha256_of(&file[..end]));
        let pdf = lopdf::Document::load_mem(&file[..end]).expect("a PDF");
        let widths: Vec<_> = pdf.get_pages().into_values().map(|page| pdf.get_page_images(page).expect("images")[0].width).collect();
        assert_eq!(widths, [102, 100], "in the order of the page");
        let (address, document) = &asked.documents[0];
        assert_eq!((address.as_str(), &document["DocCategory"], &document["FileName"]), ("/documents", &json!(135), &json!("a.pdf")));
        assert_eq!((&document["Sha256"], &document["Description"]), (&about["Sha256"], &json!("Invented letter")));
    }
    let shown = content(trial.get(&scan).await).await;
    assert_eq!((&shown["Is"], &shown["DocNum"], &shown["Pages"]), (&json!("Filed"), &json!(5021), &json!(0)));
    assert_eq!(code(trial.json(Method::POST, &address, &filing(&json!([{ "Number": 2 }]))).await).await, is(404, "no_such_scan"));
    assert_ne!(trial.begin(&feeder()).await, scan, "the next paper");
}

#[tokio::test]
async fn one_page_stays_a_picture_and_a_no_takes_the_file_back() {
    let scanner = with_pictures(1).await;
    let trial = with_scanners(&[&scanner], Scans::new(SIZES, limits())).await;
    let scan = trial.begin(&feeder()).await;
    trial.end(&scan).await;
    let (address, pages) = (format!("{scan}/file"), json!([{ "Number": 1 }]));
    trial.asked().answers = vec![StatusCode::CONFLICT];
    assert_eq!(code(trial.json(Method::POST, &address, &filing(&pages)).await).await, is(409, "no"));
    assert_eq!(trial.asked().documents.last().expect("a request").0, "/documents", "the first request may still be at work, so the file stays");
    trial.asked().answers = vec![StatusCode::BAD_REQUEST];
    assert_eq!(code(trial.json(Method::POST, &address, &filing(&pages)).await).await, is(400, "no"));
    assert_eq!(trial.asked().documents.last().expect("a request").0, "/documents/Files/Discard");
    assert_eq!(trial.json(Method::POST, &address, &filing(&pages)).await.status(), StatusCode::OK);
    let asked = trial.asked();
    assert!(asked.files[0].0.contains(r#""Extension":".jpg""#) && asked.files[0].1.starts_with(&jpeg(100, 200, 1)));
    assert!(asked.files[0] == asked.files[1], "until there is a plain no it is the same file");
    assert_ne!(asked.files[1].0, asked.files[2].0, "a file that was taken back has another key");
}

#[tokio::test]
async fn one_page_that_is_turned_stays_a_picture_and_its_record_says_so() {
    let scanner = with_pictures(1).await;
    let trial = with_scanners(&[&scanner], Scans::new(SIZES, limits())).await;
    let scan = trial.begin(&feeder()).await;
    trial.end(&scan).await;
    let turned = filing(&json!([{ "Number": 1, "Turned": 270 }]));
    assert_eq!(trial.json(Method::POST, &format!("{scan}/file"), &turned).await.status(), StatusCode::OK);
    let asked = trial.asked();
    assert!(asked.files[0].0.contains(r#""Extension":".jpg""#) && asked.files[0].1.starts_with(&jpeg(100, 200, 1)), "the scanner's own bytes");
    let (_, document) = &asked.documents[0];
    assert_eq!((&document["ImgType"], &document["DegreesRotated"]), (&json!("Document"), &json!(270)));
    assert_eq!(document.get("PrintHeading"), None);
}

#[tokio::test]
async fn an_old_film_is_filed_as_an_x_ray() {
    for (kind, heading) in [("Radiograph", Some(&json!(true))), ("Photo", None)] {
        let scanner = with_pictures(1).await;
        let trial = with_scanners(&[&scanner], Scans::new(SIZES, limits())).await;
        let scan = trial.begin(&feeder()).await;
        trial.end(&scan).await;
        let mut film = filing(&json!([{ "Number": 1 }]));
        film["ImgType"] = kind.into();
        assert_eq!(trial.json(Method::POST, &format!("{scan}/file"), &film).await.status(), StatusCode::OK);
        let asked = trial.asked();
        let (_, document) = asked.documents.last().expect("a request");
        assert_eq!((&document["ImgType"], document.get("PrintHeading"), document.get("DegreesRotated")), (&json!(kind), heading, None));
    }
}

#[tokio::test]
async fn only_a_document_has_several_pages() {
    let scanner = with_pictures(2).await;
    let trial = with_scanners(&[&scanner], Scans::new(SIZES, limits())).await;
    let scan = trial.begin(&feeder()).await;
    trial.end(&scan).await;
    let address = format!("{scan}/file");
    let mut both = filing(&json!([{ "Number": 1 }, { "Number": 2 }]));
    for kind in ["Radiograph", "Photo"] {
        both["ImgType"] = kind.into();
        assert_eq!(code(trial.json(Method::POST, &address, &both).await).await, is(422, "bad_pages"), "{kind}");
    }
    both["ImgType"] = "Video".into();
    assert!(trial.json(Method::POST, &address, &both).await.status().is_client_error(), "no such type here");
    assert!(trial.asked().files.is_empty());
    both["ImgType"] = "Document".into();
    assert_eq!(trial.json(Method::POST, &address, &both).await.status(), StatusCode::OK);
}

#[tokio::test]
async fn a_lost_answer_to_the_file_leaves_it_in_doubt() {
    let scanner = with_pictures(1).await;
    let trial = with_scanners(&[&scanner], Scans::new(SIZES, limits())).await;
    let scan = trial.begin(&feeder()).await;
    trial.end(&scan).await;
    let (address, pages) = (format!("{scan}/file"), json!([{ "Number": 1 }]));
    trial.asked().breaks = Some("Files");
    assert_eq!(code(trial.json(Method::POST, &address, &filing(&pages)).await).await, is(502, "save_in_doubt"));
    assert_eq!(trial.json(Method::POST, &address, &filing(&pages)).await.status(), StatusCode::OK);
    let asked = trial.asked();
    assert!(asked.files.len() == 2 && asked.files[0] == asked.files[1], "the same file once more");
}

#[tokio::test]
async fn what_cannot_be_filed_is_said_early() {
    let scanner = StandIn::new(1).await;
    let trial = with_scanners(&[&scanner], Scans::new(SIZES, limits())).await;
    trial.asked().takes_no_files = true;
    assert_eq!(code(trial.json(Method::POST, "/app/scanners/front/scan", &feeder()).await).await, is(409, "files_not_accepted"));
    assert_eq!(scanner.connections(), 0, "no paper is drawn in");
    trial.asked().takes_no_files = false;
    let scan = trial.begin(&feeder()).await;
    trial.end(&scan).await;
    let answer = content(trial.json(Method::POST, &format!("{scan}/file"), &filing(&json!([{ "Number": 1 }]))).await).await;
    assert_eq!((&answer["code"], &answer["Number"]), (&json!("page_broken"), &json!(1)));
}
