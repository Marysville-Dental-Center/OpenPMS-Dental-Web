// SPDX-License-Identifier: AGPL-3.0-or-later
//! Pictures that the web server makes of a document's file (docs/web-server.md, "Pictures"). The API gives the file in the name of the person who asks, and so
//! decides who sees it.

use crate::{
    App,
    guard::{self, Done},
    pass_on,
    refusal::Refusal,
    sessions::Session,
};
use api_client::Failure;
use axum::{
    Router,
    body::{Body, Bytes},
    extract::{Path, RawQuery, State},
    http::{HeaderMap, HeaderValue, Method, StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use flate2::{Compression, write::GzEncoder};
use futures_util::{StreamExt, stream};
use hyper::body::Incoming;
use pixels::{Look, MAX_LONGEST, MAX_POINTS, NotRead, Packing, Smooth};
use serde::Deserialize;
use std::{convert::Infallible, io::Write, sync::Arc, time::Duration};
use tokio::{
    sync::{OwnedSemaphorePermit, Semaphore},
    task::spawn_blocking,
    time::timeout,
};

/// The largest image that is read has 2^26 points of two bytes; some room for what stands around them.
const LARGEST: usize = 160 << 20;
const FETCHING: usize = 32;
/// All files at once that are here or on their way.
const FILES_MB: usize = 512;
/// All pictures at once that are being made: three of the largest, or some twenty of 12 million points.
const MEMORY_MB: usize = 1024;
/// What making one takes, measured for the largest: 311 MB for 2^26 points.
const BYTES_FOR_A_POINT: u64 = 5;
/// For one in its full size, whose colors and filters need more.
const BYTES_FOR_A_WHOLE_POINT: u64 = 8;
/// For the log.
const WHAT: &str = "picture";
const NOT_GRAY: &str = "not_gray";
/// So long somebody waits for a place.
const PATIENCE: Duration = Duration::from_secs(10);
const ARRIVES: Duration = Duration::from_secs(60);
/// Somebody has asked for a file and waits for it, and only one is made in its full size at a time.
const WHOLE_PATIENCE: Duration = Duration::from_secs(60);
/// In such pieces a file leaves that is here.
const PIECE: usize = 256 << 10;
/// A PNG says within so many bytes how deep it is.
const BEGINNING: usize = 26;
/// Why somebody may see an image, where the image itself doesn't say it. The API looks at them.
const REASONS: [&str; 6] = ["SheetNum", "SheetDefNum", "PatNum", "For", "TaskNum", "ClaimNum"];

pub fn routes() -> Router<Arc<App>> {
    Router::new()
        .route("/app/images/{document}/Full", get(full))
        .route("/app/images/{document}/Small", get(small))
        .route("/app/images/{document}/Whole", get(whole))
}

/// How many pictures are under way at once. Fetching and making are counted apart, so that a file store that is slow doesn't hold the processors' places too.
pub struct Places {
    fetching: Arc<Semaphore>,
    /// Megabytes for the files that are here.
    files: Arc<Semaphore>,
    /// Megabytes for what is made of them.
    memory: Arc<Semaphore>,
    /// A picture that is made needs a processor.
    making: Arc<Semaphore>,
    /// One in its full size, so that many of them at once take no more memory than one.
    whole: Arc<Semaphore>,
}

impl Places {
    pub fn new() -> Self {
        let processors = std::thread::available_parallelism().map_or(2, |all| all.get().clamp(2, 8));
        let of = |places| Arc::new(Semaphore::new(places));
        Self { fetching: of(FETCHING), files: of(FILES_MB), memory: of(MEMORY_MB), making: of(processors), whole: of(1) }
    }
}

/// Room for so many, or after some seconds the word to ask again: who waits for a picture sees that it takes long, and the connection is free for others.
async fn room(of: &Arc<Semaphore>, many: u32, patience: Duration) -> Result<OwnedSemaphorePermit, Refusal> {
    let busy = || Refusal::new(StatusCode::SERVICE_UNAVAILABLE, "busy", "Many pictures are being fetched. Try again.").after(Duration::from_secs(2));
    timeout(patience, Arc::clone(of).acquire_many_owned(many)).await.ok().and_then(Result::ok).ok_or_else(busy)
}

/// Megabytes, begun ones too.
fn megabytes(bytes: u64) -> u32 {
    u32::try_from(bytes.div_ceil(1 << 20)).unwrap_or(u32::MAX).max(1)
}

/// What is needed to make a picture of this file: by the size that it says of itself, and for a kind that isn't looked at here by the largest there is.
fn needed(file: &[u8], for_a_point: u64) -> u32 {
    let points = points_of(file).filter(|points| (1..=MAX_POINTS).contains(points)).unwrap_or(MAX_POINTS);
    megabytes(points * for_a_point)
}

/// The points of a PNG, JPEG, GIF or BMP, by its first lines.
pub fn points_of(file: &[u8]) -> Option<u64> {
    if file.starts_with(b"\x89PNG") {
        let side = |at: usize| Some(u64::from(u32::from_be_bytes(*file.get(at..)?.first_chunk()?)));
        return side(16)?.checked_mul(side(20)?);
    }
    if file.starts_with(b"GIF8") {
        let side = |at: usize| Some(u64::from(u16::from_le_bytes(*file.get(at..)?.first_chunk()?)));
        return Some(side(6)? * side(8)?);
    }
    if file.starts_with(b"BM") {
        // A height below 0 says that the first row is the upper one.
        let side = |at: usize| Some(u64::from(i32::from_le_bytes(*file.get(at..)?.first_chunk()?).unsigned_abs()));
        return side(18)?.checked_mul(side(22)?);
    }
    let two = |at: usize| Some(u16::from_be_bytes(*file.get(at..)?.first_chunk()?));
    let mut at = 2;
    while file.starts_with(&[0xFF, 0xD8]) {
        match two(at)? {
            0xFFC4 | 0xFFC8 | 0xFFCC => {}
            0xFFC0..=0xFFCF => return Some(u64::from(two(at + 5)?) * u64::from(two(at + 7)?)),
            0xFFFF => {
                at += 1;
                continue;
            }
            0xFF00.. => {}
            _ => return None,
        }
        at += 2 + usize::from(two(at + 2)?);
    }
    None
}

fn reasons(query: &str) -> String {
    let given: Vec<_> = query.split('&').filter(|one| one.split_once('=').is_some_and(|(name, _)| REASONS.contains(&name))).collect();
    if given.is_empty() { String::new() } else { format!("?{}", given.join("&")) }
}

/// The page itself asks for a picture, in the name of who is signed in.
fn asks(app: &App, headers: &HeaderMap) -> Result<Arc<Session>, Refusal> {
    let session = guard::from_page(app, &Method::GET, headers)?;
    pass_on::touch(&session, headers);
    Ok(session)
}

/// A file that is here, with the room it takes.
struct Fetched {
    file: Bytes,
    etag: Option<HeaderValue>,
    room: OwnedSemaphorePermit,
}

/// The file of a document; or the API's answer, when that is another: no, not found, or not changed.
async fn fetch(app: &App, session: &Session, address: &str, held: Option<&HeaderValue>) -> Result<Result<Fetched, Response>, Refusal> {
    let _place = room(&app.pictures.fetching, 1, PATIENCE).await?;
    let answer = pass_on::read(app, session, address, held).await?;
    if answer.status() != StatusCode::OK {
        return Ok(Err(pass_on::answered(answer, WHAT, session)));
    }
    let etag = answer.headers().get(header::ETAG).cloned();
    let length = answer.headers().get(header::CONTENT_LENGTH).and_then(|value| value.to_str().ok()?.parse().ok());
    // One that is too long isn't read, so it needs no more than the longest.
    let room = room(&app.pictures.files, megabytes(length.unwrap_or(LARGEST as u64).min(LARGEST as u64)), PATIENCE).await?;
    let file = timeout(ARRIVES, api_client::read_up_to(answer, LARGEST)).await.unwrap_or(Err(Failure::TimedOut))?;
    Ok(Ok(Fetched { file, etag, room }))
}

/// Makes something of the file, beside the work of the connections.
async fn make<T: Send + 'static>(app: &App, fetched: Fetched, how: impl FnOnce(&[u8]) -> Result<T, NotRead> + Send + 'static) -> Result<T, Refusal> {
    let needed = needed(&fetched.file, BYTES_FOR_A_POINT);
    beside(app, needed, fetched.room, move || how(&fetched.file)).await
}

/// The same for samples that were never a file.
#[cfg(any(test, feature = "helper"))]
pub async fn of_samples<T: Send + 'static>(app: &App, points: u64, how: impl FnOnce() -> Result<T, NotRead> + Send + 'static) -> Result<T, Refusal> {
    beside(app, megabytes(points.min(MAX_POINTS) * BYTES_FOR_A_POINT), (), how).await
}

