// SPDX-License-Identifier: AGPL-3.0-or-later
//! The whole server against a made-up API.

use crate::{
    App,
    copies::Copies,
    door,
    hand::{Hands, Time},
    helper_file,
    helper_hub::{Do, Now, Recorded, Wanted},
    helper_pairing::Known,
    helper_routes::Around,
    helper_start::{self, Order, Ready},
    papers::Desk,
    prints::{PrintSystem, Prints},
    routes,
    scans::{Scans, Sizes},
    sign_in::{Shown, Tickets, Ways},
};
use api_client::{Api, Issued, Limits, SignInUser};
use axum::{
    Json, Router,
    body::{Body, to_bytes},
    extract::{ConnectInfo, Path, State},
    http::{HeaderMap, HeaderValue, Method, Request, StatusCode, Uri, header},
    response::{IntoResponse, Response},
    routing::{any, get, post},
};
use futures_util::StreamExt;
use helper_protocol::{
    FromHelper, FromServer, Is, Mount, NotFiled, Note, NoteKey, Shown as OfPatient, Slot, State as SeriesState, What, pipe, proof, proof_of_key,
};
use ring::{
    rand::SystemRandom,
    signature::{ECDSA_P256_SHA256_FIXED_SIGNING, EcdsaKeyPair, KeyPair},
};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    net::SocketAddr,
    sync::{Arc, Mutex, MutexGuard},
    time::Duration,
};
use tokio::{
    io::AsyncReadExt,
    net::{TcpListener, TcpSocket},
    time::timeout,
};
use tower::ServiceExt;
use windows_sign_in::{Account, Answer, Refused};

mod hand;

/// What the made-up API was asked, and what it does.
#[derive(Default)]
pub struct Asked {
    /// Method, address, token, and which of the page's headers came through.
    requests: Vec<(String, String, String, Vec<String>)>,
    /// The token that is good; the refresh token is the same with `r` before it.
    token: u32,
    /// The token is too old; only a refresh gives a good one.
    stale: bool,
    /// What the API needs isn't there.
    is_down: bool,
    /// Once set, the session is over.
    ended: Option<&'static str>,
    /// What was told of passwords: account, right or wrong.
    attempts: Attempts,
    /// Sessions that were opened: the user, and how they were checked.
    opened: Opened,
    /// What came to sign a treatment plan: who signs beside the user, in both places, and whether a screen was asked for.
    signed: Vec<[Option<String>; 3]>,
    /// What it answers there, one after another; then 200. 0: nothing, as if the line broke.
    sign_answers: Vec<u16>,
    /// The tokens whose sessions were closed.
    closed: Vec<String>,
    /// Bodies of what was sent in on the legacy sends.
    settled: Vec<Value>,
    /// The user may set up computers.
    may_set_up: bool,
    /// Document 1 is shown inverted.
    pub is_inverted: bool,
    /// Patient 912 was merged into 913.
    is_merged: bool,
    /// What was filed: the patient, the slot and the key of the file.
    filed: Vec<(Value, Value, String)>,
    /// What was sent to file an image or to write that one was discarded, whole.
    sent: Vec<Value>,
    /// An image that was filed for this patient before, and is there still.
    is_there: Option<u64>,
    /// An image that waits is in the chart of patient 912 already, in slot 702.
    is_in_slot: bool,
    /// Mount 55 was discarded: whoever names it hears 404.
    is_mount_gone: bool,
    /// The next filing is refused with this code.
    refuses: Option<&'static str>,
    /// The next filing, or discarding, is done and its answer can't be read.
    is_garbled: bool,
    /// The next answer of this address breaks off on its way.
    pub breaks: Option<&'static str>,
    /// The description of document 9001, and how often one was saved.
    described: (String, u32),
    /// The user may do with images what their names say.
    images: Vec<&'static str>,
    /// Files that were given: the beginning of the request up to its second empty line, and what came after.
    pub files: Vec<(String, Vec<u8>)>,
    /// What was asked about documents: the address and the body.
    pub documents: Vec<(String, Value)>,
    /// The next answers to a new document, before the usual one.
    pub answers: Vec<StatusCode>,
    /// What is answered to the questions for papers, by their address.
    pub says: HashMap<String, Value>,
    /// Those questions.
    pub filled: Vec<(String, Value)>,
    /// The practice takes no files.
    pub takes_no_files: bool,
}

type Attempts = Vec<(String, bool)>;
type Opened = Vec<(i64, String)>;
type Made = Arc<Mutex<Asked>>;

const SHORT: Limits =
    Limits { connect: Duration::from_millis(500), answer: Duration::from_secs(2), file: Duration::from_secs(5), silence: Duration::from_millis(500) };

const EVENTS: &str = "id: 5\nevent: position\ndata: {\"Series\":\"a\",\"EventNum\":5}\n\nid: 6\nevent: appointment.updated\ndata: {\"EventNum\":6,\"Type\":\"appointment.updated\"}\n\n";

fn tokens(number: u32) -> Value {
    json!({ "AccessToken": format!("t{number}"), "RefreshToken": format!("rt{number}"), "ExpiresAt": "2127-01-01T08:00:00-08:00", "IdleTimeout": "00:20:00" })
}

fn refused(reason: &str) -> Response {
    let problem = json!({ "type": "about:blank", "title": "Ended", "status": 401, "code": "session_ended", "EndedReason": reason });
    (StatusCode::UNAUTHORIZED, Json(problem)).into_response()
}

async fn refresh(State(made): State<Made>, Json(body): Json<Value>) -> Response {
    let mut asked = made.lock().expect("no test panics while it holds this");
    if let Some(reason) = asked.ended {
        return refused(reason);
    }
    assert_eq!(body["RefreshToken"], format!("rt{}", asked.token), "a refresh token is used once");
    asked.token += 1;
    asked.stale = false;
    Json(tokens(asked.token)).into_response()
}

async fn anything(State(made): State<Made>, method: Method, uri: Uri, headers: HeaderMap) -> Response {
    let mut asked = made.lock().expect("no test panics while it holds this");
    let token = headers.get(header::AUTHORIZATION).and_then(|v| v.to_str().ok()).unwrap_or_default().to_owned();
    let names = headers.keys().map(ToString::to_string).collect();
    let good = token == format!("Bearer t{}", asked.token) && asked.ended.is_none() && !asked.stale;
    asked.requests.push((method.to_string(), uri.to_string(), token, names));
    if !good {
        return refused("Idle");
    }
    if let Some(answer) = asked.says.get(uri.path().trim_start_matches("/api/v1")) {
        return Json(answer.clone()).into_response();
    }
    let mut permissions = vec!["ImageCreate", if asked.may_set_up { "Setup" } else { "ChartModule" }];
    permissions.extend(&asked.images);
    let permissions: Vec<_> = permissions.iter().map(|name| json!({ "PermType": name })).collect();
    (
        [("etag", "\"2\""), ("openpms-as-of", "a-5"), ("x-of-the-api", "1"), ("set-cookie", "a=b")],
        Json(json!({ "AptNum": 7, "Permissions": permissions })),
    )
        .into_response()
}

/// The users of an account, as the API tells them, with or without a domain before it: anna is one, twin two, old one that is locked out.
fn linked(account: &str, wrong: usize) -> Value {
    let user = |number: i64, name: &str, is_locked: bool| json!({ "UserNum": number, "UserName": name, "DisplayName": name, "IsLockedOut": is_locked, "FailedAttempts": wrong, "LockedUntil": is_locked.then_some("2027-01-01T08:05:00-08:00") });
    match name_of(account) {
        "anna" => json!([user(4, "Anna", wrong >= 5)]),
        "twin" => json!([user(5, "Twin Desk", false), user(6, "Twin Office", false)]),
        "old" => json!([user(7, "Old", true)]),
        _ => json!([]),
    }
}

fn name_of(account: &str) -> &str {
    account.rsplit('\\').next().unwrap_or_default()
}

async fn directory_users(Json(body): Json<Value>) -> Json<Value> {
    let account = body["Account"].as_str().expect("an account");
    Json(json!({ "Account": name_of(account), "Items": linked(account, 0) }))
}

async fn directory_attempt(State(made): State<Made>, Json(body): Json<Value>) -> Json<Value> {
    let mut asked = made.lock().expect("no test panics while it holds this");
    let account = body["Account"].as_str().expect("an account").to_owned();
    asked.attempts.push((account.clone(), body["Succeeded"] == true));
    let wrong = asked.attempts.iter().filter(|(_, was_right)| !was_right).count();
    Json(json!({ "Outcome": "Recorded", "Items": linked(&account, wrong) }))
}

async fn open_session(State(made): State<Made>, Json(body): Json<Value>) -> Json<Value> {
    let mut asked = made.lock().expect("no test panics while it holds this");
    if body["LogSignIn"] == false {
        // A second person.
        let mut issued = tokens(0);
        issued["AccessToken"] = format!("s{}", body["UserNum"]).into();
        return Json(issued);
    }
    // The security log says of each line that it came through the web app, and from where.
    assert!(body["SessionName"].as_str().is_some_and(|name| name.starts_with("Web app 192.0.2.")), "{body}");
    asked.opened.push((body["UserNum"].as_i64().expect("a number"), body["AuthMethod"].as_str().unwrap_or_default().to_owned()));
    Json(tokens(0))
}

fn of<'a>(headers: &'a HeaderMap, name: &str) -> Option<&'a str> {
    headers.get(name).and_then(|value| value.to_str().ok())
}

async fn sign(State(made): State<Made>, headers: HeaderMap) -> Response {
    let answer = {
        let mut asked = made.lock().expect("no test panics while it holds this");
        asked.signed.push(["openpms-signer", "openpms-signer2", "openpms-screen"].map(|name| of(&headers, name).map(str::to_owned)));
        if asked.sign_answers.is_empty() { 200 } else { asked.sign_answers.remove(0) }
    };
    if answer == 0 {
        std::future::pending::<()>().await;
    }
    (StatusCode::from_u16(answer).expect("a status"), Json(json!({ "status": answer, "title": "No", "code": "changed" }))).into_response()
}

async fn sign_out(State(made): State<Made>, headers: HeaderMap) -> StatusCode {
    made.lock().expect("no test panics while it holds this").closed.extend(of(&headers, "authorization").map(str::to_owned));
    StatusCode::NO_CONTENT
}

async fn settle(State(made): State<Made>, Json(body): Json<Value>) -> Json<Value> {
    made.lock().expect("no test panics while it holds this").settled.push(body);
    Json(json!({}))
}

/// The forms that are handed over in tests: sheets 71 and 72, and eForms 81 to 83, each with fields of all who have to do with one.
async fn handed_form(State(made): State<Made>, uri: Uri, headers: HeaderMap) -> Response {
    let field = |key: &str, number: u32, kind: &str| json!({ key: number, "FieldType": kind, "FieldValue": "" });
    let with = |mut field: Value, name: &str| {
        field[name] = true.into();
        field
    };
    let sheet = |number, kind| field("SheetFieldNum", number, kind);
    let eform = |number, kind| field("EFormFieldNum", number, kind);
    let number: u32 = uri.path().split('/').nth(4).and_then(|number| number.parse().ok()).unwrap_or_default();
    let fields = match number {
        71 | 72 => json!([
            sheet(1, "Parameter"),
            sheet(2, "StaticText"),
            sheet(3, "InputField"),
            sheet(4, "CheckBox"),
            sheet(5, "ComboBox"),
            sheet(6, "SigBox"),
            sheet(7, "SigBoxPractice"),
            with(sheet(8, "SigBox"), "IsSigProvRestricted"),
            with(sheet(9, "InputField"), "IsLocked"),
            sheet(10, "Drawing"),
        ]),
        81..=83 => json!([eform(4, "Label"), eform(5, "TextField"), eform(6, "SigBox"), with(eform(7, "TextField"), "IsLocked")]),
        _ => return said(State(made), uri, headers).await,
    };
    Json(json!({ "Fields": fields })).into_response()
}

/// As the API answers it: with what the staff has noted.
async fn save_sheet(State(made): State<Made>, Json(body): Json<Value>) -> Json<Value> {
    let sheet = json!({ "SheetNum": body["SheetNum"], "Description": "History", "InternalNote": "For the staff", "SomethingNew": 1 });
    made.lock().expect("no test panics while it holds this").settled.push(body);
    Json(json!({ "Sheet": sheet, "Fields": [{ "SheetFieldNum": 3 }], "Signatures": [], "LaboratoryEmail": "lab@example.com" }))
}

/// Form 83 was signed in the meantime.
async fn save_eform(State(made): State<Made>, Json(body): Json<Value>) -> Response {
    let is_signed = body["EFormNum"] == 83;
    made.lock().expect("no test panics while it holds this").settled.push(body);
    if is_signed { (StatusCode::CONFLICT, Json(json!({ "code": "signed" }))).into_response() } else { Json(json!({})).into_response() }
}

/// A directory and tickets without a domain: the password is "right", or says what is wrong with it; the ticket is the account's name.
fn ways() -> Ways {
    let tickets = Tickets {
        realm: "EXAMPLE.TEST".into(),
        check: Box::new(|ticket| {
            let principal = std::str::from_utf8(ticket).map_err(|_| Refused::Unreadable)?;
            let account = Account::read(principal).ok_or(Refused::Nobody)?;
            Ok(Shown { account, proof: Some(b"proof".to_vec()) })
        }),
    };
    Ways {
        directory: Some(Box::new(|_, password| {
            Box::pin(async move {
                match password.as_str() {
                    "right" => Answer::Right,
                    "expired" => Answer::PasswordExpired,
                    "away" => Answer::NoAnswer("nobody there".into()),
                    _ => Answer::Wrong,
                }
            })
        })),
        tickets: Some(tickets),
        ..Ways::default()
    }
}

/// What stands on a paper.
async fn fill(State(made): State<Made>, uri: Uri, Json(body): Json<Value>) -> Json<Value> {
    let mut asked = made.lock().expect("no test panics while it holds this");
    let path = uri.path().trim_start_matches("/api/v1").to_owned();
    let answer = asked.says.get(&path).cloned().unwrap_or_default();
    asked.filled.push((path, body));
    Json(answer)
}

/// An answer to a question without a body. The list of scanners and printers is only for the web server itself, and isn't given to a person.
async fn said(State(made): State<Made>, uri: Uri, headers: HeaderMap) -> Response {
    if uri.query().is_some_and(|query| query.contains("NetworkScannersAndPrinters")) && headers.contains_key(header::AUTHORIZATION) {
        return (StatusCode::FORBIDDEN, Json(json!({ "title": "No", "status": 403, "code": "not_granted" }))).into_response();
    }
    let asked = made.lock().expect("no test panics while it holds this");
    let of_path = || asked.says.get(uri.path().trim_start_matches("/api/v1"));
    // What is said for an address with its query goes first.
    match uri.path_and_query().and_then(|all| asked.says.get(all.as_str().trim_start_matches("/api/v1"))).or_else(of_path) {
        Some(answer) => Json(answer.clone()).into_response(),
        None => (StatusCode::NOT_FOUND, Json(json!({ "title": "No", "status": 404, "code": "not_found" }))).into_response(),
    }
}

