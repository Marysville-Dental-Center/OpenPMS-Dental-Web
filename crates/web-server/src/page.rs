// SPDX-License-Identifier: AGPL-3.0-or-later
//! The built page, which is part of the program file.

use axum::{
    http::{StatusCode, Uri, header},
    response::{Html, IntoResponse, Response},
};
#[cfg(feature = "trial")]
use std::{
    path::{Component, Path, PathBuf},
    sync::LazyLock,
};

/// Address and content of each file of `web/dist`.
type Files = &'static [(&'static str, &'static [u8])];

static FILES: Files = include!(concat!(env!("OUT_DIR"), "/page_files.rs"));

/// Without `npm run build` before it the program has no page.
pub fn is_built() -> bool {
    of(FILES, "/index.html").is_some()
}

/// Where the empty page for the pictures of an e-mail is. `guard.rs` has its headers.
pub const FRAME: &str = "/message-frame";

const FRAME_PAGE: &str = "<!doctype html><html lang=\"en\"><title>E-mail</title>";

/// The empty page that the page puts a formatted e-mail into once somebody has pressed Show Images. It is the same for everybody and has nothing of the message.
pub async fn frame() -> Html<&'static str> {
    Html(FRAME_PAGE)
}

/// A file of the page, or the page itself for every address that the page knows and the server doesn't.
pub async fn serve(uri: Uri) -> Response {
    #[cfg(feature = "trial")]
    if let Some(folder) = FOLDER.as_deref() {
        return find(|address| of_folder(folder, address), uri.path());
    }
    find(|address| of(FILES, address), uri.path())
}

fn of(files: Files, address: &str) -> Option<&'static [u8]> {
    files.iter().find(|(name, _)| *name == address).map(|(_, content)| *content)
}

/// `OPENPMS_WEB_PAGE`: the page comes from this folder, so that a page that was built anew is there without building the program again.
#[cfg(feature = "trial")]
static FOLDER: LazyLock<Option<PathBuf>> = LazyLock::new(|| std::env::var_os("OPENPMS_WEB_PAGE").map(PathBuf::from));

/// A file below the folder, and nothing beside it.
#[cfg(feature = "trial")]
fn of_folder(folder: &Path, address: &str) -> Option<Vec<u8>> {
    let below = Path::new(address.strip_prefix('/')?);
    let is_plain = below.components().all(|part| matches!(part, Component::Normal(_)));
    is_plain.then(|| std::fs::read(folder.join(below)).ok()).flatten()
}

fn find<Content: IntoResponse>(files: impl Fn(&str) -> Option<Content>, address: &str) -> Response {
    if let Some(content) = files(address) {
        // Files below /assets have a mark of their content in the name, so they never change.
        let keep = if address.starts_with("/assets/") { "public, max-age=31536000, immutable" } else { "no-cache" };
        return ([(header::CONTENT_TYPE, kind(address)), (header::CACHE_CONTROL, keep)], content).into_response();
    }
    let last = address.rsplit('/').next().unwrap_or_default();
    if last.contains('.') || address.starts_with("/assets/") {
        return (StatusCode::NOT_FOUND, "Not found").into_response();
    }
    match files("/index.html") {
        Some(content) => ([(header::CONTENT_TYPE, kind("index.html")), (header::CACHE_CONTROL, "no-cache")], content).into_response(),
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
        let file = find(|address| of(PAGE, address), "/assets/a-1.js");
        assert_eq!(header(&file, header::CONTENT_TYPE), "text/javascript; charset=utf-8");
        assert!(header(&file, header::CACHE_CONTROL).contains("immutable"));
        for address in ["/", "/index.html", "/patients/912/account"] {
            let page = find(|one| of(PAGE, one), address);
            assert_eq!(page.status(), StatusCode::OK, "{address}");
            assert_eq!(header(&page, header::CACHE_CONTROL), "no-cache", "{address}");
        }
    }

    #[test]
    fn a_missing_file_is_not_answered_with_the_page() {
        assert_eq!(find(|address| of(PAGE, address), "/assets/old-2.js").status(), StatusCode::NOT_FOUND);
        assert_eq!(find(|address| of(PAGE, address), "/favicon.ico").status(), StatusCode::NOT_FOUND);
    }

    #[test]
    fn without_a_built_page_the_program_says_so() {
        assert_eq!(find(|address| of(&[], address), "/").status(), StatusCode::SERVICE_UNAVAILABLE);
    }

    #[cfg(feature = "trial")]
    #[test]
    fn of_a_folder_only_what_is_in_it() {
        let folder = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        assert!(of_folder(&folder, "/page.rs").is_some());
        for not in ["/../Cargo.toml", "//etc/hostname", "/", "/tests", "page.rs", "/nothing.js"] {
            assert!(of_folder(&folder, not).is_none(), "{not}");
        }
    }
}