async fn beside<T: Send + 'static>(
    app: &App,
    needed: u32,
    held: impl Send + 'static,
    how: impl FnOnce() -> Result<T, NotRead> + Send + 'static,
) -> Result<T, Refusal> {
    let memory = room(&app.pictures.memory, needed, PATIENCE).await?;
    let making = room(&app.pictures.making, 1, PATIENCE).await?;
    let made = spawn_blocking(move || {
        // Held to the end, also when the page no longer waits.
        let _rooms = (held, memory, making);
        how()
    });
    let no = |code, title| Refusal::new(StatusCode::UNSUPPORTED_MEDIA_TYPE, code, title);
    made.await.unwrap_or(Err(NotRead::Unreadable("the reader failed"))).map_err(|why| match why {
        NotRead::NotGray => no(NOT_GRAY, "This picture has colors. The browser can show its file itself."),
        NotRead::TooLarge => no("no_picture", "This picture is too large to be shown."),
        NotRead::Unreadable(_) => no("no_picture", "This file can't be shown as a picture."),
    })
}

fn shown(mut answer: Response, etag: Option<HeaderValue>, session: &Session) -> Response {
    if let Some(etag) = etag {
        answer.headers_mut().insert(header::ETAG, etag);
    }
    answer.extensions_mut().insert(Done { what: WHAT, user: Some(session.user.user_num) });
    answer
}

