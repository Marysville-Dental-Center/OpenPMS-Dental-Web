// SPDX-License-Identifier: AGPL-3.0-or-later
//! Live changes of one session: one stream from the API, shared by all its browser windows.

use api_client::events::Message;
use axum::response::sse::Event;
use futures_util::{Stream, stream};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    collections::VecDeque,
    convert::Infallible,
    sync::{Arc, Mutex, MutexGuard, PoisonError},
};
use tokio::sync::broadcast::{self, Receiver, error::RecvError};

/// So many changes are kept for a window whose connection broke.
const KEPT: usize = 1000;
/// A window that is further behind than this reads everything again.
const BEHIND: usize = 256;

/// One message to the windows.
#[derive(Debug)]
pub struct Line {
    event: &'static str,
    /// Where the window goes on after a break: which count, and the number in it.
    id: Option<(u64, u64)>,
    data: String,
    /// Nothing comes after it.
    last: bool,
}

pub struct Hub {
    state: Mutex<State>,
    tell: broadcast::Sender<Arc<Line>>,
}

#[derive(Default)]
struct State {
    /// Goes up when the API's count begins anew or changes were missed.
    count: u64,
    /// Every change after this number is in `kept`; none: the API hasn't said yet where it stands.
    from: Option<u64>,
    kept: VecDeque<(u64, Arc<Line>)>,
    series: String,
    newest: u64,
    /// Whether the API's stream is open, so that a position may be told.
    alive: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Position {
    series: String,
    event_num: u64,
}

impl Line {
    fn reset() -> Self {
        Self { event: "reset", id: None, data: "null".into(), last: false }
    }
}

impl Hub {
    pub fn new() -> Self {
        Self { state: Mutex::default(), tell: broadcast::channel(BEHIND).0 }
    }

    fn state(&self) -> MutexGuard<'_, State> {
        // Each change of the state is whole in itself, so a panic elsewhere leaves nothing half done.
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Takes a message of the API.
    pub fn hear(&self, message: Message) {
        let mut state = self.state();
        match message.event.as_str() {
            "reset" => {
                *state = State { count: state.count + 1, ..State::default() };
                self.send(Line::reset());
            }
            "position" => {
                let Ok(now) = serde_json::from_str::<Position>(&message.data) else { return };
                state.from.get_or_insert(now.event_num);
                state.newest = state.newest.max(now.event_num);
                state.series = now.series;
                state.alive = true;
                self.send(state.position());
            }
            _ => {
                let Ok(number) = message.id.parse::<u64>() else { return };
                state.newest = state.newest.max(number);
                let line = self.send(Line { event: "change", id: Some((state.count, number)), data: message.data, last: false });
                state.kept.push_back((number, line));
                if state.kept.len() > KEPT
                    && let Some((gone, _)) = state.kept.pop_front()
                {
                    state.from = Some(gone);
                }
            }
        }
    }

    fn send(&self, line: Line) -> Arc<Line> {
        let line = Arc::new(line);
        // Nobody listening is no fault.
        let _ = self.tell.send(Arc::clone(&line));
        line
    }

    /// The API's stream is away. Until it is back no position is told, and the windows say that changes may not show.
    pub fn lost(&self) {
        self.state().alive = false;
    }

    /// Where to go on with the API's stream: the number and the series.
    pub fn position(&self) -> Option<(String, String)> {
        let state = self.state();
        state.from.map(|_| (state.newest.to_string(), state.series.clone()))
    }

    /// Tells the windows about the session itself.
    pub fn session(&self, data: &Value, last: bool) {
        self.send(Line { event: "session", id: None, data: data.to_string(), last });
    }

    /// Tells the windows how far a scan is.
    pub fn scan(&self, data: &Value) {
        self.send(Line { event: "scan", id: None, data: data.to_string(), last: false });
    }

