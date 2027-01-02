// SPDX-License-Identifier: AGPL-3.0-or-later
//! Printing through the whole web server, to a made-up print system. Nothing but 127.0.0.1 is asked, and no paper comes out anywhere.

use super::{Prints, system::PrintSystem};
use crate::tests::{Trial, code, content, is, signed_in_to_print};
use axum::{
    Router,
    body::{Body, Bytes},
    extract::State,
    http::{Method, StatusCode, Uri, header},
    response::{IntoResponse, Response},
    routing::any,
};
use ipp::{parser::IppParser, prelude::*, reader::IppReader, value::IppName};
use serde_json::{Value, json};
use std::{
    io::{Cursor, Read},
    net::SocketAddr,
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::{
    net::{TcpListener, TcpSocket},
    time::sleep,
};

/// What the made-up print system was given, and how it behaves.
#[derive(Default)]
struct Cups {
    jobs: Vec<(String, IppAttributes, Vec<u8>)>,
    job_state: i32,
    /// It takes the job, and then its answer is nonsense.
    forgets_to_answer: bool,
    /// It takes no job.
    refuses: bool,
}

type Shared = Arc<Mutex<Cups>>;

fn add(answer: &mut IppRequestResponse, group: DelimiterTag, name: &str, value: IppValue) {
    answer.attributes_mut().add(group, IppAttribute::new(IppName::new(name).expect("a short name"), value));
}

fn printer(answer: &mut IppRequestResponse, name: &str, state: i32, reason: &str) {
    let mut group = IppAttributeGroup::new(DelimiterTag::PrinterAttributes);
    let words = [("printer-name", name), ("printer-info", "Invented printer"), ("printer-location", "Front desk")];
    let values = words.map(|(name, text)| (name, IppValue::new_name_without_language(text).expect("a short text")));
    let more = [("printer-state", IppValue::Enum(state)), ("printer-state-reasons", IppValue::new_keyword(reason).expect("a short word"))];
    for (name, value) in values.into_iter().chain(more) {
        group.attributes_mut().push(IppAttribute::new(IppName::new(name).expect("a short name"), value));
    }
    answer.attributes_mut().groups_mut().push(group);
}

async fn cups(State(cups): State<Shared>, uri: Uri, body: Bytes) -> Response {
    let asked = IppParser::new(IppReader::new(Cursor::new(body))).parse().expect("a good request");
    let (operation, attributes) = (asked.header().operation_or_status, asked.attributes().clone());
    let mut document = Vec::new();
    asked.into_payload().read_to_end(&mut document).expect("from memory");
    let mut cups = cups.lock().expect("no test panics while it holds this");
    let status = if cups.refuses && operation == Operation::PrintJob as i16 {
        ipp::model::StatusCode::ClientErrorNotPossible
    } else {
        ipp::model::StatusCode::SuccessfulOk
    };
    let mut answer = IppRequestResponse::new_response(IppVersion::v1_1(), status, 1).expect("an answer");
    if operation == Operation::CupsGetPrinters as i16 {
        printer(&mut answer, "Labels", 5, "media-empty-error");
        printer(&mut answer, "Letter", 3, "none");
        printer(&mut answer, "not/plain", 3, "none");
    } else if operation == Operation::GetJobAttributes as i16 {
        add(&mut answer, DelimiterTag::JobAttributes, "job-state", IppValue::Enum(cups.job_state));
    } else if !cups.refuses {
        cups.jobs.push((uri.path().to_owned(), attributes, document));
        if cups.forgets_to_answer {
            return "nonsense".into_response();
        }
        add(&mut answer, DelimiterTag::JobAttributes, "job-id", IppValue::Integer(77));
    }
    ([(header::CONTENT_TYPE, "application/ipp")], Body::from(answer.to_bytes())).into_response()
}

/// Two printers of the list, one of which the print system knows, and another that it doesn't.
async fn with_printers() -> (Trial, Shared) {
    let shared = Shared::default();
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
    let address = listener.local_addr().expect("an address");
    let app = Router::new().fallback(any(cups)).with_state(Arc::clone(&shared));
    tokio::spawn(async move { axum::serve(listener, app).await });
    (with_list(address).await, shared)
}

async fn with_list(print_system: SocketAddr) -> Trial {
    let trial = signed_in_to_print(Prints::new(PrintSystem::within(print_system, (Duration::from_secs(2), Duration::from_secs(2))))).await;
    let entry = |(id, queue)| json!({ "Id": id, "Name": format!("The {id}"), "Queue": queue });
    let printers = [("labels", "Labels"), ("gone", "Gone")].map(entry);
    trial.has_devices(&json!({ "Printers": printers }));
    trial
}

impl Trial {
    async fn print(&self, key: &str, body: &Value) -> Response {
        let change = |headers: &mut axum::http::HeaderMap| {
            headers.insert(header::CONTENT_TYPE, "application/json".parse().expect("a value"));
            if !key.is_empty() {
                headers.insert("idempotency-key", key.parse().expect("a value"));
            }
        };
        self.ask_with(Method::POST, "/app/printers/labels/jobs", body, change).await
    }

    async fn look(&self, address: &str) -> Response {
        self.ask_with(Method::GET, address, &json!({}), |_| ()).await
    }
}

fn given(cups: &Shared) -> usize {
    cups.lock().expect("no test panics while it holds this").jobs.len()
}

#[tokio::test]
async fn a_document_is_printed_once_and_noted_once() {
    let (trial, cups) = with_printers().await;
    // Longer than any port: the print system's address has one, and it may contain a short number.
    let number = 1_000_030;
    let wanted = json!({ "DocNum": number, "Copies": 2 });
    let first = trial.print("a", &wanted).await;
    assert_eq!(first.status(), StatusCode::ACCEPTED);
    let job = content(first).await["JobId"].as_str().expect("a job").to_owned();
    assert_eq!(content(trial.print("a", &wanted).await).await, json!({ "JobId": job }), "the same job");
    assert_eq!(code(trial.print("a", &json!({ "DocNum": 31 })).await).await, is(409, "idempotency_mismatch"));
    {
        let cups = cups.lock().expect("no test panics while it holds this");
        let [(path, attributes, document)] = &cups.jobs[..] else { panic!("{} jobs", cups.jobs.len()) };
        assert_eq!((path.as_str(), &document[..]), ("/printers/Labels", &b"%PDF-1.4 invented"[..]));
        let job = attributes.first_of(DelimiterTag::JobAttributes).expect("how to print");
        assert_eq!(job.get("copies").expect("how many").value(), &IppValue::Integer(2));
        let said = format!("{attributes:?}");
        assert!(said.contains("Open PMS") && !said.contains(&number.to_string()), "the print system learns nothing about the document: {said}");
    }
    for _ in 0..400 {
        if !trial.asked().documents.is_empty() {
            break;
        }
        sleep(Duration::from_millis(5)).await;
    }
    assert_eq!(trial.asked().documents, [("/audit/trail/Printing".to_owned(), json!({ "Kind": "ImagePdf", "Action": "Printed", "DocNum": number }))]);

    let address = format!("/app/printers/labels/jobs/{job}");
    for (state, shown) in [
        (3, json!({ "Is": "Waiting", "Reason": "PaperEmpty" })),
        (5, json!({ "Is": "Printing", "Reason": "PaperEmpty" })),
        (8, json!({ "Is": "Stopped", "Reason": "PaperEmpty" })),
        (9, json!({ "Is": "Done", "Reason": null })),
    ] {
        cups.lock().expect("no test panics while it holds this").job_state = state;
        assert_eq!(content(trial.look(&address).await).await, shown);
    }
    assert_eq!(code(trial.another().look(&address).await).await, is(404, "no_such_job"), "another person's print");
    assert_eq!(trial.print("b", &wanted).await.status(), StatusCode::ACCEPTED);
    assert_eq!(given(&cups), 2, "another key is another print");
}

#[tokio::test]
async fn a_lost_answer_never_prints_twice() {
    let (trial, cups) = with_printers().await;
    cups.lock().expect("no test panics while it holds this").forgets_to_answer = true;
    for _ in 0..2 {
        assert_eq!(code(trial.print("a", &json!({ "DocNum": 30 })).await).await, is(502, "print_in_doubt"));
    }
    assert_eq!(given(&cups), 1);
}

#[tokio::test]
async fn what_was_not_printed_can_be_tried_again() {
    let (trial, cups) = with_printers().await;
    cups.lock().expect("no test panics while it holds this").refuses = true;
    assert_eq!(code(trial.print("a", &json!({ "DocNum": 30 })).await).await, is(502, "printer_refused"));
    cups.lock().expect("no test panics while it holds this").refuses = false;
    assert_eq!(trial.print("a", &json!({ "DocNum": 30 })).await.status(), StatusCode::ACCEPTED);
    assert_eq!(given(&cups), 1);

    // Bound and not listening: the port is taken, so no test beside this one can get it, and who connects is refused.
    let taken = TcpSocket::new_v4().expect("a socket");
    taken.bind(SocketAddr::from(([127, 0, 0, 1], 0))).expect("a free port");
    let nobody = taken.local_addr().expect("an address");
    let trial = with_list(nobody).await;
    assert_eq!(code(trial.print("a", &json!({ "DocNum": 30 })).await).await, is(502, "printer_unreachable"));
    assert!(trial.asked().documents.is_empty(), "nothing was printed, so nothing is noted");
}

#[tokio::test]
async fn only_pdfs_that_the_person_may_read_are_printed() {
    let (trial, cups) = with_printers().await;
    for (body, refused) in [
        (json!({ "DocNum": 2 }), is(422, "not_printable")),
        (json!({ "DocNum": 3 }), is(403, "permission_denied")),
        (json!({ "DocNum": 30, "Copies": 0 }), is(400, "bad_request")),
        (json!({ "DocNum": 30, "Copies": 21 }), is(400, "bad_request")),
    ] {
        assert_eq!(code(trial.print("a", &body).await).await, refused, "{body}");
    }
    assert_eq!(code(trial.print("", &json!({ "DocNum": 30 })).await).await, is(400, "bad_request"), "without a key");
    assert_eq!(given(&cups), 0);
}

#[tokio::test]
async fn an_api_without_the_list_has_no_printers() {
    let trial = signed_in_to_print(Prints::new(PrintSystem::new(SocketAddr::from(([127, 0, 0, 1], 1))))).await;
    // It says no, it has no such preference, and then it answers with another one.
    for answer in [None, Some(json!([])), Some(json!([{ "PrefName": "PracticeTitle", "ValueString": "Example Dental" }]))] {
        if let Some(items) = answer {
            trial.asked().says.insert("/preferences".into(), json!({ "Items": items, "Next": null }));
        }
        assert_eq!(content(trial.look("/app/printers").await).await, json!({ "Printers": [] }));
        assert_eq!(content(trial.look("/app/scanners").await).await, json!({ "Scanners": [] }));
        assert_eq!(code(trial.print("a", &json!({ "DocNum": 30 })).await).await, is(404, "no_such_printer"));
    }
}

#[tokio::test]
async fn printers_are_shown_as_they_are() {
    let (trial, _cups) = with_printers().await;
    let labels = json!({ "Id": "labels", "Name": "The labels", "Is": "Stopped", "Reason": "PaperEmpty" });
    let gone = json!({ "Id": "gone", "Name": "The gone", "Is": "Missing", "Reason": null });
    assert_eq!(content(trial.look("/app/printers").await).await, json!({ "Printers": [labels, gone] }));
    assert_eq!(code(trial.look("/app/printers/queues").await).await, is(403, "permission_denied"));
    trial.may_set_up();
    let queues = content(trial.look("/app/printers/queues").await).await;
    assert_eq!(queues["Queues"].as_array().map(Vec::len), Some(2), "a name that can't stand in an address is left out");
    assert_eq!(queues["Queues"][1], json!({ "Queue": "Letter", "About": "Invented printer", "Place": "Front desk", "Is": "Ready", "Reason": null }));
}
