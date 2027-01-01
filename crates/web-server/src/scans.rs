// SPDX-License-Identifier: AGPL-3.0-or-later
//! Scanning from scanners in the network (docs/web-server.md, "Scanners and printers in the network"): what a person has on the way from a scanner to a
//! record. The pages are only here in memory, and only for the session that scans.

mod filing;
mod pdf;

use crate::{
    App,
    devices::{self, ListedScanner},
    guard::{self, Done},
    log, pass_on,
    refusal::Refusal,
    sessions::{Session, random},
};
use api_client::Failure;
use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, Method, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use filing::{Filing, Mark, NotFiled, Page};
use scanning::{Capabilities, ColorMode, Entry, Error, Format, Limits, PageSize, ScanSettings, Scanner, Source, certificate_mark};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tokio::{
    task::AbortHandle,
    time::{sleep, timeout},
};

/// A scan that nobody touches is gone after this time.
const KEPT: Duration = Duration::from_secs(15 * 60);
/// So long a person waits at most for what a scanner can do. Some take long to wake.
const PATIENCE: Duration = Duration::from_secs(60);
/// What the page may offer, where the scanner has it.
const RESOLUTIONS: [u32; 6] = [100, 150, 200, 300, 400, 600];
/// What a PDF has besides its pictures is less than this for 200 pages, and so is what goes around a file on its way.
const AROUND: usize = 256 << 10;
const COLORS: [(&str, ColorMode); 3] = [("BlackAndWhite", ColorMode::BlackAndWhite), ("Gray", ColorMode::Gray), ("Color", ColorMode::Color)];

/// How much may be in memory, in bytes.
#[derive(Clone, Copy)]
pub struct Sizes {
    pub one: usize,
    pub all: usize,
}

pub struct Scans {
    sizes: Sizes,
    limits: Limits,
    kept: Duration,
    open: Mutex<HashMap<String, Scan>>,
}

/// The pages of one person that aren't filed yet.
struct Scan {
    session: String,
    scanner: String,
    pages: Vec<Page>,
    is: Is,
    /// When it was begun, which is the time of its document: milliseconds since 1970.
    begun: i64,
    /// The API is being asked.
    is_filing: bool,
    /// How often the API has refused its document.
    refused: u32,
    /// As which document it was filed, and how. The pages are gone then.
    filed: Option<(Filing, i64)>,
    /// Which run at the scanner it is. What an older one still says doesn't count.
    run: u64,
    task: Option<AbortHandle>,
    touched: Instant,
}

#[derive(Clone, Copy, PartialEq)]
enum Is {
    Running,
    Done,
    Stopped(Error),
}

/// Without the scan nobody waits for its pages. The scanner is told by what the task leaves behind (`scanning::ScanJob`).
impl Drop for Scan {
    fn drop(&mut self) {
        self.leave();
    }
}

impl Scan {
    fn leave(&mut self) {
        if let Some(task) = self.task.take() {
            task.abort();
        }
    }

    fn bytes(&self) -> usize {
        self.pages.iter().map(|page| page.content.len()).sum()
    }

    /// Nobody may take it away or change it now.
    fn is_at_work(&self) -> bool {
        self.is == Is::Running || self.is_filing
    }

    fn shown(&self, id: &str) -> Value {
        let (is, reason) = match self.is {
            Is::Running => ("Running", None),
            Is::Done => ("Done", None),
            Is::Stopped(error) => ("Stopped", Some(error)),
        };
        let mut shown = json!({ "ScanId": id, "Pages": self.pages.len(), "Is": is });
        if let Some(error) = reason {
            shown["Reason"] = name(error).into();
            shown["Title"] = error.to_string().into();
        }
        if let Some((_, number)) = &self.filed {
            shown["Is"] = "Filed".into();
            shown["DocNum"] = (*number).into();
        }
        shown
    }
}