    /// What a window gets: first what it missed after `after`, then what comes.
    pub fn listen(&self, after: Option<&str>) -> impl Stream<Item = Result<Event, Infallible>> + use<> {
        let (first, receiver) = self.open(after);
        stream::unfold((first, Some(receiver)), |(mut waiting, mut receiver)| async move {
            let line = match waiting.pop_front() {
                Some(line) => line,
                None => match receiver.as_mut()?.recv().await {
                    Ok(line) => line,
                    Err(RecvError::Closed) => return None,
                    Err(RecvError::Lagged(_)) => Arc::new(Line::reset()),
                },
            };
            if line.last {
                receiver = None;
            }
            let mut event = Event::default().event(line.event).data(&line.data);
            if let Some((count, number)) = line.id {
                event = event.id(format!("{count}-{number}"));
            }
            Some((Ok(event), (waiting, receiver)))
        })
    }

    fn open(&self, after: Option<&str>) -> (VecDeque<Arc<Line>>, Receiver<Arc<Line>>) {
        // While the state is held, nothing is sent: so nothing is missed between what was kept and what comes, and nothing comes twice.
        let state = self.state();
        let receiver = self.tell.subscribe();
        let mut first = VecDeque::new();
        if let Some(after) = after {
            let number =
                after.split_once('-').filter(|(count, _)| count.parse() == Ok(state.count)).and_then(|(_, number)| number.parse::<u64>().ok());
            match number {
                Some(number) if state.from.is_some_and(|from| from <= number) => {
                    first.extend(state.kept.iter().filter(|(one, _)| *one > number).map(|(_, line)| Arc::clone(line)));
                }
                _ => first.push_back(Arc::new(Line::reset())),
            }
        }
        if state.alive {
            first.push_back(Arc::new(state.position()));
        }
        (first, receiver)
    }
}

impl State {
    fn position(&self) -> Line {
        let data = json!({ "Series": self.series, "EventNum": self.newest }).to_string();
        Line { event: "position", id: Some((self.count, self.newest)), data, last: false }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn change(number: u64) -> Message {
        Message { id: number.to_string(), event: "appointment.updated".into(), data: format!(r#"{{"EventNum":{number}}}"#) }
    }

    fn position(number: u64) -> Message {
        Message { id: number.to_string(), event: "position".into(), data: format!(r#"{{"Series":"a","EventNum":{number}}}"#) }
    }

    fn told(hub: &Hub, after: Option<&str>) -> Vec<String> {
        let name = |line: &Arc<Line>| line.id.map_or_else(|| line.event.into(), |(_, number)| format!("{} {number}", line.event));
        hub.open(after).0.iter().map(name).collect()
    }

    #[test]
    fn a_window_gets_what_it_missed() {
        let hub = Hub::new();
        assert!(told(&hub, None).is_empty(), "nothing is told before the API has said where it stands");
        for message in [position(10), change(11), change(13), position(14)] {
            hub.hear(message);
        }
        assert_eq!(told(&hub, None), ["position 14"]);
        assert_eq!(told(&hub, Some("0-11")), ["change 13", "position 14"]);
        assert_eq!(told(&hub, Some("0-10")), ["change 11", "change 13", "position 14"]);
        assert_eq!(hub.position(), Some(("14".into(), "a".into())));
    }

    #[test]
    fn what_cannot_be_known_is_read_again() {
        let hub = Hub::new();
        hub.hear(position(10));
        for number in 11..=(11 + KEPT as u64) {
            hub.hear(change(number));
        }
        assert_eq!(told(&hub, Some("0-10"))[0], "reset", "older than what is kept");
        assert_eq!(told(&hub, Some("0-11"))[0], "change 12");
        assert_eq!(told(&hub, Some("nonsense"))[0], "reset");
        hub.hear(Message { event: "reset".into(), ..Message::default() });
        assert_eq!(told(&hub, Some("0-1011")), ["reset"], "a number of the count before");
        hub.hear(position(3));
        assert_eq!(told(&hub, Some("1-3")), ["position 3"]);
    }

    #[test]
    fn no_position_is_told_while_the_api_is_away() {
        let hub = Hub::new();
        hub.hear(position(10));
        hub.lost();
        assert!(told(&hub, None).is_empty());
        hub.hear(position(10));
        assert_eq!(told(&hub, None), ["position 10"]);
    }
}