/// A picture in color, 4 by 2 points.
pub fn colored() -> Vec<u8> {
    let mut file = Vec::new();
    let mut png = png::Encoder::new(&mut file, 4, 2);
    png.set_color(png::ColorType::Rgb);
    png.write_header().and_then(|mut png| png.write_image_data(&[200, 30, 10].repeat(8))).expect("into memory");
    file
}

/// The practice's pictures: one that is good, one that is broken, and no others. A clinic has one of its own.
async fn practice_file(uri: Uri) -> Response {
    match uri.query().unwrap_or_default() {
        "Folder=SheetImages&Name=logo%201.png" | "Folder=SheetImages&Name=logo%201.png&ClinicNum=3" => colored().into_response(),
        "Folder=SheetImages&Name=broken.png" => b"\x89PNG\r\n\x1a\n and nothing".to_vec().into_response(),
        "Folder=SheetImages&Name=logo.gif" => "GIF89a".into_response(),
        // One white point.
        "Folder=ClaimForms&Name=ours.gif" => {
            b"GIF89a\x01\0\x01\0\x80\0\0\xFF\xFF\xFF\0\0\0,\0\0\0\0\x01\0\x01\0\0\x02\x02D\x01\0;".to_vec().into_response()
        }
        "Folder=ClaimForms&Name=ours.png" => colored().into_response(),
        _ => (StatusCode::NOT_FOUND, Json(json!({ "title": "No", "status": 404, "code": "file_missing" }))).into_response(),
    }
}

/// Statement 5 is there.
async fn statement(Path(number): Path<u32>, uri: Uri) -> Response {
    if number == 5 {
        return ([(header::CONTENT_TYPE, "application/pdf")], format!("%PDF-1.4 {}", uri.query().unwrap_or_default())).into_response();
    }
    (StatusCode::FORBIDDEN, Json(json!({ "title": "No", "status": 403, "code": "permission_denied" }))).into_response()
}

/// An answer that never comes whole, if this address is to give one.
fn broken(asked: &mut Asked, address: &str) -> Option<Response> {
    asked.breaks.take_if(|one| *one == address)?;
    let cut = futures_util::stream::iter([Ok("{"), Err(std::io::Error::other("the line broke"))]);
    Some((StatusCode::INTERNAL_SERVER_ERROR, Body::from_stream(cut)).into_response())
}

/// What the API can do, and where the practice is.
async fn capabilities(State(made): State<Made>) -> Response {
    let mut asked = made.lock().expect("no test panics while it holds this");
    let usual = || Json(json!({ "TimeZone": "America/Los_Angeles", "Parts": [] })).into_response();
    broken(&mut asked, "Capabilities")
        .or_else(|| asked.says.get("/capabilities").map(|said| Json(said.clone()).into_response()))
        .unwrap_or_else(usual)
}

/// The practice's store of files.
async fn store(State(made): State<Made>) -> Json<Value> {
    Json(
        json!({ "Kind": "Folder", "AcceptsFiles": !made.lock().expect("no test panics while it holds this").takes_no_files, "MaxFileBytes": 100 << 20 }),
    )
}

/// Records a document, or says something else first.
async fn record(State(made): State<Made>, uri: Uri, Json(body): Json<Value>) -> Response {
    let mut asked = made.lock().expect("no test panics while it holds this");
    asked.documents.push((uri.path().trim_start_matches("/api/v1").to_owned(), body));
    if uri.path().ends_with("Discard") {
        return StatusCode::NO_CONTENT.into_response();
    }
    match asked.answers.pop() {
        Some(status) => (status, Json(json!({ "title": "No", "status": status.as_u16(), "code": "no" }))).into_response(),
        None => (StatusCode::CREATED, Json(json!({ "DocNum": 5021 }))).into_response(),
    }
}

/// Takes a file and says how long it was.
async fn file(State(made): State<Made>, headers: HeaderMap, content: Body) -> Response {
    if made.lock().expect("no test panics while it holds this").stale {
        return refused("Idle");
    }
    let content = to_bytes(content, usize::MAX).await.expect("a whole file");
    if content.starts_with(b"--") {
        let ends: Vec<_> = (0..content.len()).filter(|place| content[*place..].starts_with(b"\r\n\r\n")).take(2).collect();
        let after = ends[1] + 4;
        let file = (String::from_utf8(content[..after].to_vec()).expect("text"), content[after..].to_vec());
        let mut asked = made.lock().expect("no test panics while it holds this");
        asked.files.push(file);
        if let Some(answer) = broken(&mut asked, "Files") {
            return answer;
        }
        return Json(json!({ "FileName": "a.pdf", "DocNum": null })).into_response();
    }
    Json(json!({ "Length": content.len(), "ContentLength": headers.get("content-length").and_then(|value| value.to_str().ok()) })).into_response()
}

/// An X-ray of 2 x 2 points with 12 bits, as a sensor's program writes DICOM.
fn dicom() -> Vec<u8> {
    let element = |[group, number]: [u16; 2], kind: &[u8; 2], value: &[u8]| {
        let length =
            if kind == b"OW" { [&[0, 0][..], &(value.len() as u32).to_le_bytes()].concat() } else { (value.len() as u16).to_le_bytes().to_vec() };
        [&group.to_le_bytes()[..], &number.to_le_bytes(), kind, &length, value].concat()
    };
    let number = |tag, value: u16| element(tag, b"US", &value.to_le_bytes());
    let syntax = element([2, 0x10], b"UI", b"1.2.840.10008.1.2.1\0");
    let parts = [
        vec![0; 128],
        b"DICM".to_vec(),
        element([2, 0], b"UL", &(syntax.len() as u32).to_le_bytes()),
        syntax,
        number([0x28, 2], 1),
        element([0x28, 4], b"CS", b"MONOCHROME2 "),
        number([0x28, 0x10], 2),
        number([0x28, 0x11], 2),
        number([0x28, 0x100], 16),
        number([0x28, 0x101], 12),
        number([0x28, 0x102], 11),
        number([0x28, 0x103], 0),
        element([0x7FE0, 0x10], b"OW", &[4095_u16, 300, 7, 0].map(u16::to_le_bytes).concat()),
    ];
    parts.concat()
}

/// The file of a document: 1 and 4 are an X-ray of 2 x 2 points, 6 is one in DICOM, 5 is in color, 2 no picture, and the others nobody may see.
async fn stored(Path(number): Path<u32>, headers: HeaderMap) -> Response {
    let mut xray = Vec::new();
    let mut png = png::Encoder::new(&mut xray, 2, 2);
    png.set_color(png::ColorType::Grayscale);
    png.write_header().and_then(|mut png| png.write_image_data(&[9, 8, 7, 6])).expect("into memory");
    match number {
        1 if headers.get("if-none-match").is_some_and(|held| held == "\"x\"") => StatusCode::NOT_MODIFIED.into_response(),
        1 | 4 => ([(header::ETAG, "\"x\"")], xray).into_response(),
        5 if headers.get("if-none-match").is_some_and(|held| held == "\"c\"") => StatusCode::NOT_MODIFIED.into_response(),
        5 => ([(header::ETAG, "\"c\"")], colored()).into_response(),
        6 => dicom().into_response(),
        2 => "text".into_response(),
        30 | 1_000_030 => "%PDF-1.4 invented".into_response(),
        _ => (StatusCode::FORBIDDEN, Json(json!({ "title": "No", "status": 403, "code": "permission_denied" }))).into_response(),
    }
}

/// How a document looks: 1 as in the made-up API's state, 4 without filters, 99 is gone, and the others nobody may see.
async fn view(State(made): State<Made>, Path(number): Path<u32>) -> Response {
    let is_inverted = made.lock().expect("no test panics while it holds this").is_inverted;
    let filters = json!({ "DocNum": 1, "Gamma": 1.0, "Sharpen": 0, "Smooth": "Off", "IsAutoContrast": false, "IsInverted": is_inverted });
    let filters = if number == 1 { filters } else { Value::Null };
    let name = if number == 5 { "photo.tif" } else { "XRAY.PNG" };
    match number {
        99 => (StatusCode::NOT_FOUND, Json(json!({ "title": "No", "status": 404, "code": "not_found" }))).into_response(),
        1 | 4 | 5 => {
            Json(json!({ "Document": { "DocNum": number, "FileName": name, "WindowingMin": 0, "WindowingMax": 0 }, "Adjustments": filters }))
                .into_response()
        }
        _ => (StatusCode::FORBIDDEN, Json(json!({ "title": "No", "status": 403, "code": "permission_denied" }))).into_response(),
    }
}

/// What is known before a series begins, as [`helper_start::tests::answers`] has it.
fn known(what: &'static str) -> axum::routing::MethodRouter<Made> {
    any(move || async move {
        let all = helper_start::tests::answers();
        Json(match what {
            "Search" => json!({ "Items": [all["Patient"]], "ServerDateTime": "2027-01-01T09:30:07.120Z" }),
            "Settings" => json!({ "Items": all["Items"], "Checks": { "DeviceSettingsSaved": { "DeviceSettingsHash": all["Hash"] } } }),
            _ => all[what].clone(),
        })
    })
}

/// Mount 55, as it stands now.
async fn mount(State(made): State<Made>) -> Response {
    let mut mount = helper_start::tests::answers()["Mount"].take();
    let asked = made.lock().expect("no test panics while it holds this");
    if asked.is_mount_gone {
        return no_such_mount();
    }
    if asked.is_in_slot {
        mount["Documents"][0]["Document"]["MountItemNum"] = 702.into();
    }
    Json(mount).into_response()
}

fn no_such_mount() -> Response {
    (StatusCode::NOT_FOUND, Json(json!({ "title": "There is no such mount", "status": 404, "code": "not_found" }))).into_response()
}

/// Which images are filed already: under the first key that is asked for, or none.
async fn find_captures(State(made): State<Made>, Json(body): Json<Value>) -> Json<Value> {
    let is_in_slot = made.lock().expect("no test panics while it holds this").is_in_slot;
    let keys = body["Items"].as_array().into_iter().flatten().map(|item| item["CaptureKey"].clone());
    let items = keys.enumerate().map(|(place, key)| match place {
        0 if is_in_slot => {
            json!({ "CaptureKey": key, "State": "Filed", "FoundBy": "CaptureKey", "PatNum": 912, "DocNum": 9001, "MountItemNum": 702 })
        }
        _ => json!({ "CaptureKey": key, "State": "NotFiled" }),
    });
    Json(json!({ "Items": items.collect::<Vec<_>>() }))
}

/// Files an image, unless its patient was merged.
async fn capture(State(made): State<Made>, Json(body): Json<Value>) -> Response {
    let mut asked = made.lock().expect("no test panics while it holds this");
    asked.sent.push(body.clone());
    if let Some(answer) = broken(&mut asked, "Captures") {
        return answer;
    }
    if let Some(code) = asked.refuses.take() {
        return (StatusCode::CONFLICT, Json(json!({ "title": "No", "status": 409, "code": code }))).into_response();
    }
    if asked.is_mount_gone && body["MountNum"] == 55 {
        return no_such_mount();
    }
    if asked.is_merged && body["PatNum"] == 912 {
        let references = json!([{ "kind": "Patient", "num": 913 }]);
        let problem = json!({ "title": "Merged", "status": 409, "code": "patient_merged", "references": references });
        return (StatusCode::CONFLICT, Json(problem)).into_response();
    }
    let file = body["Images"][0]["FileKey"].as_str().unwrap_or_default().to_owned();
    asked.filed.push((body["PatNum"].clone(), body["MountItemNum"].clone(), file));
    if std::mem::take(&mut asked.is_garbled) {
        return (StatusCode::CREATED, "{").into_response();
    }
    let patient = asked.is_there.map_or_else(|| body["PatNum"].clone(), Value::from);
    (StatusCode::CREATED, Json(json!({ "CaptureKey": body["CaptureKey"], "Document": { "DocNum": 9001, "PatNum": patient } }))).into_response()
}

/// Document 9001, which is the one that was filed last.
async fn about(State(made): State<Made>) -> Response {
    let asked = made.lock().expect("no test panics while it holds this");
    let version = format!("\"v{}\"", asked.described.1);
    ([(header::ETAG, version)], Json(json!({ "DocNum": 9001, "Description": asked.described.0 }))).into_response()
}

/// Gives it a description, as the user who has made it may.
async fn describe(State(made): State<Made>, headers: HeaderMap, Json(body): Json<Value>) -> Response {
    let mut asked = made.lock().expect("no test panics while it holds this");
    assert_eq!((body["Reason"].as_str(), headers["if-match"].to_str().ok()), (Some("ItemInfo"), Some(&format!("\"v{}\"", asked.described.1)[..])));
    if asked.says.contains_key("describe") {
        return (StatusCode::FORBIDDEN, Json(json!({ "title": "No", "status": 403, "code": "permission_denied" }))).into_response();
    }
    asked.described = (body["Description"].as_str().unwrap_or_default().to_owned(), asked.described.1 + 1);
    broken(&mut asked, "Describe").unwrap_or_else(|| Json(json!({ "DocNum": 9001 })).into_response())
}

/// Writes that an image was discarded.
async fn discarded(State(made): State<Made>, Json(body): Json<Value>) -> Response {
    let mut asked = made.lock().expect("no test panics while it holds this");
    asked.sent.push(body);
    broken(&mut asked, "Discarded").unwrap_or_else(|| StatusCode::NO_CONTENT.into_response())
}

pub struct Trial {
    /// The door for helpers; only its own test has one.
    door: Router,
    pub app: Arc<App>,
    made: Made,
    cookie: String,
    session: String,
    csrf: String,
    /// Where the browser is.
    from: [u8; 4],
}

/// A server with somebody signed in, and a made-up API behind it.
pub async fn signed_in() -> Trial {
    signed_in_with(Scans::new(Sizes { one: 0, all: 0 }, scanning::Limits::default())).await
}

/// With the fonts of this computer, as in the tests of `crates/paper`.
fn desk() -> Desk {
    let folder = std::env::var_os("OPENPMS_WEB_FONTS").unwrap_or_else(|| "/usr/share/fonts/truetype/liberation".into());
    Desk::new(&[folder.into()])
}

fn no_printers() -> Prints {
    Prints::new(PrintSystem::new(SocketAddr::from(([127, 0, 0, 1], 1))))
}

/// The same with scanners.
pub async fn signed_in_with(scans: Scans) -> Trial {
    signed_in_to(scans, no_printers()).await
}

/// The same with printers.
pub async fn signed_in_to_print(prints: Prints) -> Trial {
    signed_in_to(Scans::new(Sizes { one: 0, all: 0 }, scanning::Limits::default()), prints).await
}

