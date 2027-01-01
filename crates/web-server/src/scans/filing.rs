// SPDX-License-Identifier: AGPL-3.0-or-later
//! From scanned pages to a document in the patient's record, in the name of who scanned them.
//!
//! Each step can be done again without a second document: the same pages for the same patient have the same key, and the API knows it.

use super::pdf::{self, Picture};
use crate::{App, refusal::Refusal, sessions::Session, utc::utc};
use api_client::{Failure, Problem};
use axum::{
    body::Bytes,
    http::{HeaderName, HeaderValue, Method, Request, StatusCode, header},
};
use futures_util::stream;
use http_body_util::{Full, StreamBody};
use hyper::body::Frame;
use ring::digest::{Context, SHA256};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Value, json};
use std::{convert::Infallible, fmt::Write, sync::Arc};

/// What the page says about the pages of a scan.
#[derive(Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Filing {
    pat_num: i64,
    doc_category: i64,
    #[serde(default)]
    description: String,
    #[serde(default)]
    img_type: Kind,
    /// In the order of the document. What isn't named is dropped.
    pages: Vec<Chosen>,
}

/// The API's `ImageType`, as far as somebody can choose it for paper, an old film or a print.
#[derive(Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
enum Kind {
    #[default]
    Document,
    Radiograph,
    Photo,
}

#[derive(Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Chosen {
    number: usize,
    #[serde(default)]
    turned: u16,
}

/// A page as it came, and its points for each inch.
#[derive(Clone)]
pub struct Page {
    pub content: Bytes,
    pub dpi: u32,
}

/// What stays the same for a scan, however often it is filed.
pub struct Mark {
    pub scan: String,
    /// Goes up when the API has refused the document, so that the next try is another one.
    pub turn: u32,
    /// When the scan was begun, in milliseconds since 1970.
    pub at: i64,
}

/// Why it isn't filed.
pub struct NotFiled {
    pub refusal: Refusal,
    /// The file was given and taken back again, so its key must not be used once more.
    pub is_taken_back: bool,
}

impl From<Refusal> for NotFiled {
    fn from(refusal: Refusal) -> Self {
        Self { refusal, is_taken_back: false }
    }
}

fn bad(why: &str) -> Refusal {
    Refusal::new(StatusCode::UNPROCESSABLE_ENTITY, "bad_pages", why)
}

struct File {
    pieces: Vec<Bytes>,
    /// What its name ends with.
    extension: &'static str,
    /// Degrees to the right, for the record. A PDF has the turn of each page in itself.
    turned: Option<u16>,
}

/// One page alone stays the picture that the scanner gave, also when it is turned. An X-ray or a photo is always one.
fn file(pages: &[Page], filing: &Filing) -> Result<File, Refusal> {
    if filing.img_type != Kind::Document && filing.pages.len() > 1 {
        return Err(bad("A radiograph or a photo is one page."));
    }
    let mut pictures = Vec::with_capacity(filing.pages.len());
    for (place, chosen) in filing.pages.iter().enumerate() {
        if !matches!(chosen.turned, 0 | 90 | 180 | 270) || filing.pages[..place].iter().any(|other| other.number == chosen.number) {
            return Err(bad("A page is there twice, or is turned to an angle that there isn't."));
        }
        let page = chosen.number.checked_sub(1).and_then(|place| pages.get(place)).ok_or_else(|| bad("There is no such page."))?;
        if !pdf::is_readable(&page.content) {
            let title = format!("Page {} can't be read. Please leave it out or scan it again.", chosen.number);
            return Err(Refusal::new(StatusCode::UNPROCESSABLE_ENTITY, "page_broken", &title).with("Number", Some(chosen.number)));
        }
        pictures.push(Picture { content: page.content.clone(), dpi: page.dpi, turned: chosen.turned });
    }
    match &pictures[..] {
        [] => Err(bad("No page was chosen.")),
        [one] => Ok(File { pieces: vec![one.content.clone()], extension: ".jpg", turned: Some(one.turned) }),
        all => Ok(File { pieces: pdf::write(all).ok_or_else(|| bad("A page can't be read."))?, extension: ".pdf", turned: None }),
    }
}

fn hash<'a>(pieces: impl IntoIterator<Item = &'a [u8]>) -> [u8; 32] {
    let mut hash = Context::new(&SHA256);
    pieces.into_iter().for_each(|piece| hash.update(piece));
    hash.finish().as_ref().try_into().expect("32 bytes")
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().fold(String::new(), |mut text, byte| {
        let _ = write!(text, "{byte:02x}");
        text
    })
}

/// For the tests of the whole way.
#[cfg(test)]
pub fn sha256_of(file: &[u8]) -> String {
    hex(&hash([file]))
}

/// A UUID of version 8 (RFC 9562), which is for numbers of one's own making.
fn uuid(from: &[u8; 32]) -> String {
    let mut bytes = *from.first_chunk::<16>().expect("16 of 32");
    bytes[6] = bytes[6] & 0x0f | 0x80;
    bytes[8] = bytes[8] & 0x3f | 0x80;
    let hex = hex(&bytes);
    format!("{}-{}-{}-{}-{}", &hex[..8], &hex[8..12], &hex[12..16], &hex[16..20], &hex[20..])
}

