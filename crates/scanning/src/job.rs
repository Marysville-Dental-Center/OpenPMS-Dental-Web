// SPDX-License-Identifier: AGPL-3.0-or-later
//! One scan: made, fetched page by page, and always ended.

use crate::{
    Capabilities, Error, FeederState, Format, Result, ScanSettings, Scanner, Source, State, Status,
    address::below,
    connection::{Called, Content},
    scanner::{not_yet, refusal},
};
use bytes::Bytes;
use http::{Method, StatusCode};
use std::fmt;
use tokio::{
    runtime::Handle,
    task::JoinHandle,
    time::{Instant, sleep, timeout_at},
};

/// One page as the scanner sent it. It is patient data: keep it in memory, and out of every log.
///
/// Only its beginning was looked at. Whoever opens it must expect a picture that is broken or unpacks to something huge.
#[derive(Clone, PartialEq, Eq)]
pub struct Page {
    /// The kind of file. It is the kind that came, also if another was asked for.
    pub format: Format,
    /// The file.
    pub content: Bytes,
}

impl fmt::Debug for Page {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "Page({:?}, {} bytes)", self.format, self.content.len())
    }
}

/// A scan that is going on at the scanner.
///
/// However it is left, the scanner is told that it is over, so that the next person can scan: after the last page, after an error, by
/// [`ScanJob::end`], and when it is dropped. That happens beside everything else and needs tokio to go on running; only [`ScanJob::end`] waits for
/// it.
pub struct ScanJob {
    scanner: Scanner,
    path: String,
    source: Source,
    called: Called,
    /// What the feeder said before the job.
    feeder_before: Option<FeederState>,
    until: Instant,
    pages: u32,
    bytes: usize,
    /// A page is being fetched. Still set at the next call, it was left in the middle.
    fetching: bool,
    /// How it went, once it is over.
    over: Option<Result<()>>,
    runtime: Handle,
    ending: Ending,
}

enum Ending {
    NotYet,
    Going(JoinHandle<Result<()>>),
    Done,
}

impl fmt::Debug for ScanJob {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ScanJob").field("scanner", &self.scanner.name()).field("pages", &self.pages).field("over", &self.over).finish_non_exhaustive()
    }
}

impl ScanJob {
    /// Starts a scan. The time for the whole job begins here.
    pub(crate) async fn start(scanner: &Scanner, capabilities: &Capabilities, settings: &ScanSettings) -> Result<Self> {
        let request = settings.request(capabilities)?;
        let until = Instant::now() + scanner.limits().job;
        let mut job =
            timeout_at(until, Self::try_to_start(scanner, capabilities, &request, settings.source)).await.map_err(|_| Error::TookTooLong)??;
        job.until = until;
        Ok(job)
    }

    async fn try_to_start(scanner: &Scanner, capabilities: &Capabilities, request: &str, source: Source) -> Result<Self> {
        let limits = scanner.limits();
        // Only remembered: sane-airscan knows scanners that are wrong about it, so the scan is tried all the same.
        let feeder_before = look(scanner, capabilities.called).await?.and_then(|status| status.feeder);
        let mut tries = 1;
        loop {
            // In a task of its own: if the caller leaves now, the answer still comes, and the job in it is dropped and so ended.
            let made = tokio::spawn(Self::make(scanner.clone(), request.to_owned(), source, capabilities.called, capabilities.called_for_job));
            let refused = match made.await.map_err(|_| Error::Cancelled)?? {
                Ok(mut job) => {
                    job.feeder_before = feeder_before;
                    return Ok(job);
                }
                Err(refused) => refused,
            };
            let status = look(scanner, capabilities.called).await?;
            if let Some(status) = &status {
                if let Some(problem) = status.problem(source) {
                    return Err(no_paper_instead(problem, feeder_before));
                }
                if source != Source::Flatbed && status.feeder == Some(FeederState::Empty) {
                    return Err(Error::FeederEmpty);
                }
            }
            if !not_yet(refused) || tries >= limits.tries_to_start {
                return Err(refusal(refused));
            }
            tries += 1;
            sleep(limits.pause).await;
        }
    }

