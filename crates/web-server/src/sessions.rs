// SPDX-License-Identifier: AGPL-3.0-or-later
//! Who is signed in. Only in memory: a restart ends all sessions, and no token is ever on a disk.

use crate::{hand::Hand, live::Hub, refusal::Refusal, signers::Signer};
use api_client::{Api, Failure, Issued, SignInUser};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    fmt::Write,
    sync::{Arc, Mutex, MutexGuard, OnceLock, PoisonError, RwLock},
    time::{Duration, Instant},
};
use tokio::{sync::watch, time::sleep};

/// The API's tokens live 15 minutes.
const RENEW: Duration = Duration::from_secs(10 * 60);
/// The quiet bar comes so long before the end.
const WARNING: Duration = Duration::from_secs(60);
/// So long the cookie of an ended session still learns how it ended.
const REMEMBERED: Duration = Duration::from_secs(30 * 60);
/// Somebody who works sends many signs of it; the API hears of one in this time.
const ACTIVE: Duration = Duration::from_secs(50);

pub struct Session {
    /// Which sign-in it is. No secret; each tab names the one it was opened in.
    pub id: String,
    cookie: String,
    pub csrf: String,
    pub user: SignInUser,
    computer: String,
    /// What the API is told where it asks for the computer that the person is at. Each session has its own; it says nothing of browser or cookie.
    pub web_app: String,
    ends_at: String,
    idle: Option<Duration>,
    tokens: tokio::sync::Mutex<Tokens>,
    used: Mutex<Used>,
    pub live: Hub,
    /// How it ended, once it has.
    ended: watch::Sender<Option<String>>,
    /// Once a patient has it, it stays so until its end.
    hand: OnceLock<Hand>,
    handed: watch::Sender<bool>,
    signers: Mutex<Vec<Signer>>,
}

struct Tokens {
    access: Arc<str>,
    refresh: String,
    /// Sent with `refresh`, the same each time.
    key: String,
    since: Instant,
}

struct Used {
    at: Instant,
    /// When the API last heard that somebody works.
    told: Instant,
    warned: bool,
}

/// As many random bytes as `N`, in hexadecimal.
pub fn random<const N: usize>() -> String {
    let mut bytes = [0; N];
    getrandom::fill(&mut bytes).expect("the system gives random numbers");
    bytes.iter().fold(String::with_capacity(2 * N), |mut text, byte| {
        let _ = write!(text, "{byte:02x}");
        text
    })
}

/// A number of five digits, by chance: after a restart it is hardly one that the API still knows from before.
fn web_app() -> String {
    let mut bytes = [0; 4];
    getrandom::fill(&mut bytes).expect("the system gives random numbers");
    format!("Web app {}", 10_000 + u32::from_ne_bytes(bytes) % 90_000)
}

impl Tokens {
    fn new(issued: &Issued) -> Self {
        Self { access: issued.access_token.as_str().into(), refresh: issued.refresh_token.clone(), key: random::<16>(), since: Instant::now() }
    }
}

impl Session {
    pub fn new(user: SignInUser, computer: String, issued: &Issued) -> Self {
        let now = Instant::now();
        Self {
            id: random::<8>(),
            cookie: random::<32>(),
            csrf: random::<32>(),
            user,
            computer,
            web_app: String::new(),
            ends_at: issued.expires_at.clone(),
            idle: issued.idle(),
            tokens: Tokens::new(issued).into(),
            used: Mutex::new(Used { at: now, told: now, warned: false }),
            live: Hub::new(),
            ended: watch::Sender::new(None),
            hand: OnceLock::new(),
            handed: watch::Sender::new(false),
            signers: Mutex::default(),
        }
    }

    /// What the page is given at the start.
    pub fn shown(&self) -> Value {
        json!({
            "SessionId": self.id,
            "CsrfToken": self.csrf,
            "User": self.user,
            "EndsAt": self.ends_at,
            "IdleMinutes": self.idle.map(|idle| idle.as_secs().div_ceil(60)),
            "Workstation": { "Name": self.computer, "IsShared": false, "HasHelper": false },
            "InHand": self.hand.get().is_some(),
            "Version": env!("CARGO_PKG_VERSION"),
        })
    }