/// Whether the same request would be refused again. A conflict isn't final: the first request may still be at work, and then the file is needed.
fn is_final(problem: &Problem) -> bool {
    matches!(problem.status, 400 | 403 | 422) || problem.code == "file_missing"
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Stored {
    file_name: String,
    doc_num: Option<i64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Recorded {
    doc_num: i64,
}

/// A save with its key. What is put in is of our own making: hexadecimal digits and words.
fn save<B>(body: B, kind: &str, key: &str) -> Request<B> {
    let mut request = Request::new(body);
    *request.method_mut() = Method::POST;
    for (name, value) in [(header::CONTENT_TYPE, kind), (HeaderName::from_static("idempotency-key"), key)] {
        request.headers_mut().insert(name, HeaderValue::from_str(value).expect("digits and words"));
    }
    request
}

async fn save_json<T: DeserializeOwned>(app: &App, session: &Session, path: &str, body: &Value, key: &str) -> Result<T, Failure> {
    let body = &body.to_string();
    let ask = |token: Arc<str>| async move {
        api_client::read_json(app.api.send(save(Full::from(body.clone()), "application/json", key), path, Some(&token)).await?).await
    };
    session.ask(&app.api, ask).await
}

/// Makes the file, gives it to the API and has it recorded. Gives the document's number.
pub async fn file_it(app: &App, session: &Session, pages: &[Page], filing: &Filing, mark: &Mark) -> Result<i64, NotFiled> {
    let File { pieces, extension, turned } = file(pages, filing)?;
    let sha256 = hex(&hash(pieces.iter().map(|piece| &piece[..])));
    let of = format!("{} {} {} {sha256}", mark.scan, mark.turn, filing.pat_num);
    let key = uuid(&hash([of.as_bytes()]));

    let about = json!({ "PatNum": filing.pat_num, "Extension": extension, "FileKey": key, "Sha256": sha256 }).to_string();
    // Made from the key, so that a request that is sent again is the same. Nobody who makes a page can know it.
    let edge = hex(&hash([b"edge ", key.as_bytes()]));
    let begin = format!(
        "--{edge}\r\nContent-Disposition: form-data; name=\"Document\"\r\nContent-Type: application/json\r\n\r\n{about}\r\n\
         --{edge}\r\nContent-Disposition: form-data; name=\"File\"; filename=\"scan{extension}\"\r\nContent-Type: application/octet-stream\r\n\r\n"
    );
    let mut all = vec![Bytes::from(begin)];
    all.extend(pieces);
    all.push(format!("\r\n--{edge}--\r\n").into());
    let length: usize = all.iter().map(Bytes::len).sum();
    let upload = || {
        let pieces = all.clone().into_iter().map(|piece| Ok::<_, Infallible>(Frame::data(piece)));
        let mut request = save(StreamBody::new(stream::iter(pieces)), &format!("multipart/form-data; boundary={edge}"), &key);
        request.headers_mut().insert(header::CONTENT_LENGTH, length.into());
        request
    };
    let give = |token: Arc<str>| {
        let request = upload();
        async move { api_client::read_json(app.api.send_file(request, "/documents/Files", Some(&token)).await?).await }
    };
    let stored: Stored = session.ask(&app.api, give).await.map_err(Refusal::of_save)?;
    if let Some(number) = stored.doc_num {
        return Ok(number);
    }

    let mut record = json!({
        "PatNum": filing.pat_num,
        "DocCategory": filing.doc_category,
        "Description": filing.description,
        "DateCreated": utc(mark.at),
        "FileName": stored.file_name,
        "ImgType": filing.img_type,
        "Sha256": sha256,
    });
    if let Some(turned) = turned.filter(|turned| *turned != 0) {
        record["DegreesRotated"] = turned.into();
    }
    if filing.img_type == Kind::Radiograph {
        // As with Import: an X-ray is printed with the patient's name above it.
        record["PrintHeading"] = true.into();
    }
    let record_key = hex(&hash([key.as_bytes(), record.to_string().as_bytes()]));
    let recorded = save_json::<Recorded>(app, session, "/documents", &record, &record_key).await;
    match recorded {
        Ok(recorded) => Ok(recorded.doc_num),
        // Without this the API would record the file by itself after a day, in some category.
        Err(Failure::Refused(problem)) if is_final(&problem) => {
            let back = save_json::<Value>(app, session, "/documents/Files/Discard", &json!({ "FileKey": key }), &format!("{key}-back")).await;
            // The yes has no content, so there is nothing to read in it.
            let is_taken_back = matches!(back, Err(Failure::Unreadable));
            Err(NotFiled { refusal: Failure::Refused(problem).into(), is_taken_back })
        }
        Err(failure) => Err(Refusal::of_save(failure).into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_key_is_a_uuid() {
        assert_eq!(uuid(&[0xff; 32]), "ffffffff-ffff-8fff-bfff-ffffffffffff");
        assert_eq!(uuid(&[0; 32]), "00000000-0000-8000-8000-000000000000");
    }
}