    /// Asks for a new job once. The inner error is the scanner's answer if it isn't a yes.
    async fn make(
        scanner: Scanner,
        request: String,
        source: Source,
        called: Called,
        called_for_job: Called,
    ) -> Result<std::result::Result<Self, StatusCode>> {
        let path = scanner.address().path("ScanJobs");
        let answer = scanner.ask(Method::POST, &path, Some(request), called_for_job, Content::Ignored).await?;
        if !answer.status.is_success() {
            return Ok(Err(answer.status));
        }
        // sane-airscan takes only 201 as a yes. Not verified: others with a `Location`.
        let location = answer.location.ok_or(Error::NotUnderstood)?;
        let path = scanner.address().own_path(&location)?;
        let until = Instant::now() + scanner.limits().job;
        Ok(Ok(Self {
            scanner,
            path,
            source,
            called,
            feeder_before: None,
            until,
            pages: 0,
            bytes: 0,
            fetching: false,
            over: None,
            runtime: Handle::current(),
            ending: Ending::NotYet,
        }))
    }

    /// The next page, or nothing after the last one.
    ///
    /// After an error the job is over and each further call says the same. A call that is left before it has answered may take a page with it, so the
    /// job is over then too: the next call says [`Error::Cancelled`].
    pub async fn next_page(&mut self) -> Result<Option<Page>> {
        if let Some(over) = self.over {
            return over.map(|()| None);
        }
        let answer = if self.fetching {
            Err(Error::Cancelled)
        } else {
            self.fetching = true;
            timeout_at(self.until, self.fetch()).await.unwrap_or(Err(Error::TookTooLong))
        };
        self.fetching = false;
        match &answer {
            Ok(Some(_)) => {}
            Ok(None) => self.is_over(Ok(())),
            Err(error) => self.is_over(Err(*error)),
        }
        answer
    }

    /// Ends the scan and waits until the scanner knows. Pages that weren't fetched are lost.
    pub async fn end(mut self) -> Result<()> {
        self.begin_ending();
        match std::mem::replace(&mut self.ending, Ending::Done) {
            Ending::Going(task) => task.await.unwrap_or(Err(Error::Cancelled)),
            Ending::NotYet | Ending::Done => Ok(()),
        }
    }

    fn is_over(&mut self, how: Result<()>) {
        self.over = Some(how);
        self.begin_ending();
    }

    fn begin_ending(&mut self) {
        if matches!(self.ending, Ending::NotYet) {
            let (scanner, path, called) = (self.scanner.clone(), self.path.clone(), self.called);
            self.ending = Ending::Going(self.runtime.spawn(async move { delete(&scanner, &path, called).await }));
        }
    }

