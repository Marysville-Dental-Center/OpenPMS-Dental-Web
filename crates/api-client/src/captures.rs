// SPDX-License-Identifier: AGPL-3.0-or-later
//! X-rays on their way into the chart, and what is written into the audit trail beside them.

use crate::{Api, Failure, Problem, post, read, read_json};
use bytes::{BufMut, Bytes, BytesMut};
use http::{HeaderValue, Method, Request, header};
use http_body_util::Full;
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::json;

/// What one patient's file is given with (`DocumentFileNew`).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "PascalCase")]
pub struct NewFile {
    /// Whose it is.
    pub pat_num: u64,
    /// With its dot.
    pub extension: &'static str,
    /// Made once for this file. With the same one and the same content it is the same file, whenever it is sent.
    pub file_key: String,
    /// Of its content.
    pub sha256: String,
    /// The word its name begins with. File names are logged, so nothing of a patient.
    pub label: &'static str,
    /// The time in its name.
    pub date_created: String,
    /// For an image that is given to another patient.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reassign: Option<Reassign>,
}

/// Says that the file is of such an image.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "PascalCase")]
pub struct Reassign {
    /// When the image arrived.
    pub received_at: String,
}

/// An image to be filed (`ImageCapture`).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "PascalCase")]
pub struct Capture {
    /// Made once when the image arrived. With the same one it is filed once, whenever it is sent.
    pub capture_key: String,
    /// Whose it is.
    pub pat_num: u64,
    /// The mount; none for a single image.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mount_num: Option<u64>,
    /// Its slot; with `extra` the one it was meant for.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mount_item_num: Option<u64>,
    /// Beside the mount.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub extra: bool,
    /// Of an image without a slot.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub description: String,
    /// Of an image without a slot: one in a slot has the slot's.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub tooth_numbers: String,
    /// Its files.
    pub images: Vec<CaptureFile>,
    /// When it was taken.
    pub date_created: String,
    /// The provider.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub prov_num: Option<u64>,
    /// `Radiograph` or `Photo`.
    pub img_type: &'static str,
    /// The device; none, if it is gone.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub imaging_device_num: Option<u64>,
    /// The number that the source's own software gave it.
    pub capture_id: String,
    /// How the picture for display was made; only with a pair.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub rendering: String,
    /// What was changed in it.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub adjustments: String,
    /// For the audit trail. Never a patient's name.
    pub log_text: String,
    /// Only when a person files it from those that waited.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub recovery: Option<Recovery>,
}

/// How a person files an image that waited (`ImageCaptureRecovery`).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "PascalCase")]
pub struct Recovery {
    /// `Assigned` to the patient it was taken for, or `Reassigned` to another one.
    pub kind: &'static str,
    /// Whose it was; only when it is reassigned, and when it is known.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pat_num_from: Option<u64>,
    /// Why, in the person's words.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    /// When it arrived.
    pub received_at: String,
    /// Who took it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub taken_by_user_num: Option<u64>,
    /// The image in words.
    pub text: String,
}

/// Where an image is in the chart.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Filed {
    /// The document that is worked with.
    pub document: u64,
    /// Whose it is now. Of an image that was filed before, perhaps another one.
    pub patient: u64,
}

/// An image that is in a chart, and its place there now (an item of `CapturesFound`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct InChart {
    /// Whose chart.
    pub patient: u64,
    /// Its place in a mount, if it is in one.
    pub item: Option<u64>,
}

/// A file of it.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "PascalCase")]
pub struct CaptureFile {
    /// `Single`, or of a pair `Original` and `Display`.
    pub role: &'static str,
    /// [`NewFile::file_key`].
    pub file_key: String,
    /// The image category.
    pub doc_category: u64,
    /// The window it is shown through.
    pub windowing_min: u8,
    /// Its upper end.
    pub windowing_max: u8,
}

/// `ImageCaptureFiled`, as far as it is needed.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Answer {
    capture_key: String,
    document: Document,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Document {
    doc_num: u64,
    pat_num: u64,
}

/// `CapturesFound`, as far as it is needed.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct CapturesFound {
    items: Vec<CaptureFound>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct CaptureFound {
    state: String,
    pat_num: Option<u64>,
    mount_item_num: Option<u64>,
}

