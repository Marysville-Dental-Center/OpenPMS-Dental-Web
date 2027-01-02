// SPDX-License-Identifier: AGPL-3.0-or-later
//! Whether the API answers, for whoever looks after the server. It says nothing else: this page asks for no sign-in.

use crate::App;
use axum::{
    extract::State,
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use std::{
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::{sync::Mutex, time::timeout};

pub const WITH_API: &str = "/healthz/api";
/// So long an answer is good. Anybody in the network may ask here, and the API isn't asked more often than this.
const GOOD_FOR: Duration = Duration::from_secs(5);
/// Less than whoever asks here waits.
const WAITS: Duration = Duration::from_secs(5);

/// What was heard last, and when.
#[derive(Default)]
pub struct Health(Mutex<Option<(Instant, bool)>>);

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Said {
    status: String,
}

/// Whether the API has what it needs. Without its file store alone it still works.
pub async fn api_is_up(api: &api_client::Api) -> bool {
    matches!(timeout(WAITS, api.read_as_itself::<Said>("/health")).await, Ok(Ok(said)) if said.status != "Down")
}

pub async fn with_api(State(app): State<Arc<App>>) -> Response {
    let mut last = app.health.0.lock().await;
    let is_up = match *last {
        Some((at, is_up)) if at.elapsed() < GOOD_FOR => is_up,
        _ => {
            let is_up = api_is_up(&app.api).await;
            *last = Some((Instant::now(), is_up));
            is_up
        }
    };
    if is_up { "ok".into_response() } else { (StatusCode::SERVICE_UNAVAILABLE, "the API doesn't answer, or lacks what it needs").into_response() }
}
