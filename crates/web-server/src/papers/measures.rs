// SPDX-License-Identifier: AGPL-3.0-or-later
//! The fonts that papers are drawn with, for the page that edits layouts (docs/web-server.md, "The fonts for the page"). With the same widths and heights it breaks
//! a text into the same lines as the paper has, and with the same files the letters on the screen are as wide as those on paper.

use super::{Shared, asks, is_held, mark_of, no_fonts, shown};
use crate::{refusal::Refusal, sessions::Session};
use axum::{
    body::Bytes,
    extract::{Path, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::Response,
};
use paper::{FontFile, Fonts};
use ring::digest::{SHA256, digest};
use serde_json::{Value, json};
use std::{collections::HashMap, fmt::Write};

pub struct Measures {
    /// The answer of `/app/papers/Fonts`.
    about: Bytes,
    mark: HeaderValue,
    /// By the names that the answer gives them.
    files: HashMap<String, Bytes>,
}

impl Measures {
    pub fn new(fonts: &Fonts) -> Self {
        let (mut files, mut about_files) = (HashMap::new(), Vec::new());
        for file in fonts.files() {
            let name = file.data.map(|data| {
                // Named by its content, so that another file never comes under an old name.
                let name = digest(&SHA256, data).as_ref().iter().take(8).fold(String::new(), |mut text, byte| {
                    let _ = write!(text, "{byte:02x}");
                    text
                });
                files.entry(name.clone()).or_insert_with(|| Bytes::copy_from_slice(data));
                name
            });
            about_files.push(json!({ "Family": file.family, "Bold": file.bold, "Units": file.units, "Widths": in_rows(&file), "File": name }));
        }
        let names = fonts.names().into_iter().map(|font| {
            let heights = font.heights;
            json!({ "Name": font.name, "Bold": font.bold, "FontFile": font.file, "IsStandIn": font.is_stand_in,
                "Ascent": heights.ascent, "Descent": heights.descent, "Pitch": heights.pitch })
        });
        let about: Bytes = json!({ "Fonts": names.collect::<Vec<_>>(), "FontFiles": about_files }).to_string().into();
        Self { mark: mark_of(&about), about, files }
    }
}

/// `[[32, [569, 569, 727]], …]`: the code of a letter, and the widths of it and of those that follow it without a gap. Much shorter than each with its code.
fn in_rows(file: &FontFile<'_>) -> Value {
    let mut rows: Vec<(u32, Vec<u16>)> = Vec::new();
    for (letter, width) in &file.widths {
        let code = u32::from(*letter);
        match rows.last_mut() {
            Some((first, widths)) if *first + widths.len() as u32 == code => widths.push(*width),
            _ => rows.push((code, vec![*width])),
        }
    }
    json!(rows)
}

fn given_out(content: Option<Bytes>, kind: &'static str, mark: HeaderValue, session: &Session) -> Response {
    let is_there = content.is_some();
    let mut answer = shown(content, mark, "fonts of papers", session);
    if is_there {
        answer.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static(kind));
    }
    answer
}

/// Which fonts there are, which stands for which, and their measures.
pub async fn all(State(app): Shared, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = asks(&app, &headers)?;
    let Measures { about, mark, .. } = app.papers.measures.as_ref().ok_or_else(no_fonts)?;
    let content = (!is_held(&headers, mark)).then(|| about.clone());
    Ok(given_out(content, "application/json", mark.clone(), &session))
}

/// One of the files that the answer above names. No other file of the server can be asked for.
pub async fn file(State(app): Shared, Path(name): Path<String>, headers: HeaderMap) -> Result<Response, Refusal> {
    let session = asks(&app, &headers)?;
    let files = &app.papers.measures.as_ref().ok_or_else(no_fonts)?.files;
    let (name, file) = files.get_key_value(&name).ok_or_else(|| Refusal::new(StatusCode::NOT_FOUND, "not_found", "There is no such font."))?;
    let mark = HeaderValue::try_from(format!("\"{name}\"")).expect("hexadecimal digits");
    let content = (!is_held(&headers, &mark)).then(|| file.clone());
    Ok(given_out(content, "font/ttf", mark, &session))
}
