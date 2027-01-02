// SPDX-License-Identifier: AGPL-3.0-or-later
//! The practice's list of scanners and printers in the network: one preference of the API (docs/parity.md, "The list of scanners and printers"). Addresses,
//! marks and queues are for Setup only, so the web server asks in its own name, and a page gets no more than names. Each entry is looked at once more here, and
//! one that can't be used is left out.

use crate::{App, log, prints::is_plain, refusal::Refusal};
use api_client::Failure;
use scanning::{Entry, Limits, Scanner};
use serde::{Deserialize, de::DeserializeOwned};
use serde_json::{Value, json};

const ADDRESS: &str = "/preferences?PrefName=NetworkScannersAndPrinters";
const NAME: &str = "NetworkScannersAndPrinters";
/// The most entries of each kind.
const MOST: usize = 50;

/// A scanner of the list. The page knows its `id` and its name, never its address.
pub struct ListedScanner {
    pub id: String,
    pub entry: Entry,
    /// The names of the computers that offer it first.
    pub first_for: Vec<String>,
}

/// A printer of the list.
#[derive(Debug, PartialEq, Eq)]
pub struct ListedPrinter {
    pub id: String,
    pub name: String,
    /// Its name in the print system. A tray that is used for one kind of paper is a printer of its own there.
    pub queue: String,
}