/// Every point of an image, for the image viewer. One in color has no such form: with `Colors`, which says how long its longer side may be, it comes at once as
/// `small` gives it, and the page needn't ask twice.
async fn full(State(app): State<Arc<App>>, Path(document): Path<u64>, RawQuery(query): RawQuery, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = asks(&app, &headers)?;
    let query = query.unwrap_or_default();
    let colors = query.split('&').find_map(|one| one.strip_prefix("Colors="));
    let address = format!("/documents/{document}/File{}", reasons(&query));
    let fetched = match fetch(&app, &session, &address, headers.get(header::IF_NONE_MATCH)).await? {
        Ok(fetched) => fetched,
        Err(answer) => return Ok(answer),
    };
    let etag = fetched.etag.clone();
    let may_pack = headers.get(header::ACCEPT_ENCODING).and_then(|value| value.to_str().ok()).is_some_and(|all| all.contains("gzip"));
    let form = make(&app, fetched, move |file| {
        let form = pixels::read(file)?.form(if may_pack { Packing::Packed } else { Packing::Plain });
        Ok(if may_pack { gzip(&form) } else { form })
    });
    let form = match (form.await, colors) {
        (Err(why), Some(longest)) if why.is(NOT_GRAY) => {
            let others = reasons(&query).replacen('?', "&", 1);
            return small(State(Arc::clone(&app)), Path(document), RawQuery(Some(format!("Longest={longest}{others}"))), headers).await;
        }
        (form, _) => form?,
    };
    let mut answer = ([(header::CONTENT_TYPE, "application/octet-stream")], form).into_response();
    if may_pack {
        answer.headers_mut().insert(header::CONTENT_ENCODING, HeaderValue::from_static("gzip"));
    }
    Ok(shown(answer, etag, &session))
}

/// What `getDocumentView` says of how an image looks.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct View {
    document: Window,
    adjustments: Option<Adjustments>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Window {
    #[serde(default)]
    file_name: String,
    #[serde(default)]
    windowing_min: i32,
    #[serde(default)]
    windowing_max: i32,
}

