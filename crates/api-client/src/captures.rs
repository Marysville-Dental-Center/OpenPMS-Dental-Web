// SPDX-License-Identifier: AGPL-3.0-or-later
//! What is written into the audit trail beside the X-rays.

use crate::{Api, Failure, Problem, post, read};
use http::HeaderValue;
use serde_json::json;

impl Api {
    /// Writes that something happened while X-rays of this patient were taken. With the same key it is written once, however often it is sent.
    ///
    /// # Errors
    /// When the API can't be asked or says no. Then it isn't known to be written.
    pub async fn log_capture_event(&self, token: &str, patient: u64, text: &str, key: &str) -> Result<(), Failure> {
        let mut request = post(&json!({ "Kind": "Event", "PatNum": patient, "Text": text }))?;
        request.headers_mut().insert("Idempotency-Key", HeaderValue::from_str(key).map_err(|_| Failure::Unreadable)?);
        let answer = self.send(request, "/documents/Captures/Log", Some(token)).await?;
        let status = answer.status();
        if status.is_success() {
            return Ok(());
        }
        Err(Failure::Refused(Problem::read(status, &read(answer).await?)))
    }
}