    async fn fetch(&mut self) -> Result<Option<Page>> {
        // The glass has one page. It isn't asked for a second: sane-airscan takes an error there as the end.
        if self.source == Source::Flatbed && self.pages > 0 {
            return Ok(None);
        }
        let limits = self.scanner.limits().clone();
        if self.pages == 0 {
            // sane-airscan: some scanners of Ricoh begin only after they were asked for their status.
            look(&self.scanner, self.called).await?;
        }
        let path = below(&self.path, "NextDocument");
        let mut tries = 1;
        let mut asked_again = false;
        loop {
            let answer = self.scanner.ask_for_page(&path, self.called, limits.job_size.saturating_sub(self.bytes)).await?;
            if answer.status == StatusCode::OK {
                return self.take(answer.content, limits.pages).map(Some);
            }
            let status = look(&self.scanner, self.called).await?;
            if let Some(problem) = status.as_ref().and_then(|status| status.problem(self.source)) {
                return Err(if self.pages == 0 { no_paper_instead(problem, self.feeder_before) } else { problem });
            }
            // Not verified: the list of jobs, and that a job that is broken off is named in it. Without it, the scan goes by the answers alone.
            let job = status.as_ref().and_then(|status| status.job(&self.path));
            if job.is_some_and(|job| job.broken_off) {
                return Err(Error::Cancelled);
            }
            if matches!(answer.status, StatusCode::NOT_FOUND | StatusCode::GONE) {
                // The end, unless the scanner says that there is more. 404 is known from sane-airscan. Not verified: 410 as the end.
                // sane-airscan: the Xerox B205 and B215 say so while a page isn't ready yet. So a scanner at work is given time for the first page.
                let at_work = self.pages == 0 && status.as_ref().is_some_and(|status| status.state == State::Processing);
                if !at_work && !job.is_some_and(|job| job.has_more) {
                    if asked_again {
                        return match (self.pages, self.source) {
                            (0, Source::Flatbed) => Err(Error::NotUnderstood),
                            (0, _) => Err(Error::FeederEmpty),
                            _ => Ok(None),
                        };
                    }
                    // sane-airscan: the Brother MFC-L2710DW says so wrongly when it is asked right after a page. So the end counts only when said
                    // twice.
                    asked_again = true;
                    sleep(limits.pause).await;
                    continue;
                }
            } else if !not_yet(answer.status) {
                return Err(refusal(answer.status));
            }
            // An empty feeder is no sign here: sane-airscan knows scanners that say so and "not yet" together.
            if tries >= limits.tries_for_page {
                return Err(Error::Busy);
            }
            tries += 1;
            sleep(limits.pause).await;
        }
    }

    fn take(&mut self, content: Bytes, most_pages: u32) -> Result<Page> {
        let format = Format::of(&content).ok_or(Error::NotUnderstood)?;
        self.pages += 1;
        self.bytes = self.bytes.saturating_add(content.len());
        if self.pages > most_pages {
            return Err(Error::TooLarge);
        }
        Ok(Page { format, content })
    }
}

impl Drop for ScanJob {
    fn drop(&mut self) {
        self.begin_ending();
    }
}

/// The scanner's status, or nothing if it has none that can be read: a scan can go well without. Other errors count, as the next request would have
/// them too.
async fn look(scanner: &Scanner, called: Called) -> Result<Option<Status>> {
    match scanner.status_called(called).await {
        Ok(status) => Ok(Some(status)),
        Err(Error::NotUnderstood | Error::TooLarge | Error::Busy | Error::ConnectionLost) => Ok(None),
        Err(error) => Err(error),
    }
}

/// sane-airscan: the Xerox WorkCentre 3345 says that paper is jammed when there is none. So an empty feeder before the scan tells more.
fn no_paper_instead(problem: Error, before: Option<FeederState>) -> Error {
    if problem == Error::PaperJam && before == Some(FeederState::Empty) { Error::FeederEmpty } else { problem }
}

/// Ends a job, as sane-airscan does.
async fn delete(scanner: &Scanner, path: &str, called: Called) -> Result<()> {
    let limits = scanner.limits();
    let mut tries = 1;
    loop {
        let error = match scanner.ask(Method::DELETE, path, None, called, Content::Ignored).await {
            Ok(answer) if not_yet(answer.status) => Error::Busy,
            Ok(answer) => {
                return match answer.status {
                    // Not verified: the scanner has already forgotten it, or can't be told.
                    StatusCode::NOT_FOUND | StatusCode::GONE | StatusCode::METHOD_NOT_ALLOWED => Ok(()),
                    status if status.is_success() => Ok(()),
                    status => Err(refusal(status)),
                };
            }
            Err(error @ (Error::NotReachable | Error::ConnectionLost | Error::TookTooLong)) => error,
            Err(error) => return Err(error),
        };
        if tries >= limits.tries_to_end {
            return Err(error);
        }
        tries += 1;
        sleep(limits.pause).await;
    }
}
