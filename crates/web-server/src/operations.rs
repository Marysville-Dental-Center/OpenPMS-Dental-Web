// SPDX-License-Identifier: AGPL-3.0-or-later
//! The operations of the API that the page may use. The list is made by `tools/api_types.py`.

use axum::http::Method;
use std::{env, fs, path::PathBuf, time::Duration};

pub struct Operations(Vec<Operation>);

pub struct Operation {
    method: &'static str,
    path: Vec<&'static str>,
    pub name: &'static str,
    /// It changes something, so it isn't simply sent again when its answer is lost.
    pub saves: bool,
    /// It carries a file, which is passed on while it comes in and never held whole.
    pub has_file: bool,
    /// Where its body names the computer that the person is at.
    pub computer: Option<&'static str>,
    /// So long its answer may take, if that is longer than usual: what is done for all patients at once, or with a file.
    pub takes: Option<Duration>,
}

impl Operations {
    /// What was built in. Only on a trial it can come from a file, `OPENPMS_WEB_OPERATIONS`: a page with new operations can then be tried without building the program again.
    pub fn listed() -> Self {
        Self::of(env::var_os("OPENPMS_WEB_OPERATIONS").filter(|file| !file.is_empty()).map(PathBuf::from))
    }

    fn of(file: Option<PathBuf>) -> Self {
        let built_in = include_str!("../operations.tsv");
        // In a program for a practice nothing beside it says what the page may ask.
        let Some(file) = file.filter(|_| cfg!(feature = "trial")) else { return Self::read(built_in) };
        let text = fs::read_to_string(&file).unwrap_or_else(|why| panic!("OPENPMS_WEB_OPERATIONS, {}: {why}", file.display()));
        // Read once, and there for as long as the program runs.
        Self::read(text.leak())
    }

    fn read(text: &'static str) -> Self {
        let line = |line: &'static str| {
            let mut fields = line.split('\t');
            let (method, path, name, kind) = (fields.next()?, fields.next()?, fields.next()?, fields.next()?);
            let path = path.trim_start_matches('/').split('/').collect();
            let computer = fields.next().filter(|member| !member.is_empty());
            let takes = fields.next().and_then(|seconds| seconds.parse().ok()).map(Duration::from_secs);
            Some(Operation { method, path, name, saves: kind != "read", has_file: kind == "file", computer, takes })
        };
        Self(text.lines().filter_map(line).collect())
    }

    /// The operation at this path (without `/api/v1`), as the browser sent it. A fixed word goes before a number: `/appointments/Period` is no appointment.
    pub fn find(&self, method: &Method, path: &str) -> Option<&Operation> {
        let path: Vec<&str> = path.strip_prefix('/')?.split('/').collect();
        let fits = |operation: &&Operation| {
            operation.method == method.as_str()
                && operation.path.len() == path.len()
                && operation.path.iter().zip(&path).all(|(ours, theirs)| ours == theirs || (ours.starts_with('{') && is_value(theirs)))
        };
        let fixed = |operation: &&Operation| operation.path.iter().filter(|part| !part.starts_with('{')).count();
        self.0.iter().filter(fits).max_by_key(fixed)
    }
}

/// Numbers, names and dates. Nothing that could mean another path to the API: no percent sign, no dots alone.
fn is_value(part: &str) -> bool {
    part.bytes().any(|b| b != b'.') && part.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_.~".contains(&b))
}

#[cfg(test)]
mod tests {
    use super::*;

    const LIST: &str = "GET\t/appointments/{AptNum}\tgetAppointment\tread\nGET\t/appointments/Period\tgetAppointmentPeriod\tread\n\
                        POST\t/appointments/{AptNum}/Arrive\tarriveAppointment\tsave\nPOST\t/claims/{ClaimNum}/EditLock\ttakeClaimEditLock\tsave\tComputerName\n\
                        POST\t/patients/Merge\tmergePatients\tsave\t\t600\nPOST\t/claims/{ClaimNum}/Settle\tsettle\tsave\tComputerName\t100\n";

    #[test]
    fn only_what_is_listed_is_found() {
        let operations = Operations::read(LIST);
        let find = |method: Method, path| operations.find(&method, path).map(|operation| operation.name);
        assert_eq!(find(Method::GET, "/appointments/7"), Some("getAppointment"));
        assert_eq!(find(Method::GET, "/appointments/Period"), Some("getAppointmentPeriod"));
        assert_eq!(find(Method::POST, "/appointments/7/Arrive"), Some("arriveAppointment"));
        for path in [
            "/appointments/7/Arrive",
            "/appointments/",
            "/appointments/..",
            "/appointments/%2e%2e",
            "/appointments/a%2Fb",
            "/appointments",
            "//appointments/7",
            "appointments/7",
        ] {
            assert_eq!(find(Method::GET, path), None, "{path}");
        }
        assert_eq!(find(Method::DELETE, "/appointments/7"), None);
        let computer = |path| operations.find(&Method::POST, path).and_then(|operation| operation.computer);
        assert_eq!((computer("/claims/7/EditLock"), computer("/appointments/7/Arrive")), (Some("ComputerName"), None));
        let takes = |path| operations.find(&Method::POST, path).map(|operation| (operation.computer, operation.takes.map(|time| time.as_secs())));
        assert_eq!(takes("/patients/Merge"), Some((None, Some(600))));
        assert_eq!(takes("/claims/7/Settle"), Some((Some("ComputerName"), Some(100))));
        assert_eq!(takes("/claims/7/EditLock"), Some((Some("ComputerName"), None)));
    }

    #[test]
    fn only_on_a_trial_the_list_comes_from_a_file() {
        let file = env::temp_dir().join(format!("operations-{}.tsv", crate::sessions::random::<8>()));
        fs::write(&file, "GET\t/nothing/like/it\tgetNothing\tread\n").expect("written");
        let operations = Operations::of(Some(file.clone()));
        fs::remove_file(&file).expect("gone");
        let finds = |path| operations.find(&Method::GET, path).is_some();
        let is_trial = cfg!(feature = "trial");
        assert_eq!((finds("/nothing/like/it"), finds("/auth/me")), (is_trial, !is_trial));
        assert!(Operations::of(None).find(&Method::GET, "/auth/me").is_some());
    }

    #[test]
    fn nothing_on_the_list_opens_or_ends_a_session() {
        let operations = Operations::listed();
        assert!(operations.find(&Method::GET, "/auth/me").is_some_and(|operation| !operation.saves));
        assert!(operations.find(&Method::POST, "/patients/Search").is_some_and(|operation| !operation.saves), "a question too long for an address");
        assert!(operations.find(&Method::POST, "/appointments/SaveEdit").is_some_and(|operation| operation.saves));
        for (method, path) in
            [(Method::POST, "/auth/sessions"), (Method::POST, "/auth/sessions/Refresh"), (Method::POST, "/auth/clients"), (Method::GET, "/events")]
        {
            assert!(operations.find(&method, path).is_none(), "{path}");
        }
    }
}