/// The name of an error, which the page branches on. It is never anything that a scanner has said.
fn name(error: Error) -> String {
    format!("{error:?}")
}

fn refused(error: Error) -> Refusal {
    let (status, code) = match error {
        Error::NotReachable | Error::ConnectionLost => (StatusCode::BAD_GATEWAY, "scanner_unreachable"),
        Error::CertificateChanged | Error::CertificateNotMarked | Error::NoSecureConnection => (StatusCode::BAD_GATEWAY, "scanner_certificate"),
        Error::NotPrivate | Error::BadEntry | Error::SignInWithoutHttps => (StatusCode::UNPROCESSABLE_ENTITY, "scanner_address"),
        _ => (StatusCode::UNPROCESSABLE_ENTITY, "scanner_says"),
    };
    Refusal::new(status, code, &error.to_string()).with("Reason", Some(name(error)))
}

fn no_such_scan() -> Refusal {
    Refusal::new(StatusCode::NOT_FOUND, "no_such_scan", "These pages aren't here any more.")
}

fn at_work() -> Refusal {
    Refusal::new(StatusCode::CONFLICT, "scan_at_work", "The pages are still being scanned or filed.")
}

/// What a person wants to have scanned.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Wanted {
    source: Place,
    #[serde(default)]
    is_both_sides: bool,
    resolution: u32,
    color: Colors,
    #[serde(default)]
    size: Size,
    /// The scan that gets the new pages.
    scan_id: Option<String>,
}

#[derive(Clone, Copy, Deserialize)]
enum Place {
    Glass,
    Feeder,
}

#[derive(Clone, Copy, Deserialize)]
enum Colors {
    BlackAndWhite,
    Gray,
    Color,
}

#[derive(Clone, Copy, Default, Deserialize)]
enum Size {
    #[default]
    Letter,
    Legal,
    A4,
}

impl Wanted {
    fn settings(&self) -> Result<ScanSettings, Error> {
        let source = match (self.source, self.is_both_sides) {
            (Place::Glass, false) => Source::Flatbed,
            (Place::Glass, true) => return Err(Error::NotOffered),
            (Place::Feeder, false) => Source::Feeder,
            (Place::Feeder, true) => Source::FeederBothSides,
        };
        let color = match self.color {
            Colors::BlackAndWhite => ColorMode::BlackAndWhite,
            Colors::Gray => ColorMode::Gray,
            Colors::Color => ColorMode::Color,
        };
        let size = match self.size {
            Size::Letter => PageSize::LETTER,
            Size::Legal => PageSize::LEGAL,
            Size::A4 => PageSize::A4,
        };
        Ok(ScanSettings { source, resolution: self.resolution, color, format: Format::Jpeg, size })
    }
}

/// What a scanner offers, as the page chooses from it. Only JPEG counts, as the pages are shown in the browser.
fn offers(can: &Capabilities) -> Value {
    let places = [("Glass", false, Source::Flatbed), ("Feeder", false, Source::Feeder), ("Feeder", true, Source::FeederBothSides)];
    let sources = places.into_iter().filter_map(|(place, is_both_sides, source)| {
        let source = can.source(source)?;
        let colors: Vec<_> = COLORS
            .into_iter()
            .filter_map(|(name, color)| {
                let resolutions: Vec<_> = RESOLUTIONS.into_iter().filter(|dpi| source.offers(color, Format::Jpeg, *dpi)).collect();
                (!resolutions.is_empty()).then(|| json!({ "Color": name, "Resolutions": resolutions }))
            })
            .collect();
        (!colors.is_empty()).then(|| json!({ "Source": place, "IsBothSides": is_both_sides, "Colors": colors }))
    });
    sources.collect()
}

fn now() -> i64 {
    let since = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
    i64::try_from(since.as_millis()).unwrap_or(i64::MAX)
}

async fn ask(scanner: &Scanner) -> Result<Capabilities, Error> {
    timeout(PATIENCE, scanner.capabilities()).await.unwrap_or(Err(Error::TookTooLong))
}

