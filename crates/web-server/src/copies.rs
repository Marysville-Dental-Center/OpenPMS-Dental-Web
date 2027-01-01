// SPDX-License-Identifier: AGPL-3.0-or-later
//! The copy of the schedule, to read while the API or the database is away (docs/pages/schedule-copy.md). Each person who is signed in has their own, made in their name every
//! 15 minutes. Each look at it is written down, and told to the API when it is back.

mod kept;
mod made;

use crate::{
    App,
    guard::{self, Done},
    log,
    refusal::Refusal,
    sessions::{Session, random},
    utc::{self, utc},
};
use api_client::{CopyUse, Failure};
use axum::{
    Json, Router,
    body::Bytes,
    extract::{Path, State},
    http::{HeaderMap, Method, Request, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use http_body_util::Full;
use kept::{Kept, Untold};
use made::{Copy, Made};
use serde_json::json;
use std::{
    collections::HashMap,
    io,
    path::PathBuf,
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant},
};
use tokio::time::{sleep, timeout};

/// Between two looks whether something is due.
const LOOK: Duration = Duration::from_secs(20);
/// After signing in, so that the first page comes first.
const FIRST: Duration = Duration::from_secs(20);
/// When the API didn't answer.
const AGAIN: Duration = Duration::from_secs(2 * 60);
/// When the API refused what it was told.
const REFUSED: Duration = Duration::from_secs(12 * 60 * 60);
/// Looks at the same day of the same copy within this time are one.
const ONE_USE: i64 = 10 * 60 * 1000;
/// After this time anybody who is signed in tells it.
const OTHERS_TELL: i64 = 7 * 24 * 60 * 60 * 1000;
/// So long one answer whether the API is there holds for everybody who has a copy open.
const HEARD: Duration = Duration::from_secs(15);
/// The page asks again by itself, so it isn't kept waiting for long.
const PATIENCE: Duration = Duration::from_secs(5);
/// So many patients the API takes in one use.
const MOST_PATIENTS: usize = 500;

/// Where the settings want them.
pub struct Place {
    pub folder: PathBuf,
    /// 32 bytes.
    pub key: Vec<u8>,
    /// Of which practice: the address of its API.
    pub practice: String,
    /// For shared computers: a copy is gone with its person's last session.
    pub end_with_session: bool,
}

pub struct Copies {
    /// None: this server keeps no copies.
    kept: Option<Kept>,
    end_with_session: bool,
    of: Mutex<HashMap<i64, Mine>>,
    /// The last look at a day, by person, copy and day.
    looked: Mutex<HashMap<(i64, String, String), i64>>,
    /// When a use may be told again that the API has refused.
    refused: Mutex<HashMap<String, Instant>>,
    /// When the API was asked last whether it is there, and whether it was. While one asks, the others wait for the same answer.
    heard: tokio::sync::Mutex<Option<(Instant, bool)>>,
}

/// What the server knows of a person's copy.
#[derive(Default)]
struct Mine {
    file: Option<PathBuf>,
    ends: i64,
    /// When the next one is due, and for which session that was worked out.
    due: Option<(String, Instant)>,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

impl Copies {
    pub fn none() -> Self {
        Self {
            kept: None,
            end_with_session: false,
            of: Mutex::default(),
            looked: Mutex::default(),
            refused: Mutex::default(),
            heard: tokio::sync::Mutex::default(),
        }
    }

    pub fn open(place: Place) -> io::Result<Self> {
        let kept = Kept::open(place.folder, &place.key, place.practice)?;
        let mut of: HashMap<i64, Mine> = HashMap::new();
        for (file, copy) in kept.copies() {
            let mine = Mine { file: Some(file), ends: copy.ends().unwrap_or_default(), due: None };
            // Two of one person can only be there after a fault. The one that lasts longer stays.
            let left = match of.get(&copy.user_num) {
                Some(other) if other.ends >= mine.ends => Some(mine),
                _ => of.insert(copy.user_num, mine),
            };
            left.and_then(|one| one.file).iter().for_each(|path| kept::gone(path));
        }
        Ok(Self { kept: Some(kept), end_with_session: place.end_with_session, of: Mutex::new(of), ..Self::none() })
    }

    /// This person's copy, if there is one and its days aren't over.
    fn copy(&self, user: i64) -> Option<Copy> {
        let file = lock(&self.of).get(&user).filter(|mine| mine.ends > utc::now())?.file.clone()?;
        self.kept.as_ref()?.copy(&file).filter(|copy| copy.user_num == user)
    }

    /// Whether the API answers and reaches its database. In the server's own name: nobody has to be signed in for it, and it names nobody.
    async fn is_back(&self, app: &App) -> bool {
        let mut heard = self.heard.lock().await;
        if let Some((at, is)) = *heard
            && at.elapsed() < HEARD
        {
            return is;
        }
        let asked = app.api.send(Request::new(Full::<Bytes>::default()), "/health", None);
        let is = matches!(timeout(PATIENCE, asked).await, Ok(Ok(answer)) if answer.status().is_success());
        *heard = Some((Instant::now(), is));
        is
    }

    fn throw_away(&self, user: i64) {
        if let Some(mine) = lock(&self.of).get_mut(&user) {
            mine.file.take().iter().for_each(|path| kept::gone(path));
        }
    }

    /// Writes down that somebody looked or prints. A look within ten minutes after another one is the same.
    fn used(&self, session: &Session, copy: &Copy, day: &made::Day, is: &str) {
        let Some(kept) = &self.kept else { return };
        let now = utc::now();
        if is == "Opened" {
            let mut looked = lock(&self.looked);
            looked.retain(|_, at| now - *at < ONE_USE);
            if looked.insert((copy.user_num, copy.read_at.clone(), day.date.clone()), now).is_some() {
                return;
            }
        }
        let mut patients: Vec<_> = day.rows.iter().map(|row| row.pat_num).filter(|number| *number > 0).collect();
        patients.sort_unstable();
        patients.dedup();
        let of = |pat_nums: &[u64]| CopyUse {
            is: is.to_owned(),
            used_at: utc(now),
            copied_at: copy.read_at.clone(),
            date: day.date.clone(),
            pat_nums: pat_nums.to_vec(),
            computer_name: session.web_app.clone(),
            copy_user_num: None,
        };
        // A day without anybody is a use too.
        let uses = if patients.is_empty() { vec![of(&[])] } else { patients.chunks(MOST_PATIENTS).map(of).collect() };
        // Somebody waits for the list, so it is shown nevertheless.
        if let Err(why) = kept.note(&Untold { user: copy.user_num, at: now, key: random::<16>(), uses }) {
            log::note("a use of a copy of the schedule is not written down", &why.to_string());
        }
    }

    /// Who needs a new copy now: one session for each person.
    fn due(&self, sessions: &[Arc<Session>]) -> Vec<Arc<Session>> {
        let mut of = lock(&self.of);
        let now = Instant::now();
        let mut due: HashMap<i64, Arc<Session>> = HashMap::new();
        for session in sessions {
            let mine = of.entry(session.user.user_num).or_default();
            let known =
                mine.due.as_ref().is_some_and(|(of, _)| sessions.iter().any(|one| one.id == *of && one.user.user_num == session.user.user_num));
            if !known {
                mine.due = Some((session.id.clone(), now + FIRST));
            }
            if mine.due.as_ref().is_some_and(|(of, at)| *of == session.id && *at <= now) {
                due.insert(session.user.user_num, Arc::clone(session));
            }
        }
        due.into_values().collect()
    }

    /// Makes one, in the name of this session.
    async fn renew(&self, app: &App, session: &Session) {
        let Some(kept) = &self.kept else { return };
        let user = session.user.user_num;
        let next = match made::make(app, session).await {
            Ok(Made::Copy(copy, wish)) => {
                let after = Duration::from_secs(wish.minutes * 60);
                // Signed out meanwhile on a shared computer: then none is left behind.
                if !(self.end_with_session && session.ended().is_some()) {
                    let old = lock(&self.of).get(&user).and_then(|mine| mine.file.clone());
                    match kept.keep(&copy, old.as_deref()) {
                        Ok(file) => {
                            let mut of = lock(&self.of);
                            let mine = of.entry(user).or_default();
                            (mine.file, mine.ends) = (Some(file), copy.ends().unwrap_or_default());
                        }
                        Err(why) => log::note("a copy of the schedule is not written", &why.to_string()),
                    }
                }
                // At once on a new day, and never later than wished.
                copy.next_day()
                    .map_or(after, |midnight| after.min(Duration::from_millis(u64::try_from(midnight - utc::now()).unwrap_or_default()) + LOOK))
            }
            Ok(Made::NotWanted) => {
                self.throw_away(user);
                AGAIN
            }
            // The one that is there stays, with its time.
            Err(Failure::Refused(problem)) if problem.status == 403 => {
                self.throw_away(user);
                AGAIN
            }
            Err(why) => {
                log::note("no copy of the schedule now", &format!("{why:?}").chars().take(200).collect::<String>());
                AGAIN
            }
        };
        if let Some(mine) = lock(&self.of).get_mut(&user) {
            mine.due = Some((session.id.clone(), Instant::now() + next));
        }
    }

    /// What is over, and what nobody may have any more.
    fn tidy(&self, sessions: &[Arc<Session>]) {
        let now = utc::now();
        let mut of = lock(&self.of);
        for (user, mine) in of.iter_mut() {
            let is_left = self.end_with_session && !sessions.iter().any(|session| session.user.user_num == *user);
            if mine.ends <= now || is_left {
                mine.file.take().iter().for_each(|path| kept::gone(path));
            }
        }
        of.retain(|user, mine| mine.file.is_some() || sessions.iter().any(|session| session.user.user_num == *user));
    }

    /// Tells the API of each use, by the person's own session, or after a week by anybody's.
    async fn tell(&self, app: &App, sessions: &[Arc<Session>]) {
        let Some(kept) = &self.kept else { return };
        for (file, mut one) in kept.untold() {
            if lock(&self.refused).get(&one.key).is_some_and(|again| *again > Instant::now()) {
                continue;
            }
            let own = sessions.iter().find(|session| session.user.user_num == one.user);
            let other = sessions.first().filter(|_| utc::now() - one.at > OTHERS_TELL);
            let Some(session) = own.or(other) else { continue };
            if session.user.user_num != one.user {
                one.uses.iter_mut().for_each(|of| of.copy_user_num = Some(one.user));
            }
            let (api, uses, key) = (&app.api, &one.uses, &one.key);
            match session.ask(api, |token| async move { api.log_copy_uses(&token, uses, key).await }).await {
                Ok(()) => kept::gone(&file),
                Err(Failure::Refused(problem)) if (400..500).contains(&problem.status) => {
                    log::note("the audit trail refused the use of a copy of the schedule", &problem.code);
                    lock(&self.refused).insert(one.key, Instant::now() + REFUSED);
                }
                // Away: the others would fare no better.
                Err(_) => return,
            }
        }
    }
}

/// Looks after the copies for as long as the server runs.
pub async fn look_after(app: Arc<App>) {
    while app.copies.kept.is_some() {
        step(&app).await;
        sleep(LOOK).await;
    }
}

async fn step(app: &App) {
    let sessions = app.sessions.all();
    // In a patient's hands nothing is asked in the name of the staff.
    let sessions: Vec<_> = sessions.into_iter().filter(|session| session.ended().is_none() && session.hand().is_none()).collect();
    app.copies.tidy(&sessions);
    app.copies.tell(app, &sessions).await;
    for session in app.copies.due(&sessions) {
        app.copies.renew(app, &session).await;
    }
}

type Shared = State<Arc<App>>;

pub fn routes() -> Router<Arc<App>> {
    Router::new()
        .route("/app/schedule-copy", get(what_is_there))
        .route("/app/schedule-copy/Back", get(back))
        .route("/app/schedule-copy/{day}", get(day))
        .route("/app/schedule-copy/{day}/printed", post(printed))
}

fn no_copy() -> Refusal {
    Refusal::new(StatusCode::NOT_FOUND, "no_copy", "There is no copy of your schedule.")
}

/// Whose copy is asked for is never said by the page: it is that of who is signed in.
fn mine(app: &App, method: &Method, headers: &HeaderMap) -> Result<(Arc<Session>, Copy), Refusal> {
    let session = guard::from_page(app, method, headers)?;
    let copy = app.copies.copy(session.user.user_num).ok_or_else(no_copy)?;
    Ok((session, copy))
}

fn answered(mut answer: Response, what: &'static str, session: &Session) -> Response {
    answer.extensions_mut().insert(Done { what, user: Some(session.user.user_num) });
    answer
}

/// Which days there are. It shows nobody, so it is no use.
async fn what_is_there(State(app): Shared, headers: HeaderMap) -> Result<Response, Refusal> {
    let (session, copy) = mine(&app, &Method::GET, &headers)?;
    let days: Vec<_> = copy.days.iter().map(|day| &day.date).collect();
    Ok(answered(Json(json!({ "ReadAt": copy.read_at, "Days": days })).into_response(), "copy of the schedule: its days", &session))
}

/// Asked now and then by a page that shows a copy, until it is so. That doesn't keep the session alive.
async fn back(State(app): Shared, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = guard::from_page(&app, &Method::GET, &headers)?;
    let is = app.copies.is_back(&app).await;
    Ok(answered(Json(json!({ "IsBack": is })).into_response(), "copy of the schedule: whether the API is back", &session))
}

async fn day(State(app): Shared, Path(date): Path<String>, headers: HeaderMap) -> Result<Response, Refusal> {
    let (session, copy) = mine(&app, &Method::GET, &headers)?;
    let day = copy.day(&date).ok_or_else(no_copy)?;
    app.copies.used(&session, &copy, day, "Opened");
    let shown = json!({ "ReadAt": copy.read_at, "Date": day.date, "Rows": day.rows, "NotShown": copy.not_shown });
    Ok(answered(Json(shown).into_response(), "copy of the schedule", &session))
}

async fn printed(State(app): Shared, Path(date): Path<String>, headers: HeaderMap) -> Result<Response, Refusal> {
    let (session, copy) = mine(&app, &Method::POST, &headers)?;
    let day = copy.day(&date).ok_or_else(no_copy)?;
    app.copies.used(&session, &copy, day, "Printed");
    Ok(answered(StatusCode::NO_CONTENT.into_response(), "copy of the schedule printed", &session))
}

#[cfg(test)]
mod tests;
