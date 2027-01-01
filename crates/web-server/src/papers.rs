// SPDX-License-Identifier: AGPL-3.0-or-later
//! Papers as PDFs, to look at and to print (docs/web-server.md, "Papers"). The API says what stands on them, in the name of who is signed in, and so decides
//! who sees it. `crates/paper` draws them at the places of the Windows app's print.

mod chart;
mod check;
mod deposit;
mod eform;
mod filled;
mod measures;
mod perio;
mod pictures;
mod service_dates;

use crate::{
    App,
    guard::{self, Done},
    log, pass_on, practice,
    refusal::Refusal,
    sessions::{Session, random},
    signers, utc,
};
use api_client::Failure;
use axum::{
    Json, Router,
    body::Bytes,
    extract::{DefaultBodyLimit, Path, RawQuery, State},
    http::{HeaderMap, HeaderValue, Method, Request, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use deposit::{Around, DepositWhole, LayoutWhole, built_in, day, fill};
use eform::ByNumber;
use filled::{ClaimForms, FilledSheet, Form, LABEL_CITY, SignedBy, Typed};
use http_body_util::{BodyExt, Full, Limited};
use hyper::body::Incoming;
use measures::Measures;
use paper::{
    ChartHead, ChartPaper, Color, Drawer, Font, Fonts, Layout, MICROSOFT_SANS_SERIF, Page, PaperError, StandIn, TypstDrawer, chart_pages, claim_cuts,
    claim_pages, form_pages, pages, perio_page,
};
use perio::{Choices, Limits};
use pictures::{Needed, Pictures, Wanted};
use ring::digest::{Context, SHA256};
use serde::Deserialize;
use serde_json::{Map, Value, json};
use std::{
    collections::{HashMap, hash_map::Entry},
    fmt::Write,
    path::PathBuf,
    sync::{Arc, Mutex, PoisonError},
};
use tokio::{sync::Semaphore, task::spawn_blocking};

/// So many papers are drawn at once. Each takes a processor and some memory for the fonts.
const AT_ONCE: usize = 2;
/// The largest answer that is taken from the API: a statement with its pictures.
const LARGEST: usize = 32 << 20;
/// The largest sheet that the page sends, with its tooth chart.
const LARGEST_SHEET: usize = 8 << 20;
/// The most claims in one PDF.
const CLAIMS: usize = 100;
/// The two boxes of the statement window, and whether it is drawn anew.
const STATEMENT: [&str; 3] = ["Fresh", "IncludePatientLastName", "ExcludeTransfers"];

/// What draws.
pub struct Desk {
    /// None: there is no font to draw with.
    tools: Option<Arc<(Fonts, TypstDrawer)>>,
    /// The same fonts for the page.
    measures: Option<Measures>,
    places: Semaphore,
}

impl Desk {
    /// Reads the fonts of these folders. Without one that is there nothing can be drawn, and everything else goes on.
    pub fn new(folders: &[PathBuf]) -> Self {
        let there: Vec<_> = folders.iter().filter(|folder| folder.is_dir()).collect();
        let tools = (!there.is_empty()).then(|| {
            let fonts = Fonts::read(&there)?;
            // No free font is as wide as this one, which every label and table uses.
            let fonts = fonts.with_stand_in(StandIn {
                named: "Microsoft Sans Serif".into(),
                drawn: "Liberation Sans".into(),
                heights: Some(MICROSOFT_SANS_SERIF),
            });
            let drawer = TypstDrawer::new(&fonts)?;
            Ok::<_, PaperError>((fonts, drawer))
        });
        let tools = tools.transpose().unwrap_or_else(|why| {
            println!("No papers can be drawn: {why}");
            None
        });
        let measures = tools.as_ref().map(|(fonts, _)| Measures::new(fonts));
        Self { tools: tools.map(Arc::new), measures, places: Semaphore::new(AT_ONCE) }
    }

    /// The names of these fonts that are drawn with the nearest one.
    fn replaced(&self, fonts: &[Font]) -> Vec<String> {
        self.tools.as_ref().map(|tools| tools.0.replaced(fonts)).unwrap_or_default()
    }

    async fn draw(
        &self,
        title: &'static str,
        make: impl FnOnce(&Fonts) -> Result<Vec<Page>, PaperError> + Send + 'static,
    ) -> Result<Vec<u8>, Refusal> {
        let tools = Arc::clone(self.tools.as_ref().ok_or_else(no_fonts)?);
        // Never closed, so there is always a place in the end.
        let _place = self.places.acquire().await;
        let drawn = spawn_blocking(move || tools.1.pdf(title, &make(&tools.0)?)).await;
        drawn.map_err(|_| Refusal::from(Failure::Unreadable))?.map_err(|why| {
            let code = match &why {
                PaperError::FontsMissing(_) | PaperError::CharactersMissing { .. } | PaperError::RightToLeft => "paper_font",
                PaperError::NoRoom(fields) if fields.iter().any(|field| field == LABEL_CITY) => {
                    let title = "The city line doesn't fit on this label. Shorten the address, or use a larger label.";
                    return unable("paper_no_room", title).with("Fields", Some(fields.clone()));
                }
                PaperError::NoRoom(fields) => {
                    let title = format!(
                        "Nothing is printed, because a part would be missing. This text doesn't fit into its field: {}. Shorten the text, or \
                         have the field made larger in Setup, Sheets.",
                        fields.join(", ")
                    );
                    return unable("paper_no_room", &title).with("Fields", Some(fields.clone()));
                }
                PaperError::Apart => "paper_apart",
                PaperError::Cut(fields) => return unable("paper_cut", &format!("{why}.")).with("Fields", Some(fields.clone())),
                _ => "paper_layout",
            };
            unable(code, &format!("{why}."))
        })
    }
}

fn no_fonts() -> Refusal {
    Refusal::new(StatusCode::SERVICE_UNAVAILABLE, "no_fonts", "The server has no fonts to draw papers with.")
}

/// It can't be drawn as the Windows app prints it. Then there is no paper at all, as nobody would see what is missing on it.
fn unable(code: &'static str, title: &str) -> Refusal {
    Refusal::new(StatusCode::UNPROCESSABLE_ENTITY, code, title)
}

fn bad(title: &str) -> Refusal {
    Refusal::new(StatusCode::BAD_REQUEST, "bad_request", title)
}

pub fn routes() -> Router<Arc<App>> {
    Router::new()
        .route("/app/papers/Statements/{statement}", get(statement))
        // A chart of many years has thousands of entries.
        .route("/app/papers/Chart", post(chart_paper).layer(DefaultBodyLimit::max(LARGEST)))
        .route("/app/papers/ClaimForms/{form}", get(claim_form))
        .route("/app/papers/Claims", get(claims))
        .route("/app/papers/Checks/{transaction}", get(check_paper))
        .route("/app/papers/Deposits/{deposit}", get(deposit_slip))
        .route("/app/papers/EForms/{form}", get(eform_paper))
        .route("/app/papers/Fonts", get(measures::all))
        .route("/app/papers/Fonts/{file}", get(measures::file))
        .route("/app/papers/PerioExams/{exam}", get(perio_exam))
        .route("/app/papers/ServiceDates/{patient}", get(service_dates))
        .route("/app/papers/SheetDefs", post(unsaved_layout))
        .route("/app/papers/SheetDefs/{layout}", get(sheet_layout))
        // With a tooth chart as a picture.
        .route("/app/papers/Sheets", post(sheet).layer(DefaultBodyLimit::max(LARGEST_SHEET)))
        .route("/app/papers/Sheets/{sheet}", get(stored_sheet))
}

type Shared = State<Arc<App>>;

fn asks(app: &App, headers: &HeaderMap) -> Result<Arc<Session>, Refusal> {
    let session = guard::from_page(app, &Method::GET, headers)?;
    pass_on::touch(&session, headers);
    Ok(session)
}

fn given(query: Option<&str>) -> impl Iterator<Item = (&str, &str)> {
    query.unwrap_or_default().split('&').filter(|one| !one.is_empty()).map(|one| one.split_once('=').unwrap_or((one, "")))
}

fn number(text: &str) -> Result<i64, Refusal> {
    text.parse().ok().filter(|number| *number > 0).ok_or_else(|| bad("A number in the address isn't one."))
}

async fn whole(answer: hyper::Response<Incoming>) -> Result<Bytes, Failure> {
    if !answer.status().is_success() {
        return Err(api_client::read_json::<Value>(answer).await.err().unwrap_or(Failure::Unreadable));
    }
    Ok(Limited::new(answer.into_body(), LARGEST).collect().await.map_err(|_| Failure::Broken)?.to_bytes())
}

/// Asks for what stands on a paper. It changes nothing, though it is a POST.
async fn filled(app: &App, session: &Session, path: &str, body: &Value) -> Result<Bytes, Refusal> {
    let body = &body.to_string();
    let ask = |token: Arc<str>| async move {
        let request = Request::post("/").header(header::CONTENT_TYPE, "application/json").body(Full::from(body.clone()));
        whole(app.api.send(request.map_err(|_| Failure::Unreadable)?, path, Some(&token)).await?).await
    };
    Ok(session.ask(&app.api, ask).await?)
}

/// The mark of a paper: of what stands on it, and of the program that draws it.
fn mark_of(content: &[u8]) -> HeaderValue {
    let mut hash = Context::new(&SHA256);
    hash.update(concat!(env!("CARGO_PKG_VERSION"), " 1 ").as_bytes());
    hash.update(content);
    let hex = hash.finish().as_ref().iter().take(16).fold(String::new(), |mut text, byte| {
        let _ = write!(text, "{byte:02x}");
        text
    });
    HeaderValue::try_from(format!("\"{hex}\"")).expect("hexadecimal digits")
}

fn is_held(headers: &HeaderMap, mark: &HeaderValue) -> bool {
    headers.get(header::IF_NONE_MATCH) == Some(mark)
}

fn shown(pdf: Option<Bytes>, mark: HeaderValue, what: &'static str, session: &Session) -> Response {
    let mut answer = match pdf {
        Some(pdf) => ([(header::CONTENT_TYPE, "application/pdf")], pdf).into_response(),
        None => StatusCode::NOT_MODIFIED.into_response(),
    };
    answer.headers_mut().insert(header::ETAG, mark);
    answer.extensions_mut().insert(Done { what, user: Some(session.user.user_num) });
    answer
}

/// The API draws statements itself, or has the one that was filed.
async fn statement(State(app): Shared, Path(statement): Path<i64>, RawQuery(query): RawQuery, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = asks(&app, &headers)?;
    let mut path = format!("/workflow/statements/{statement}/pdf");
    for (name, value) in given(query.as_deref()) {
        if !STATEMENT.contains(&name) || !matches!(value, "true" | "false") {
            return Err(bad("The address of a statement takes `Fresh`, `IncludePatientLastName` and `ExcludeTransfers`, each `true` or `false`."));
        }
        let _ = write!(path, "{}{name}={value}", if path.contains('?') { '&' } else { '?' });
    }
    let pdf = whole(pass_on::read(&app, &session, &path, None).await?).await?;
    let mark = mark_of(&pdf);
    let pdf = (!is_held(&headers, &mark)).then_some(pdf);
    Ok(shown(pdf, mark, "statement as PDF", &session))
}

/// Claims on their forms, one after the other.
async fn claims(State(app): Shared, RawQuery(query): RawQuery, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = asks(&app, &headers)?;
    let (mut numbers, mut are_left_out) = (Vec::new(), false);
    for (name, value) in given(query.as_deref()) {
        match (name, value) {
            ("ClaimNum", value) => numbers.push(number(value)?),
            ("Pictures", "false") => are_left_out = true,
            ("Pictures", "true") => {}
            _ => return Err(bad("The address of claims takes `ClaimNum`, once for each claim, and `Pictures`.")),
        }
    }
    if !(1..=CLAIMS).contains(&numbers.len()) {
        return Err(bad("`ClaimNum` is needed, and at most 100 of them."));
    }
    let answer = filled(&app, &session, "/claims/FillForms", &json!({ "ClaimNums": numbers })).await?;
    let claims: ClaimForms = serde_json::from_slice(&answer).map_err(|_| Failure::Unreadable)?;
    let (pictures, bytes) = on_forms(&app, &session, || claims.pictures(), are_left_out).await?;
    let mark = mark_of(&[&answer[..], if are_left_out { &b"without"[..] } else { &[] }, &bytes].concat());
    if is_held(&headers, &mark) {
        return Ok(shown(None, mark, "claims as PDF", &session));
    }
    let claims = claims.papers(&pictures)?;
    // A payer's form has boxes of a fixed size, and the claim has to go out. So what has no room is cut as in the Windows app, but not without a word.
    let cut = Arc::new(Mutex::new(Vec::new()));
    let found = Arc::clone(&cut);
    let asked: Vec<Font> = claims.iter().map(|(_, (form, _))| form.font.clone()).collect();
    let others = app.papers.replaced(&asked);
    let make = move |fonts: &Fonts| {
        let mut pages = Vec::new();
        for (claim, (form, texts)) in &claims {
            pages.extend(claim_pages(form, texts, fonts)?);
            let names = claim_cuts(form, texts, fonts)?;
            if !names.is_empty() {
                found.lock().unwrap_or_else(PoisonError::into_inner).push(json!({ "ClaimNum": claim, "Fields": names }));
            }
        }
        Ok(pages)
    };
    let pdf = app.papers.draw("Claim", make).await?;
    let mut answer = shown(Some(pdf.into()), mark, "claims as PDF", &session);
    let cut = Value::from(std::mem::take(&mut *cut.lock().unwrap_or_else(PoisonError::into_inner)));
    if let (Value::Array(all), Some(words)) = (&cut, plain(&cut))
        && !all.is_empty()
    {
        answer.headers_mut().insert("openpms-cut", words);
    }
    Ok(with_other_fonts(answer, others))
}

/// A page of a list, as the API answers it.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct List<T> {
    items: Vec<T>,
    server_date_time: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct LayoutName {
    sheet_def_num: i64,
    description: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Preference {
    pref_name: String,
    #[serde(default)]
    value_string: String,
}

/// The slip for the bank: on the practice's first layout for it, as the Windows app takes it, else on the one that comes with the program.
async fn deposit_slip(State(app): Shared, Path(number): Path<i64>, RawQuery(query): RawQuery, headers: HeaderMap) -> Result<Response, Refusal> {
    const PREFERENCES: &str = "/preferences?PrefNames=PracticeTitle&PrefNames=AccountingCashPaymentType";
    let session = asks(&app, &headers)?;
    let ask = async |path: &str| Ok::<_, Refusal>(whole(pass_on::read(&app, &session, path, None).await?).await?);
    let unread = |_| Refusal::from(Failure::Unreadable);

    let chosen = Chosen::from(query.as_deref())?;
    let answer = ask(&format!("/deposits/{number}/Whole")).await?;
    let mut layouts: List<LayoutName> = serde_json::from_slice(&ask("/sheetdefs?SheetType=DepositSlip").await?).map_err(unread)?;
    layouts.items.sort_by_key(|one| (one.description.to_lowercase(), one.sheet_def_num));
    let own = match layouts.items.first() {
        Some(one) => Some(ask(&format!("/sheetdefs/{}/Whole", one.sheet_def_num)).await?),
        None => None,
    };
    let said: List<Preference> = serde_json::from_slice(&ask(PREFERENCES).await?).map_err(unread)?;
    let value = |name: &str| said.items.iter().find(|one| one.pref_name == name).map_or("", |one| one.value_string.as_str());
    let (practice, cash) = (value("PracticeTitle"), value("AccountingCashPaymentType"));
    let clock = practice::clock(&app, &session, &said.server_date_time).await?;
    let today = clock.get(..10).unwrap_or_default();

    let deposit: DepositWhole = serde_json::from_slice(&answer).map_err(unread)?;
    let mut layout = match &own {
        Some(own) => serde_json::from_slice::<LayoutWhole>(own).map_err(unread)?,
        None => built_in(),
    };
    layout.fields.retain(|field| field.language.is_empty());
    let sheet = fill(&deposit, layout, &Around { today, practice, cash: cash.parse().unwrap_or(0) });
    let LaidOut { layout, pictures, told, .. } = laid_out(&app, &session, sheet, chosen, None).await?;
    let about = format!("\0{practice}\0{cash}\0{today}");
    let mark = mark_of(&[&answer[..], own.as_deref().unwrap_or_default(), about.as_bytes(), &pictures, chosen.mark()].concat());
    if is_held(&headers, &mark) {
        return Ok(telling(shown(None, mark, "deposit slip as PDF", &session), told));
    }
    let pdf = app.papers.draw("Deposit slip", move |fonts| pages(&layout, fonts)).await?;
    Ok(telling(shown(Some(pdf.into()), mark, "deposit slip as PDF", &session), told))
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct ClinicOfCheck {
    description: String,
    #[serde(default)]
    address: String,
    #[serde(default)]
    address2: String,
    #[serde(default)]
    city: String,
    #[serde(default)]
    state: String,
    #[serde(default)]
    zip: String,
}

/// A check of a transaction, as it is stored. `ClinicNum`: whose name and address stand on it, which the Windows app takes from the clinic that is chosen in it.
async fn check_paper(State(app): Shared, Path(transaction): Path<i64>, RawQuery(query): RawQuery, headers: HeaderMap) -> Result<Response, Refusal> {
    const PREFERENCES: &str = "/preferences?PrefNames=PracticeTitle&PrefNames=PracticeAddress&PrefNames=PracticeAddress2&PrefNames=PracticeCity\
                               &PrefNames=PracticeST&PrefNames=PracticeZip";
    let session = asks(&app, &headers)?;
    let (mut account, mut layout, mut clinic, mut chosen) = (None, None, None, Chosen::default());
    for (name, value) in given(query.as_deref()) {
        match (name, value) {
            ("AccountNum", value) => account = Some(number(value)?),
            ("SheetDefNum", value) => layout = Some(number(value)?),
            ("ClinicNum", value) => clinic = Some(number(value)?),
            ("Pictures", is @ ("true" | "false")) => chosen.without_pictures = is == "false",
            ("Cut", is @ ("true" | "false")) => chosen.may_cut = is == "true",
            _ => return Err(bad("The address of a check takes `AccountNum`, `SheetDefNum`, `ClinicNum`, `Pictures` and `Cut`.")),
        }
    }
    let account = account.ok_or_else(|| bad("`AccountNum` is needed: the account that the check is drawn on."))?;
    let ask = async |path: &str| Ok::<_, Refusal>(whole(pass_on::read(&app, &session, path, None).await?).await?);
    let unread = |_| Refusal::from(Failure::Unreadable);

    let transaction: check::TransactionWhole = serde_json::from_slice(&ask(&format!("/transactions/{transaction}/Whole")).await?).map_err(unread)?;
    let mut accounts: Vec<check::Account> = Vec::new();
    for number in transaction.accounts() {
        accounts.push(serde_json::from_slice(&ask(&format!("/accounts/{number}")).await?).map_err(unread)?);
    }
    if layout.is_none() {
        let layouts: List<LayoutName> = serde_json::from_slice(&ask("/sheetdefs?SheetType=Check").await?).map_err(unread)?;
        layout = match &layouts.items[..] {
            [] => None,
            [one] => Some(one.sheet_def_num),
            _ => return Err(unable("layout_not_chosen", "The practice has several layouts for checks. Choose one.")),
        };
    }
    let mut layout = match layout {
        Some(layout) => serde_json::from_slice::<LayoutWhole>(&ask(&format!("/sheetdefs/{layout}/Whole")).await?).map_err(unread)?,
        None => check::built_in(),
    };
    if layout.sheet_def.sheet_type != "Check" {
        return Err(bad("This layout isn't one for checks."));
    }
    layout.fields.retain(|field| field.language.is_empty());

    let said: List<Preference> = serde_json::from_slice(&ask(PREFERENCES).await?).map_err(unread)?;
    let value = |name: &str| said.items.iter().find(|one| one.pref_name == name).map_or_else(String::new, |one| one.value_string.clone());
    let payer = match clinic {
        Some(clinic) => {
            let one: ClinicOfCheck = serde_json::from_slice(&ask(&format!("/clinics/{clinic}")).await?).map_err(unread)?;
            check::Payer { title: one.description, address: [one.address, one.address2], city: one.city, state: one.state, zip: one.zip }
        }
        None => check::Payer {
            title: value("PracticeTitle"),
            address: [value("PracticeAddress"), value("PracticeAddress2")],
            city: value("PracticeCity"),
            state: value("PracticeST"),
            zip: value("PracticeZip"),
        },
    };
    let clock = practice::clock(&app, &session, &said.server_date_time).await?;
    let sheet = check::fill(&transaction, account, &accounts, &payer, clock.get(..10).unwrap_or_default(), layout)
        .map_err(|(reason, title)| unable("check_not_printed", title).with("Reason", Some(reason)))?;
    let LaidOut { layout, pictures, told, .. } = laid_out(&app, &session, sheet, chosen, None).await?;
    // All that decides how it looks is in it, but for the pictures.
    let mark = mark_of(&[format!("{layout:?}").as_bytes(), &pictures].concat());
    if is_held(&headers, &mark) {
        return Ok(telling(shown(None, mark, "check as PDF", &session), told));
    }
    let pdf = app.papers.draw("Check", move |fonts| pages(&layout, fonts)).await?;
    Ok(telling(shown(Some(pdf.into()), mark, "check as PDF", &session), told))
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct ExamOf {
    pat_num: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Named {
    #[serde(default)]
    title: String,
    f_name: String,
    #[serde(default)]
    middle_i: String,
    l_name: String,
    birthdate: Option<String>,
    clinic_num: Option<i64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct ClinicName {
    description: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Definition {
    item_order: i32,
    item_color: i32,
}

/// Where a patient is read for a paper: with the whole birth date, also for a person from whom the screen hides it. The API writes the line in the audit trail then.
fn whole_patient(patient: i64) -> String {
    format!("/patients/{patient}?ForPrint=true")
}

/// A perio exam beside the earlier ones, as its chart shows it.
async fn perio_exam(State(app): Shared, Path(exam): Path<i64>, RawQuery(query): RawQuery, headers: HeaderMap) -> Result<Response, Refusal> {
    const PREFERENCES: &str = "/preferences?PrefNames=PracticeTitle&PrefNames=PerioRedProb&PrefNames=PerioRedMGJ&PrefNames=PerioRedGing&PrefNames=PerioRedCAL\
                               &PrefNames=PerioRedFurc&PrefNames=PerioRedMob&PrefNames=PerioRedAttGing&PrefNames=PerioRecessionInsteadOfGM\
                               &PrefNames=UseInternationalToothNumbers";
    let session = asks(&app, &headers)?;
    let (mut with_previous, mut with_previous_probing) = (true, true);
    for (name, value) in given(query.as_deref()) {
        let value = value.parse().map_err(|_| bad("The address of a perio exam takes `true` or `false`."))?;
        match name {
            "Previous" => with_previous = value,
            "PreviousProbing" => with_previous_probing = value,
            _ => return Err(bad("The address of a perio exam takes `Previous` and `PreviousProbing`.")),
        }
    }
    let ask = async |path: &str| Ok::<_, Refusal>(whole(pass_on::read(&app, &session, path, None).await?).await?);
    let unread = |_| Refusal::from(Failure::Unreadable);

    let ExamOf { pat_num } = serde_json::from_slice(&ask(&format!("/perioexams/{exam}")).await?).map_err(unread)?;
    let chart = ask(&format!("/patients/{pat_num}/PerioChart")).await?;
    let person: Named = serde_json::from_slice(&ask(&whole_patient(pat_num)).await?).map_err(unread)?;
    let said: List<Preference> = serde_json::from_slice(&ask(PREFERENCES).await?).map_err(unread)?;
    let mut colors: List<Definition> = serde_json::from_slice(&ask("/definitions?Category=MiscColors").await?).map_err(unread)?;
    let value = |name: &str| said.items.iter().find(|one| one.pref_name == name).map_or("", |one| one.value_string.trim());
    let practice = match person.clinic_num.filter(|clinic| *clinic != 0) {
        Some(clinic) => serde_json::from_slice::<ClinicName>(&ask(&format!("/clinics/{clinic}")).await?).map_err(unread)?.description,
        None => value("PracticeTitle").to_owned(),
    };
    let today = day(practice::clock(&app, &session, &said.server_date_time).await?.get(..10));
    let name: Vec<_> =
        [&person.title, &person.f_name, &person.middle_i, &person.l_name].into_iter().filter(|part| !part.is_empty()).cloned().collect();
    let birthdate =
        person.birthdate.as_deref().filter(|date| *date >= "1880").map_or_else(String::new, |date| format!(" (DOB: {})", day(Some(date))));
    let patient = name.join(" ") + &birthdate;

    // Their places among the practice's colors, hidden ones counted, say what they are for (`DefCatMiscColors`).
    colors.items.sort_by_key(|one| one.item_order);
    let color = |at: usize, usual: Color| colors.items.get(at).map_or(usual, |one| filled::color_of(one.item_color));
    let (red, orange) = (Color(240, 20, 20), Color(255, 160, 0));
    let limit = |name: &str| value(name).parse::<i32>().ok();
    let usual = |name: &str| limit(name).unwrap_or(0);
    let choices = Choices {
        limits: Limits {
            probing: usual("PerioRedProb"),
            mgj: usual("PerioRedMGJ"),
            margin: usual("PerioRedGing"),
            cal: usual("PerioRedCAL"),
            furcation: usual("PerioRedFurc"),
            mobility: usual("PerioRedMob"),
            attached: limit("PerioRedAttGing"),
        },
        uses_recession: value("PerioRecessionInsteadOfGM") == "1",
        numbering: usual("UseInternationalToothNumbers"),
        colors: [color(4, red), color(5, orange), color(1, red), color(2, orange)],
        with_previous,
        with_previous_probing,
    };
    let chart = serde_json::from_slice(&chart).map_err(unread)?;
    let gone = || Refusal::new(StatusCode::NOT_FOUND, "not_found", "This perio exam isn't there any more.");
    let page = perio::fill(&chart, exam, &choices, [practice, patient, today]).ok_or_else(gone)?;
    // All that decides how it looks is in the page, and all of that in this.
    let mark = mark_of(format!("{page:?}").as_bytes());
    if is_held(&headers, &mark) {
        return Ok(shown(None, mark, "perio exam as PDF", &session));
    }
    let pdf = app.papers.draw("Perio exam", move |fonts| Ok(vec![perio_page(&page, fonts)?])).await?;
    Ok(shown(Some(pdf.into()), mark, "perio exam as PDF", &session))
}

/// The words for what an electronic form has by its number only. Empty: it isn't there any more, as in the Windows app.
async fn name_of(app: &App, session: &Session, named: ByNumber) -> Result<String, Refusal> {
    let ask = async |path: String| -> Result<Value, Refusal> {
        match whole(pass_on::read(app, session, &path, None).await?).await {
            Ok(answer) => Ok(serde_json::from_slice(&answer).map_err(|_| Failure::Unreadable)?),
            Err(Failure::Refused(problem)) if problem.status == 404 => Ok(Value::Null),
            Err(why) => Err(why.into()),
        }
    };
    let person = async |number: &Value| -> Result<String, Refusal> {
        let Some(number) = number.as_i64().filter(|number| *number > 0) else { return Ok(String::new()) };
        let person = ask(format!("/patients/{number}")).await?;
        let word = |name: &str| person[name].as_str().unwrap_or_default().to_owned();
        Ok(format!("{} {}", word("FName"), word("LName")).trim().to_owned())
    };
    match named {
        ByNumber::Person(number) => person(&number.into()).await,
        ByNumber::Insurance(number) => {
            let held = ask(format!("/inssubs/{number}")).await?;
            let Some(plan) = held["PlanNum"].as_i64() else { return Ok(String::new()) };
            let carrier = match ask(format!("/insplans/{plan}")).await?["CarrierNum"].as_i64() {
                Some(carrier) => ask(format!("/carriers/{carrier}")).await?["CarrierName"].as_str().unwrap_or_default().to_owned(),
                None => String::new(),
            };
            Ok(format!("{carrier} (subscriber: {})", person(&held["Subscriber"]).await?))
        }
        ByNumber::Pending(number) => {
            let waits = ask(format!("/inspendings/{number}")).await?;
            let Some(carrier) = waits["CarrierName"].as_str() else { return Ok(String::new()) };
            Ok(format!("{carrier} (subscriber: {}) (pending)", person(&waits["PatNumSubscriber"]).await?))
        }
    }
}

/// An electronic form as it is stored, with the questions that show with its answers.
async fn eform_paper(State(app): Shared, Path(form): Path<i64>, headers: HeaderMap) -> Result<Response, Refusal> {
    const PREFERENCES: &str = "/preferences?PrefNames=EformsSpaceBelowEachField&PrefNames=EformsSpaceToRightEachField";
    let session = asks(&app, &headers)?;
    let answer = whole(pass_on::read(&app, &session, &format!("/eforms/{form}/Whole"), None).await?).await?;
    let form: eform::Whole = serde_json::from_slice(&answer).map_err(|_| Failure::Unreadable)?;
    let said: List<Preference> = api_client::read_json(pass_on::read(&app, &session, PREFERENCES, None).await?).await?;
    let space = |name: &str| said.items.iter().find(|one| one.pref_name == name).and_then(|one| one.value_string.trim().parse::<f64>().ok());
    let space = |name: &str| space(name).filter(|space| (0.0..=500.0).contains(space)).unwrap_or(10.0);
    let mut names = HashMap::new();
    for named in form.named() {
        if let Entry::Vacant(place) = names.entry(named) {
            place.insert(name_of(&app, &session, named).await?);
        }
    }
    let clock = practice::clock(&app, &session, &said.server_date_time).await?;
    let today = clock.get(..10).unwrap_or_default();
    let paper = form.paper(&eform::Around { today, space: (space("EformsSpaceBelowEachField"), space("EformsSpaceToRightEachField")), names })?;
    // All that decides how it looks is in it.
    let mark = mark_of(format!("{paper:?}").as_bytes());
    if is_held(&headers, &mark) {
        return Ok(shown(None, mark, "eForm as PDF", &session));
    }
    let pdf = app.papers.draw("Form", move |fonts| form_pages(&paper, fonts)).await?;
    Ok(shown(Some(pdf.into()), mark, "eForm as PDF", &session))
}

/// Lists of `getReferenceData`.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Lists {
    items: Vec<OneList>,
    server_date_time: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct OneList {
    name: String,
    #[serde(default)]
    rows: Value,
}

/// The account of a patient or the whole family by date of service, as the Service Date View Window shows it.
async fn service_dates(State(app): Shared, Path(patient): Path<i64>, RawQuery(query): RawQuery, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = asks(&app, &headers)?;
    let (mut is_family, mut has_details) = (false, true);
    for (name, value) in given(query.as_deref()) {
        let value = value.parse().map_err(|_| bad("The address of the service dates takes `true` or `false`."))?;
        match name {
            "Family" => is_family = value,
            "Details" => has_details = value,
            _ => return Err(bad("The address of the service dates takes `Family` and `Details`.")),
        }
    }
    let unread = |_| Refusal::from(Failure::Unreadable);
    // Whoever asks has the account on the screen, so this is no second opening of it.
    let account = format!("/accountmodules/{patient}?IsFamily={is_family}&Entries=false&Parts=ServiceDateView");
    let account = whole(pass_on::read_again(&app, &session, &account).await?).await?;
    let account: service_dates::Account = serde_json::from_slice(&account).map_err(unread)?;
    let lists = whole(pass_on::read(&app, &session, "/referencedata?Lists=Clinics,DisplayFields,Prefs,Providers", None).await?).await?;
    let mut lists: Lists = serde_json::from_slice(&lists).map_err(unread)?;
    let today = practice::clock(&app, &session, &lists.server_date_time).await?;

    let mut rows = |name: &str| lists.items.iter_mut().find(|one| one.name == name).map(|one| one.rows.take()).ok_or(Failure::Unreadable);
    let (clinics, fields, preferences, providers) = (rows("Clinics")?, rows("DisplayFields")?, rows("Prefs")?, rows("Providers")?);
    let find = |rows: &Value, key: &str, value: Value| rows.as_array().and_then(|rows| rows.iter().find(|row| row[key] == value).cloned());
    let text = |row: Option<Value>, name: &str| row.and_then(|row| row[name].as_str().map(str::to_owned)).unwrap_or_default();
    let preference = |name: &str| text(find(&preferences, "PrefName", name.into()), "ValueString");
    let choices = service_dates::Choices {
        fields: serde_json::from_value(fields).map_err(unread)?,
        has_clinics: preference("EasyNoClinics") != "1",
        numbering: preference("UseInternationalToothNumbers").trim().parse().unwrap_or(0),
        has_details,
        today: today.get(..10).unwrap_or_default(),
        provider: &|number| text(find(&providers, "ProvNum", number.into()), "Abbr"),
        clinic: &|number| text(find(&clinics, "ClinicNum", number.into()), "Abbr"),
    };
    let layout = service_dates::fill(&account, choices).ok_or_else(|| unable("nothing_to_print", "This account has no entries."))?;
    // All that decides how it looks is in the layout.
    let mark = mark_of(format!("{layout:?}").as_bytes());
    if is_held(&headers, &mark) {
        return Ok(shown(None, mark, "service dates as PDF", &session));
    }
    let pdf = app.papers.draw("Service Date View", move |fonts| pages(&layout, fonts)).await?;
    Ok(shown(Some(pdf.into()), mark, "service dates as PDF", &session))
}

/// The pictures of claim forms, and their bytes for the paper's mark.
async fn on_forms(
    app: &App,
    session: &Session,
    wanted: impl FnOnce() -> Result<Vec<Wanted>, Refusal>,
    are_left_out: bool,
) -> Result<(Pictures, Vec<u8>), Refusal> {
    if are_left_out {
        return Ok((Pictures { are_left_out, ..Pictures::default() }, Vec::new()));
    }
    let needed = Needed { pictures: wanted()?, clinic: 0, stored: None, tooth_chart: None, has_legend: false };
    pictures::fetch(app, session, needed).await
}

/// A claim form for who sets it up: really drawn, with the names of its items in place of a claim's texts. Or a blank one, to be filled in by hand.
async fn claim_form(State(app): Shared, Path(form): Path<i64>, RawQuery(query): RawQuery, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = asks(&app, &headers)?;
    let (mut are_left_out, mut is_blank) = (false, false);
    for one in given(query.as_deref()) {
        match one {
            ("Pictures", is @ ("true" | "false")) => are_left_out = is == "false",
            ("Blank", is @ ("true" | "false")) => is_blank = is == "true",
            _ => return Err(bad("The address of a claim form takes `Blank` and `Pictures`, each `true` or `false`.")),
        }
    }
    let answer = whole(pass_on::read(&app, &session, &format!("/claimforms/{form}/Whole"), None).await?).await?;
    let form: Form = serde_json::from_slice(&answer).map_err(|_| Failure::Unreadable)?;
    let (pictures, bytes) = on_forms(&app, &session, || form.pictures(), are_left_out).await?;
    let kind: &[u8] = if is_blank { b"blank" } else { b"preview" };
    let mark = mark_of(&[&answer[..], kind, if are_left_out { b" without" } else { b"" }, &bytes].concat());
    if is_held(&headers, &mark) {
        return Ok(shown(None, mark, "claim form as PDF", &session));
    }
    let (form, texts) = if is_blank { form.blank(&pictures)? } else { form.preview(&pictures)? };
    let others = app.papers.replaced(std::slice::from_ref(&form.font));
    let pdf = app.papers.draw(if is_blank { "Claim form" } else { "Claim form, a preview" }, move |fonts| claim_pages(&form, &texts, fonts)).await?;
    Ok(with_other_fonts(shown(Some(pdf.into()), mark, "claim form as PDF", &session), others))
}

/// The same for a sheet's layout that is stored.
async fn sheet_layout(State(app): Shared, Path(layout): Path<i64>, RawQuery(query): RawQuery, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = asks(&app, &headers)?;
    let answer = whole(pass_on::read(&app, &session, &format!("/sheetdefs/{layout}/Whole"), None).await?).await?;
    let layout = serde_json::from_slice(&answer).map_err(|_| Failure::Unreadable)?;
    previewed(&app, &session, (layout, &answer), query.as_deref(), &headers).await
}

/// And for one that somebody is changing, as the page has it now. Nothing is stored by it, and it has nothing of a patient.
async fn unsaved_layout(State(app): Shared, RawQuery(query): RawQuery, headers: HeaderMap, Json(layout): Json<Value>) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::POST, &headers)?;
    pass_on::touch(&session, &headers);
    let sent = layout.to_string();
    let layout = serde_json::from_value(layout).map_err(|_| bad("The layout is `SheetDef` and `Fields`, each with its place and size."))?;
    previewed(&app, &session, (layout, sent.as_bytes()), query.as_deref(), &headers).await
}

/// A layout as it prints, in one language: the one that the address names, or that of the fields without any. With the bytes that it was read from, for the
/// paper's mark.
async fn previewed(
    app: &App,
    session: &Session,
    (LayoutWhole { sheet_def, fields }, read): (LayoutWhole, &[u8]),
    query: Option<&str>,
    headers: &HeaderMap,
) -> Result<Response, Refusal> {
    let (mut are_left_out, mut language) = (false, "");
    for (name, value) in given(query) {
        match (name, value) {
            ("Pictures", "false") => are_left_out = true,
            ("Pictures", "true") => {}
            ("Language", value) if value.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-') => language = value,
            _ => return Err(bad("The address of a layout takes `Language` and `Pictures`.")),
        }
    }
    let chosen = Chosen { without_pictures: are_left_out, may_cut: true };
    let fields = fields.into_iter().filter(|field| field.language == language).flat_map(filled::Filled::preview).collect();
    let LaidOut { layout, pictures, told, .. } = laid_out(app, session, FilledSheet::new(sheet_def, fields), chosen, None).await?;
    let mark = mark_of(&[read, language.as_bytes(), &pictures, b"preview"].concat());
    if is_held(headers, &mark) {
        return Ok(telling(shown(None, mark, "sheet layout as PDF", session), told));
    }
    let pdf = app.papers.draw("Sheet layout, a preview", move |fonts| pages(&layout, fonts)).await?;
    Ok(telling(shown(Some(pdf.into()), mark, "sheet layout as PDF", session), told))
}

/// The patient, with the whole birth date, which a paper has for everybody (docs/decisions.md, 33). None: an older API that hides it from this person.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct OfChart {
    f_name: String,
    l_name: String,
    birthdate: Option<String>,
    #[serde(default)]
    ward: String,
}

/// The chart once more, as it is stored now: all its entries, or without the older ones if somebody goes on without them.
async fn stored_chart(app: &App, session: &Session, wanted: &chart::Wanted) -> Result<(chart::Stored, Option<String>), Refusal> {
    /// Each answer has a thousand entries or more.
    const MOST_ANSWERS: usize = 60;
    let filter = wanted.filter.as_ref();
    let (audit, super_family) = (filter.is_some_and(|one| one.audit), filter.is_some_and(|one| one.super_family));
    let address = format!("/chartmodules/{}?Parts=ProgressNotes&Audit={audit}&SuperFamilyCommlogs={super_family}", wanted.pat_num);
    let (mut answers, mut next): (Vec<Value>, Option<String>) = (Vec::new(), None);
    loop {
        let before = next.as_deref().map(|day| format!("&NotesBefore={day}")).unwrap_or_default();
        let answer = whole(pass_on::read_again(app, session, &format!("{address}{before}")).await?).await?;
        let answer: Value = serde_json::from_slice(&answer).map_err(|_| Failure::Unreadable)?;
        let older = answer["NotesNext"].as_str().and_then(|day| day.get(..10)).map(str::to_owned);
        answers.push(answer);
        // A day that doesn't go back would go on for ever.
        let goes_back = older.is_some() && (next.is_none() || older < next);
        next = older;
        if next.is_none() || wanted.older_from.is_some() {
            break;
        }
        if !goes_back || answers.len() >= MOST_ANSWERS {
            return Err(Failure::Unreadable.into());
        }
    }
    let kinds: Value = api_client::read_json(pass_on::read(app, session, "/definitions?Category=CommLogTypes", None).await?).await?;
    let kinds = kinds["Items"].as_array().cloned().unwrap_or_default();
    Ok((chart::Stored::new(answers, &kinds).ok_or(Failure::Unreadable)?, next))
}

/// Writes the line in the audit trail. Without it there is no paper.
async fn enter(app: &App, session: &Session, line: &Value) -> Result<(), Refusal> {
    let (line, key) = (&line.to_string(), &random::<16>());
    let tell = |token: Arc<str>| async move {
        let request = Request::post("/").header(header::CONTENT_TYPE, "application/json").header("idempotency-key", key);
        let request = request.body(Full::from(line.clone())).map_err(|_| Failure::Unreadable)?;
        let answer = app.api.send(request, "/audit/trail/Printing", Some(&token)).await?;
        if answer.status().is_success() { Ok(()) } else { Err(api_client::read_json::<Value>(answer).await.err().unwrap_or(Failure::Unreadable)) }
    };
    Ok(session.ask(&app.api, tell).await?)
}

/// The progress notes, or the day report for a hospital. The entries come from the page, as they stand on the screen, and are compared with what is stored; all
/// around them comes from here. What is printed leaves its trace before anybody has the paper.
async fn chart_paper(State(app): Shared, headers: HeaderMap, Json(wanted): Json<chart::Wanted>) -> Result<Response, Refusal> {
    const PREFERENCES: &str =
        "/preferences?PrefNames=PracticeTitle&PrefNames=EasyHideHospitals&PrefNames=UseInternationalToothNumbers&PrefNames=EasyNoClinics";
    let session = guard::from_page(&app, &Method::POST, &headers)?;
    pass_on::touch(&session, &headers);
    wanted.check()?;
    let (patient, is_report) = (wanted.pat_num, wanted.kind == chart::Kind::HospitalDayReport);
    let (stored, older_from) = stored_chart(&app, &session, &wanted).await?;
    let said: List<Preference> = api_client::read_json(pass_on::read(&app, &session, PREFERENCES, None).await?).await?;
    let value = |name: &str| said.items.iter().find(|one| one.pref_name == name).map_or("", |one| one.value_string.trim());
    let hides_hospitals = value("EasyHideHospitals") == "1";
    if is_report && hides_hospitals {
        return Err(unable("nothing_to_print", "This practice doesn't use the day report for hospitals."));
    }
    let (without_picture, filter, of_day) = (wanted.without_picture, wanted.filter.clone(), wanted.day.clone());
    let chart::Compared { columns, rows, left_out, clinic } = wanted.compare(&stored, matches!(value("UseInternationalToothNumbers"), "" | "0"))?;
    // Only now, as the API may write a line in the audit trail for the birth date.
    let of_patient = if is_report { whole_patient(patient) } else { format!("/patients/{patient}") };
    let person: OfChart = api_client::read_json(pass_on::read_again(&app, &session, &of_patient).await?).await?;

    let clock = practice::clock(&app, &session, &said.server_date_time).await?;
    let now = filled::moment(&clock).ok_or(Failure::Unreadable)?;
    let (today, name) = (day(clock.get(..10)), format!("{} {}", person.f_name, person.l_name));
    let (title, kind, head, about) = if is_report {
        // Where the work was done, which need not be the patient's own clinic.
        let practice = match clinic.filter(|_| value("EasyNoClinics") == "0") {
            Some(clinic) => {
                api_client::read_json::<ClinicName>(pass_on::read(&app, &session, &format!("/clinics/{clinic}"), None).await?).await?.description
            }
            None => value("PracticeTitle").to_owned(),
        };
        let birthdate = person.birthdate.as_deref().map_or_else(|| "not shown".into(), |date| day(Some(date)));
        let lines = [practice, name, format!("Birthdate: {birthdate}"), format!("Printed: {today}"), format!("Ward: {}", person.ward)];
        let picture = if without_picture { None } else { pictures::of_patient(&app, &session, patient).await? };
        let mut about = vec![format!("Day: {}", day(of_day.as_deref())), "All completed procedures of this day".to_owned()];
        if without_picture {
            about.push("Without the patient's picture".into());
        }
        ("Day report for hospital", "HospitalDayReport", ChartHead::FirstPage { lines: lines.into(), picture }, about)
    } else {
        let initial = person.f_name.chars().next().map(|first| format!("{first}. ")).unwrap_or_default();
        let head =
            ChartHead::EveryPage { day: today, patient: format!("{name} - {patient}"), shorter: format!("{initial}{} - {patient}", person.l_name) };
        let about = filter.unwrap_or_default().lines(rows.len(), left_out, older_from.as_deref());
        ("Progress notes", "ProgressNotes", head, about)
    };
    let signature = (!hides_hospitals).then(|| if is_report { "Signature____" } else { "Signature____ Date____" }.to_owned());
    let (number, count) = (random::<4>().to_uppercase(), rows.len());
    let foot = format!("Printed {now} by {}, as shown on the screen. Print {number}", session.user.user_name);
    let paper = ChartPaper { title: "Chart Progress Notes".into(), head, about, columns, rows, signature, foot };
    let pdf = app.papers.draw(title, move |fonts| chart_pages(&paper, fonts)).await?;

    enter(&app, &session, &json!({ "Kind": kind, "Action": "Previewed", "PatNum": patient })).await?;
    let check = ring::digest::digest(&SHA256, &pdf).as_ref().iter().fold(String::new(), |mut text, byte| {
        let _ = write!(text, "{byte:02x}");
        text
    });
    log::line(&json!({ "what": "a chart on paper", "kind": kind, "print": number, "check": check, "entries": count, "user": session.user.user_num }));
    Ok(shown(Some(pdf.into()), mark_of(check.as_bytes()), "chart as PDF", &session))
}

/// What a person has chosen for a paper, after they were told what would be missing. It never happens by itself.
#[derive(Clone, Copy, Default)]
struct Chosen {
    without_pictures: bool,
    /// Texts may end at the foot of their fields.
    may_cut: bool,
}

impl Chosen {
    /// From the address of a paper that has no other question in it.
    fn from(query: Option<&str>) -> Result<Self, Refusal> {
        let mut chosen = Self::default();
        for one in given(query) {
            match one {
                ("Pictures", is @ ("true" | "false")) => chosen.without_pictures = is == "false",
                ("Cut", is @ ("true" | "false")) => chosen.may_cut = is == "true",
                _ => return Err(bad("The address of this paper takes `Pictures` and `Cut`, each `true` or `false`.")),
            }
        }
        Ok(chosen)
    }

    /// For the paper's mark: one that is held in the page isn't taken for one that somebody hasn't agreed to.
    fn mark(self) -> &'static [u8] {
        if self.may_cut { b"cut" } else { b"" }
    }
}

/// A sheet with its pictures in their places.
struct LaidOut {
    sheet: FilledSheet,
    found: Pictures,
    layout: Layout,
    /// Their bytes, for the paper's mark.
    pictures: Vec<u8>,
    told: Told,
}

/// What is otherwise on a paper than its layout asks for. The page says it before anybody prints.
struct Told {
    /// So many of its pictures aren't in the practice's store any more.
    missing: usize,
    /// The fonts that nobody here has, and that are drawn with another one.
    fonts: Vec<String>,
}

fn telling(mut answer: Response, Told { missing, fonts }: Told) -> Response {
    if missing > 0 {
        answer.headers_mut().insert("openpms-missing-pictures", missing.into());
    }
    with_other_fonts(answer, fonts)
}

fn with_other_fonts(mut answer: Response, fonts: Vec<String>) -> Response {
    if let (false, Some(names)) = (fonts.is_empty(), plain(&json!(fonts))) {
        answer.headers_mut().insert("openpms-other-fonts", names);
    }
    answer
}

/// For a header, which takes plain letters only. Any other is a question mark there: without it all the rest would be lost.
fn plain(words: &Value) -> Option<HeaderValue> {
    let words: String = words.to_string().chars().map(|c| if c.is_ascii() && !c.is_ascii_control() { c } else { '?' }).collect();
    HeaderValue::try_from(words).ok()
}

/// Where a text has no room: of the patient's name titles and middle names give way then, so that the last one is never what is missing.
async fn keep_last_name(app: &App, session: &Session, sheet: &mut FilledSheet, patient: Option<i64>) -> Result<(), Refusal> {
    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    struct Person {
        l_name: String,
    }
    let last = match patient {
        Some(patient) => api_client::read_json::<Person>(pass_on::read(app, session, &format!("/patients/{patient}"), None).await?).await?.l_name,
        None => String::new(),
    };
    sheet.keep_last_name(&last);
    Ok(())
}

/// Fetches the pictures of a sheet and lays it out.
async fn laid_out(app: &App, session: &Session, sheet: FilledSheet, chosen: Chosen, chart: Option<&str>) -> Result<LaidOut, Refusal> {
    let Chosen { without_pictures: are_left_out, may_cut } = chosen;
    let (pictures, bytes) = if are_left_out {
        (Pictures { are_left_out, ..Pictures::default() }, b"without".to_vec())
    } else {
        let needed = Needed {
            pictures: sheet.pictures(),
            clinic: sheet.clinic(),
            stored: sheet.number(),
            tooth_chart: chart.filter(|_| sheet.has_tooth_chart()),
            has_legend: sheet.has_legend(),
        };
        pictures::fetch(app, session, needed).await?
    };
    let missing = sheet.pictures().into_iter().filter(|one| pictures.lacks(Some(one.clone()))).count();
    let layout = sheet.clone().layout(&pictures, may_cut)?;
    let fonts = app.papers.replaced(&layout.fonts());
    Ok(LaidOut { sheet, found: pictures, layout, pictures: bytes, told: Told { missing, fonts } })
}

/// Draws a sheet. Before somebody is asked about a text without room, the sheet is looked at once more with the patient's last name: it tells a name in the layout's own
/// words from others, and whether there is a paper at all once somebody agrees.
async fn draw_sheet(
    app: &App,
    session: &Session,
    title: &'static str,
    (mut sheet, found, layout): (FilledSheet, Pictures, Layout),
    patient: Option<i64>,
) -> Result<Vec<u8>, Refusal> {
    let refused = match app.papers.draw(title, move |fonts| pages(&layout, fonts)).await {
        Err(refusal) if refusal.is("paper_cut") => refusal,
        other => return other,
    };
    if keep_last_name(app, session, &mut sheet, patient).await.is_err() {
        return Err(refused);
    }
    let layout = sheet.layout(&found, false)?;
    app.papers.draw(title, move |fonts| pages(&layout, fonts)).await
}

/// Of `getTreatPlan`.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Plan {
    #[serde(default)]
    signature: String,
    #[serde(default)]
    signature_practice: String,
    date_t_signed: Option<String>,
    date_t_practice_signed: Option<String>,
    document: Option<FiledCopy>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct FiledCopy {
    doc_num: i64,
    /// None: it can't be told just now.
    is_file_there: Option<bool>,
}

/// A signed plan isn't made anew: its rows would be those that were signed, but the address, the benefits and the layout would be today's. Its paper is the copy
/// that was filed when it was signed.
async fn is_not_signed(app: &App, session: &Session, plan: i64) -> Result<(), Refusal> {
    let plan = whole(pass_on::read(app, session, &format!("/treatplans/{plan}"), None).await?).await?;
    let plan: Plan = serde_json::from_slice(&plan).map_err(|_| Failure::Unreadable)?;
    let is_signed =
        !plan.signature.is_empty() || !plan.signature_practice.is_empty() || plan.date_t_signed.is_some() || plan.date_t_practice_signed.is_some();
    if !is_signed {
        return Ok(());
    }
    let copy = plan.document.filter(|copy| copy.is_file_there != Some(false)).map(|copy| copy.doc_num);
    let title = match copy {
        Some(_) => "This treatment plan is signed. The copy that was filed then is its paper.",
        None => {
            "This treatment plan is signed, and no copy of it was filed. A paper made now would have today's address and benefits, not those that were signed."
        }
    };
    Err(Refusal::new(StatusCode::CONFLICT, "treat_plan_signed", title).with("DocNum", copy))
}

/// The kinds of stored sheets whose paper isn't their fields alone: their own windows print them.
const OF_OTHER_WINDOWS: [&str; 9] =
    ["Statement", "PaymentPlan", "TreatmentPlan", "DepositSlip", "MedLabResults", "ERA", "ERAGridHeader", "Check", "PatientDashboardWidget"];

/// A sheet as it is stored: what was typed, ticked, drawn and signed. Nothing is filled from the records.
async fn stored_sheet(State(app): Shared, Path(number): Path<i64>, RawQuery(query): RawQuery, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = asks(&app, &headers)?;
    let chosen = Chosen::from(query.as_deref())?;
    let answer = whole(pass_on::read(&app, &session, &format!("/sheets/{number}/Whole"), None).await?).await?;
    let mut sheet: FilledSheet = serde_json::from_slice(&answer).map_err(|_| Failure::Unreadable)?;
    let conflict = |code, title: &str| Refusal::new(StatusCode::CONFLICT, code, title);
    if sheet.is_deleted() {
        return Err(conflict("sheet_deleted", "This sheet was deleted. Restore it first."));
    }
    if let Some(copy) = sheet.filed_as() {
        let title = "This letter was filed as a PDF, and that is its paper.";
        return Err(conflict("sheet_filed", title).with("DocNum", Some(copy)));
    }
    if OF_OTHER_WINDOWS.contains(&sheet.kind()) {
        return Err(unable("paper_layout", "This kind of sheet is printed from its own page."));
    }
    let patient = sheet.patient();
    if chosen.may_cut {
        keep_last_name(&app, &session, &mut sheet, patient).await?;
    }
    let LaidOut { sheet, found, layout, pictures, told } = laid_out(&app, &session, sheet, chosen, None).await?;
    let mark = mark_of(&[&answer[..], &pictures, chosen.mark()].concat());
    if is_held(&headers, &mark) {
        return Ok(telling(shown(None, mark, "stored sheet as PDF", &session), told));
    }
    let pdf = draw_sheet(&app, &session, "Sheet", (sheet, found, layout), patient).await?;
    Ok(telling(shown(Some(pdf.into()), mark, "stored sheet as PDF", &session), told))
}

/// Who has made the signatures of a letter, one for each, and what an electronic one says, as the Windows app writes it (`SignatureBoxWrapper.butESign_Click`). The page
/// only says which person it is, and when the button was pressed: at most a day ago, as the same letter may be drawn more than once.
async fn who_signed(app: &App, session: &Session, typed: &Typed) -> Result<Vec<SignedBy>, Refusal> {
    const PREFERENCES: &str = "/preferences?PrefNames=EasyHideDentalSchools";
    const DAY: i64 = 24 * 60 * 60 * 1000;
    const AHEAD: i64 = 2 * 60 * 1000;
    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    struct Me {
        user: Linked,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    struct Linked {
        prov_num: Option<i64>,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    struct Provider {
        abbr: String,
        l_name: String,
        f_name: String,
        #[serde(default)]
        is_hidden: bool,
    }
    let mut people = Vec::with_capacity(typed.signatures.len());
    for signing in &typed.signatures {
        let other = signing.signer_id.as_ref().map(|id| signers::find(session, id.as_bytes())).transpose()?;
        let (me, user): (Me, _) = match &other {
            Some((_, token, user)) => (app.api.get_by_itself(token, "/auth/me").await?, user),
            None => (api_client::read_json(pass_on::read(app, session, "/auth/me", None).await?).await?, &session.user),
        };
        let provider = me.user.prov_num.filter(|number| *number > 0);
        let mut by = SignedBy {
            user_num: user.user_num,
            user_name: user.user_name.clone(),
            is_provider: provider.is_some(),
            is_other: other.is_some(),
            digital: None,
        };
        if signing.digital {
            let said: List<Preference> = api_client::read_json(pass_on::read(app, session, PREFERENCES, None).await?).await?;
            let now = utc::read(&said.server_date_time).ok_or(Failure::Unreadable)?;
            let at = signing.digital_at.as_deref().map_or(Some(now), utc::read).filter(|at| (now - DAY..=now + AHEAD).contains(at));
            let at = at.ok_or_else(|| bad("`DigitalAt` is a time of the last day."))?;
            let clock = practice::zone(app, session).await?.clock(at).ok_or(Failure::Unreadable)?;
            let who = match provider {
                Some(number) => {
                    let one: Provider = api_client::read_json(pass_on::read(app, session, &format!("/providers/{number}"), None).await?).await?;
                    let has_schools = said.items.iter().any(|one| one.pref_name == "EasyHideDentalSchools" && one.value_string == "0");
                    let short = if has_schools { number.to_string() } else { one.abbr };
                    format!("{short}- {}, {}{}", one.l_name, one.f_name, if one.is_hidden { " (hidden)" } else { "" })
                }
                None => format!("{} (UserNum:{})", user.user_name, user.user_num),
            };
            let when = filled::moment(&clock).ok_or(Failure::Unreadable)?;
            by.digital = Some((format!("Digitally Signed by {who}\r\nDate Signed: {when}"), clock));
        }
        people.push(by);
    }
    Ok(people)
}

/// Any sheet that the API fills anew: labels, letters, slips, and the paper of a treatment plan. What it is about can be a text of somebody's, so it stands in the
/// body and not in the address. It changes nothing.
async fn sheet(
    State(app): Shared,
    RawQuery(query): RawQuery,
    headers: HeaderMap,
    Json(wanted): Json<Map<String, Value>>,
) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::POST, &headers)?;
    pass_on::touch(&session, &headers);
    let chosen = Chosen::from(query.as_deref())?;
    let mut wanted = wanted;
    // The page's own, which the API doesn't know.
    let chart = match wanted.remove("ToothChartPicture") {
        None | Some(Value::Null) => None,
        Some(Value::String(chart)) => Some(chart),
        Some(_) => return Err(bad("`ToothChartPicture` is a PNG in Base64.")),
    };
    let typed = wanted.remove("Typed").filter(|typed| !typed.is_null());
    let about = typed.as_ref().map(Value::to_string).unwrap_or_default();
    let typed: Option<Typed> = typed.map(serde_json::from_value).transpose().map_err(|_| bad("`Typed` has `Fields`, `Grids` and `Signatures`."))?;
    if let Some(plan) = wanted.get("TreatPlanNum").and_then(Value::as_i64) {
        is_not_signed(&app, &session, plan).await?;
    }
    let patient = wanted.get("PatNum").and_then(Value::as_i64).filter(|number| *number > 0);
    let built_in = wanted.get("BuiltIn").and_then(Value::as_str).map(str::to_owned);
    let answer = filled(&app, &session, "/sheets/Fill", &wanted.into()).await?;
    let mut sheet: FilledSheet = serde_json::from_slice(&answer).map_err(|_| Failure::Unreadable)?;
    if let Some(built_in) = built_in {
        sheet.put_in_place(&built_in);
    }
    if let Some(typed) = typed {
        let answer: Value = serde_json::from_slice(&answer).map_err(|_| Failure::Unreadable)?;
        let people = who_signed(&app, &session, &typed).await?;
        sheet.take(typed, &answer["Grids"], people)?;
    }
    let patient = sheet.patient().or(patient);
    if chosen.may_cut {
        keep_last_name(&app, &session, &mut sheet, patient).await?;
    }
    let has_chart = chart.is_some() && sheet.has_tooth_chart() && !chosen.without_pictures;
    let title = if has_chart { "Sheet with a tooth chart drawn by the page" } else { "Sheet" };
    let LaidOut { sheet, found, layout, pictures, told } = laid_out(&app, &session, sheet, chosen, chart.as_deref()).await?;
    let pdf = draw_sheet(&app, &session, title, (sheet, found, layout), patient).await?;
    let mark = mark_of(&[&answer[..], &pictures, about.as_bytes(), chosen.mark()].concat());
    Ok(telling(shown(Some(pdf.into()), mark, "sheet as PDF", &session), told))
}

#[cfg(test)]
mod tests;