async fn signed_in_to(scans: Scans, prints: Prints) -> Trial {
    let made = Made::default();
    let api = Router::new()
        .route("/api/v1/auth/sessions/Refresh", post(refresh))
        .route("/api/v1/auth/sessions/SignOut", post(sign_out))
        .route("/api/v1/treatplans/{number}/Sign", post(sign))
        .route("/api/v1/sheets/Save", post(save_sheet))
        .route("/api/v1/eforms/Save", post(save_eform))
        .route("/api/v1/capabilities", get(capabilities))
        .route("/api/v1/health", get(health))
        .route("/api/v1/auth/directory/Users", post(directory_users))
        .route("/api/v1/auth/directory/Attempts", post(directory_attempt))
        .route("/api/v1/auth/signinscreen", get(async || Json(json!({ "IsNameTyped": true }))))
        .route("/api/v1/auth/sessions", post(open_session))
        .route("/api/v1/claims/LegacySends/{number}/Settle", post(settle))
        .route("/api/v1/documents/Files", post(file))
        .route("/api/v1/documents/Captures", post(capture))
        .route("/api/v1/documents/Captures/Discarded", post(discarded))
        .route("/api/v1/documents/Captures/Find", post(find_captures))
        .route("/api/v1/patients/Search", known("Search"))
        .route("/api/v1/imagingdevices/12", known("Device"))
        .route("/api/v1/imagingdevices/12/Settings", known("Settings"))
        .route("/api/v1/mounts/55/View", get(mount))
        .route("/api/v1/definitions/135", known("Category"))
        .route("/api/v1/documents/Files/Discard", post(record))
        .route("/api/v1/documents/Store", get(store))
        .route("/api/v1/documents", post(record))
        .route("/api/v1/audit/trail/Printing", post(record))
        .route("/api/v1/claims/FillForms", post(fill))
        .route("/api/v1/sheets/Fill", post(fill))
        .route("/api/v1/practicefiles/File", get(practice_file))
        .route("/api/v1/deposits/{number}/Whole", get(said))
        .route("/api/v1/sheetdefs", get(said))
        .route("/api/v1/claimforms/{number}/Whole", get(said))
        .route("/api/v1/treatplans/{number}", get(said))
        .route("/api/v1/sheets/{number}/Whole", get(handed_form))
        .route("/api/v1/perioexams/{number}", get(said))
        .route("/api/v1/patients/{number}", get(said))
        .route("/api/v1/patients/{number}/PerioChart", get(said))
        .route("/api/v1/clinics/{number}", get(said))
        .route("/api/v1/eforms/{number}/Whole", get(handed_form))
        .route("/api/v1/inssubs/{number}", get(said))
        .route("/api/v1/insplans/{number}", get(said))
        .route("/api/v1/carriers/{number}", get(said))
        .route("/api/v1/inspendings/{number}", get(said))
        .route("/api/v1/chartmodules/{number}", get(said))
        .route("/api/v1/familymodules/{number}", get(said))
        .route("/api/v1/accountmodules/{number}", get(said))
        .route("/api/v1/referencedata", get(said))
        .route("/api/v1/definitions", get(said))
        .route("/api/v1/sheetdefs/{number}/Whole", get(said))
        .route("/api/v1/preferences", get(said))
        .route("/api/v1/workflow/statements/{number}/pdf", get(statement))
        .route("/api/v1/documents/{number}", get(about).put(describe))
        .route("/api/v1/documents/{number}/File", get(stored))
        .route("/api/v1/documents/{number}/View", get(view))
        .route("/api/v1/events", get(|| async { ([(header::CONTENT_TYPE, "text/event-stream")], EVENTS) }))
        .fallback(any(anything))
        .with_state(Arc::clone(&made));
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
    let address = format!("http://{}", listener.local_addr().expect("an address"));
    tokio::spawn(async move { axum::serve(listener, api).await });

    let parts = crate::Parts { scans, prints, papers: desk(), hands: Hands::new(Time::default()), copies: Copies::none(), reading_only: false };
    let app = App::new(Api::plain(&address, SHORT), vec!["pms.example.com".into()], ways(), true, parts);
    let issued: Issued = serde_json::from_value(tokens(0)).expect("as the API writes it");
    Trial::of(app, made, &issued)
}

impl Trial {
    fn of(app: Arc<App>, made: Made, issued: &Issued) -> Self {
        let user = SignInUser { user_num: 3, user_name: "Front Desk".into() };
        let session = app.sessions.add(crate::sessions::Session::new(user, "192.0.2.7".into(), issued), &app.api);
        Self {
            door: Router::new(),
            cookie: format!("other=1; __Host-session={}", session.cookie()),
            session: session.id.clone(),
            csrf: session.csrf.clone(),
            from: [192, 0, 2, 9],
            app,
            made,
        }
    }

    /// Another sign-in at the same server.
    pub fn another(&self) -> Self {
        let issued: Issued = serde_json::from_value(tokens(0)).expect("as the API writes it");
        Self::of(Arc::clone(&self.app), Arc::clone(&self.made), &issued)
    }

    /// The practice has this list of scanners and printers.
    pub fn has_devices(&self, list: &Value) {
        let preference = json!({ "PrefName": "NetworkScannersAndPrinters", "ValueString": list.to_string() });
        let answer = json!({ "Items": [preference], "Next": null, "ServerDateTime": "2027-02-01T04:00:00.120Z" });
        self.asked().says.insert("/preferences".into(), answer);
    }

    pub fn may_set_up(&self) {
        self.asked().may_set_up = true;
    }

    pub fn asked(&self) -> MutexGuard<'_, Asked> {
        self.made.lock().expect("no test panics while it holds this")
    }

    /// A request as our page sends it, changed by the test.
    pub async fn ask(&self, method: Method, address: &str, change: impl FnOnce(&mut HeaderMap)) -> Response {
        self.ask_with(method, address, "{}", change).await
    }

    /// `body` as it stands: a JSON value, or the text of one.
    pub async fn ask_with(&self, method: Method, address: &str, body: &(impl ToString + ?Sized), change: impl FnOnce(&mut HeaderMap)) -> Response {
        let request = Request::builder()
            .method(method)
            .uri(address)
            .header("host", "pms.example.com")
            .header("cookie", &self.cookie)
            .header("sec-fetch-site", "same-origin")
            .header("openpms-session", &self.session)
            .header("openpms-csrf", &self.csrf)
            .body(Body::from(body.to_string()))
            .expect("a valid request");
        self.send(request, change).await
    }

    async fn send(&self, mut request: Request<Body>, change: impl FnOnce(&mut HeaderMap)) -> Response {
        change(request.headers_mut());
        request.extensions_mut().insert(ConnectInfo(SocketAddr::from((self.from, 5000))));
        routes(&self.app, self.door.clone()).oneshot(request).await.expect("an answer")
    }

    fn requests(&self) -> Vec<(String, String, String, Vec<String>)> {
        self.made.lock().expect("no test panics while it holds this").requests.clone()
    }
}

pub async fn content(answer: Response) -> Value {
    serde_json::from_slice(&to_bytes(answer.into_body(), 1 << 20).await.expect("a whole answer")).expect("JSON")
}

pub async fn code(answer: Response) -> (u16, String) {
    let status = answer.status().as_u16();
    (status, content(answer).await["code"].as_str().unwrap_or_default().to_owned())
}

pub fn is(status: u16, code: &str) -> (u16, String) {
    (status, code.to_owned())
}

/// As the API says it: what it needs is there, or it isn't.
async fn health(State(made): State<Made>) -> Response {
    let is_down = made.lock().expect("no test panics while it holds this").is_down;
    let (status, word) = if is_down { (StatusCode::SERVICE_UNAVAILABLE, "Down") } else { (StatusCode::OK, "Ok") };
    (status, Json(json!({ "Status": word, "Dependencies": [], "ServerDateTime": "2027-02-01T04:00:00.120Z" }))).into_response()
}

#[tokio::test]
async fn a_server_that_only_reads_passes_no_save_on() {
    let trial = before_with(|app| app.reading_only = true).await;
    assert_eq!(trial.ask(Method::GET, "/api/v1/appointments/7", |_| {}).await.status(), StatusCode::OK);
    assert_eq!(trial.ask(Method::POST, "/api/v1/patients/Search", |_| {}).await.status(), StatusCode::OK);
    let before = trial.requests().len();
    for (method, address) in [
        (Method::POST, "/api/v1/appointments/7/Arrive"),
        (Method::DELETE, "/api/v1/perioexams/7"),
        // With a file.
        (Method::POST, "/api/v1/documents/Files"),
    ] {
        assert_eq!(code(trial.ask(method, address, |_| {}).await).await, is(403, "reading_only"), "{address}");
    }
    assert_eq!(trial.requests().len(), before);
    let session = content(trial.ask(Method::GET, "/app/session", |_| {}).await).await;
    assert_eq!((&session["ReadingOnly"], &session["CanHandOver"]), (&json!(true), &json!(false)));
    let usual = content(signed_in().await.ask(Method::GET, "/app/session", |_| {}).await).await;
    assert_eq!(usual["ReadingOnly"], json!(false));
}

/// The addresses of this server that aren't reads, out of its own source: one that is added later is among them by itself.
fn own_addresses() -> Vec<(Method, String)> {
    let source = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let mut all = Vec::new();
    for file in std::fs::read_dir(source).expect("the source").map(|entry| entry.expect("a file").path()) {
        if file.extension().is_none_or(|kind| kind != "rs") || file.ends_with("tests.rs") {
            continue;
        }
        let text = std::fs::read_to_string(&file).expect("text");
        for route in text.split(".route(").skip(1) {
            let end = route.find(".route(").unwrap_or(route.len()).min(route.find(['\n', ';']).unwrap_or(route.len()));
            let Some((address, answers)) = route[..end].strip_prefix('"').and_then(|rest| rest.split_once('"')) else { continue };
            let address = address.split('/').map(|part| if part.starts_with('{') { "1" } else { part }).collect::<Vec<_>>().join("/");
            for (word, method) in [("post(", Method::POST), ("put(", Method::PUT), ("delete(", Method::DELETE)] {
                if answers.contains(word) && (address.starts_with("/app/") || address.starts_with("/helper/")) {
                    all.push((method, address.clone()));
                }
            }
        }
    }
    all
}

#[tokio::test]
async fn a_server_that_only_reads_refuses_its_own_addresses_until_they_are_named() {
    let trial = before_with(|app| app.reading_only = true).await;
    let all = own_addresses();
    for known in ["/app/scans/1/file", "/app/scanners/1/scan", "/app/hand", "/app/captures/1/Assign", "/app/signers/1", "/helper/images/1/1"] {
        assert!(all.iter().any(|(_, address)| address == known), "{known} isn't found in the source");
    }
    let before = trial.requests().len();
    let mut named = 0;
    for (method, address) in all {
        if crate::guard::is_answered_while_reading(&method, &address) {
            named += 1;
            continue;
        }
        assert_eq!(code(trial.ask(method.clone(), &address, |_| {}).await).await, is(403, "reading_only"), "{method} {address}");
    }
    assert_eq!(named, crate::guard::WHILE_READING.len(), "one is named that isn't there any more");
    assert_eq!(code(trial.ask(Method::POST, "/app/one-of-tomorrow", |_| {}).await).await, is(403, "reading_only"));
    assert_eq!(trial.requests().len(), before, "nothing was asked of the API");
    // Who is signed in can go, and a read is a read.
    assert_eq!(trial.ask(Method::GET, "/app/session", |_| {}).await.status(), StatusCode::OK);
    assert_eq!(trial.ask(Method::POST, "/app/signout", |_| {}).await.status(), StatusCode::NO_CONTENT);
}

#[tokio::test]
async fn whoever_looks_after_the_server_hears_whether_the_api_answers() {
    let trial = signed_in().await;
    let ask = async |trial: &Trial| {
        let answer = trial
            .ask(Method::GET, "/healthz/api", |headers| {
                // By the computer's own address, and by nobody who is signed in.
                headers.insert("host", "127.0.0.1:8443".parse().expect("a value"));
                headers.remove("cookie");
            })
            .await;
        (answer.status().as_u16(), to_bytes(answer.into_body(), 1 << 10).await.expect("a whole answer"))
    };
    assert_eq!(ask(&trial).await, (200, "ok".into()));
    // What was heard a moment ago is said again, so that nobody can make this server ask without end.
    trial.asked().is_down = true;
    assert_eq!(ask(&trial).await, (200, "ok".into()));
    let trial = signed_in().await;
    trial.asked().is_down = true;
    let (status, words) = ask(&trial).await;
    assert_eq!(status, 503);
    assert!(!words.is_empty() && words != "ok");
}

#[tokio::test]
async fn a_request_is_passed_on_in_the_name_of_who_is_signed_in() {
    let trial = signed_in().await;
    let answer = trial
        .ask(Method::POST, "/api/v1/appointments/7/Arrive?A=1", |headers| {
            headers.insert("idempotency-key", "k1".parse().expect("a value"));
            headers.insert("openpms-signer", "somebody".parse().expect("a value"));
            headers.insert("authorization", "Bearer mine".parse().expect("a value"));
        })
        .await;
    assert_eq!(answer.status(), StatusCode::OK);
    assert_eq!(answer.headers()["etag"], "\"2\"");
    assert_eq!(answer.headers()["openpms-as-of"], "a-5");
    assert_eq!(answer.headers()["cache-control"], "no-store");
    assert!(answer.headers().contains_key("openpms-request") && answer.headers().contains_key("content-security-policy"));
    for not in ["x-of-the-api", "set-cookie"] {
        assert!(!answer.headers().contains_key(not), "{not}");
    }
    let (method, address, token, names) = trial.requests().pop().expect("the API was asked");
    assert_eq!((method.as_str(), address.as_str(), token.as_str()), ("POST", "/api/v1/appointments/7/Arrive?A=1", "Bearer t0"));
    assert!(names.contains(&"idempotency-key".to_owned()));
    for not in ["cookie", "openpms-signer", "openpms-csrf", "openpms-session"] {
        assert!(!names.contains(&not.to_owned()), "{not}");
    }
}

#[tokio::test]
async fn the_web_server_names_the_computer_and_not_the_page() {
    let trial = signed_in().await;
    let settle = "/api/v1/claims/LegacySends/7/Settle";
    let bodies = [
        r#"{"Outcome":"Sent","ClaimNums":[9007199254740993]}"#,
        r#"{"Outcome":"Sent","ComputerName":"FRONT-1"}"#,
        r#"{"ComputerName":"FRONT-1","ComputerName":"FRONT-2"}"#,
        "",
    ];
    for body in bodies {
        assert_eq!(trial.ask_with(Method::POST, settle, body, |_| ()).await.status(), StatusCode::OK, "{body}");
    }
    for body in ["[]", "7", "{\"Outcome\":", "{} {}"] {
        assert_eq!(code(trial.ask_with(Method::POST, settle, body, |_| ()).await).await, is(400, "malformed_body"), "{body}");
    }
    let settled = trial.made.lock().expect("no test panics while it holds this").settled.clone();
    let name = settled[0]["ComputerName"].as_str().expect("a name").to_owned();
    assert!(name.strip_prefix("Web app ").is_some_and(|number| number.len() == 5 && number.parse::<u32>().is_ok()), "{name}");
    assert_eq!(
        settled,
        [
            json!({ "Outcome": "Sent", "ClaimNums": [9_007_199_254_740_993_i64], "ComputerName": name }),
            json!({ "Outcome": "Sent", "ComputerName": name }),
            json!({ "ComputerName": name }),
            json!({ "ComputerName": name }),
        ]
    );

    // The same person in another browser is at another computer.
    let issued: Issued = serde_json::from_value(tokens(0)).expect("as the API writes it");
    let user = SignInUser { user_num: 3, user_name: "Front Desk".into() };
    let other = trial.app.sessions.add(crate::sessions::Session::new(user, "192.0.2.7".into(), &issued), &trial.app.api);
    assert_ne!(other.web_app, name);
}