/// `DocumentAdjust`.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Adjustments {
    gamma: f64,
    sharpen: i32,
    smooth: Strength,
    is_auto_contrast: bool,
    is_inverted: bool,
}

#[derive(Deserialize)]
enum Strength {
    Off,
    Low,
    High,
}

impl View {
    fn look(&self) -> Look {
        let window = Look { window_min: self.document.windowing_min, window_max: self.document.windowing_max, ..Look::default() };
        self.adjustments.as_ref().map_or(window, |filters| Look {
            gamma: filters.gamma,
            sharpen: filters.sharpen,
            smooth: match filters.smooth {
                Strength::Off => Smooth::Off,
                Strength::Low => Smooth::Low,
                Strength::High => Smooth::High,
            },
            is_auto_contrast: filters.is_auto_contrast,
            is_inverted: filters.is_inverted,
            ..window
        })
    }
}

/// The mark of a small picture: that of the file, and how the picture was made of it.
fn mark_of(file: &HeaderValue, longest: u32, look: &Look) -> Option<HeaderValue> {
    let Look { window_min, window_max, gamma, sharpen, smooth, is_auto_contrast, is_inverted } = look;
    let (file, contrast, inverted) = (file.to_str().ok()?.trim_matches('"'), u8::from(*is_auto_contrast), u8::from(*is_inverted));
    HeaderValue::try_from(format!("\"{file}~{longest}.{window_min}.{window_max}.{gamma}.{sharpen}.{smooth:?}.{contrast}{inverted}\"")).ok()
}

/// `Longest` of the address.
pub fn longest(query: &str) -> Result<u32, Refusal> {
    let longest = query.split('&').find_map(|one| one.strip_prefix("Longest=")).and_then(|value| value.parse().ok());
    longest
        .filter(|longest| (1..=MAX_LONGEST).contains(longest))
        .ok_or_else(|| Refusal::new(StatusCode::BAD_REQUEST, "bad_request", "`Longest` says how many points the longer side has, 1 to 4096."))
}

/// How an image looks; or the API's answer, when that is another.
async fn view_of(app: &App, session: &Session, document: u64, reasons: &str) -> Result<Result<View, Response>, Refusal> {
    let answer = pass_on::read(app, session, &format!("/documents/{document}/View{reasons}"), None).await?;
    if answer.status() != StatusCode::OK {
        return Ok(Err(pass_on::answered(answer, WHAT, session)));
    }
    Ok(Ok(serde_json::from_slice(&api_client::read(answer).await?).map_err(|_| Failure::Unreadable)?))
}

/// The kind of a file that each browser shows as it is stored, by its first bytes: a JPEG, or a PNG of at most 8 bits.
fn shown_as_stored(beginning: &[u8]) -> Option<&'static str> {
    if beginning.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Some("image/jpeg");
    }
    (beginning.starts_with(b"\x89PNG\r\n\x1a\n") && beginning.get(24).is_some_and(|bits| *bits <= 8)).then_some("image/png")
}

/// The stored file as it arrives, without keeping it. None: it isn't what its name says.
async fn streamed(answer: hyper::Response<Incoming>, session: &Session) -> Result<Option<Response>, Refusal> {
    let length = answer.headers().get(header::CONTENT_LENGTH).cloned();
    let mut coming = Body::new(answer.into_body()).into_data_stream();
    let (mut pieces, mut beginning) = (Vec::new(), Vec::new());
    while beginning.len() < BEGINNING
        && let Some(piece) = timeout(ARRIVES, coming.next()).await.map_err(|_| Failure::TimedOut)?
    {
        let piece = piece.map_err(|_| Failure::Broken)?;
        beginning.extend(piece.iter().take(BEGINNING));
        pieces.push(Ok(piece));
    }
    let Some(mime) = shown_as_stored(&beginning) else { return Ok(None) };
    let mut answer = ([(header::CONTENT_TYPE, mime)], Body::from_stream(stream::iter(pieces).chain(coming))).into_response();
    if let Some(length) = length {
        answer.headers_mut().insert(header::CONTENT_LENGTH, length);
    }
    Ok(Some(shown(answer, None, session)))
}

