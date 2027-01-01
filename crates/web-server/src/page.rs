// SPDX-License-Identifier: AGPL-3.0-or-later
//! The built page, which is part of the program file.

use axum::{
    http::{StatusCode, Uri, header},
    response::{IntoResponse, Response},
};

/// Address and content of each file of `web/dist`.
type Files = &'static [(&'static str, &'static [u8])];

static FILES: Files = include!(concat!(env!("OUT_DIR"), "/page_files.rs"));

/// A file of the page, or the page itself for every address that the page knows and the server doesn't.
pub async fn serve(uri: Uri) -> Response {
    find(FILES, uri.path())
}

fn find(files: Files, address: &str) -> Response {
    if let Some((name, content)) = files.iter().find(|(name, _)| *name == address) {
        // Files below /assets have a mark of their content in the name, so they never change.
        let keep = if name.starts_with("/assets/") { "public, max-age=31536000, immutable" } else { "no-cache" };
        return ([(header::CONTENT_TYPE, kind(name)), (header::CACHE_CONTROL, keep)], *content).into_response();
    }
    let last = address.rsplit('/').next().unwrap_or_default();
    if last.contains('.') || address.starts_with("/assets/") {
        return (StatusCode::NOT_FOUND, "Not found").into_response();
    }
    match files.iter().find(|(name, _)| *name == "/index.html") {
        Some((_, content)) => ([(header::CONTENT_TYPE, kind("index.html")), (header::CACHE_CONTROL, "no-cache")], *content).into_response(),
        None => (StatusCode::SERVICE_UNAVAILABLE, "This program was built without its page. Build web/ first, then the program.").into_response(),
    }
}

fn kind(name: &str) -> &'static str {
    match name.rsplit('.').next().unwrap_or_default() {
        "html" => "text/html; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "wasm" => "application/wasm",
        _ => "application/octet-stream",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PAGE: Files = &[("/assets/a-1.js", b"js"), ("/index.html", b"<html>")];

    fn header(answer: &Response, name: header::HeaderName) -> &str {
        answer.headers().get(name).and_then(|v| v.to_str().ok()).unwrap_or_default()
    }

    #[test]
    fn a_file_is_kept_for_long_and_the_page_is_not() {
        let file = find(PAGE, "/assets/a-1.js");
        assert_eq!(header(&file, header::CONTENT_TYPE), "text/javascript; charset=utf-8");
        assert!(header(&file, header::CACHE_CONTROL).contains("immutable"));
        for address in ["/", "/index.html", "/patients/912/account"] {
            let page = find(PAGE, address);
            assert_eq!(page.status(), StatusCode::OK, "{address}");
            assert_eq!(header(&page, header::CACHE_CONTROL), "no-cache", "{address}");
        }
    }

    #[test]
    fn a_missing_file_is_not_answered_with_the_page() {
        assert_eq!(find(PAGE, "/assets/old-2.js").status(), StatusCode::NOT_FOUND);
        assert_eq!(find(PAGE, "/favicon.ico").status(), StatusCode::NOT_FOUND);
    }

    #[test]
    fn without_a_built_page_the_program_says_so() {
        assert_eq!(find(&[], "/").status(), StatusCode::SERVICE_UNAVAILABLE);
    }
}
