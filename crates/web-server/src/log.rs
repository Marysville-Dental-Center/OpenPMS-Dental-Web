// SPDX-License-Identifier: AGPL-3.0-or-later
//! The program's log: its output, one line of JSON each. Never an address, a name or content.

use serde_json::{Value, json};
use std::io::Write;

pub fn line(line: &Value) {
    // A log that can't be written stops nobody's work.
    let _ = writeln!(std::io::stdout(), "{line}");
}

/// Something that whoever looks after the server should know.
pub fn note(what: &str, why: &str) {
    line(&json!({ "what": what, "why": why }));
}