#[tokio::test]
async fn what_is_not_from_our_page_never_reaches_the_api() {
    let trial = signed_in().await;
    let save = "/api/v1/appointments/7/Arrive";
    let set = |name: &'static str, value: &'static str| move |headers: &mut HeaderMap| drop(headers.insert(name, value.parse().expect("a value")));
    assert_eq!(code(trial.ask(Method::POST, save, set("openpms-csrf", "wrong")).await).await, is(403, "csrf_failed"));
    assert_eq!(code(trial.ask(Method::POST, save, set("sec-fetch-site", "cross-site")).await).await, is(403, "csrf_failed"));
    assert_eq!(code(trial.ask(Method::POST, save, set("openpms-session", "older")).await).await, is(409, "another_user"));
    assert_eq!(code(trial.ask(Method::POST, save, set("cookie", "a=b")).await).await, is(401, "not_signed_in"));
    assert_eq!(code(trial.ask(Method::POST, save, set("host", "evil.example.com")).await).await, is(421, "unknown_name"));
    assert_eq!(code(trial.ask(Method::GET, "/api/v1/auth/me", |h| drop(h.remove("openpms-session"))).await).await, is(409, "another_user"));
    for address in ["/api/v1/auth/sessions", "/api/v1/auth/clients", "/api/v1/appointments/7/Arrive/", "/api/v2/auth/me", "/app/other"] {
        assert_eq!(code(trial.ask(Method::POST, address, |_| ()).await).await, is(404, "operation_not_allowed"), "{address}");
    }
    assert!(trial.requests().is_empty());
}

#[tokio::test]
async fn an_old_browser_shows_where_it_comes_from() {
    let trial = signed_in().await;
    for (origin, status) in [("https://pms.example.com", 200), ("https://evil.example.com", 403)] {
        let answer = trial.ask(Method::POST, "/api/v1/appointments/7/Arrive", |headers| {
            headers.remove("sec-fetch-site");
            headers.insert("origin", origin.parse().expect("a value"));
        });
        assert_eq!(answer.await.status().as_u16(), status, "{origin}");
    }
}

#[tokio::test]
async fn a_token_that_is_too_old_is_renewed_and_nobody_notices() {
    let trial = signed_in().await;
    trial.made.lock().expect("no test panics while it holds this").stale = true;
    let answers = futures_util::future::join_all((0..5).map(|_| trial.ask(Method::GET, "/api/v1/auth/me", |_| ()))).await;
    assert!(answers.iter().all(|answer| answer.status() == StatusCode::OK));
    assert_eq!(trial.requests().last().expect("the API was asked").2, "Bearer t1");
}

#[tokio::test]
async fn the_end_of_a_session_says_how_it_ended() {
    let trial = signed_in().await;
    trial.made.lock().expect("no test panics while it holds this").ended = Some("Idle");
    let problem = content(trial.ask(Method::GET, "/api/v1/auth/me", |_| ()).await).await;
    assert_eq!((problem["code"].as_str(), problem["EndedReason"].as_str()), (Some("session_ended"), Some("Idle")));
    let problem = content(trial.ask(Method::GET, "/app/session", |_| ()).await).await;
    assert_eq!(problem["EndedReason"], "Idle");
}

#[tokio::test]
async fn the_page_learns_who_is_signed_in_and_signs_out() {
    let trial = signed_in().await;
    let session = content(trial.ask(Method::GET, "/app/session", |headers| drop(headers.remove("openpms-session"))).await).await;
    assert_eq!(
        (&session["SessionId"], &session["User"]["UserName"], &session["IdleMinutes"]),
        (&json!(trial.session), &json!("Front Desk"), &json!(20))
    );
    assert!(!session.to_string().contains("t0"), "no token of the API reaches the page");
    let answer = trial.ask(Method::POST, "/app/signout", |_| ()).await;
    assert_eq!(answer.status(), StatusCode::NO_CONTENT);
    assert!(answer.headers()["set-cookie"].to_str().expect("text").contains("Max-Age=0"));
    assert_eq!(code(trial.ask(Method::GET, "/api/v1/auth/me", |_| ()).await).await, is(401, "session_ended"));
}