impl Scans {
    pub fn new(sizes: Sizes, limits: Limits) -> Self {
        Self { sizes, limits, kept: KEPT, open: Mutex::default() }
    }

    /// With a shorter time for what nobody touches.
    #[cfg(test)]
    pub fn kept(self, kept: Duration) -> Self {
        Self { kept, ..self }
    }

    fn open(&self) -> MutexGuard<'_, HashMap<String, Scan>> {
        // Each change is whole in itself, so a panic elsewhere leaves nothing half done.
        self.open.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Begins to scan, into a new scan or one that is there. What the scanner says to it comes later, as the end of the scan. `largest` is the largest
    /// file that the practice takes.
    fn begin(self: &Arc<Self>, session: &Arc<Session>, listed: &ListedScanner, wanted: &Wanted, largest: usize) -> Result<String, Refusal> {
        let ListedScanner { id: scanner_id, entry, .. } = listed;
        let settings = wanted.settings().map_err(refused)?;
        let mut open = self.open();
        if open.values().any(|scan| scan.is == Is::Running && scan.scanner == *scanner_id) {
            return Err(Refusal::new(StatusCode::CONFLICT, "scanner_busy", &format!("{} is scanning for somebody now.", entry.name)));
        }
        let own = open.iter().find(|(_, scan)| scan.session == session.id && scan.filed.is_none()).map(|(id, scan)| (id.clone(), scan.is_at_work()));
        match (&wanted.scan_id, &own) {
            (Some(id), Some((own, false))) if id == own => {}
            (Some(id), own) if own.as_ref().is_none_or(|(own, _)| id != own) => return Err(no_such_scan()),
            (_, Some((own, _))) => {
                let title = "There are pages that aren't filed yet.";
                return Err(Refusal::new(StatusCode::CONFLICT, "scan_open", title).with("ScanId", Some(own.as_str())));
            }
            (_, None) => {}
        }
        // A scan that runs counts as full, so that no page that was drawn in has to be thrown away for another person's pages.
        let claimed = |scan: &Scan| if scan.is == Is::Running { self.sizes.one } else { scan.bytes() };
        let others: usize = open.iter().filter(|(id, _)| own.as_ref().is_none_or(|(own, _)| own != *id)).map(|(_, scan)| claimed(scan)).sum();
        if others.saturating_add(self.sizes.one) > self.sizes.all {
            let title = "Too many scanned pages wait to be filed. Please try again in a moment.";
            return Err(Refusal::new(StatusCode::SERVICE_UNAVAILABLE, "no_room", title).after(Duration::from_secs(30)));
        }

        let is_new = own.is_none();
        let id = own.map_or_else(random::<16>, |(id, _)| id);
        let (bytes, pages, run) = open.get(&id).map_or((0, 0, 0), |scan| (scan.bytes(), scan.pages.len(), scan.run + 1));
        let limits = Limits {
            job_size: self.sizes.one.min(largest.saturating_sub(AROUND)).saturating_sub(bytes),
            pages: self.limits.pages.saturating_sub(u32::try_from(pages).unwrap_or(u32::MAX)),
            ..self.limits.clone()
        };
        let scanner = Scanner::new(entry, limits).map_err(refused)?;
        let scan = open.entry(id.clone()).or_insert_with(|| Scan {
            session: session.id.clone(),
            scanner: String::new(),
            pages: Vec::new(),
            is: Is::Running,
            begun: now(),
            is_filing: false,
            refused: 0,
            filed: None,
            run,
            task: None,
            touched: Instant::now(),
        });
        scan.is = Is::Running;
        scan.run = run;
        scan.scanner.clone_from(scanner_id);
        scan.touched = Instant::now();
        // The task can't say anything before this is done, as it has to open the same door.
        let (scans, its, for_whom) = (Arc::clone(self), id.clone(), Arc::clone(session));
        scan.task = Some(
            tokio::spawn(async move {
                let end = scans.fetch(&its, run, &scanner, &settings, &for_whom).await;
                scans.change(&its, run, &for_whom, |scan| scan.is = end.map_or_else(Is::Stopped, |()| Is::Done));
            })
            .abort_handle(),
        );
        session.live.scan(&scan.shown(&id));
        drop(open);
        if is_new {
            self.look_after(id.clone(), Arc::clone(session));
        }
        Ok(id)
    }

