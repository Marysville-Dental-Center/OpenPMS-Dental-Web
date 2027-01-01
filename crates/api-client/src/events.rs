// SPDX-License-Identifier: AGPL-3.0-or-later
//! The API's stream of changes: reads the lines of `text/event-stream`.

use crate::{Api, Failure, Problem, read};
use bytes::Bytes;
use http::{HeaderValue, Request};
use http_body_util::{BodyExt, Full};
use hyper::body::Incoming;
use std::{collections::VecDeque, mem, time::Duration};

/// No event is as large. A stream that never ends its line is not one.
const LONGEST: usize = 1 << 20;

/// One message of the stream.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Message {
    /// The number of the event, where there is one.
    pub id: String,
    /// The kind: `position`, `reset`, or the type of the change.
    pub event: String,
    /// The content, as JSON.
    pub data: String,
}

/// Puts messages together from the pieces in which they arrive.
#[derive(Debug, Default)]
pub struct Reader {
    line: Vec<u8>,
    message: Message,
}

impl Reader {
    /// Takes a piece and gives the messages that it completes.
    pub fn take(&mut self, piece: &[u8]) -> Vec<Message> {
        let mut done = Vec::new();
        for &byte in piece {
            if byte != b'\n' {
                self.line.push(byte);
                continue;
            }
            let line = mem::take(&mut self.line);
            let line = String::from_utf8_lossy(&line);
            let line = line.trim_end_matches('\r');
            if line.is_empty() {
                let message = mem::take(&mut self.message);
                if !message.event.is_empty() || !message.data.is_empty() {
                    done.push(message);
                }
                continue;
            }
            let (field, value) = line.split_once(':').unwrap_or((line, ""));
            let value = value.strip_prefix(' ').unwrap_or(value);
            match field {
                "id" => value.clone_into(&mut self.message.id),
                "event" => value.clone_into(&mut self.message.event),
                "data" => {
                    if !self.message.data.is_empty() {
                        self.message.data.push('\n');
                    }
                    self.message.data.push_str(value);
                }
                _ => {}
            }
        }
        done
    }

    fn too_long(&self) -> bool {
        self.line.len() + self.message.data.len() > LONGEST
    }
}

/// An open stream.
#[derive(Debug)]
pub struct Stream {
    body: Incoming,
    reader: Reader,
    waiting: VecDeque<Message>,
    silence: Duration,
}

impl Stream {
    /// The next message; none when the stream has ended, broke or fell silent. It may be dropped while it waits, and nothing is lost.
    pub async fn next(&mut self) -> Option<Message> {
        loop {
            if let Some(message) = self.waiting.pop_front() {
                return Some(message);
            }
            let frame = tokio::time::timeout(self.silence, self.body.frame()).await.ok()??.ok()?;
            if let Some(piece) = frame.data_ref() {
                self.waiting.extend(self.reader.take(piece));
                if self.reader.too_long() {
                    return None;
                }
            }
        }
    }
}

impl Api {
    /// Opens the stream of a session, from the newest event or after one that was read before: its number and its series.
    ///
    /// # Errors
    /// When the API can't be asked or says no.
    pub async fn stream_events(&self, token: &str, after: Option<(&str, &str)>) -> Result<Stream, Failure> {
        let mut request = Request::new(Full::<Bytes>::default());
        let headers = request.headers_mut();
        headers.insert("Accept", HeaderValue::from_static("text/event-stream"));
        // This program opens it, not a person: it must not keep an unused session alive.
        headers.insert("Openpms-Background", HeaderValue::from_static("true"));
        let mut path = String::from("/events?Position=true");
        if let Some((number, series)) = after {
            headers.insert("Last-Event-ID", HeaderValue::from_str(number).map_err(|_| Failure::Unreadable)?);
            if series.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b)) {
                path.push_str("&Series=");
                path.push_str(series);
            }
        }
        let answer = self.send(request, &path, Some(token)).await?;
        let status = answer.status();
        if status.is_success() {
            return Ok(Stream { body: answer.into_body(), reader: Reader::default(), waiting: VecDeque::new(), silence: self.limits.silence });
        }
        Err(Failure::Refused(Problem::read(status, &read(answer).await?)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const TEXT: &[u8] =
        b": keepalive\n\nid: 7\nevent: appointment.updated\ndata: {\"EventNum\":7}\n\nevent: reset\r\ndata: a\r\ndata: b\r\n\r\nid: 9\nevent: posi";

    #[test]
    fn messages_are_whole_however_they_arrive() {
        let expected = vec![
            Message { id: "7".into(), event: "appointment.updated".into(), data: r#"{"EventNum":7}"#.into() },
            Message { id: String::new(), event: "reset".into(), data: "a\nb".into() },
        ];
        for size in [1, 3, 7, TEXT.len()] {
            let mut reader = Reader::default();
            let found: Vec<_> = TEXT.chunks(size).flat_map(|piece| reader.take(piece)).collect();
            assert_eq!(found, expected, "in pieces of {size}");
        }
    }
}