#[tokio::test]
async fn a_window_hears_changes_and_the_end() {
    let trial = signed_in().await;
    let foreign = trial.ask(Method::GET, "/app/events?Session=older", |_| ()).await;
    assert_eq!(code(foreign).await, is(409, "another_user"));
    let answer = trial.ask(Method::GET, &format!("/app/events?Session={}", trial.session), |_| ()).await;
    assert_eq!(answer.headers()["content-type"], "text/event-stream");
    let mut pieces = answer.into_body().into_data_stream();
    let mut heard = String::new();
    let all = async {
        while let Some(Ok(piece)) = pieces.next().await {
            heard.push_str(&String::from_utf8_lossy(&piece));
            if heard.contains("event: change") {
                trial.app.sessions.all()[0].end("SignedOut");
            }
        }
    };
    timeout(Duration::from_secs(10), all).await.expect("the stream ends with the session");
    assert!(heard.contains("id: 0-6") && heard.contains(r#"{"EventNum":6,"Type":"appointment.updated"}"#), "{heard}");
    assert!(heard.contains(r#""EndedReason":"SignedOut""#), "{heard}");
}

#[tokio::test]
async fn too_much_is_refused_and_the_rest_is_the_page() {
    let trial = signed_in().await;
    let send = async |path: &str, bytes: usize| {
        let mut request = Request::post(format!("/api/v1{path}")).body(Body::from(vec![b'1'; bytes])).expect("a valid request");
        for (name, value) in [
            ("host", "pms.example.com"),
            ("cookie", &trial.cookie),
            ("sec-fetch-site", "same-origin"),
            ("openpms-session", &trial.session),
            ("openpms-csrf", &trial.csrf),
        ] {
            request.headers_mut().insert(name, value.parse().expect("a value"));
        }
        code(routes(&trial.app, Router::new()).oneshot(request).await.expect("an answer")).await
    };
    // Only a clearinghouse's report may be larger, and it has an end too.
    assert_eq!(send("/appointments/SaveEdit", (2 << 20) + 1).await, is(413, "too_large"));
    assert_ne!(send("/etranss/ImportReport", (2 << 20) + 1).await, is(413, "too_large"));
    assert_eq!(send("/etranss/ImportReport", (16 << 20) + 1).await, is(413, "too_large"));
    let health = trial.ask(Method::GET, "/healthz", |headers| drop(headers.insert("host", "127.0.0.1".parse().expect("a value")))).await;
    assert_eq!(health.status(), StatusCode::OK);
    assert_eq!(trial.ask(Method::POST, "/patients/912/account", |_| ()).await.status(), StatusCode::METHOD_NOT_ALLOWED);
}

/// The same people, before an API at another address.
async fn before(address: &str) -> Trial {
    before_with(|app| app.api = Api::plain(address, SHORT)).await
}

/// The API at this address, for which nobody waits long.
pub fn short(address: &str) -> Api {
    Api::plain(address, SHORT)
}

/// The same people at a server that is another in something.
pub async fn before_with(change: impl FnOnce(&mut App)) -> Trial {
    let trial = signed_in().await;
    let mut app = App {
        api: trial.app.api.clone(),
        sessions: Arc::clone(&trial.app.sessions),
        operations: crate::Operations::listed(),
        names: trial.app.names.clone(),
        ways: ways(),
        is_https: true,
        pictures: crate::pictures::Places::new(),
        scans: Arc::clone(&trial.app.scans),
        prints: no_printers(),
        papers: desk(),
        hands: Hands::new(Time::default()),
        copies: Copies::none(),
        reading_only: false,
        health: crate::health::Health::default(),
    };
    change(&mut app);
    Trial { app: Arc::new(app), ..trial }
}

#[tokio::test]
async fn the_practices_day_is_asked_of_the_api() {
    let trial = signed_in().await;
    let session = trial.app.sessions.all().remove(0);
    let clock = async || crate::practice::clock(&trial.app, &session, "2027-07-13T03:30:00.120Z").await.ok();
    assert_eq!(clock().await.as_deref(), Some("2027-07-12T20:30:00-07:00"));
    trial.asked().says.insert("/capabilities".into(), json!({ "TimeZone": "America/New_York" }));
    assert_eq!(clock().await.as_deref(), Some("2027-07-12T23:30:00-04:00"));
    // Rather no paper than one with a wrong day.
    trial.asked().says.insert("/capabilities".into(), json!({ "TimeZone": "Nowhere/At_All" }));
    assert_eq!(clock().await, None);
}

async fn read_and_save(trial: &Trial) -> [(u16, String); 2] {
    let read = trial.ask(Method::GET, "/api/v1/auth/me", |_| ()).await;
    let save = trial.ask(Method::POST, "/api/v1/appointments/7/Arrive", |_| ()).await;
    [code(read).await, code(save).await]
}

#[tokio::test]
async fn an_api_that_refuses_connections_was_asked_nothing() {
    // Bound and not listening, so that it refuses, and no other test can take the port.
    let taken = TcpSocket::new_v4().expect("a socket");
    taken.bind(SocketAddr::from(([127, 0, 0, 1], 0))).expect("a free port");
    let address = taken.local_addr().expect("an address");
    let trial = before(&format!("http://{address}")).await;
    assert_eq!(read_and_save(&trial).await, [is(502, "api_unreachable"), is(502, "api_unreachable")]);
}

#[tokio::test]
async fn an_api_with_which_no_connection_comes_about_was_asked_nothing() {
    // It never accepts, so the TLS of the connection is never answered.
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
    let trial = before(&format!("https://{}", listener.local_addr().expect("an address"))).await;
    let both = timeout(SHORT.answer, read_and_save(&trial)).await.expect("the limit for connecting, and not the one for an answer");
    assert_eq!(both, [is(502, "api_unreachable"), is(502, "api_unreachable")]);
}

#[tokio::test]
async fn a_save_whose_answer_is_lost_is_in_doubt() {
    // The request goes out, and no answer comes.
    let silent = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
    let trial = before(&format!("http://{}", silent.local_addr().expect("an address"))).await;
    assert_eq!(read_and_save(&trial).await, [is(504, "api_timeout"), is(504, "save_in_doubt")]);

    // The connection breaks after the request.
    let breaking = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
    let trial = before(&format!("http://{}", breaking.local_addr().expect("an address"))).await;
    tokio::spawn(async move {
        while let Ok((mut stream, _)) = breaking.accept().await {
            let _ = stream.read(&mut [0; 4096]).await;
        }
    });
    assert_eq!(read_and_save(&trial).await, [is(502, "api_unreachable"), is(502, "save_in_doubt")]);
}

#[tokio::test]
async fn what_takes_long_gets_its_time_and_nothing_else_does() {
    // It answers, and later than the usual limit.
    let late = || post(async || tokio::time::sleep(SHORT.connect + SHORT.answer + Duration::from_secs(1)).await);
    let api = Router::new().route("/api/v1/operatories/Merge", late()).route("/api/v1/appointments/7/Arrive", late());
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
    let trial = before(&format!("http://{}", listener.local_addr().expect("an address"))).await;
    tokio::spawn(async move { axum::serve(listener, api).await });
    let save = async |address| trial.ask(Method::POST, address, |_| ()).await;
    let (long, other) = tokio::join!(save("/api/v1/operatories/Merge"), save("/api/v1/appointments/7/Arrive"));
    assert_eq!(long.status(), StatusCode::OK);
    assert_eq!(code(other).await, is(504, "save_in_doubt"));
}

#[tokio::test]
async fn a_stream_that_falls_silent_is_begun_again_where_it_stopped() {
    let asked = Arc::new(Mutex::new(Vec::new()));
    let seen = Arc::clone(&asked);
    let stream = move |headers: HeaderMap| {
        let after = headers.get("last-event-id").and_then(|value| value.to_str().ok()).map(str::to_owned);
        seen.lock().expect("no test panics while it holds this").push(after);
        // Two messages, and then nothing, without an end.
        let first = futures_util::stream::iter([Ok::<_, std::convert::Infallible>(EVENTS)]);
        async { ([(header::CONTENT_TYPE, "text/event-stream")], Body::from_stream(first.chain(futures_util::stream::pending()))) }
    };
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
    let api = Api::plain(&format!("http://{}", listener.local_addr().expect("an address")), SHORT);
    tokio::spawn(async move { axum::serve(listener, Router::new().route("/api/v1/events", get(stream))).await });
    let issued: Issued = serde_json::from_value(tokens(0)).expect("as the API writes it");
    let user = SignInUser { user_num: 3, user_name: "Front Desk".into() };
    let _session = Arc::new(crate::Sessions::default()).add(crate::sessions::Session::new(user, "192.0.2.7".into(), &issued), &api);
    let twice = async {
        while asked.lock().expect("no test panics while it holds this").len() < 2 {
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
    };
    timeout(Duration::from_secs(10), twice).await.expect("the stream is opened again");
    assert_eq!(asked.lock().expect("no test panics while it holds this")[..2], [None, Some("6".to_owned())]);
}

impl Trial {
    /// Somebody fills in the form, in a browser in which nobody is signed in.
    async fn sign_in(&self, typed: Value) -> Response {
        let request = Request::post("/app/signin")
            .header("host", "pms.example.com")
            .header("sec-fetch-site", "same-origin")
            .header("openpms-csrf", "signin")
            .header("content-type", "application/json")
            .extension(ConnectInfo(SocketAddr::from(([192, 0, 2, 9], 5000))))
            .body(Body::from(typed.to_string()))
            .expect("a valid request");
        routes(&self.app, self.door.clone()).oneshot(request).await.expect("an answer")
    }

    /// The browser asks for a sign-in with the Windows account, and shows this.
    async fn show(&self, address: &str, authorization: Option<&str>) -> Response {
        self.ask(Method::GET, address, |headers| {
            headers.insert("openpms-csrf", "signin".parse().expect("a value"));
            if let Some(value) = authorization {
                headers.insert("authorization", value.parse().expect("a value"));
            }
        })
        .await
    }

    fn told(&self) -> (Attempts, Opened) {
        let asked = self.made.lock().expect("no test panics while it holds this");
        (asked.attempts.clone(), asked.opened.clone())
    }
}

#[tokio::test]
async fn name_and_password_open_a_session() {
    let trial = signed_in().await;
    let answer = trial.sign_in(json!({ "UserName": "EXAMPLE\\anna", "Password": "right" })).await;
    assert_eq!(answer.status(), StatusCode::OK);
    let cookie = answer.headers()["set-cookie"].to_str().expect("text").to_owned();
    assert!(cookie.starts_with("__Host-session=") && cookie.contains("Secure; HttpOnly; SameSite=Strict"), "{cookie}");
    assert!(answer.headers().contains_key("strict-transport-security"));
    assert_eq!(content(answer).await["User"], json!({ "UserNum": 4, "UserName": "Anna" }));
    assert_eq!(trial.told(), (vec![("EXAMPLE\\anna".into(), true)], vec![(4, "Directory".into())]));
}

#[tokio::test]
async fn only_a_wrong_password_counts_and_the_fifth_locks() {
    let trial = signed_in().await;
    for (password, status, name) in [("expired", 403, "password_expired"), ("away", 502, "directory_unreachable"), ("", 401, "sign_in_failed")] {
        assert_eq!(code(trial.sign_in(json!({ "UserName": "anna", "Password": password })).await).await, is(status, name));
    }
    assert_eq!(trial.told().0, [], "nothing was told of these");
    for _ in 0..4 {
        assert_eq!(code(trial.sign_in(json!({ "UserName": "anna", "Password": "wrong" })).await).await, is(401, "sign_in_failed"));
    }
    let locked = content(trial.sign_in(json!({ "UserName": "anna", "Password": "wrong" })).await).await;
    assert_eq!((&locked["code"], &locked["Until"]), (&json!("locked_out"), &json!("2027-01-01T08:05:00-08:00")));
    assert_eq!(trial.told().1, [], "no session was opened");
}

#[tokio::test]
async fn a_name_that_belongs_to_nobody_sounds_like_a_wrong_password() {
    let trial = signed_in().await;
    let nobody = content(trial.sign_in(json!({ "UserName": "nobody", "Password": "right" })).await).await;
    let wrong = content(trial.sign_in(json!({ "UserName": "anna", "Password": "wrong" })).await).await;
    assert_eq!(nobody, wrong);
    assert_eq!(code(trial.sign_in(json!({ "UserName": "old", "Password": "right" })).await).await, is(423, "locked_out"));
    assert_eq!(trial.told().1, []);
}

#[tokio::test]
async fn an_account_with_two_users_lets_one_choose() {
    let trial = signed_in().await;
    let problem = content(trial.sign_in(json!({ "UserName": "twin", "Password": "right" })).await).await;
    assert_eq!(problem["code"], "several_users");
    assert_eq!(problem["Users"].as_array().map(Vec::len), Some(2));
    let other = trial.sign_in(json!({ "UserName": "twin", "Password": "right", "UserNum": 4 })).await;
    assert_eq!(code(other).await, is(401, "sign_in_failed"), "a user of another account can't be chosen");
    let answer = trial.sign_in(json!({ "UserName": "twin", "Password": "right", "UserNum": 6 })).await;
    assert_eq!(content(answer).await["User"]["UserName"], "Twin Office");
    assert_eq!(trial.told().1, [(6, "Directory".into())]);
}

#[tokio::test]
async fn one_computer_cannot_try_on_and_on() {
    let trial = signed_in().await;
    for _ in 0..20 {
        let _ = trial.sign_in(json!({ "UserName": "nobody", "Password": "guess" })).await;
    }
    let answer = trial.sign_in(json!({ "UserName": "anna", "Password": "right" })).await;
    assert!(answer.headers().contains_key("retry-after"));
    assert_eq!(code(answer).await, is(429, "too_many_tries"));
}

#[tokio::test]
async fn a_ticket_opens_a_session_and_the_browser_is_asked_only_once() {
    let trial = signed_in().await;
    let asked = trial.show("/app/signin/windows", None).await;
    assert_eq!(asked.headers()["www-authenticate"], "Negotiate");
    assert_eq!(code(asked).await, is(401, "no_windows_account"));

    let ntlm = trial.show("/app/signin/windows", Some("Negotiate TlRMTVNTUAABAAAA")).await;
    assert!(!ntlm.headers().contains_key("www-authenticate"), "or some browsers open a window for name and password");
    assert_eq!(code(ntlm).await, is(401, "no_windows_account"));
    // anna@OTHER.TEST
    let foreign = trial.show("/app/signin/windows", Some("Negotiate YW5uYUBPVEhFUi5URVNU")).await;
    assert_eq!(code(foreign).await, is(401, "no_windows_account"));
    // nobody@EXAMPLE.TEST
    let nobody = trial.show("/app/signin/windows", Some("Negotiate bm9ib2R5QEVYQU1QTEUuVEVTVA==")).await;
    assert_eq!(code(nobody).await, is(403, "not_linked"));
    assert_eq!(trial.told().1, []);

    // anna@EXAMPLE.TEST
    let answer = trial.show("/app/signin/windows", Some("Negotiate YW5uYUBFWEFNUExFLlRFU1Q=")).await;
    assert_eq!(answer.headers()["www-authenticate"], "Negotiate cHJvb2Y=");
    assert_eq!(content(answer).await["User"]["UserName"], "Anna");
    assert_eq!(trial.told().1, [(4, "OperatingSystem".into())]);
}

#[tokio::test]
async fn a_foreign_page_signs_nobody_in() {
    let trial = signed_in().await;
    let ticket = "Negotiate YW5uYUBFWEFNUExFLlRFU1Q=";
    let from_elsewhere = trial
        .ask(Method::GET, "/app/signin/windows", |headers| {
            headers.insert("openpms-csrf", "signin".parse().expect("a value"));
            headers.insert("sec-fetch-site", "cross-site".parse().expect("a value"));
            headers.insert("authorization", ticket.parse().expect("a value"));
        })
        .await;
    assert_eq!(code(from_elsewhere).await, is(403, "csrf_failed"));
    let a_link =
        trial.ask(Method::GET, "/app/signin/windows", |headers| drop(headers.insert("authorization", ticket.parse().expect("a value")))).await;
    assert_eq!(code(a_link).await, is(403, "csrf_failed"));
    assert_eq!(trial.told().1, []);
}

#[tokio::test]
async fn over_http_2_the_name_stands_in_the_address() {
    let trial = signed_in().await;
    for (name, status) in [("pms.example.com", StatusCode::OK), ("evil.example.net", StatusCode::MISDIRECTED_REQUEST)] {
        let request =
            Request::get(format!("https://{name}/app/session")).header("cookie", &trial.cookie).body(Body::empty()).expect("a valid request");
        assert_eq!(routes(&trial.app, Router::new()).oneshot(request).await.expect("an answer").status(), status, "{name}");
    }
}

/// Pictures and sound may come from what the page has fetched itself, and from no address. Whoever allows more changes this line too, and the design.
#[tokio::test]
async fn the_policy_is_the_one_in_the_design() {
    let trial = signed_in().await;
    // The page itself, whatever it holds: what the page asks for has a stricter one.
    let answer = trial.ask(Method::GET, "/", |_| ()).await;
    let policy = answer.headers()["content-security-policy"].to_str().expect("text").to_owned();
    assert_eq!(
        policy.split("; ").collect::<Vec<_>>(),
        [
            "default-src 'none'",
            "script-src 'self'",
            "style-src 'self'",
            "img-src 'self' blob:",
            "media-src blob:",
            "font-src 'self'",
            "connect-src 'self'",
            "worker-src 'self'",
            "frame-src 'self' blob:",
            "form-action 'self'",
            "base-uri 'none'",
            "frame-ancestors 'none'",
            "trusted-types filter-worker read-xml",
            "require-trusted-types-for 'script'",
        ]
    );
    let design = include_str!("../../../docs/design.md").split_whitespace().collect::<Vec<_>>().join(" ");
    assert!(design.contains(&policy), "docs/design.md, section 15, shows another one");
}

/// The empty page for the pictures of an e-mail, and no other answer, lets pictures come from the web and our own page frame it.
#[tokio::test]
async fn one_address_has_a_policy_of_its_own_for_pictures() {
    let trial = signed_in().await;
    let ask = async |method: Method, address: &str, host: &str| {
        // Without a cookie: the page's frame sends none.
        let request = Request::builder().method(method).uri(address).header("host", host).body(Body::empty()).expect("a valid request");
        routes(&trial.app, Router::new()).oneshot(request).await.expect("an answer")
    };
    let all = |answer: &Response| {
        let named = ["content-security-policy", "x-frame-options", "permissions-policy", "x-dns-prefetch-control"];
        named.map(|name| of(answer.headers(), name).unwrap_or_default().to_owned())
    };
    let usual = all(&ask(Method::GET, "/", "pms.example.com").await);

    let frame = ask(Method::GET, "/message-frame", "pms.example.com").await;
    assert_eq!(frame.status(), StatusCode::OK);
    let [policy, framed, permissions, names] = all(&frame);
    assert_eq!(
        policy,
        "default-src 'none'; img-src https: blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-same-origin"
    );
    assert_eq!((framed.as_str(), names.as_str()), ("SAMEORIGIN", "off"));
    assert!(permissions.split(", ").all(|one| one.ends_with("=()")), "{permissions}");
    for (name, value) in [
        ("content-type", "text/html; charset=utf-8"),
        ("cache-control", "no-store"),
        ("referrer-policy", "no-referrer"),
        ("x-content-type-options", "nosniff"),
        ("cross-origin-opener-policy", "same-origin"),
        ("cross-origin-resource-policy", "same-origin"),
    ] {
        assert_eq!(frame.headers()[name], value, "{name}");
    }
    assert!(!frame.headers().contains_key("set-cookie"));
    let design = include_str!("../../../docs/design.md").split_whitespace().collect::<Vec<_>>().join(" ");
    assert!(design.contains(&policy), "docs/design.md, section 15, shows another one");
    let page = to_bytes(frame.into_body(), 1000).await.expect("a short page");
    assert_eq!(page, "<!doctype html><html lang=\"en\"><title>E-mail</title>");

    for (method, address) in [
        (Method::GET, "/message-frame/"),
        (Method::GET, "/message-frame?x"),
        (Method::GET, "/message-frame?"),
        (Method::GET, "/message-frame/x"),
        (Method::GET, "//message-frame"),
        (Method::GET, "/Message-Frame"),
        (Method::GET, "/message%2Dframe"),
        (Method::GET, "/message-frame.html"),
        (Method::HEAD, "/message-frame"),
        (Method::POST, "/message-frame"),
        (Method::OPTIONS, "/message-frame"),
    ] {
        assert_eq!(all(&ask(method.clone(), address, "pms.example.com").await), usual, "{method} {address}");
    }
    assert_eq!(all(&ask(Method::GET, "/message-frame", "other.example.com").await), usual, "another name");
}

#[tokio::test]
async fn a_file_goes_through_whole_and_is_asked_for_again_when_the_token_was_too_old() {
    const LENGTH: usize = 5 << 20;
    let trial = signed_in().await;
    let request = || {
        Request::post("/api/v1/documents/Files")
            .header("host", "pms.example.com")
            .header("cookie", &trial.cookie)
            .header("sec-fetch-site", "same-origin")
            .header("openpms-session", &trial.session)
            .header("openpms-csrf", &trial.csrf)
            .header("content-type", "multipart/form-data; boundary=x")
            .body(Body::from(vec![b'1'; LENGTH]))
            .expect("a valid request")
    };
    let answer = trial.send(request(), |_| ()).await;
    assert_eq!(answer.headers()["content-security-policy"], "default-src 'none'; sandbox; frame-ancestors 'none'");
    assert_eq!(content(answer).await, json!({ "Length": LENGTH, "ContentLength": LENGTH.to_string() }));

    trial.made.lock().expect("no test panics while it holds this").stale = true;
    assert_eq!(code(trial.send(request(), |_| ()).await).await, is(503, "send_again"));
    assert_eq!(trial.send(request(), |_| ()).await.status(), StatusCode::OK, "there is a new token now");
}

#[tokio::test]
async fn a_helper_is_paired_by_its_code_and_removed_by_who_may_set_up() {
    let way = &ECDSA_P256_SHA256_FIXED_SIGNING;
    let random = SystemRandom::new();
    let key = EcdsaKeyPair::from_pkcs8(way, EcdsaKeyPair::generate_pkcs8(way, &random).expect("a key").as_ref(), &random).expect("the key");
    let dir = std::env::temp_dir().join(format!("door-{}", crate::sessions::random::<8>()));
    std::fs::create_dir(&dir).expect("a folder of the test's own");

    let mut trial = signed_in().await;
    let door = door::open(&trial.app, dir.join("helpers.json")).expect("no pairings yet");
    trial.door = door::routes(&door);
    let meeting = &door.point;
    // A helper shows its code.
    let code_shown = meeting.with(|hub, now| {
        let certificate = [7; 32];
        let (connection, todo) = hub.connected(certificate, now);
        let [Do::Say(_, FromServer::Hello { random: sent, .. })] = &todo[..] else { panic!("a greeting: {todo:?}") };
        let public = key.public_key().as_ref().to_vec();
        let signature = key.sign(&random, &proof_of_key(sent, &certificate, &public)).expect("signed").as_ref().to_vec();
        let pair = FromHelper::Pair { versions: vec![1], program: "0.1.0".into(), computer: "ROOM-3".into(), key: public, signature };
        let todo = hub.heard(connection, &pair.write(), now);
        let [Do::Say(_, FromServer::Code { code, .. })] = &todo[..] else { panic!("a code: {todo:?}") };
        (code.clone(), vec![])
    });
    let type_it = |code: &str| {
        let request = Request::post("/app/helper/pair")
            .header("host", "pms.example.com")
            .header("cookie", &trial.cookie)
            .header("sec-fetch-site", "same-origin")
            .header("openpms-session", &trial.session)
            .header("openpms-csrf", &trial.csrf)
            .header("content-type", "application/json");
        trial.send(request.body(Body::from(json!({ "Code": code }).to_string())).expect("a valid request"), |_| ())
    };
    assert_eq!(code(type_it(&code_shown).await).await, is(403, "permission_denied"));
    trial.made.lock().expect("no test panics while it holds this").may_set_up = true;
    assert_eq!(code(type_it("AAAAAAAA").await).await, is(422, "wrong_code"));
    let answer = type_it(&code_shown).await;
    let cookie = answer.headers()["set-cookie"].to_str().expect("text").to_owned();
    assert!(cookie.starts_with("__Host-computer=") && cookie.contains("; Secure; HttpOnly; SameSite=Strict"), "{cookie}");
    assert_eq!(content(answer).await, json!({ "Number": 1 }));

    // Only the browser with the mark has a helper beside it.
    let mark = cookie.split(';').next().expect("the cookie itself");
    let both = format!("{}; {mark}", trial.cookie).parse::<axum::http::HeaderValue>().expect("a value");
    let beside = async || content(trial.ask(Method::GET, "/app/helper", |headers| drop(headers.insert("cookie", both.clone()))).await).await;
    assert_eq!(beside().await, json!({ "Helper": { "Number": 1, "Computer": "ROOM-3" }, "Series": null, "Of": null }));
    assert_eq!(content(trial.ask(Method::GET, "/app/helper", |_| ()).await).await, json!({ "Helper": null, "Series": null, "Of": null }));
    let all = content(trial.ask(Method::GET, "/app/helpers", |_| ()).await).await;
    assert_eq!((&all["Helpers"][0]["Computer"], &all["Helpers"][0]["PairedBy"]), (&json!("ROOM-3"), &json!(3)), "{all}");
    assert_eq!(trial.ask(Method::DELETE, "/app/helpers/1", |_| ()).await.status(), StatusCode::NO_CONTENT);
    assert_eq!(beside().await, json!({ "Helper": null, "Series": null, "Of": null }));
    std::fs::remove_dir_all(dir).expect("the test's own folder");
}

#[tokio::test]
async fn an_image_comes_in_the_viewers_form_if_the_api_gives_its_file() {
    let trial = signed_in().await;
    let show = async |number: u32, with: &[(&'static str, &'static str)]| {
        let add = |headers: &mut HeaderMap| with.iter().for_each(|(name, value)| drop(headers.insert(*name, value.parse().expect("a value"))));
        trial.ask(Method::GET, &format!("/app/images/{number}/Full?SheetNum=4"), add).await
    };
    let whole = async |answer: Response| to_bytes(answer.into_body(), usize::MAX).await.expect("whole").to_vec();
    let plain = show(1, &[]).await;
    assert_eq!(
        (plain.status(), &plain.headers()["etag"], &plain.headers()["cache-control"]),
        (StatusCode::OK, &"\"x\"".parse().expect("a value"), &"no-store".parse().expect("a value"))
    );
    let plain = whole(plain).await;
    assert_eq!((&plain[..4], &plain[32..]), (&b"OPX1"[..], &[9, 8, 7, 6][..]));

    let packed = show(1, &[("accept-encoding", "gzip, br")]).await;
    assert_eq!(packed.headers()["content-encoding"], "gzip");
    let mut form = Vec::new();
    std::io::Read::read_to_end(&mut flate2::read::GzDecoder::new(&whole(packed).await[..]), &mut form).expect("gzip");
    assert_eq!(form[32..], [9, 255, 7, 255], "each less the one left of it");

    assert_eq!(show(1, &[("if-none-match", "\"x\"")]).await.status(), StatusCode::NOT_MODIFIED);
    // All 12 bits of it, and that it is DICOM: its window follows other rules.
    let dicom = whole(show(6, &[]).await).await;
    assert_eq!((&dicom[..4], dicom[15], &dicom[32..]), (&b"OPX1"[..], 0, &[255, 15, 44, 1, 7, 0, 0, 0][..]));

    assert_eq!(code(show(2, &[]).await).await, is(415, "no_picture"));
    assert_eq!(code(show(3, &[]).await).await, is(403, "permission_denied"));
}

#[tokio::test]
async fn a_picture_in_color_comes_at_once_if_the_page_takes_it() {
    let trial = signed_in().await;
    let show = async |address: &str| trial.ask(Method::GET, address, |_| ()).await;
    assert_eq!(code(show("/app/images/5/Full").await).await, is(415, "not_gray"), "the viewer's form is only for gray");
    let answer = show("/app/images/5/Full?Colors=2048&PatNum=912").await;
    assert_eq!(answer.status(), StatusCode::OK);
    assert!(answer.headers()[header::CONTENT_TYPE].as_bytes().starts_with(b"image/"));
    let [width, height] = ["openpms-image-width", "openpms-image-height"].map(|name| answer.headers()[name].clone());
    assert_eq!((width.as_bytes(), height.as_bytes()), (&b"4"[..], &b"2"[..]));
    let mark = answer.headers()[header::ETAG].clone();
    let again =
        trial.ask(Method::GET, "/app/images/5/Full?Colors=2048&PatNum=912", |headers| drop(headers.insert(header::IF_NONE_MATCH, mark))).await;
    assert_eq!(again.status(), StatusCode::NOT_MODIFIED);
    assert_eq!(code(show("/app/images/5/Full?Colors=0").await).await, is(400, "bad_request"));
    assert_eq!(show("/app/images/1/Full?Colors=2048").await.headers()[header::CONTENT_TYPE], "application/octet-stream", "a gray one is as before");
}

#[tokio::test]
async fn a_small_picture_looks_as_the_record_says_and_is_made_anew_only_when_that_changed() {
    const SMALL: &str = "/app/images/1/Small?Longest=600";
    let trial = signed_in().await;
    let show = async |address: &str, held: Option<&HeaderValue>| {
        trial.ask(Method::GET, address, |headers| drop(held.map(|held| headers.insert("if-none-match", held.clone())))).await
    };
    let first = show(SMALL, None).await;
    let headers = first.headers().clone();
    assert_eq!((first.status(), &headers["content-type"]), (StatusCode::OK, &HeaderValue::from_static("image/jpeg")));
    assert_eq!((&headers["openpms-image-width"], &headers["openpms-image-height"]), (&HeaderValue::from(2), &HeaderValue::from(2)));
    let first = to_bytes(first.into_body(), usize::MAX).await.expect("whole");

    let same = show(SMALL, Some(&headers["etag"])).await;
    assert_eq!((same.status(), &same.headers()["etag"]), (StatusCode::NOT_MODIFIED, &headers["etag"]));
    assert_eq!(show("/app/images/1/Small?Longest=300", Some(&headers["etag"])).await.status(), StatusCode::OK, "another size");

    trial.made.lock().expect("no test panics while it holds this").is_inverted = true;
    let inverted = show(SMALL, Some(&headers["etag"])).await;
    assert_eq!(inverted.status(), StatusCode::OK);
    assert_ne!(inverted.headers()["etag"], headers["etag"]);
    assert_ne!(to_bytes(inverted.into_body(), usize::MAX).await.expect("whole"), first);

    assert_eq!(show("/app/images/4/Small?Longest=600", None).await.status(), StatusCode::OK, "without filters");
    assert_eq!(code(show("/app/images/3/Small?Longest=600", None).await).await, is(403, "permission_denied"));
    for wrong in ["", "?Longest=0", "?Longest=4097", "?Longest=x"] {
        assert_eq!(code(show(&format!("/app/images/1/Small{wrong}"), None).await).await, is(400, "bad_request"), "{wrong}");
    }
}

#[tokio::test]
async fn the_built_in_hl7_definitions_are_for_who_is_signed_in() {
    let trial = signed_in().await;
    let all = content(trial.ask(Method::GET, "/app/hl7/definitions", |_| ()).await).await;
    assert_eq!(all["Definitions"].as_array().map(Vec::len), Some(6));
    assert_eq!(all["Definitions"][0]["Messages"][0]["Segments"][0]["Fields"][0]["FieldName"], "messageType");
    let nobody = trial.ask(Method::GET, "/app/hl7/definitions", |headers| drop(headers.remove("cookie"))).await;
    assert_eq!(nobody.status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn an_image_leaves_with_each_of_its_points() {
    let trial = signed_in().await;
    let whole = async |number: u32| {
        let answer = trial.ask(Method::GET, &format!("/app/images/{number}/Whole?PatNum=912"), |_| ()).await;
        let (head, body) = answer.into_parts();
        let body = to_bytes(body, usize::MAX).await.expect("whole").to_vec();
        assert_eq!(head.headers.get("content-length").and_then(|length| length.to_str().ok()?.parse().ok()), Some(body.len()), "{number}");
        (head, body)
    };
    // Where the record changes nothing it is the file itself.
    let file = bytes(stored(Path(4), HeaderMap::new()).await).await;
    for number in [1, 4] {
        let (head, body) = whole(number).await;
        assert_eq!((head.status, &head.headers["content-type"], &body), (StatusCode::OK, &HeaderValue::from_static("image/png"), &file));
        assert!(!head.headers.contains_key("openpms-image-width"));
    }
    // With a filter, or as a file that no browser shows, it is made.
    trial.asked().is_inverted = true;
    for (number, width) in [(1, "2"), (5, "4")] {
        let (head, body) = whole(number).await;
        assert_eq!(["content-type", "openpms-image-width"].map(|name| of(&head.headers, name)), [Some("image/jpeg"), Some(width)]);
        assert!(body.starts_with(&[0xFF, 0xD8]) && body.ends_with(&[0xFF, 0xD9]));
    }
    assert_eq!(code(trial.ask(Method::GET, "/app/images/3/Whole", |_| ()).await).await, is(403, "permission_denied"));
}

/// With a helper that is paired with the browser of whoever is signed in, and connected.
async fn beside_a_helper(name: &str) -> (Trial, Arc<door::Door>, u64, std::path::PathBuf) {
    let way = &ECDSA_P256_SHA256_FIXED_SIGNING;
    let random = SystemRandom::new();
    let pair = EcdsaKeyPair::from_pkcs8(way, EcdsaKeyPair::generate_pkcs8(way, &random).expect("a key").as_ref(), &random).expect("the key");
    let dir = std::env::temp_dir().join(format!("{name}-{}", crate::sessions::random::<8>()));
    std::fs::create_dir(&dir).expect("a folder of the test's own");
    let mut trial = signed_in().await;
    let door = door::open(&trial.app, dir.join("helpers.json")).expect("no pairings yet");
    trial.door = door::routes(&door);

    // A helper that is paired and connected.
    let helper = door.point.with(|hub, now| {
        let known = Known { key: pair.public_key().as_ref().to_vec(), computer: "ROOM-3".into(), by: 3, at: now.ms, seen: 0 };
        let number = hub.book.pair(known, "mark");
        let certificate = [7; 32];
        let (connection, todo) = hub.connected(certificate, now);
        let [Do::Say(_, FromServer::Hello { random: sent, .. })] = &todo[..] else { panic!("a greeting: {todo:?}") };
        let signature = pair.sign(&random, &proof(sent, number, &certificate)).expect("signed").as_ref().to_vec();
        let hello = FromHelper::Hello { versions: vec![1], program: "0.1.0".into(), helper: number, signature };
        (connection, hub.heard(connection, &hello.write(), now))
    });
    (trial, door, helper, dir)
}

/// A series as it is begun at the helper.
fn a_wanted(mount: Option<Mount>) -> Wanted {
    let settings = pipe::Device {
        source: "Made-up Sensor".into(),
        safe_capability: None,
        again_capability: None,
        background_capability: None,
        display_item: None,
        finishing_codes: vec![],
        own_capability: None,
        own: vec![],
        reports: false,
        byte_order: pipe::ByteOrder::Little,
        window: true,
    };
    Wanted {
        user: 3,
        device: helper_protocol::Device { device: 4, is_32_bit: false, settings, tested: None },
        patient: Some(912),
        mount,
        bits: 8,
        provider: None,
        shown: OfPatient::default(),
    }
}

#[tokio::test]
async fn a_series_is_told_to_the_window_that_shows_it_and_ends_with_the_session() {
    let (trial, door, helper, dir) = beside_a_helper("series").await;
    let says = |message: FromHelper| door.point.with(|hub, now| ((), hub.heard(helper, &message.write(), now)));
    let slot = |number: u16| Slot { item: 700 + u64::from(number), number, bits: 8 };
    let wanted = a_wanted(Some(Mount { mount: 55, of: 2, next: vec![slot(1)], extras: true }));
    let session = trial.app.sessions.all().pop().expect("the one who is signed in");
    let order = helper_file::tests::order();
    let ready = Ready { wanted, slots: vec![slot(1), slot(2)], order, why_8_bits: None };
    let series = crate::taking::begin(&door.point, &door.taking, &session, "mark", ready).expect("begun");
    let is_opening =
        SeriesState { series: Some(series), no: 1, take: 1, slot: Some(slot(1)), next: vec![], is: Is::Opening, is_test_due: false, extras: true };
    says(FromHelper::State(is_opening.clone()));

    // A window that opens now learns how things stand, and then what comes.
    let events = format!("/app/helper/series/{series}/events?Session={}", trial.session);
    let mut window = trial.ask(Method::GET, &events, |_| ()).await.into_body().into_data_stream();
    let mut hears = async || {
        timeout(Duration::from_secs(8), window.next())
            .await
            .expect("in time")
            .map(|piece| String::from_utf8_lossy(&piece.expect("whole")).into_owned())
    };
    let first = hears().await.expect("a line");
    assert!(first.contains("event: helper") && first.contains(r#""State":"Opening""#), "{first}");
    says(FromHelper::State(SeriesState { no: 2, is: Is::Ready { says_so: false }, ..is_opening }));
    let next = hears().await.expect("a line");
    assert!(next.contains(r#""SaysSo":false"#) && next.contains(r#""MountItemNum":701"#), "{next}");
    // Nothing happens for a while: the page hears that the connection is still there.
    let alive = hears().await.expect("a line");
    assert!(alive.contains("event: helper") && alive.contains(r#"{"Is":"Alive"}"#), "{alive}");

    let press = async |what: &str, body: Value| {
        let request = Request::post(format!("/app/helper/series/{what}"))
            .header("host", "pms.example.com")
            .header("cookie", &trial.cookie)
            .header("sec-fetch-site", "same-origin")
            .header("openpms-session", &trial.session)
            .header("openpms-csrf", &trial.csrf)
            .header("content-type", "application/json");
        trial.send(request.body(Body::from(body.to_string())).expect("a valid request"), |_| ()).await
    };
    let target = |item: u64| json!({ "Take": 1, "Next": [item], "AtOnce": false });
    assert_eq!(press(&format!("{series}/target"), target(702)).await.status(), StatusCode::NO_CONTENT);
    assert_eq!(code(press(&format!("{series}/target"), target(999)).await).await, is(422, "unknown_slot"));
    assert_eq!(press(&format!("{series}/again"), json!({ "How": "GoOn" })).await.status(), StatusCode::NO_CONTENT);
    assert_eq!(code(press("nonsense/stop", json!({})).await).await, is(404, "no_series"));

    // An event goes into the audit trail in the name of who is signed in.
    says(FromHelper::Note(Note {
        note: NoteKey::from_random([1; 16]),
        what: What::NoImage,
        code: None,
        at: 1_798_761_600_000,
        is_time_sure: true,
        series,
        take: 1,
        patient: Some(912),
        mount: Some(55),
        slot: Some(slot(1)),
        user: 3,
        device: 4,
    }));
    timeout(Duration::from_secs(4), async {
        while !trial.requests().iter().any(|(method, address, ..)| method == "POST" && address.ends_with("/documents/Captures/Log")) {
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    })
    .await
    .expect("the API is asked");

    assert_eq!(press(&format!("{series}/stop"), json!({})).await.status(), StatusCode::NO_CONTENT);
    assert_eq!(trial.ask(Method::POST, "/app/signout", |_| ()).await.status(), StatusCode::NO_CONTENT);
    assert_eq!(hears().await, None, "the window's stream ends with the session");
    assert_eq!(door.taking.series(&trial.session), None);
    std::fs::remove_dir_all(dir).expect("the test's own folder");
}

#[tokio::test]
async fn a_single_image_is_filed_with_the_teeth_that_were_chosen_before_it() {
    let (trial, door, helper, dir) = beside_a_helper("teeth").await;
    let session = trial.app.sessions.all().pop().expect("the one who is signed in");
    let order = Order { mount: None, slots: HashMap::new(), ..helper_file::tests::order() };
    let ready = Ready { wanted: a_wanted(None), slots: vec![], order, why_8_bits: None };
    let series = crate::taking::begin(&door.point, &door.taking, &session, "mark", ready).expect("begun");
    let press = async |what: &str, body: Value| {
        let request = Request::post(format!("/app/helper/series/{series}/{what}"))
            .header("host", "pms.example.com")
            .header("cookie", &trial.cookie)
            .header("sec-fetch-site", "same-origin")
            .header("openpms-session", &trial.session)
            .header("openpms-csrf", &trial.csrf)
            .header("content-type", "application/json");
        trial.send(request.body(Body::from(body.to_string())).expect("a valid request"), |_| ()).await
    };
    let choose = async |teeth: &str| press("teeth", json!({ "ToothNumbers": teeth })).await;
    let (first, files) = helper_file::tests::image(8, vec![0, 50, 100, 150, 200, 250, 30, 60]);
    let (slot, mount) = (None, None);
    let first = helper_protocol::Image { series: Some(series), slot, mount, ..first };
    let second = helper_protocol::Image { image: helper_protocol::ImageKey::from_random([8; 16]), ..first.clone() };
    let comes = |image: &helper_protocol::Image| {
        let message = FromHelper::Image(Box::new(image.clone())).write();
        door.point.with(|hub, now| ((), hub.heard(helper, &message, now)));
    };
    let file = async |image: &helper_protocol::Image| {
        assert_eq!(door.taking.file(image.clone(), files.clone(), trial.session.clone()).await, Ok(9001.into()));
        trial.made.lock().expect("no test panics while it holds this").sent.last().expect("filed")["ToothNumbers"].clone()
    };

    assert_eq!(choose("14,15").await.status(), StatusCode::NO_CONTENT);
    comes(&first);
    // They are changed for the next one while this one is still on its way; and it may be offered again.
    assert_eq!(choose("3").await.status(), StatusCode::NO_CONTENT);
    comes(&first);
    comes(&second);
    assert_eq!((file(&first).await, file(&second).await), (json!("14,15"), json!("3")));
    assert_eq!(file(&first).await, json!("14,15"), "the same when it is sent once more");
    assert_eq!(code(choose("14-15").await).await, is(422, "unknown_tooth"));
    assert_eq!(code(press("mount", json!({})).await).await, is(404, "no_series"), "it has none");

    // A page that is loaded anew is told which were chosen, and what each image has.
    let events = format!("/app/helper/series/{series}/events?Session={}", trial.session);
    let mut window = trial.ask(Method::GET, &events, |_| ()).await.into_body().into_data_stream();
    let mut heard = String::new();
    while !heard.contains(r#""Is":"Teeth""#) {
        let piece = timeout(Duration::from_secs(4), window.next()).await.expect("in time").expect("a line");
        heard.push_str(&String::from_utf8_lossy(&piece.expect("whole")));
    }
    assert!(heard.contains(r#""ToothNumbers":"14,15""#) && heard.contains(r#"{"Is":"Teeth","ToothNumbers":"3"}"#), "{heard}");
    std::fs::remove_dir_all(dir).expect("the test's own folder");
}

#[tokio::test]
async fn an_image_that_was_handed_over_again_is_placed_by_the_one_whose_series_asked_for_it() {
    let (trial, door, helper, dir) = beside_a_helper("again").await;
    let session = trial.app.sessions.all().pop().expect("the one who is signed in");
    let slots = vec![Slot { item: 702, number: 1, bits: 8 }];
    let begun = || {
        let wanted = a_wanted(Some(Mount { mount: 55, of: 1, next: slots.clone(), extras: true }));
        let ready = Ready { wanted, slots: slots.clone(), order: helper_file::tests::order(), why_8_bits: None };
        crate::taking::begin(&door.point, &door.taking, &session, "mark", ready)
    };
    let series = begun().expect("begun");
    let (image, files) = helper_file::tests::image(8, vec![0, 50, 100, 150, 200, 250, 30, 60]);
    let again = |key: u8, series| helper_protocol::Image {
        image: helper_protocol::ImageKey::from_random([key; 16]),
        series: Some(series),
        came: helper_protocol::pipe::ImageKind::Again,
        is_unassigned: true,
        ..image.clone()
    };
    let offer = |image: &helper_protocol::Image| {
        let message = FromHelper::Image(Box::new(image.clone())).write();
        door.point.with(|hub, now| ((), hub.heard(helper, &message, now)));
    };
    let assign = async |image: &helper_protocol::Image, body: Value| {
        let request = Request::post(format!("/app/captures/{}/Assign", image.image))
            .header("host", "pms.example.com")
            .header("cookie", &trial.cookie)
            .header("sec-fetch-site", "same-origin")
            .header("openpms-session", &trial.session)
            .header("openpms-csrf", &trial.csrf)
            .header("content-type", "application/json");
        trial.send(request.body(Body::from(body.to_string())).expect("a valid request"), |_| ()).await
    };
    let theirs = || json!({ "To": "Slot", "IsTheirs": true });

    let (ours, others) = (again(8, series), again(9, helper_protocol::SeriesKey::from_random([1; 16])));
    offer(&ours);
    offer(&others);
    // By itself it is nobody's, and that of another series is so also if somebody says otherwise.
    assert_eq!(code(assign(&ours, json!({ "To": "Slot" })).await).await, is(409, "patient_unknown"));
    assert_eq!(code(assign(&others, theirs()).await).await, is(409, "patient_unknown"));
    let (answer, ()) = tokio::join!(assign(&ours, theirs()), door.point.comes(ours.image, files[0].0, files[0].1.clone()));
    assert_eq!(content(answer).await, json!({ "DocNum": 9001, "PatNum": 912, "LacksWord": false }));
    let sent = trial.made.lock().expect("no test panics while it holds this").sent.last().cloned().expect("filed");
    assert_eq!((&sent["PatNum"], &sent["MountItemNum"], &sent["Recovery"]["Kind"]), (&json!(912), &json!(702), &json!("Assigned")));
    std::fs::remove_dir_all(dir).expect("the test's own folder");
}

#[tokio::test]
async fn an_image_whose_mount_was_discarded_before_it_came_waits_for_a_person_and_is_not_lost() {
    let (trial, door, helper, dir) = beside_a_helper("late").await;
    let made = || trial.made.lock().expect("no test panics while it holds this");
    let session = trial.app.sessions.all().pop().expect("the one who is signed in");
    let slots = vec![Slot { item: 702, number: 1, bits: 8 }];
    let wanted = a_wanted(Some(Mount { mount: 55, of: 1, next: slots.clone(), extras: true }));
    let ready = Ready { wanted, slots, order: helper_file::tests::order(), why_8_bits: None };
    let series = crate::taking::begin(&door.point, &door.taking, &session, "mark", ready).expect("begun");
    let (image, files) = helper_file::tests::image(8, vec![0, 50, 100, 150, 200, 250, 30, 60]);
    let (role, samples) = files[0].clone();
    let taken = helper_protocol::Image { series: Some(series), user: Some(3), ..image };
    let extra = helper_protocol::Image { image: helper_protocol::ImageKey::from_random([9; 16]), slot: None, ..taken.clone() };
    let offer = |image: &helper_protocol::Image| {
        let message = FromHelper::Image(Box::new(image.clone())).write();
        door.point.with(|hub, now| ((), hub.heard(helper, &message, now)));
    };
    let waiting = async || content(trial.ask(Method::GET, "/app/captures", |_| ()).await).await["Captures"].as_array().cloned().unwrap_or_default();

    // They were exposed, the page knew of none, and took the empty mount back. Then they come, in the series' own order.
    made().is_mount_gone = true;
    for (one, number) in [(&taken, 1), (&extra, 2)] {
        offer(one);
        timeout(Duration::from_secs(4), door.point.comes(one.image, role, samples.clone())).await.expect("its file is asked for");
        timeout(Duration::from_secs(4), async {
            while waiting().await.len() < number {
                tokio::time::sleep(Duration::from_millis(5)).await;
            }
        })
        .await
        .expect("it waits for a person");
    }
    // Each was tried once for the mount, counts as filed nowhere, and is still its patient's.
    assert_eq!(made().sent.len(), 2);
    assert!(made().filed.is_empty());
    for one in waiting().await {
        assert_eq!((&one["PatNum"], &one["MountNum"]), (&json!(912), &json!(55)), "{one}");
    }
    // However long it waits beside a helper that is there, nobody tries it against that mount again.
    door.point.with(|hub, now| {
        let later = Now { at: now.at + Duration::from_secs(3600), ms: now.ms + 3_600_000 };
        let mut todo = hub.heard(helper, &FromHelper::Alive.write(), later);
        todo.extend(hub.tick(later));
        ((), todo)
    });
    tokio::time::sleep(Duration::from_millis(50)).await;
    let waits = waiting().await.len();
    assert_eq!((made().sent.len(), waits), (2, 2));

    // A person sees why, and files it in the chart by itself. Only then it waits no more.
    let at = format!("/app/captures/{}", taken.image);
    let plan = content(trial.ask(Method::GET, &format!("{at}/Plan"), |_| ()).await).await;
    assert_eq!((&plan["To"], &plan["Why"], &plan["PatNum"], &plan["MountNum"]), (&json!("Single"), &json!("MountGone"), &json!(912), &Value::Null));
    let request = Request::post(format!("{at}/Assign"))
        .header("host", "pms.example.com")
        .header("cookie", &trial.cookie)
        .header("sec-fetch-site", "same-origin")
        .header("openpms-session", &trial.session)
        .header("openpms-csrf", &trial.csrf)
        .header("content-type", "application/json");
    let request = request.body(Body::from(json!({ "To": "Single", "DocCategory": 135 }).to_string())).expect("a valid request");
    let (answer, ()) = tokio::join!(trial.send(request, |_| ()), door.point.comes(taken.image, role, samples.clone()));
    assert_eq!(content(answer).await, json!({ "DocNum": 9001, "PatNum": 912, "LacksWord": false }));
    let sent = made().sent.last().cloned().expect("filed");
    assert_eq!((&sent["PatNum"], sent.get("MountNum"), sent.get("MountItemNum")), (&json!(912), None, None));
    assert_eq!(waiting().await.len(), 1);
    std::fs::remove_dir_all(dir).expect("the test's own folder");
}

#[tokio::test]
async fn extras_are_numbered_as_they_come_and_keep_their_number() {
    let (trial, door, helper, dir) = beside_a_helper("extras").await;
    let session = trial.app.sessions.all().pop().expect("the one who is signed in");
    let slots = vec![Slot { item: 702, number: 1, bits: 8 }];
    let wanted = a_wanted(Some(Mount { mount: 55, of: 1, next: slots.clone(), extras: true }));
    let ready = Ready { wanted, slots, order: helper_file::tests::order(), why_8_bits: None };
    let series = crate::taking::begin(&door.point, &door.taking, &session, "mark", ready).expect("begun");
    let (image, files) = helper_file::tests::image(8, vec![0, 50, 100, 150, 200, 250, 30, 60]);
    let extra = |key: u8, taken_at: i64| helper_protocol::Image {
        image: helper_protocol::ImageKey::from_random([key; 16]),
        series: Some(series),
        slot: None,
        user: Some(3),
        device: Some(12),
        taken_at,
        ..image.clone()
    };
    let heard = |message: FromHelper| door.point.with(|hub, now| ((), hub.heard(helper, &message.write(), now)));
    let file = async |image: &helper_protocol::Image| door.taking.file(image.clone(), files.clone(), trial.session.clone()).await;
    let sent = || trial.made.lock().expect("no test panics while it holds this").sent.last().cloned().expect("filed");

    // Two were taken while the connection was away, and are told together in any order.
    let (first, second) = (extra(9, 1_000), extra(8, 2_000));
    assert_eq!(file(&first).await, Err(NotFiled::Person), "nobody has heard of it");
    heard(FromHelper::Waiting { images: vec![second.clone(), first.clone()], notes: vec![], more: false });
    // Another one of the same exposure isn't numbered, and isn't filed by itself.
    let unsure = helper_protocol::Image { is_unassigned: true, ..extra(7, 2_500) };
    heard(FromHelper::Image(Box::new(unsure.clone())));
    for (image, name) in [(&second, "Extra 2"), (&first, "Extra 1"), (&second, "Extra 2")] {
        assert_eq!(file(image).await, Ok(9001.into()));
        let sent = sent();
        assert_eq!((&sent["Description"], &sent["Extra"], &sent["MountNum"]), (&json!(name), &json!(true), &json!(55)));
        assert_eq!((&sent["CaptureKey"], sent.get("MountItemNum")), (&json!(image.image.to_string()), None));
    }
    assert_eq!(file(&unsure).await, Err(NotFiled::Person));
    assert_eq!((door.taking.extra_of(&second), door.taking.extra_of(&unsure)), (Some(2), None));

    // The page hears the number with the image.
    let events = format!("/app/helper/series/{series}/events?Session={}", trial.session);
    let mut window = trial.ask(Method::GET, &events, |_| ()).await.into_body().into_data_stream();
    let mut heard = String::new();
    while heard.matches("\"Image\"").count() < 6 {
        let piece = timeout(Duration::from_secs(4), window.next()).await.expect("in time").expect("a line");
        heard.push_str(&String::from_utf8_lossy(&piece.expect("whole")));
    }
    let lines: Vec<Value> = heard.lines().filter_map(|line| serde_json::from_str(line.strip_prefix("data:")?.trim()).ok()).collect();
    let extra_of = |image: &helper_protocol::Image| {
        lines.iter().find(|line| line["Image"] == image.image.to_string()).map(|line| (line["Extra"].clone(), line["Slot"].clone()))
    };
    assert_eq!((extra_of(&first), extra_of(&second)), (Some((json!(1), Value::Null)), Some((json!(2), Value::Null))));
    assert_eq!(extra_of(&unsure), Some((Value::Null, Value::Null)));
    std::fs::remove_dir_all(dir).expect("the test's own folder");
}

#[tokio::test]
async fn a_series_begins_as_the_api_has_it_and_its_images_go_into_the_chart() {
    let (trial, door, _, dir) = beside_a_helper("begins").await;
    let begin = async |body: Value, with_helper: bool| {
        let cookie = if with_helper { format!("{}; {}=mark", trial.cookie, door::MARK) } else { trial.cookie.clone() };
        let request = Request::post("/app/helper/series")
            .header("host", "pms.example.com")
            .header("cookie", cookie)
            .header("sec-fetch-site", "same-origin")
            .header("openpms-session", &trial.session)
            .header("openpms-csrf", &trial.csrf)
            .header("content-type", "application/json");
        trial.send(request.body(Body::from(body.to_string())).expect("a valid request"), |_| ()).await
    };
    let asked = |next: &[u64]| json!({ "PatNum": 912, "ImagingDeviceNum": 12, "MountNum": 55, "Next": next });
    assert_eq!(code(begin(asked(&[702]), false).await).await, is(409, "no_helper"));
    assert_eq!(code(begin(asked(&[705]), true).await).await, is(409, "slot_taken"));
    assert_eq!(door.taking.series(&trial.session), None, "nothing began");

    let answer = begin(asked(&[702, 703]), true).await;
    assert_eq!(answer.status(), StatusCode::CREATED);
    let begun = content(answer).await;
    let series = door.taking.series(&trial.session).expect("it runs");
    assert_eq!(begun["Series"], series.to_string());
    assert_eq!(begun["Slots"][0], json!({ "MountItemNum": 702, "Number": 1, "Bits": 8 }));
    assert!(begun["Why8Bits"].is_string());

    // A page that is loaded anew hears whose it is, before it shows anything of it.
    let now = content(trial.ask(Method::GET, "/app/helper", |_| ()).await).await;
    assert_eq!(now["Series"], begun["Series"]);
    let of = json!({
        "PatNum": 912, "MountNum": 55, "ImagingDeviceNum": 12, "DocCategory": 135, "ProvNum": null,
        "Slots": begun["Slots"], "Why8Bits": begun["Why8Bits"], "IsOver": false,
    });
    assert_eq!(now["Of"], of);

    // The page has changed a slot: the mount is read once more.
    let changed = Request::post(format!("/app/helper/series/{series}/mount"))
        .header("host", "pms.example.com")
        .header("cookie", &trial.cookie)
        .header("sec-fetch-site", "same-origin")
        .header("openpms-session", &trial.session)
        .header("openpms-csrf", &trial.csrf);
    let changed = trial.send(changed.body(Body::empty()).expect("a valid request"), |_| ()).await;
    assert_eq!(changed.status(), StatusCode::NO_CONTENT);

    // Its image is filed in the slot.
    let (mut image, files) = helper_file::tests::image(8, vec![0, 50, 100, 150, 200, 250, 30, 60]);
    image.series = Some(series);
    let file = async |image: &helper_protocol::Image, session: &str| door.taking.file(image.clone(), files.clone(), session.to_owned()).await;
    assert_eq!(file(&image, &trial.session).await, Ok(9001.into()));
    // Its patient was merged meanwhile: it goes into the chart that was kept.
    trial.made.lock().expect("no test panics while it holds this").is_merged = true;
    assert_eq!(file(&image, &trial.session).await, Ok(9001.into()));
    let filed = trial.made.lock().expect("no test panics while it holds this").filed.clone();
    assert_eq!(
        filed.iter().map(|(patient, slot, _)| (patient.clone(), slot.clone())).collect::<Vec<_>>(),
        [(json!(912), json!(702)), (json!(913), json!(702))]
    );

    // Rows of the next one are missing. It goes into its slot too, and is named incomplete right after that.
    trial.made.lock().expect("no test panics while it holds this").is_merged = false;
    let next = helper_protocol::Slot { item: 703, number: 2, bits: 8 };
    let mut part = helper_protocol::Image { image: helper_protocol::ImageKey::from_random([8; 16]), slot: Some(next), ..image.clone() };
    (part.samples.height, part.samples.rows) = (Some(4), 2);
    let lacking = Ok(Recorded { document: 9001, lacks_word: true });
    trial.made.lock().expect("no test panics while it holds this").says.insert("describe".into(), Value::Null);
    assert_eq!(file(&part, &trial.session).await, lacking, "it is in the chart, whether that says it or not");
    {
        let mut made = trial.made.lock().expect("no test panics while it holds this");
        assert_eq!(made.described, (String::new(), 0));
        made.says.remove("describe");
    }
    trial.made.lock().expect("no test panics while it holds this").breaks = Some("Describe");
    assert_eq!(file(&part, &trial.session).await, Ok(9001.into()), "the answer was lost, and the chart asked once more");
    {
        let mut made = trial.made.lock().expect("no test panics while it holds this");
        assert_eq!(made.described, ("Incomplete image".into(), 1), "asked again it is found, and not saved twice");
        let sent = made.sent.last().expect("filed");
        assert_eq!((&sent["MountItemNum"], &sent["Description"]), (&json!(703), &Value::Null));
        assert!(sent["LogText"].as_str().is_some_and(|text| text.contains("incomplete (2 of 4 rows missing), target slot 2")), "{sent}");
        // Somebody has written there: that stays.
        made.described.0 = "Looked at".into();
    }
    assert_eq!(file(&part, &trial.session).await, Ok(9001.into()));
    // Where the API takes it with the image, there is no second save.
    {
        let mut made = trial.made.lock().expect("no test panics while it holds this");
        assert_eq!(made.described, ("Looked at".into(), 1));
        let parts = json!([{ "Resources": [{ "Path": "/speech/recordings", "Operations": ["listSpeechRecordings"] }] }]);
        made.says.insert("/capabilities".into(), json!({ "TimeZone": "America/Los_Angeles", "Parts": parts }));
        made.described = (String::new(), 7);
    }
    assert_eq!(file(&part, &trial.session).await, Ok(9001.into()));
    {
        let mut made = trial.made.lock().expect("no test panics while it holds this");
        assert_eq!((&made.sent.last().expect("filed")["Description"], &made.described.1), (&json!("Incomplete image"), &7));
        // Nobody knows what it takes: nothing is sent, as the same key must bring the same.
        made.breaks = Some("Capabilities");
    }
    let sent = trial.made.lock().expect("no test panics while it holds this").sent.len();
    assert_eq!(file(&part, &trial.session).await, Err(NotFiled::Later));
    assert_eq!(trial.made.lock().expect("no test panics while it holds this").sent.len(), sent);
    // Its slot was taken by somebody: it waits for a person, and is no other slot's.
    trial.made.lock().expect("no test panics while it holds this").refuses = Some("slot_taken");
    assert_eq!(file(&part, &trial.session).await, Err(NotFiled::Person));
    {
        let mut made = trial.made.lock().expect("no test panics while it holds this");
        made.filed.truncate(2);
    }

    // Not in another's name, not for another patient, not without a place, and not after the session.
    assert_eq!(file(&image, "another").await, Err(NotFiled::Person));
    let others = [
        helper_protocol::Image { patient: Some(914), ..image.clone() },
        helper_protocol::Image { mount: Some(56), ..image.clone() },
        helper_protocol::Image { slot: None, ..image.clone() },
        helper_protocol::Image { is_unassigned: true, ..image.clone() },
        helper_protocol::Image { series: None, ..image.clone() },
    ];
    for other in others {
        assert_eq!(file(&other, &trial.session).await, Err(NotFiled::Person), "{other:?}");
    }
    assert_eq!(trial.ask(Method::POST, "/app/signout", |_| ()).await.status(), StatusCode::NO_CONTENT);
    assert_eq!(file(&image, &trial.session).await, Err(NotFiled::Person));
    assert_eq!(trial.made.lock().expect("no test panics while it holds this").filed.len(), 2);
    std::fs::remove_dir_all(dir).expect("the test's own folder");
}

/// The body of an answer that isn't JSON.
async fn bytes(answer: Response) -> Vec<u8> {
    to_bytes(answer.into_body(), usize::MAX).await.expect("a whole answer").to_vec()
}

#[tokio::test]
async fn an_image_that_waits_is_looked_at_and_filed_by_a_person_or_discarded() {
    let (trial, door, helper, dir) = beside_a_helper("waits").await;
    let made = || trial.made.lock().expect("no test panics while it holds this");
    let (image, files) = helper_file::tests::image(8, vec![0, 50, 100, 150, 200, 250, 30, 60]);
    let (samples, at) = (files[0].1.clone(), format!("/app/captures/{}", image.image));
    let offer = |image: &helper_protocol::Image| {
        let message = FromHelper::Image(Box::new(helper_protocol::Image { is_unassigned: true, ..image.clone() })).write();
        door.point.with(|hub, now| ((), hub.heard(helper, &message, now)));
    };
    let post = async |what: &str, body: Value| {
        let request = Request::post(format!("{at}/{what}"))
            .header("host", "pms.example.com")
            .header("cookie", &trial.cookie)
            .header("sec-fetch-site", "same-origin")
            .header("openpms-session", &trial.session)
            .header("openpms-csrf", &trial.csrf)
            .header("content-type", "application/json");
        trial.send(request.body(Body::from(body.to_string())).expect("a valid request"), |_| ()).await
    };
    // The helper sends the file as soon as it is asked for.
    let with_file = async |what: &str, body: Value| tokio::join!(post(what, body), door.point.comes(image.image, files[0].0, samples.clone())).0;
    let count = async || content(trial.ask(Method::GET, "/app/captures", |_| ()).await).await["Captures"].as_array().map_or(0, Vec::len);

    offer(&image);
    let listed = content(trial.ask(Method::GET, "/app/captures", |_| ()).await).await;
    let one = &listed["Captures"][0];
    assert_eq!((&one["Computer"], &one["PatNum"], &one["SlotNumber"], &one["MissingRows"]), (&json!("ROOM-3"), &json!(912), &json!(1), &json!(0)));
    assert_eq!(listed["Away"], json!([]));

    let small = format!("{at}/Small?Longest=100");
    let (answer, ()) = tokio::join!(trial.ask(Method::GET, &small, |_| ()), door.point.comes(image.image, files[0].0, samples.clone()));
    assert_eq!((answer.status(), answer.headers()["openpms-image-height"].to_str().ok()), (StatusCode::OK, Some("2")));
    assert!(!bytes(answer).await.is_empty());

    // It goes where the person saw that it goes, and nowhere else.
    let plan = content(trial.ask(Method::GET, &format!("{at}/Plan"), |_| ()).await).await;
    assert_eq!((&plan["To"], &plan["Why"], &plan["MountItemNum"], &plan["DocCategory"]), (&json!("Slot"), &Value::Null, &json!(702), &json!(135)));
    assert_eq!(code(post("Assign", json!({ "To": "Beside" })).await).await, is(409, "plan_changed"));
    assert!(made().sent.is_empty());

    // Refused: its file is taken back, it waits on, and can be filed after all.
    made().refuses = Some("slot_taken");
    assert_eq!(code(with_file("Assign", json!({ "To": "Slot" })).await).await, is(409, "slot_taken"));
    assert!(made().documents.iter().any(|(address, _)| address == "/documents/Files/Discard"));
    assert_eq!(count().await, 1);

    // Filed, and nobody hears of it: that is said as a doubt. It waits on, and the same once more is answered with its document.
    made().is_garbled = true;
    assert_eq!(code(with_file("Assign", json!({ "To": "Slot" })).await).await, is(502, "save_in_doubt"));
    assert_eq!(count().await, 1);
    // The answer is lost: nobody knows whether it was filed. It waits on, and the same can be sent again.
    for lost in ["Files", "Captures"] {
        made().breaks = Some(lost);
        assert_eq!(code(with_file("Assign", json!({ "To": "Slot" })).await).await, is(502, "save_in_doubt"), "{lost}");
        assert_eq!(made().breaks, None, "{lost}");
        assert_eq!(count().await, 1);
    }
    // What is in its slot now is the image itself, so the place is the same.
    made().is_in_slot = true;
    let plan = content(trial.ask(Method::GET, &format!("{at}/Plan"), |_| ()).await).await;
    assert_eq!((&plan["To"], &plan["Why"], &plan["MountItemNum"]), (&json!("Slot"), &json!("InChart"), &json!(702)));
    let answer = with_file("Assign", json!({ "To": "Slot" })).await;
    made().is_in_slot = false;
    assert_eq!(content(answer).await, json!({ "DocNum": 9001, "PatNum": 912, "LacksWord": false }));
    let sent = made().sent.last().cloned().expect("filed");
    assert_eq!((&sent["MountItemNum"], &sent["Extra"], &sent["Recovery"]["Kind"]), (&json!(702), &Value::Null, &json!("Assigned")));
    assert_eq!(sent["Recovery"]["TakenByUserNum"], 7);
    assert_eq!(code(post("Assign", json!({ "To": "Slot" })).await).await, is(404, "no_capture"));

    // Handed over again: nobody's, whatever somebody says of it, as it isn't of a series that this person takes.
    offer(&helper_protocol::Image { came: helper_protocol::pipe::ImageKind::Again, ..image.clone() });
    for body in [json!({ "To": "Slot" }), json!({ "To": "Slot", "IsTheirs": true })] {
        assert_eq!(code(post("Assign", body).await).await, is(409, "patient_unknown"));
    }

    // To another patient, with the right, a reason, and the category that somebody chose.
    offer(&image);
    let other = json!({ "PatNum": 913, "Reason": " Siblings were mixed up. ", "DocCategory": 136 });
    assert_eq!(code(post("Reassign", other.clone()).await).await, is(403, "permission_denied"));
    made().images = vec!["ImageEdit", "ImageDelete"];
    assert_eq!(code(post("Reassign", json!({ "PatNum": 912, "Reason": "x", "DocCategory": 136 })).await).await, is(422, "same_patient"));
    assert_eq!(code(post("Reassign", json!({ "PatNum": 913, "Reason": " ", "DocCategory": 136 })).await).await, is(422, "reason_missing"));
    assert_eq!(with_file("Reassign", other.clone()).await.status(), StatusCode::OK);
    let sent = made().sent.last().cloned().expect("filed");
    assert_eq!((&sent["PatNum"], &sent["MountNum"], &sent["MountItemNum"]), (&json!(913), &Value::Null, &Value::Null));
    let recovery = &sent["Recovery"];
    assert_eq!(
        (&recovery["Kind"], &recovery["PatNumFrom"], &recovery["Reason"]),
        (&json!("Reassigned"), &json!(912), &json!("Siblings were mixed up."))
    );

    // It was in the other's chart all along, as an answer was lost: that is said, and it waits no more.
    offer(&image);
    made().is_there = Some(912);
    assert_eq!(code(with_file("Reassign", other).await).await, is(409, "filed_elsewhere"));
    assert_eq!(count().await, 0);

    // Rows are missing: only if the person knows. And away with it, with a reason.
    let part = helper_protocol::Samples { height: Some(3), ..image.samples.clone() };
    offer(&helper_protocol::Image { samples: part, ..image.clone() });
    assert_eq!(code(post("Assign", json!({ "To": "Slot" })).await).await, is(409, "incomplete"));
    made().breaks = Some("Discarded");
    assert_eq!(code(post("Discard", json!({ "Reason": "Half of it is missing." })).await).await, is(502, "save_in_doubt"));
    assert_eq!(count().await, 1, "its file goes only when that is written");
    assert_eq!(post("Discard", json!({ "Reason": "Half of it is missing." })).await.status(), StatusCode::NO_CONTENT);
    let sent = made().sent.last().cloned().expect("written");
    let text = sent["Text"].as_str().unwrap_or_default();
    assert!(text.contains("1 rows are missing") && text.ends_with("Reason: Half of it is missing."), "{text}");
    assert_eq!((count().await, &sent["PatNum"]), (0, &json!(912)));
    std::fs::remove_dir_all(dir).expect("the test's own folder");
}
