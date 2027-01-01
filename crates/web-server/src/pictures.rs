// SPDX-License-Identifier: AGPL-3.0-or-later
//! Pictures that the web server makes of a document's file (docs/web-server.md, "Pictures"). The API gives the file in the name of the person who asks, and so
//! decides who sees it.

use crate::{
    App,
    guard::{self, Done},
    pass_on,
    refusal::Refusal,
};
use api_client::Failure;
use axum::{
    Router,
    extract::{Path, RawQuery, State},
    http::{HeaderMap, HeaderValue, Method, StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use flate2::{Compression, write::GzEncoder};
use pixels::{NotRead, Packing};
use std::{io::Write, sync::Arc, time::Duration};
use tokio::{
    sync::{OwnedSemaphorePermit, Semaphore},
    task::spawn_blocking,
    time::timeout,
};

/// The largest image that is read has 2^26 points of two bytes; some room for what stands around them.
const LARGEST: usize = 160 << 20;
const FETCHING: usize = 32;
/// So long somebody waits for a place.
const PATIENCE: Duration = Duration::from_secs(10);
const ARRIVES: Duration = Duration::from_secs(60);
/// Why somebody may see an image, where the image itself doesn't say it. The API looks at them.
const REASONS: [&str; 6] = ["SheetNum", "SheetDefNum", "PatNum", "For", "TaskNum", "ClaimNum"];

pub fn routes() -> Router<Arc<App>> {
    Router::new().route("/app/images/{document}/Full", get(full))
}

/// How many pictures are under way at once. Fetching and making are counted apart, so that a file store that is slow doesn't hold the processors' places too.
pub struct Places {
    /// A file that is fetched needs memory.
    fetching: Arc<Semaphore>,
    /// A picture that is made needs a processor.
    making: Arc<Semaphore>,
}

impl Places {
    pub fn new() -> Self {
        let processors = std::thread::available_parallelism().map_or(2, |all| all.get().clamp(2, 8));
        Self { fetching: Arc::new(Semaphore::new(FETCHING)), making: Arc::new(Semaphore::new(processors)) }
    }
}

/// A place, or after some seconds the word to ask again: who waits for a picture sees that it takes long, and the connection is free for others.
async fn place(of: &Arc<Semaphore>, patience: Duration) -> Result<OwnedSemaphorePermit, Refusal> {
    let busy = || Refusal::new(StatusCode::SERVICE_UNAVAILABLE, "busy", "Many pictures are being fetched. Try again.").after(Duration::from_secs(2));
    timeout(patience, Arc::clone(of).acquire_owned()).await.ok().and_then(Result::ok).ok_or_else(busy)
}

fn reasons(query: &str) -> String {
    let given: Vec<_> = query.split('&').filter(|one| one.split_once('=').is_some_and(|(name, _)| REASONS.contains(&name))).collect();
    if given.is_empty() { String::new() } else { format!("?{}", given.join("&")) }
}

/// Every point of an image, for the image viewer.
async fn full(State(app): State<Arc<App>>, Path(document): Path<u64>, RawQuery(query): RawQuery, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::GET, &headers)?;
    let fetching = place(&app.pictures.fetching, PATIENCE).await?;
    let path = format!("/documents/{document}/File{}", reasons(&query.unwrap_or_default()));
    let answer = pass_on::read(&app, &session, &path, &headers).await?;
    // No, not changed, or not found: as the API says it.
    if answer.status() != StatusCode::OK {
        return Ok(pass_on::answered(answer, "picture", &session));
    }
    let etag = answer.headers().get(header::ETAG).cloned();
    let file = timeout(ARRIVES, api_client::read_up_to(answer, LARGEST)).await.unwrap_or(Err(Failure::TimedOut))?;
    let may_pack = headers.get(header::ACCEPT_ENCODING).and_then(|value| value.to_str().ok()).is_some_and(|all| all.contains("gzip"));
    let making = place(&app.pictures.making, PATIENCE).await?;
    let made = spawn_blocking(move || -> Result<Vec<u8>, NotRead> {
        // Held to the end, also when the page no longer waits.
        let _places = (fetching, making);
        let form = pixels::read(&file)?.form(if may_pack { Packing::Packed } else { Packing::Plain });
        Ok(if may_pack { gzip(&form) } else { form })
    });
    let form = made.await.unwrap_or(Err(NotRead::Unreadable("the reader failed"))).map_err(|why| match why {
        NotRead::NotGray => {
            Refusal::new(StatusCode::UNSUPPORTED_MEDIA_TYPE, "not_gray", "This picture has colors. The browser can show its file itself.")
        }
        NotRead::TooLarge => Refusal::new(StatusCode::UNSUPPORTED_MEDIA_TYPE, "no_picture", "This picture is too large to be shown."),
        NotRead::Unreadable(_) => Refusal::new(StatusCode::UNSUPPORTED_MEDIA_TYPE, "no_picture", "This file can't be shown as a picture."),
    })?;
    let mut answer = ([(header::CONTENT_TYPE, "application/octet-stream")], form).into_response();
    if may_pack {
        answer.headers_mut().insert(header::CONTENT_ENCODING, HeaderValue::from_static("gzip"));
    }
    if let Some(etag) = etag {
        answer.headers_mut().insert(header::ETAG, etag);
    }
    answer.extensions_mut().insert(Done { what: "picture", user: Some(session.user.user_num) });
    Ok(answer)
}

/// At the fastest level: the others take longer than they save.
fn gzip(bytes: &[u8]) -> Vec<u8> {
    let mut packed = GzEncoder::new(Vec::with_capacity(bytes.len() / 2), Compression::fast());
    // Writing into memory doesn't fail.
    let _ = packed.write_all(bytes);
    packed.finish().unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn nobody_waits_for_ever_for_a_place() {
        let (places, short) = (Places::new(), Duration::from_millis(50));
        let mut taken = Vec::new();
        for _ in 0..FETCHING {
            taken.push(place(&places.fetching, short).await.ok().expect("a place"));
        }
        let refused = place(&places.fetching, short).await.err().expect("none is left").into_response();
        assert_eq!((refused.status(), refused.headers()[header::RETRY_AFTER].to_str().ok()), (StatusCode::SERVICE_UNAVAILABLE, Some("2")));
        assert!(place(&places.making, short).await.is_ok(), "counted apart");
        taken.pop();
        assert!(place(&places.fetching, short).await.is_ok());
    }

    #[test]
    fn only_the_reasons_go_to_the_api() {
        assert_eq!(reasons("Attachment=true&SheetNum=4&SheetNumber=5&For&PatNum=912"), "?SheetNum=4&PatNum=912");
        assert_eq!(reasons(""), "");
    }
}