    pub fn ends_at(&self) -> &str {
        &self.ends_at
    }

    pub fn cookie(&self) -> &str {
        &self.cookie
    }

    pub fn ended(&self) -> Option<String> {
        self.ended.borrow().clone()
    }

    pub fn end(&self, reason: &str) {
        let first = self.ended.send_if_modified(|ended| {
            let first = ended.is_none();
            if first {
                *ended = Some(reason.into());
            }
            first
        });
        if first {
            self.live.session(&json!({ "Is": "Ended", "EndedReason": reason }), true);
        }
    }

    /// What a patient may do with it; none: nobody has handed it over.
    pub fn hand(&self) -> Option<&Hand> {
        self.hand.get()
    }

    /// From now on it is in a patient's hands. All its windows hear of it, and their streams end.
    pub fn hand_over(&self, hand: Hand) -> Result<(), Refusal> {
        self.hand.set(hand).map_err(|_| Refusal::in_hand())?;
        self.signers(Vec::clear);
        self.handed.send_replace(true);
        self.live.session(&json!({ "Is": "InHand" }), true);
        Ok(())
    }

    /// Waits until a patient has it.
    #[cfg(any(test, feature = "helper"))]
    pub fn handed(&self) -> impl Future<Output = ()> + use<> {
        let mut handed = self.handed.subscribe();
        async move {
            // Without the session nobody hands it over.
            if handed.wait_for(|is| *is).await.is_err() {
                std::future::pending().await
            }
        }
    }

    /// Looks at or changes who may sign beside this user.
    pub fn signers<T>(&self, with: impl FnOnce(&mut Vec<Signer>) -> T) -> T {
        with(&mut self.signers.lock().unwrap_or_else(PoisonError::into_inner))
    }

    fn used(&self) -> MutexGuard<'_, Used> {
        self.used.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Somebody did something that the API sees itself.
    pub fn touch(&self) {
        let now = Instant::now();
        *self.used() = Used { at: now, told: now, warned: false };
    }

    /// Somebody typed, clicked or touched, and the API doesn't see it.
    pub async fn active(&self, api: &Api) -> Result<(), Failure> {
        let tell = {
            let mut used = self.used();
            used.at = Instant::now();
            used.warned = false;
            used.told.elapsed() > ACTIVE.min(self.idle.unwrap_or(ACTIVE) / 2)
        };
        if tell {
            let mut tokens = self.tokens.lock().await;
            self.renew(api, &mut tokens, false).await?;
            self.touch();
        }
        Ok(())
    }

    /// Waits until it has ended.
    pub async fn over(&self) {
        // The sender is in here, so it can't be gone.
        let mut ended = self.ended.subscribe();
        let _ = ended.wait_for(Option::is_some).await;
    }

    /// Asks the API something of the web server's own in the name of this session, once more if the token was too old.
    pub async fn ask<T, F: Future<Output = Result<T, Failure>>>(&self, api: &Api, ask: impl Fn(Arc<str>) -> F) -> Result<T, Failure> {
        let token = self.token(api, None).await?;
        match ask(Arc::clone(&token)).await {
            Err(Failure::Refused(problem)) if problem.status == 401 => ask(self.token(api, Some(&token)).await?).await,
            answer => answer,
        }
    }

    /// The token for a request. `refused` is the one that the API has just refused.
    pub async fn token(&self, api: &Api, refused: Option<&str>) -> Result<Arc<str>, Failure> {
        let mut tokens = self.tokens.lock().await;
        let must = refused == Some(&*tokens.access);
        if must || tokens.since.elapsed() > self.idle.map_or(RENEW, |idle| RENEW.min(idle / 2)) {
            match self.renew(api, &mut tokens, true).await {
                // The old one is still good for some minutes.
                Err(Failure::Unreachable | Failure::Broken | Failure::TimedOut) if !must => {}
                renewed => renewed?,
            }
        }
        Ok(Arc::clone(&tokens.access))
    }

