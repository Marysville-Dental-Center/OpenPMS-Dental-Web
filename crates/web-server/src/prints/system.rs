// SPDX-License-Identifier: AGPL-3.0-or-later
//! The server's print system (CUPS), asked over IPP (RFC 8010 and 8011). It runs on the same computer, knows the printers and keeps what waits for them.

use axum::body::Bytes;
use futures_util::stream::{self, Iter};
use http_body_util::{BodyExt, Limited, StreamBody};
use hyper::{Request, body::Frame, header};
use hyper_util::{
    client::legacy::{Client, connect::HttpConnector},
    rt::TokioExecutor,
};
use ipp::{parser::IppParser, prelude::*, reader::IppReader, value::IppName};
use std::{convert::Infallible, io::Cursor, net::SocketAddr, time::Duration, vec};
use tokio::time::timeout;

/// The print system answers in some kilobytes, also with many printers.
const LARGEST: usize = 1 << 20;

type Body = StreamBody<Iter<vec::IntoIter<Result<Frame<Bytes>, Infallible>>>>;

/// Why the print system did nothing, or why that isn't known.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Fault {
    /// It isn't there, so nothing was printed.
    NotReachable,
    /// It said no, so nothing was printed.
    Refused,
    /// The answer was lost or isn't one. What was asked for may have happened.
    InDoubt,
}

/// A printer as the print system knows it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Queue {
    pub name: String,
    /// What its administrator has written about it.
    pub about: String,
    pub place: String,
    pub state: &'static str,
    pub reason: Option<&'static str>,
}

/// How far a job is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum JobIs {
    Waiting,
    Printing,
    Done,
    Stopped,
    /// The print system doesn't know it any more.
    Gone,
}

pub struct PrintSystem {
    http: Client<HttpConnector, Body>,
    address: SocketAddr,
    /// For the answer to a question, and to a job with its document.
    limits: (Duration, Duration),
}

/// A name that can stand in an address as it is. Others are left out.
pub fn is_plain(queue: &str) -> bool {
    (1..=127).contains(&queue.len()) && !queue.starts_with('.') && queue.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"-_.".contains(&byte))
}

/// Words of our own for what a printer says about itself (RFC 8011, 5.4.12). `-error`, `-warning` or `-report` may stand behind them.
fn reason(words: &[&str]) -> Option<&'static str> {
    let known = [
        ("media-jam", "PaperJam"),
        ("cover-open", "CoverOpen"),
        ("door-open", "CoverOpen"),
        ("media-empty", "PaperEmpty"),
        ("media-needed", "PaperEmpty"),
        ("toner-empty", "InkEmpty"),
        ("marker-supply-empty", "InkEmpty"),
        ("offline", "NotReachable"),
        ("timed-out", "NotReachable"),
        ("connecting-to-device", "NotReachable"),
        ("paused", "Paused"),
    ];
    known.into_iter().find(|(word, _)| words.iter().any(|said| said.starts_with(word))).map(|(_, name)| name)
}

/// The words of a value, whether it is one or a list.
fn words(value: &IppValue) -> Vec<&str> {
    match value {
        IppValue::Array(all) => all.iter().flat_map(words).collect(),
        IppValue::Keyword(word) => vec![word.as_str()],
        IppValue::NameWithoutLanguage(name) | IppValue::NameWithLanguage { name, .. } => vec![name.as_str()],
        IppValue::TextWithoutLanguage(text) | IppValue::TextWithLanguage { text, .. } => vec![text],
        _ => vec![],
    }
}

fn number(group: &IppAttributeGroup, name: &str) -> Option<i32> {
    match group.get(name)?.value() {
        IppValue::Integer(number) | IppValue::Enum(number) => Some(*number),
        _ => None,
    }
}

fn text(group: &IppAttributeGroup, name: &str) -> String {
    group.get(name).and_then(|found| words(found.value()).first().map(ToString::to_string)).unwrap_or_default()
}

fn queue(group: &IppAttributeGroup) -> Option<Queue> {
    let name = text(group, "printer-name");
    is_plain(&name).then(|| Queue {
        name,
        about: text(group, "printer-info"),
        place: text(group, "printer-location"),
        state: match number(group, "printer-state") {
            Some(3) => "Ready",
            Some(4) => "Printing",
            _ => "Stopped",
        },
        reason: group.get("printer-state-reasons").and_then(|found| reason(&words(found.value()))),
    })
}

/// What goes into a request is of our own making and fits, but for a name that is too long.
fn put(request: &mut IppRequestResponse, group: DelimiterTag, name: &str, value: Result<IppValue, ipp::parser::IppParseError>) -> Result<(), Fault> {
    let name: IppName = name.try_into().map_err(|_| Fault::Refused)?;
    request.attributes_mut().add(group, IppAttribute::new(name, value.map_err(|_| Fault::Refused)?));
    Ok(())
}

impl PrintSystem {
    pub fn new(address: SocketAddr) -> Self {
        Self::within(address, (Duration::from_secs(10), Duration::from_secs(60)))
    }

    pub fn within(address: SocketAddr, limits: (Duration, Duration)) -> Self {
        let mut connector = HttpConnector::new();
        connector.set_connect_timeout(Some(Duration::from_secs(4)));
        // Each request on a connection of its own: one that was kept may just be closing, and then nobody knows whether a job went out.
        let http = Client::builder(TokioExecutor::new()).pool_max_idle_per_host(0).build(connector);
        Self { http, address, limits }
    }