impl CapturesFound {
    /// The first that wasn't deleted since decides, as the next filing goes under its key.
    fn in_chart(&self) -> Option<InChart> {
        let one = self.items.iter().find(|one| one.state != "Deleted").filter(|one| one.state == "Filed")?;
        Some(InChart { patient: one.pat_num?, item: one.mount_item_num })
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Described {
    #[serde(default)]
    description: String,
}

impl Answer {
    /// Where the image with this key is. On this number the only other copy is deleted.
    fn filed(&self, key: &str) -> Option<Filed> {
        let is_it = self.capture_key.eq_ignore_ascii_case(key) && self.document.doc_num > 0;
        is_it.then_some(Filed { document: self.document.doc_num, patient: self.document.pat_num })
    }
}

impl Api {
    /// Asks for something that only reads.
    ///
    /// # Errors
    /// When the API can't be asked, says no, or answers something else.
    pub async fn get<T: DeserializeOwned>(&self, token: &str, path: &str) -> Result<T, Failure> {
        self.json(Request::new(Full::default()), path, Some(token)).await
    }

    /// The same, by itself and not for somebody who waits: no session lasts longer by it.
    ///
    /// # Errors
    /// As [`Api::get`].
    pub async fn get_by_itself<T: DeserializeOwned>(&self, token: &str, path: &str) -> Result<T, Failure> {
        let mut request = Request::new(Full::default());
        request.headers_mut().insert("Openpms-Background", HeaderValue::from_static("true"));
        self.json(request, path, Some(token)).await
    }

    /// As [`Api::get`], for what is asked with a body.
    ///
    /// # Errors
    /// As [`Api::get`].
    pub async fn find<T: DeserializeOwned>(&self, token: &str, path: &str, body: &impl Serialize) -> Result<T, Failure> {
        self.json(post(body)?, path, Some(token)).await
    }

    /// Gives the API a file. It shows nowhere until [`Api::file_capture`] names it.
    ///
    /// # Errors
    /// When the API can't be asked or says no. Then it isn't known to be there, and may be sent again.
    pub async fn upload_document_file(&self, token: &str, about: &NewFile, content: &Bytes) -> Result<(), Failure> {
        // No content has a part of its own SHA-256 in it. The line may have 70 characters.
        let boundary = format!("openpms-{}", about.sha256.get(..40).ok_or(Failure::Unreadable)?);
        let about = serde_json::to_vec(about).map_err(|_| Failure::Unreadable)?;
        let mut body = BytesMut::with_capacity(content.len() + about.len() + 600);
        body.put(format!("--{boundary}\r\nContent-Disposition: form-data; name=\"Document\"\r\nContent-Type: application/json\r\n\r\n").as_bytes());
        body.put(&about[..]);
        let second = format!(
            "\r\n--{boundary}\r\nContent-Disposition: form-data; name=\"File\"; filename=\"file\"\r\nContent-Type: application/octet-stream\r\n\r\n"
        );
        body.put(second.as_bytes());
        body.put(&content[..]);
        body.put(format!("\r\n--{boundary}--\r\n").as_bytes());
        let mut request = Request::new(Full::from(body.freeze()));
        *request.method_mut() = Method::POST;
        let kind = HeaderValue::try_from(format!("multipart/form-data; boundary={boundary}")).map_err(|_| Failure::Unreadable)?;
        request.headers_mut().insert(header::CONTENT_TYPE, kind);
        let answer = self.send_file(request, "/documents/Files", Some(token)).await?;
        let status = answer.status();
        let body = read(answer).await?;
        if status.is_success() { Ok(()) } else { Err(Failure::Refused(Problem::read(status, &body))) }
    }

    /// Takes a file back that no document has, so that none is made of it later by itself. `key` is a new one each time: the same file may be given
    /// and taken back more than once.
    ///
    /// # Errors
    /// When the API can't be asked or says no, as it does when a document has it.
    pub async fn discard_document_file(&self, token: &str, file_key: &str, key: &str) -> Result<(), Failure> {
        self.write(token, "/documents/Files/Discard", &json!({ "FileKey": file_key }), key).await
    }

    /// Files an image: the document, its place and its links, or nothing. The answer says where it is.
    ///
    /// # Errors
    /// When the API can't be asked or says no. Then it isn't known to be filed, and may be sent again: with the same key it is filed once.
    pub async fn file_capture(&self, token: &str, capture: &Capture) -> Result<Filed, Failure> {
        let answer: Answer = self.find(token, "/documents/Captures", capture).await?;
        answer.filed(&capture.capture_key).ok_or(Failure::Unreadable)
    }

    /// Whether an image is in a chart already, and where. `keys`: those it may have been filed under, one after the other.
    ///
    /// # Errors
    /// When the API can't be asked or says no.
    pub async fn find_capture(&self, token: &str, keys: &[String]) -> Result<Option<InChart>, Failure> {
        let items: Vec<_> = keys.iter().map(|key| json!({ "CaptureKey": key })).collect();
        let found: CapturesFound = self.find(token, "/documents/Captures/Find", &json!({ "Items": items })).await?;
        Ok(found.in_chart())
    }

    /// Gives a document a description if it has none. Asked again it finds its own, and changes nothing.
    ///
    /// # Errors
    /// When the API can't be asked or says no, as it does (412) when somebody changes the document in that moment. Then it may be asked again.
    pub async fn describe_document(&self, token: &str, document: u64, description: &str) -> Result<(), Failure> {
        let path = format!("/documents/{document}");
        let answer = self.send(Request::new(Full::<Bytes>::default()), &path, Some(token)).await?;
        let version = answer.headers().get(header::ETAG).cloned();
        let now: Described = read_json(answer).await?;
        if !now.description.trim().is_empty() {
            return Ok(());
        }
        // Who has just made it may fill in its details with the right to make it.
        let mut request = post(&json!({ "Reason": "ItemInfo", "Description": description }))?;
        *request.method_mut() = Method::PUT;
        request.headers_mut().insert(header::IF_MATCH, version.ok_or(Failure::Unreadable)?);
        let answer = self.send(request, &path, Some(token)).await?;
        let status = answer.status();
        if status.is_success() { Ok(()) } else { Err(Failure::Refused(Problem::read(status, &read(answer).await?))) }
    }

    /// Writes that somebody discards an image that was never filed. Only then may its file go. `patient`: whose session it was, if that is known.
    ///
    /// # Errors
    /// When the API can't be asked or says no. Then it isn't known to be written, and the image stays.
    pub async fn log_capture_discarded(&self, token: &str, patient: Option<u64>, received_at: &str, text: &str, key: &str) -> Result<(), Failure> {
        let mut body = json!({ "ReceivedAt": received_at, "Text": text });
        if let Some(patient) = patient {
            body["PatNum"] = patient.into();
        }
        self.write(token, "/documents/Captures/Discarded", &body, key).await
    }

    /// Writes that something happened while X-rays of this patient were taken. With the same key it is written once, however often it is sent.
    ///
    /// # Errors
    /// When the API can't be asked or says no. Then it isn't known to be written.
    pub async fn log_capture_event(&self, token: &str, patient: u64, text: &str, key: &str) -> Result<(), Failure> {
        self.write(token, "/documents/Captures/Log", &json!({ "Kind": "Event", "PatNum": patient, "Text": text }), key).await
    }

    pub(crate) async fn write(&self, token: &str, path: &str, body: &serde_json::Value, key: &str) -> Result<(), Failure> {
        let mut request = post(body)?;
        request.headers_mut().insert("Idempotency-Key", HeaderValue::from_str(key).map_err(|_| Failure::Unreadable)?);
        let answer = self.send(request, path, Some(token)).await?;
        let status = answer.status();
        if status.is_success() {
            return Ok(());
        }
        Err(Failure::Refused(Problem::read(status, &read(answer).await?)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// What a trial's API answered, with made-up people, as it came: its status and its body.
    fn answered(text: &str) -> (u64, Vec<u8>) {
        let all: serde_json::Value = serde_json::from_str(text).expect("JSON");
        (all["Status"].as_u64().expect("a status"), all["Body"].to_string().into_bytes())
    }

    #[test]
    fn what_a_real_api_answered_is_read_as_it_is_meant() {
        let (status, body) = answered(include_str!("captures/capture-filed.json"));
        let answer: Answer = serde_json::from_slice(&body).expect("as the API answers");
        let filed = Some(Filed { document: 68, patient: 1001 });
        assert_eq!((status, answer.filed("676E60CC-939c-4725-bdec-0ea01a599948")), (200, filed));
        assert_eq!(answer.filed("676e60cc-939c-4725-bdec-0ea01a599949"), None, "another image's");
        let (status, body) = answered(include_str!("captures/capture-slot-taken.json"));
        assert_eq!((status, &Problem::read(http::StatusCode::CONFLICT, &body).code[..]), (409, "slot_taken"));
    }

    #[test]
    fn of_the_keys_of_an_image_the_first_that_was_not_deleted_decides() {
        let of = |items: serde_json::Value| serde_json::from_value::<CapturesFound>(json!({ "Items": items })).expect("as specified").in_chart();
        let (no, deleted) = (json!({ "CaptureKey": "a", "State": "NotFiled" }), json!({ "CaptureKey": "a", "State": "Deleted" }));
        let filed = json!({ "CaptureKey": "a", "State": "Filed", "FoundBy": "CaptureKey", "PatNum": 912, "DocNum": 5, "MountItemNum": 702 });
        let there = Some(InChart { patient: 912, item: Some(702) });
        assert_eq!((of(json!([filed, no])), of(json!([deleted, filed, no]))), (there, there));
        assert_eq!((of(json!([no, no])), of(json!([deleted, no])), of(json!([]))), (None, None, None));
    }
}