/// Every point of an image as a file, with the look of its record, for Export. Where that look changes nothing it is the stored file, which only passes through;
/// then nothing is said of its size, which the browser sees. All others are made one after another.
async fn whole(State(app): State<Arc<App>>, Path(document): Path<u64>, RawQuery(query): RawQuery, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = asks(&app, &headers)?;
    let reasons = reasons(&query.unwrap_or_default());
    let view = match view_of(&app, &session, document, &reasons).await? {
        Ok(view) => view,
        Err(answer) => return Ok(answer),
    };
    let (look, name) = (view.look(), view.document.file_name.to_lowercase());
    let address = format!("/documents/{document}/File{reasons}");
    if look.is_as_stored() && [".jpg", ".jpeg", ".png"].iter().any(|end| name.ends_with(end)) {
        let answer = pass_on::read(&app, &session, &address, None).await?;
        if answer.status() != StatusCode::OK {
            return Ok(pass_on::answered(answer, WHAT, &session));
        }
        if let Some(answer) = streamed(answer, &session).await? {
            return Ok(answer);
        }
    }
    // Before the file is fetched, so that whoever waits holds nothing.
    let alone = room(&app.pictures.whole, 1, WHOLE_PATIENCE).await?;
    let fetched = match fetch(&app, &session, &address, None).await? {
        Ok(fetched) => fetched,
        Err(answer) => return Ok(answer),
    };
    let needed = needed(&fetched.file, BYTES_FOR_A_WHOLE_POINT);
    let picture = beside(&app, needed, (fetched.room, alone), move || pixels::whole(&fetched.file, &look)).await?;
    let sizes = [("openpms-image-width", picture.width.to_string()), ("openpms-image-height", picture.height.to_string())];
    // It counts among the files that are here until the last of it is sent.
    let held = room(&app.pictures.files, megabytes(picture.bytes.len() as u64), PATIENCE).await?;
    let length = picture.bytes.len();
    let pieces = stream::unfold((Bytes::from(picture.bytes), held), |(mut left, held)| async move {
        let piece = left.split_to(left.len().min(PIECE));
        (!piece.is_empty()).then_some((Ok::<_, Infallible>(piece), (left, held)))
    });
    let kind = [(header::CONTENT_TYPE, HeaderValue::from_static(picture.mime)), (header::CONTENT_LENGTH, length.into())];
    Ok(shown((kind, sizes, Body::from_stream(pieces)).into_response(), None, &session))
}