    async fn fetch(&self, id: &str, run: u64, scanner: &Scanner, settings: &ScanSettings, session: &Session) -> Result<(), Error> {
        let can = ask(scanner).await?;
        let mut job = scanner.start(&can, settings).await?;
        while let Some(page) = job.next_page().await? {
            // Not verified: a scanner that sends another kind of file than it was asked for.
            if page.format != Format::Jpeg {
                return Err(Error::NotUnderstood);
            }
            let page = Page { content: page.content, dpi: settings.resolution };
            if !self.change(id, run, session, |scan| scan.pages.push(page)) {
                return Err(Error::Cancelled);
            }
        }
        Ok(())
    }

    /// What a run has to say, if it is still the one that counts.
    fn change(&self, id: &str, run: u64, session: &Session, change: impl FnOnce(&mut Scan)) -> bool {
        let mut open = self.open();
        let Some(scan) = open.get_mut(id).filter(|scan| scan.run == run && scan.is == Is::Running) else { return false };
        change(scan);
        scan.touched = Instant::now();
        session.live.scan(&scan.shown(id));
        true
    }

    /// Drops the scan when its session is over, and when nobody has touched it for a time.
    fn look_after(self: &Arc<Self>, id: String, session: Arc<Session>) {
        let (scans, mut rest) = (Arc::downgrade(self), self.kept);
        tokio::spawn(async move {
            loop {
                let is_over = tokio::select! {
                    () = session.over() => true,
                    () = sleep(rest) => false,
                };
                let Some(scans) = scans.upgrade() else { return };
                let mut open = scans.open();
                let Some(scan) = open.get(&id) else { return };
                rest = if scan.is_at_work() { scans.kept } else { scans.kept.saturating_sub(scan.touched.elapsed()) };
                if is_over || rest.is_zero() {
                    open.remove(&id);
                    return;
                }
            }
        });
    }

    /// The scan, if it is this session's. Somebody does something with it, so it stays.
    fn with<T>(&self, session: &Session, id: &str, what: impl FnOnce(&mut Scan) -> T) -> Result<T, Refusal> {
        let mut open = self.open();
        let scan = open.get_mut(id).filter(|scan| scan.session == session.id).ok_or_else(no_such_scan)?;
        scan.touched = Instant::now();
        Ok(what(scan))
    }

    /// Files the pages. Whoever asks the same again gets the same document.
    async fn file(app: &Arc<App>, session: &Arc<Session>, id: &str, filing: Filing) -> Result<i64, Refusal> {
        let begun = app.scans.with(session, id, |scan| match &scan.filed {
            Some((before, number)) if *before == filing => Ok(Err(*number)),
            Some(_) => Err(no_such_scan()),
            None if scan.is_at_work() => Err(at_work()),
            None => {
                scan.is_filing = true;
                Ok(Ok((scan.pages.clone(), Mark { scan: id.to_owned(), turn: scan.refused, at: scan.begun })))
            }
        })??;
        let (pages, mark) = match begun {
            Ok(begun) => begun,
            Err(number) => return Ok(number),
        };
        // In tasks of their own: it goes on when the page no longer waits, and a panic doesn't leave the scan "at work" for ever.
        let (app, session, id) = (Arc::clone(app), Arc::clone(session), id.to_owned());
        let work = tokio::spawn(async move {
            let (its_app, its_filing) = (Arc::clone(&app), filing.clone());
            let done = tokio::spawn(async move { filing::file_it(&its_app, &session, &pages, &its_filing, &mark).await }).await;
            let done = done.unwrap_or_else(|_| Err(NotFiled::from(Refusal::of_save(Failure::Broken))));
            if let Some(scan) = app.scans.open().get_mut(&id) {
                scan.is_filing = false;
                scan.touched = Instant::now();
                match &done {
                    Ok(number) => {
                        scan.pages = Vec::new();
                        scan.filed = Some((filing, *number));
                    }
                    Err(why) => scan.refused += u32::from(why.is_taken_back),
                }
            }
            done.map_err(|why| why.refusal)
        });
        work.await.unwrap_or_else(|_| Err(Refusal::of_save(Failure::Broken)))
    }

