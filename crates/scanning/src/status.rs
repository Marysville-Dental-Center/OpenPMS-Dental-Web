// SPDX-License-Identifier: AGPL-3.0-or-later
//! What the scanner says about itself now: `ScannerStatus`.

use crate::{Error, Result, Source, xml::Element};

/// What the scanner is doing. The names of the first three states are known from sane-airscan.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum State {
    /// Nothing; it can scan.
    Idle,
    /// It is scanning, perhaps for somebody else.
    Processing,
    /// It is warming up. sane-airscan: the HP LaserJet MFP M630 says so.
    Testing,
    /// It has stopped or is switched off, and a person must go and see. Not verified: the names `Stopped` and `Down`.
    Stopped,
    /// Something else, or nothing was said.
    Unknown,
}

/// What the feeder says. The names of the states are known from sane-airscan, where nothing else is said.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum FeederState {
    /// There is paper.
    Loaded,
    /// There is no paper.
    Empty,
    /// sane-airscan: scanners of Kyocera say so, and it takes it as an empty feeder. That it means drawing paper in is not verified.
    Processing,
    /// Paper is stuck.
    Jam,
    /// Its cover is open. `ScannerAdfDoorOpen` is known from sane-airscan. Not verified: `ScannerAdfHatchOpen`.
    CoverOpen,
    /// Something else.
    Unknown,
}

/// What the scanner says about itself now. sane-airscan: not all scanners are right about it, so a scan is
/// tried all the same.
#[derive(Clone, Debug)]
pub struct Status {
    /// What the scanner is doing.
    pub state: State,
    /// What the feeder says, if there is one and it says something.
    pub feeder: Option<FeederState>,
    /// What is wrong, by the reasons the scanner gives for its state. Not verified: `StateReasons`.
    reason: Option<Error>,
    /// Not verified: the list of jobs.
    jobs: Vec<Job>,
}

/// What the scanner says about a job. Not verified: the whole list of jobs, with its names, states and `ImagesToTransfer`. sane-airscan doesn't read
/// it.
#[derive(Clone, Debug)]
pub(crate) struct Job {
    /// The last part of its address.
    id: String,
    /// It was cancelled or broken off.
    pub broken_off: bool,
    /// It has pages that weren't fetched yet.
    pub has_more: bool,
}

impl Status {
    pub(crate) fn read(document: &[u8]) -> Result<Self> {
        let root = Element::read(document, "ScannerStatus")?;
        let state = match root.text_of("State") {
            Some("Idle") => State::Idle,
            Some("Processing") => State::Processing,
            Some("Testing") => State::Testing,
            // Not verified.
            Some("Stopped" | "Down") => State::Stopped,
            _ => State::Unknown,
        };
        let feeder = root.text_of("AdfState").map(|state| match state {
            "ScannerAdfLoaded" => FeederState::Loaded,
            "ScannerAdfEmpty" => FeederState::Empty,
            "ScannerAdfProcessing" => FeederState::Processing,
            "ScannerAdfJam" => FeederState::Jam,
            // The first is known from sane-airscan. Not verified: `ScannerAdfHatchOpen`.
            "ScannerAdfDoorOpen" | "ScannerAdfHatchOpen" => FeederState::CoverOpen,
            _ => FeederState::Unknown,
        });
        // Not verified: `StateReasons`, and that its names are those of the printers' list of reasons. They are asked only after something went
        // wrong.
        let reason = root.first("StateReasons").and_then(|reasons| {
            reasons.all("StateReason").find_map(|reason| match reason.text() {
                text if text.starts_with("MediaJam") => Some(Error::PaperJam),
                text if text.starts_with("CoverOpen") || text.starts_with("InterlockOpen") => Some(Error::CoverOpen),
                _ => None,
            })
        });
        // Not verified: the list of jobs.
        let jobs = root.first("Jobs").map(|jobs| jobs.all("JobInfo").filter_map(Job::read).collect()).unwrap_or_default();
        Ok(Self { state, feeder, reason, jobs })
    }