/// The whole image smaller, as it is shown, for a mount or a list. Not turned, flipped or cropped.
async fn small(State(app): State<Arc<App>>, Path(document): Path<u64>, RawQuery(query): RawQuery, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = asks(&app, &headers)?;
    let query = query.unwrap_or_default();
    let longest = longest(&query)?;
    let reasons = reasons(&query);

    let look = match view_of(&app, &session, document, &reasons).await? {
        Ok(view) => view.look(),
        Err(answer) => return Ok(answer),
    };

    // What the page has is of the file `held`, and is still right if the file is the same and it was made in the same way.
    let given = headers.get(header::IF_NONE_MATCH);
    let held = given.and_then(|given| given.to_str().ok()?.split_once('~')).and_then(|(file, _)| HeaderValue::try_from(format!("{file}\"")).ok());
    let held = held.filter(|held| mark_of(held, longest, &look).as_ref() == given);
    let fetched = match fetch(&app, &session, &format!("/documents/{document}/File{reasons}"), held.as_ref()).await? {
        Ok(fetched) => fetched,
        Err(answer) if answer.status() == StatusCode::NOT_MODIFIED => return Ok(shown(answer, given.cloned(), &session)),
        Err(answer) => return Ok(answer),
    };
    let etag = fetched.etag.as_ref().and_then(|file| mark_of(file, longest, &look));
    let picture = make(&app, fetched, move |file| pixels::small(file, longest, &look)).await?;
    let sizes = [("openpms-image-width", picture.width.to_string()), ("openpms-image-height", picture.height.to_string())];
    Ok(shown(([(header::CONTENT_TYPE, picture.mime)], sizes, picture.bytes).into_response(), etag, &session))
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
            taken.push(room(&places.fetching, 1, short).await.expect("a place"));
        }
        let refused = room(&places.fetching, 1, short).await.expect_err("none is left").into_response();
        assert_eq!((refused.status(), refused.headers()[header::RETRY_AFTER].to_str().ok()), (StatusCode::SERVICE_UNAVAILABLE, Some("2")));
        assert!(room(&places.making, 1, short).await.is_ok(), "counted apart");
        taken.pop();
        assert!(room(&places.fetching, 1, short).await.is_ok());
    }

    #[test]
    fn only_the_reasons_go_to_the_api() {
        assert_eq!(reasons("Attachment=true&SheetNum=4&SheetNumber=5&For&PatNum=912"), "?SheetNum=4&PatNum=912");
        assert_eq!(reasons(""), "");
    }

    #[tokio::test]
    async fn memory_decides_how_many_are_made() {
        let (places, short) = (Places::new(), Duration::from_millis(50));
        let largest = needed(b"of an unknown kind", BYTES_FOR_A_POINT);
        assert_eq!(largest, 320);
        let mut taken = Vec::new();
        for _ in 0..3 {
            taken.push(room(&places.memory, largest, short).await.expect("room"));
        }
        assert!(room(&places.memory, largest, short).await.is_err());
        assert!(room(&places.memory, needed(&png_of(3000, 2000), BYTES_FOR_A_POINT), short).await.is_ok(), "a usual one still has room");
    }

    fn png_of(width: u32, height: u32) -> Vec<u8> {
        [b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR".as_slice(), &width.to_be_bytes(), &height.to_be_bytes()].concat()
    }

    #[tokio::test]
    async fn one_in_full_size_leaves_room_for_the_usual_ones() {
        let (places, short) = (Places::new(), Duration::from_millis(50));
        let largest = needed(b"of an unknown kind", BYTES_FOR_A_WHOLE_POINT);
        assert_eq!(largest, 512);
        let first = [room(&places.whole, 1, short).await.expect("a place"), room(&places.memory, largest, short).await.expect("room")];
        assert!(room(&places.whole, 1, short).await.is_err(), "the next waits, and holds nothing");
        assert!(room(&places.memory, needed(b"", BYTES_FOR_A_POINT), short).await.is_ok(), "another of the largest as it is shown");
        drop(first);
        assert!(room(&places.whole, 1, short).await.is_ok());
    }

    #[test]
    fn what_each_browser_shows() {
        let png = |bits: u8| [png_of(5000, 3000), vec![bits, 0]].concat();
        assert_eq!([png(1), png(8), png(16)].map(|file| shown_as_stored(&file)), [Some("image/png"), Some("image/png"), None]);
        assert_eq!(shown_as_stored(b"\xFF\xD8\xFF\xE1"), Some("image/jpeg"));
        assert_eq!([&b"II*\0"[..], b"", b"\x89PNG"].map(shown_as_stored), [None; 3]);
    }

    #[test]
    fn a_file_says_how_many_points_it_has() {
        assert_eq!(points_of(&png_of(3000, 2000)), Some(6_000_000));
        // A comment, a filling byte, a table, and then the frame: 8 bits, 1000 rows of 1500 points.
        let jpeg = b"\xFF\xD8\xFF\xFE\0\x04hi\xFF\xFF\xC4\0\x03x\xFF\xC2\0\x0B\x08\x03\xE8\x05\xDC";
        assert_eq!(points_of(jpeg), Some(1_500_000));
        for cut in 0..jpeg.len() {
            assert_eq!(points_of(&jpeg[..cut]), None, "{cut}");
        }
        assert_eq!(points_of(b"GIF89a"), None);
        assert_eq!(needed(&png_of(u32::MAX, u32::MAX), BYTES_FOR_A_POINT), 320, "the reader refuses it");
        assert_eq!(needed(&png_of(1, 1), BYTES_FOR_A_POINT), 1);
        assert_eq!(points_of(b"GIF89a\xDC\x05\xE8\x03"), Some(1_500_000));
        let bmp = [&b"BM"[..], &[0; 16], &1500_i32.to_le_bytes(), &(-1000_i32).to_le_bytes()].concat();
        assert_eq!((points_of(&bmp), points_of(&bmp[..25])), (Some(1_500_000), None));
    }
}