    async fn renew(&self, api: &Api, tokens: &mut Tokens, by_itself: bool) -> Result<(), Failure> {
        match api.refresh_session(&tokens.refresh, &tokens.key, by_itself).await {
            Ok(issued) => {
                *tokens = Tokens::new(&issued);
                Ok(())
            }
            Err(Failure::Refused(problem)) if problem.status == 401 => {
                self.end(problem.ended_reason.as_deref().unwrap_or("Revoked"));
                Err(Failure::Refused(problem))
            }
            Err(failure) => Err(failure),
        }
    }

    /// Ends it here at once, and at the API.
    pub async fn sign_out(&self, api: &Api, reason: &str) -> Result<(), Failure> {
        self.end(reason);
        let token = Arc::clone(&self.tokens.lock().await.access);
        api.close_session(&token).await
    }

    /// Reads the API's stream for as long as the session lasts.
    async fn follow(&self, api: &Api) {
        let mut pause = Duration::from_secs(1);
        loop {
            if let Ok(token) = self.token(api, None).await {
                let after = self.live.position();
                match api.stream_events(&token, after.as_ref().map(|(number, series)| (number.as_str(), series.as_str()))).await {
                    Ok(mut stream) => {
                        while let Some(message) = stream.next().await {
                            pause = Duration::from_secs(1);
                            self.live.hear(message);
                        }
                    }
                    Err(Failure::Refused(problem)) if problem.status == 401 => {
                        // Either there is a new token now, or the session has ended.
                        let _ = self.token(api, Some(&token)).await;
                    }
                    Err(_) => {}
                }
            }
            self.live.lost();
            sleep(pause).await;
            pause = (pause * 2).min(Duration::from_secs(30));
        }
    }

    /// Warns before the end, and asks the API whether it has come. The API decides.
    async fn watch(&self, api: &Api) {
        let Some(idle) = self.idle else { return std::future::pending().await };
        loop {
            sleep(Duration::from_secs(5).min(idle / 4)).await;
            let unused = {
                let mut used = self.used();
                let unused = used.at.elapsed();
                if unused + WARNING.min(idle / 2) >= idle && !used.warned {
                    used.warned = true;
                    self.live.session(&json!({ "Is": "Ending", "Seconds": idle.saturating_sub(unused).as_secs() }), false);
                }
                unused
            };
            if unused >= idle {
                let mut tokens = self.tokens.lock().await;
                // Nobody has used it, and the API can't say so: a computer that was left alone shows no copy of the schedule either.
                if let Err(Failure::Unreachable | Failure::Broken | Failure::TimedOut) = self.renew(api, &mut tokens, true).await {
                    self.end("Idle");
                }
            }
        }
    }
}

#[derive(Default)]
pub struct Sessions(RwLock<HashMap<String, Arc<Session>>>);

impl Sessions {
    pub fn find(&self, cookie: &str) -> Option<Arc<Session>> {
        self.0.read().unwrap_or_else(PoisonError::into_inner).get(cookie).cloned()
    }

    pub fn all(&self) -> Vec<Arc<Session>> {
        self.0.read().unwrap_or_else(PoisonError::into_inner).values().cloned().collect()
    }

    /// Keeps the session, and looks after it until some time after its end.
    pub fn add(self: &Arc<Self>, mut session: Session, api: &Api) -> Arc<Session> {
        let session = {
            let mut kept = self.0.write().unwrap_or_else(PoisonError::into_inner);
            // Two with one name would share a claim that is open for one person in two browsers.
            session.web_app = loop {
                let name = web_app();
                if kept.values().all(|other| other.web_app != name) {
                    break name;
                }
            };
            let session = Arc::new(session);
            kept.insert(session.cookie.clone(), Arc::clone(&session));
            session
        };
        let (all, kept, api) = (Arc::clone(self), Arc::clone(&session), api.clone());
        tokio::spawn(async move {
            let mut ended = kept.ended.subscribe();
            tokio::select! {
                _ = ended.wait_for(Option::is_some) => {}
                () = kept.follow(&api) => {}
                () = kept.watch(&api) => {}
            }
            sleep(REMEMBERED).await;
            all.0.write().unwrap_or_else(PoisonError::into_inner).remove(&kept.cookie);
        });
        session
    }
}
