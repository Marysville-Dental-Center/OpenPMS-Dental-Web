// SPDX-License-Identifier: AGPL-3.0-or-later
//! What the copy of the schedule needs of the API (docs/pages/schedule-copy.md).

use crate::{Api, Failure};
use serde::Serialize;

/// One look at a copy, or one printing of it, as it is told afterwards.
#[derive(Clone, Debug, Serialize, serde::Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct CopyUse {
    /// `Opened` or `Printed`.
    #[serde(rename = "Use")]
    pub is: String,
    /// By the server's clock.
    pub used_at: String,
    /// When the copy was read.
    pub copied_at: String,
    /// The day that was shown.
    pub date: String,
    /// Who stands in it, 500 at most.
    pub pat_nums: Vec<u64>,
    /// From where it was looked at.
    pub computer_name: String,
    /// Whose copy it was, where somebody else tells it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub copy_user_num: Option<i64>,
}

impl Api {
    /// Writes these uses into the audit trail. With the same key they are written once, however often they are sent.
    ///
    /// # Errors
    /// When the API can't be asked or says no. Then they aren't known to be written.
    pub async fn log_copy_uses(&self, token: &str, uses: &[CopyUse], key: &str) -> Result<(), Failure> {
        self.write(token, "/appointments/LogScheduleCopyUse", &serde_json::json!({ "Uses": uses }), key).await
    }
}