    async fn ask(&self, path: &str, asked: Bytes, document: Option<Bytes>, limit: Duration) -> Result<IppAttributes, Fault> {
        let pieces: Vec<_> = [asked].into_iter().chain(document).collect();
        let length: usize = pieces.iter().map(Bytes::len).sum();
        let frames: Vec<_> = pieces.into_iter().map(|piece| Ok(Frame::data(piece))).collect();
        let request = Request::post(format!("http://{}{path}", self.address))
            .header(header::CONTENT_TYPE, "application/ipp")
            .header(header::CONTENT_LENGTH, length)
            .body(StreamBody::new(stream::iter(frames)))
            .map_err(|_| Fault::Refused)?;
        let answer = async {
            let answer = self.http.request(request).await.map_err(|error| if error.is_connect() { Fault::NotReachable } else { Fault::InDoubt })?;
            if answer.status().is_client_error() {
                return Err(Fault::Refused);
            }
            let body = Limited::new(answer.into_body(), LARGEST).collect().await.map_err(|_| Fault::InDoubt)?;
            Ok(body.to_bytes())
        };
        let answer = timeout(limit, answer).await.map_err(|_| Fault::InDoubt)??;
        let answer = IppParser::new(IppReader::new(Cursor::new(answer))).parse().map_err(|_| Fault::InDoubt)?;
        // Below 0x0100 is a yes, perhaps with remarks.
        if !(0..0x0100).contains(&answer.header().operation_or_status) {
            return Err(Fault::Refused);
        }
        Ok(answer.attributes().clone())
    }

    fn request(&self, operation: Operation, queue: Option<&str>) -> Result<IppRequestResponse, Fault> {
        let address = queue.map(|queue| format!("ipp://{}/printers/{queue}", self.address).parse()).transpose().map_err(|_| Fault::Refused)?;
        let mut request = IppRequestResponse::new(IppVersion::v1_1(), operation, address).map_err(|_| Fault::Refused)?;
        put(&mut request, DelimiterTag::OperationAttributes, "requesting-user-name", IppValue::new_name_without_language("openpms-web"))?;
        Ok(request)
    }

    /// All printers.
    pub async fn queues(&self) -> Result<Vec<Queue>, Fault> {
        let request = self.request(Operation::CupsGetPrinters, None)?;
        match self.ask("/", request.to_bytes(), None, self.limits.0).await {
            Ok(said) => Ok(said.groups_of(DelimiterTag::PrinterAttributes).filter_map(queue).collect()),
            // So it also answers when it has no printer at all.
            Err(Fault::Refused) => Ok(Vec::new()),
            Err(fault) => Err(fault),
        }
    }

    /// Gives a PDF to a printer. Nothing about a patient is in the job's name. Gives the job's number.
    pub async fn print(&self, queue: &str, copies: u8, pdf: Bytes) -> Result<i32, Fault> {
        if !is_plain(queue) {
            return Err(Fault::Refused);
        }
        let mut request = self.request(Operation::PrintJob, Some(queue))?;
        put(&mut request, DelimiterTag::OperationAttributes, "job-name", IppValue::new_name_without_language("Open PMS"))?;
        put(&mut request, DelimiterTag::OperationAttributes, "document-format", IppValue::new_mime_media_type("application/pdf"))?;
        put(&mut request, DelimiterTag::JobAttributes, "copies", Ok(IppValue::new_integer(copies.into())))?;
        // Made smaller only where it is larger than the paper.
        put(&mut request, DelimiterTag::JobAttributes, "print-scaling", IppValue::new_keyword("auto-fit"))?;
        let said = self.ask(&format!("/printers/{queue}"), request.to_bytes(), Some(pdf), self.limits.1).await?;
        said.first_of(DelimiterTag::JobAttributes).and_then(|group| number(group, "job-id")).ok_or(Fault::InDoubt)
    }

    /// How far a job is.
    pub async fn job(&self, queue: &str, job: i32) -> Result<JobIs, Fault> {
        let mut request = self.request(Operation::GetJobAttributes, Some(queue))?;
        put(&mut request, DelimiterTag::OperationAttributes, "job-id", Ok(IppValue::new_integer(job)))?;
        let said = match self.ask(&format!("/printers/{queue}"), request.to_bytes(), None, self.limits.0).await {
            Err(Fault::Refused) => return Ok(JobIs::Gone),
            said => said?,
        };
        Ok(match said.first_of(DelimiterTag::JobAttributes).and_then(|group| number(group, "job-state")) {
            Some(3 | 4) => JobIs::Waiting,
            Some(5 | 6) => JobIs::Printing,
            Some(7 | 8) => JobIs::Stopped,
            Some(9) => JobIs::Done,
            _ => return Err(Fault::InDoubt),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_a_printer_says_becomes_a_word_of_ours() {
        assert_eq!(reason(&["none"]), None);
        assert_eq!(reason(&["marker-supply-low-warning", "media-empty-error"]), Some("PaperEmpty"));
        assert_eq!(reason(&["offline-report"]), Some("NotReachable"));
    }

    #[test]
    fn only_plain_names_go_into_an_address() {
        assert!(is_plain("Labels_front-desk.2"));
        for bad in ["", "..", "a b", "../admin", "a/b", "a?b", "a#b", "a%2fb", "é", &"a".repeat(128)] {
            assert!(!is_plain(bad), "{bad}");
        }
    }
}