    /// For Setup: who is at this address? Nothing is kept of it.
    async fn test(&self, address: &str) -> Result<Value, Error> {
        let is_https = address.trim_start().get(..6).is_some_and(|start| start.eq_ignore_ascii_case("https:"));
        let certificate = if is_https { Some(certificate_mark(address, &self.limits).await?) } else { None };
        let entry = Entry { name: "Test".into(), address: address.into(), sign_in: None, certificate };
        let can = ask(&Scanner::new(&entry, self.limits.clone())?).await?;
        Ok(json!({ "CertificateMark": certificate.map(|mark| mark.to_string()), "Sources": offers(&can) }))
    }
}

type Shared = State<Arc<App>>;

pub fn routes() -> Router<Arc<App>> {
    Router::new()
        .route("/app/scanners", get(list))
        .route("/app/scanners/test", post(test))
        .route("/app/scanners/{id}", get(offered))
        .route("/app/scanners/{id}/scan", post(begin))
        .route("/app/scans/{scan}", get(shown).delete(drop_it))
        .route("/app/scans/{scan}/pages/{number}", get(page))
        .route("/app/scans/{scan}/stop", post(stop))
        .route("/app/scans/{scan}/file", post(file))
}

fn noted(answer: impl IntoResponse, what: &'static str, session: &Session) -> Response {
    let mut answer = answer.into_response();
    answer.extensions_mut().insert(Done { what, user: Some(session.user.user_num) });
    answer
}

async fn scanner(app: &App, id: &str) -> Result<ListedScanner, Refusal> {
    let found = devices::read(app).await?.scanners.into_iter().find(|one| one.id == id);
    found.ok_or_else(|| Refusal::new(StatusCode::NOT_FOUND, "no_such_scanner", "This scanner isn't on the list."))
}

async fn list(State(app): Shared, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::GET, &headers)?;
    let scanners: Vec<_> = devices::read(&app)
        .await?
        .scanners
        .iter()
        .map(|one| json!({ "Id": one.id, "Name": one.entry.name, "IsEncrypted": one.entry.certificate.is_some(), "FirstFor": one.first_for }))
        .collect();
    Ok(noted(Json(json!({ "Scanners": scanners })), "scanners", &session))
}

async fn offered(State(app): Shared, Path(id): Path<String>, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::GET, &headers)?;
    guard::may(&app, &session, "ImageCreate").await?;
    let listed = scanner(&app, &id).await?;
    let scanner = Scanner::new(&listed.entry, app.scans.limits.clone()).map_err(refused)?;
    let can = ask(&scanner).await.map_err(refused)?;
    Ok(noted(Json(json!({ "Sources": offers(&can) })), "a scanner", &session))
}

/// The largest file that the practice takes. Asked first, so that nobody sorts pages that can't be filed.
async fn largest(app: &App, session: &Session) -> Result<usize, Refusal> {
    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    struct Store {
        #[serde(default)]
        accepts_files: bool,
        max_file_bytes: Option<u64>,
    }
    let store: Store = api_client::read_json(pass_on::read(app, session, "/documents/Store", None).await?).await?;
    if !store.accepts_files {
        let title = "This practice's server takes no files yet, so pages couldn't be filed.";
        return Err(Refusal::new(StatusCode::CONFLICT, "files_not_accepted", title));
    }
    Ok(store.max_file_bytes.and_then(|most| usize::try_from(most).ok()).unwrap_or(usize::MAX))
}