    /// What a person must see to before a scan from this source can go on.
    pub(crate) fn problem(&self, source: Source) -> Option<Error> {
        match self.feeder {
            // sane-airscan: the glass can be used whatever the feeder says.
            _ if source == Source::Flatbed => self.reason,
            Some(FeederState::Jam) => Some(Error::PaperJam),
            Some(FeederState::CoverOpen) => Some(Error::CoverOpen),
            _ => self.reason,
        }
    }

    /// The job with this path.
    pub(crate) fn job(&self, path: &str) -> Option<&Job> {
        self.jobs.iter().find(|job| job.id == last_part(path))
    }
}

impl Job {
    /// Not verified: all names and states here.
    fn read(info: &Element) -> Option<Self> {
        let state = info.text_of("JobState").unwrap_or_default();
        Some(Self {
            id: last_part(info.text_of("JobUri")?).to_owned(),
            broken_off: matches!(state, "Canceled" | "Aborted"),
            has_more: matches!(state, "Pending" | "Processing") && info.number_of("ImagesToTransfer").is_some_and(|images| images > 0),
        })
    }
}

fn last_part(path: &str) -> &str {
    path.split('?').next().unwrap_or_default().trim_end_matches('/').rsplit('/').next().unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(inside: &str) -> Status {
        Status::read(format!("<s:ScannerStatus xmlns:s=\"urn:example\">{inside}</s:ScannerStatus>").as_bytes()).expect("a status")
    }

    #[test]
    fn states_are_read_and_unknown_ones_are_no_error() {
        let status = read("<p:State>Idle</p:State><s:AdfState>ScannerAdfLoaded</s:AdfState>");
        assert_eq!((status.state, status.feeder), (State::Idle, Some(FeederState::Loaded)));
        let status = read("<p:State>Dreaming</p:State><s:AdfState>ScannerAdfDreaming</s:AdfState>");
        assert_eq!((status.state, status.feeder), (State::Unknown, Some(FeederState::Unknown)));
        let status = read("");
        assert_eq!((status.state, status.feeder, status.problem(Source::Feeder)), (State::Unknown, None, None));
        assert!(Status::read(b"<ScannerCapabilities/>").is_err());
    }

    #[test]
    fn a_jam_in_the_feeder_does_not_stop_the_glass() {
        let jam = read("<AdfState>ScannerAdfJam</AdfState>");
        assert_eq!((jam.problem(Source::Feeder), jam.problem(Source::Flatbed)), (Some(Error::PaperJam), None));
        let open = read("<AdfState>ScannerAdfDoorOpen</AdfState>");
        assert_eq!(open.problem(Source::FeederBothSides), Some(Error::CoverOpen));
        let reason = read("<StateReasons><StateReason>None</StateReason><StateReason>CoverOpen</StateReason></StateReasons>");
        assert_eq!(reason.problem(Source::Flatbed), Some(Error::CoverOpen));
    }

    #[test]
    fn a_job_is_found_by_the_end_of_its_address() {
        let status = read(
            "<Jobs><JobInfo><JobUri>/eSCL/ScanJobs/6</JobUri><JobState>Canceled</JobState></JobInfo>\
             <JobInfo><JobUri>http://192.0.2.20/eSCL/ScanJobs/7/</JobUri><JobState>Processing</JobState><ImagesToTransfer>1</ImagesToTransfer></JobInfo>\
             <JobInfo/></Jobs>",
        );
        assert!(status.job("/eSCL/ScanJobs/6").is_some_and(|job| job.broken_off && !job.has_more));
        assert!(status.job("/eSCL/ScanJobs/7?a=1").is_some_and(|job| !job.broken_off && job.has_more));
        assert!(status.job("/eSCL/ScanJobs/8").is_none());
    }
}