#[derive(Default)]
pub struct Devices {
    pub scanners: Vec<ListedScanner>,
    pub printers: Vec<ListedPrinter>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Preferences {
    items: Vec<Preference>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Preference {
    pref_name: String,
    #[serde(default)]
    value_string: String,
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Lists {
    #[serde(default)]
    scanners: Vec<Value>,
    #[serde(default)]
    printers: Vec<Value>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct ScannerEntry {
    id: String,
    name: String,
    address: String,
    certificate_mark: Option<String>,
    #[serde(default)]
    first_for: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct PrinterEntry {
    id: String,
    name: String,
    queue: String,
}

fn is_id(id: &str) -> bool {
    (1..=40).contains(&id.len()) && id.bytes().all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
}

fn is_name(name: &str) -> bool {
    !name.trim().is_empty() && name.chars().count() <= 100
}

impl ScannerEntry {
    fn checked(self) -> Option<ListedScanner> {
        let is_good = is_id(&self.id) && is_name(&self.name) && self.address.len() <= 255 && !self.address.contains(['@', '?', '#']);
        let certificate = self.certificate_mark.map(|mark| mark.parse()).transpose().ok()?;
        let entry = Entry { name: self.name, address: self.address, sign_in: None, certificate };
        // So nobody is offered one that can't be asked: the address is one, and has a mark just when it is HTTPS.
        (is_good && Scanner::new(&entry, Limits::default()).is_ok()).then_some(ListedScanner { id: self.id, entry, first_for: self.first_for })
    }
}

impl PrinterEntry {
    fn checked(self) -> Option<ListedPrinter> {
        let Self { id, name, queue } = self;
        (is_id(&id) && is_name(&name) && is_plain(&queue)).then_some(ListedPrinter { id, name, queue })
    }
}

/// The entries that can be used, each `Id` and each name once: the first one counts.
fn usable<E: DeserializeOwned, T>(all: Vec<Value>, checked: impl Fn(E) -> Option<T>, known_as: impl Fn(&T) -> (&str, &str)) -> Vec<T> {
    let mut good: Vec<T> = Vec::new();
    for one in all.into_iter().take(MOST).filter_map(|one| serde_json::from_value(one).ok().and_then(&checked)) {
        let (id, name) = known_as(&one);
        if !good.iter().map(&known_as).any(|(other, called)| other == id || called == name) {
            good.push(one);
        }
    }
    good
}

fn of(text: &str) -> Devices {
    let Lists { scanners, printers } = serde_json::from_str(text).unwrap_or_default();
    Devices {
        scanners: usable(scanners, ScannerEntry::checked, |one: &ListedScanner| (&one.id, &one.entry.name)),
        printers: usable(printers, PrinterEntry::checked, |one: &ListedPrinter| (&one.id, &one.name)),
    }
}

/// Whether the API gives the list to this server, which it does to one that serves browsers.
pub async fn may_ask(api: &api_client::Api) -> Result<(), Failure> {
    api.read_as_itself::<Preferences>(ADDRESS).await.map(|_| ())
}

/// Asked each time, so that a change in Setup counts at once. An API that doesn't know this preference, or doesn't give it to the web server itself, has none
/// of both. Whoever calls this has made sure that somebody is signed in.
pub async fn read(app: &App) -> Result<Devices, Refusal> {
    let said: Preferences = match app.api.read_as_itself(ADDRESS).await {
        Ok(said) => said,
        Err(Failure::Refused(problem)) if (400..500).contains(&problem.status) => {
            log::line(&json!({ "what": "the API doesn't give the list of scanners and printers", "status": problem.status, "code": problem.code }));
            return Ok(Devices::default());
        }
        Err(failure) => return Err(failure.into()),
    };
    Ok(said.items.iter().find(|one| one.pref_name == NAME).map_or_else(Devices::default, |one| of(&one.value_string)))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The example of docs/parity.md, as it stands there.
    #[test]
    fn the_example_of_the_document_is_read() {
        let document = include_str!("../../../docs/parity.md");
        let (_, after) = document.split_once("### The list of scanners and printers (G10)").expect("its part");
        let example = after.split_once("```json\n").and_then(|(_, after)| after.split_once("```")).expect("an example").0;
        let devices = of(example);
        let [scanner] = &devices.scanners[..] else { panic!("{} scanners", devices.scanners.len()) };
        assert_eq!((&*scanner.id, &*scanner.entry.name, &*scanner.entry.address), ("front", "Front desk", "https://scanner.example.com"));
        assert!(scanner.entry.certificate.is_some());
        assert_eq!(scanner.first_for, ["FRONT-1"]);
        assert_eq!(devices.printers, [ListedPrinter { id: "labels".into(), name: "Labels, front desk".into(), queue: "Labels".into() }]);
    }

    #[test]
    fn what_is_no_list_is_none() {
        for text in ["", "  ", "nonsense", "{}", "5", r#"{"Scanners":5}"#, r#"{"Scanners":[],"Printers":[]}"#] {
            let devices = of(text);
            assert_eq!((devices.scanners.len(), devices.printers.len()), (0, 0), "{text}");
        }
    }

    #[test]
    fn a_wrong_entry_is_left_out_and_the_others_count() {
        let scanner =
            |id: &str, name: &str, address: &str, mark: Value| json!({ "Id": id, "Name": name, "Address": address, "CertificateMark": mark });
        let mark = "00".repeat(32);
        let near = "http://192.168.1.20";
        let scanners = json!([
            scanner("a", "Plain", near, Value::Null),
            scanner("b", "With a path", "https://192.168.1.21:8443/eSCL", json!(mark)),
            scanner("c", "HTTPS without a mark", "https://192.168.1.22", Value::Null),
            scanner("d", "A mark without HTTPS", near, json!(mark)),
            scanner("e", "No mark", "https://192.168.1.22", json!("AB:CD")),
            scanner("f", "A password", "http://a:b@192.168.1.20", Value::Null),
            scanner("g", "Another kind", "ftp://192.168.1.20", Value::Null),
            scanner("G", "Large letters", near, Value::Null),
            scanner("", "No number", near, Value::Null),
            scanner("h", "  ", near, Value::Null),
            scanner("a", "The same number", near, Value::Null),
            scanner("i", "Plain", near, Value::Null),
            5,
            { "Id": "j", "Name": "Something new", "Address": near, "SomethingNew": true },
        ]);
        let printer = |id: &str, queue: &str| json!({ "Id": id, "Name": format!("Printer {id}"), "Queue": queue });
        let printers =
            json!([printer("a", "Labels"), printer("b", "../admin"), printer("c", ""), { "Id": "d", "Name": "No queue" }, printer("e", "Letter.2")]);
        let devices = of(&json!({ "Scanners": scanners, "Printers": printers, "Others": [1] }).to_string());
        assert_eq!(devices.scanners.iter().map(|one| one.id.as_str()).collect::<Vec<_>>(), ["a", "b", "j"]);
        assert_eq!(devices.printers.iter().map(|one| one.id.as_str()).collect::<Vec<_>>(), ["a", "e"]);
    }

    /// What the API takes, this takes too. Otherwise somebody saves a scanner that nobody is offered.
    #[test]
    fn every_address_that_the_api_takes_can_be_asked() {
        let near = [
            "http://scanner",
            "HTTP://Scanner_2.example.com",
            "http://192.168.1.20:8080",
            "http://[fd12::20]",
            "http://[fd12::20]:80/a/b",
            "http://scanner/",
            "http://scanner:65535",
        ];
        for address in near {
            let list = json!({ "Scanners": [{ "Id": "a", "Name": "a", "Address": address, "CertificateMark": null }] });
            assert_eq!(of(&list.to_string()).scanners.len(), 1, "{address}");
        }
    }

    #[test]
    fn there_are_at_most_fifty() {
        let many: Vec<_> = (0..60).map(|at| json!({ "Id": format!("p{at}"), "Name": format!("Printer {at}"), "Queue": "Labels" })).collect();
        assert_eq!(of(&json!({ "Printers": many }).to_string()).printers.len(), 50);
    }
}