async fn begin(State(app): Shared, Path(id): Path<String>, headers: HeaderMap, Json(wanted): Json<Wanted>) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::POST, &headers)?;
    // Before any paper is drawn in. The API asks again when the pages are filed.
    guard::may(&app, &session, "ImageCreate").await?;
    let listed = scanner(&app, &id).await?;
    let largest = largest(&app, &session).await?;
    let scan = app.scans.begin(&session, &listed, &wanted, largest)?;
    Ok(noted((StatusCode::ACCEPTED, Json(json!({ "ScanId": scan }))), "scan", &session))
}

async fn shown(State(app): Shared, Path(id): Path<String>, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::GET, &headers)?;
    let shown = app.scans.with(&session, &id, |scan| scan.shown(&id))?;
    Ok(noted(Json(shown), "a scan", &session))
}

/// Pages are counted from 1, in the order in which they came.
async fn page(State(app): Shared, Path((id, number)): Path<(String, usize)>, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::GET, &headers)?;
    let page = app.scans.with(&session, &id, |scan| number.checked_sub(1).and_then(|place| scan.pages.get(place)).cloned())?;
    let page = page.ok_or_else(no_such_scan)?.content;
    Ok(noted(([(header::CONTENT_TYPE, "image/jpeg")], page), "a scanned page", &session))
}

/// What has come stays.
async fn stop(State(app): Shared, Path(id): Path<String>, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::POST, &headers)?;
    app.scans.with(&session, &id, |scan| {
        if scan.is == Is::Running {
            scan.leave();
            scan.is = Is::Stopped(Error::Cancelled);
            session.live.scan(&scan.shown(&id));
        }
    })?;
    Ok(noted(StatusCode::NO_CONTENT, "stop a scan", &session))
}

/// The pages become a document of the patient.
async fn file(State(app): Shared, Path(id): Path<String>, headers: HeaderMap, Json(filing): Json<Filing>) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::POST, &headers)?;
    let number = Scans::file(&app, &session, &id, filing).await?;
    Ok(noted(Json(json!({ "DocNum": number })), "file a scan", &session))
}

/// Also when there is none any more.
async fn drop_it(State(app): Shared, Path(id): Path<String>, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::DELETE, &headers)?;
    let mut open = app.scans.open();
    if let Some(scan) = open.get(&id).filter(|scan| scan.session == session.id) {
        // It may be in the record already, so "gone" wouldn't be true.
        if scan.is_filing {
            return Err(at_work());
        }
        open.remove(&id);
    }
    drop(open);
    Ok(noted(StatusCode::NO_CONTENT, "drop a scan", &session))
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Typed {
    address: String,
}

/// Connects to an address that somebody has typed, so it is only for who may set up computers, and each try is in the log.
async fn test(State(app): Shared, headers: HeaderMap, Json(typed): Json<Typed>) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::POST, &headers)?;
    guard::may(&app, &session, "Setup").await?;
    let found = app.scans.test(&typed.address).await;
    log::line(&json!({
        "what": "test of a scanner's address",
        "user": session.user.user_num,
        "address": for_log(&typed.address),
        "ended": found.as_ref().map_or_else(|error| name(*error), |_| "Found".into()),
    }));
    Ok(noted(Json(found.map_err(refused)?), "test a scanner", &session))
}

/// Somebody may have typed a name and password into the address.
fn for_log(address: &str) -> String {
    if address.contains('@') { "left out, as there may be a password in it".into() } else { address.chars().take(200).collect() }
}

#[cfg(test)]
mod tests;
