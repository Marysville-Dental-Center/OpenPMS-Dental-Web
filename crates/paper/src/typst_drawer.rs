// SPDX-License-Identifier: AGPL-3.0-or-later
//! The [`Drawer`] that uses Typst. Nothing outside this file knows Typst.
//!
//! Typst gets one page setting and then only things at fixed places. Each line of text is put into a block far wider than paper, so that
//! Typst never breaks it, and stands with its baseline on the place that was worked out before. Kerning and joined letters are off,
//! as GDI+ doesn't use them.

use crate::{
    drawing::{Area, Drawer, Mark, POINTS, Page, Picture},
    error::PaperError,
    fonts::Fonts,
    layout::Color,
};
use std::{fmt::Write, sync::Arc};
use typst::{
    Library, LibraryExt, World,
    diag::{FileError, FileResult, SourceDiagnostic},
    foundations::{Bytes, Datetime, Duration, Smart},
    syntax::{FileId, Source},
    text::{Font, FontBook},
    utils::LazyHash,
};
use typst_layout::PagedDocument;
use typst_pdf::PdfOptions;

/// What Typst is told once.
const START: &str = "#set text(fallback: false, kerning: false, ligatures: false, hyphenate: false, overhang: false, cjk-latin-spacing: none, \
                     dir: ltr, top-edge: \"baseline\", bottom-edge: \"baseline\")\n#set par(justify: false)\n";
/// Wider than any paper, in points.
const ENDLESS: &str = "9999pt";

/// Draws with Typst.
pub struct TypstDrawer {
    library: LazyHash<Library>,
    book: LazyHash<FontBook>,
    fonts: Vec<Font>,
}

impl TypstDrawer {
    /// A drawer for pages that were made with these fonts.
    pub fn new(fonts: &Fonts) -> Result<Self, PaperError> {
        let mut book = FontBook::new();
        let mut drawn = Vec::new();
        for (at, face) in fonts.faces().iter().enumerate() {
            let font = Font::new(Bytes::new(face.data.clone()), face.index)
                .ok_or_else(|| PaperError::Drawing(format!("Font number {at} of the folder can't be used")))?;
            // Each font gets a name of its own, so that Typst can't choose another.
            let mut info = font.info().clone();
            info.family = family(at);
            book.push(info);
            drawn.push(font);
        }
        Ok(Self { library: LazyHash::new(<Library as LibraryExt>::default()), book: LazyHash::new(book), fonts: drawn })
    }
}

impl Drawer for TypstDrawer {
    fn pdf(&self, title: &str, pages: &[Page]) -> Result<Vec<u8>, PaperError> {
        if pages.is_empty() {
            return Err(PaperError::NoPages);
        }
        let paper = Paper { drawer: self, source: Source::detached(source(title, pages)), pictures: pictures(pages).collect() };
        let made = typst::compile::<PagedDocument>(&paper).output.and_then(|document| {
            let options = PdfOptions { creator: Smart::Custom(Some("Open PMS - Dental".to_owned())), tagged: false, ..PdfOptions::default() };
            typst_pdf::pdf(&document, &options)
        });
        // Typst remembers what it has laid out, and that is about patients.
        comemo::evict(0);
        made.map_err(|errors| PaperError::Drawing(said(&errors)))
    }
}

/// Typst's own words. They name its functions, and never the text of a page.
fn said(errors: &[SourceDiagnostic]) -> String {
    errors.iter().map(|error| error.message.as_str()).collect::<Vec<_>>().join("; ")
}

fn family(at: usize) -> String {
    format!("paper-{at}")
}

/// One text to be laid out, for Typst a world with one file.
struct Paper<'a> {
    drawer: &'a TypstDrawer,
    source: Source,
    /// By the number in their names.
    pictures: Vec<&'a Picture>,
}

impl World for Paper<'_> {
    fn library(&self) -> &LazyHash<Library> {
        &self.drawer.library
    }

    fn book(&self) -> &LazyHash<FontBook> {
        &self.drawer.book
    }

    fn main(&self) -> FileId {
        self.source.id()
    }

    fn source(&self, id: FileId) -> FileResult<Source> {
        if id == self.source.id() { Ok(self.source.clone()) } else { Err(FileError::AccessDenied) }
    }

    /// Nothing is read from the disk or the network: a file is a picture that is here.
    fn file(&self, id: FileId) -> FileResult<Bytes> {
        let number = id.get().vpath().get_without_slash().strip_prefix("picture-").and_then(|number| number.parse::<usize>().ok());
        let picture = number.and_then(|number| self.pictures.get(number)).ok_or(FileError::AccessDenied)?;
        Ok(Bytes::new(Arc::clone(picture.points())))
    }

    fn font(&self, index: usize) -> Option<Font> {
        self.drawer.fonts.get(index).cloned()
    }

    fn today(&self, _: Option<Duration>) -> Option<Datetime> {
        None
    }
}

/// The pictures in the order in which [`source`] names them.
fn pictures(pages: &[Page]) -> impl Iterator<Item = &Picture> {
    pages.iter().flat_map(|page| &page.marks).filter_map(|mark| if let Mark::Picture(_, picture) = mark { Some(picture) } else { None })
}

fn source(title: &str, pages: &[Page]) -> String {
    let mut pictures = 0;
    let mut out = format!("#set document(title: {}, date: none)\n{START}", quoted(title));
    for (at, page) in pages.iter().enumerate() {
        // Setting the page begins a new one, except before the first.
        let size = format!("width: {}, height: {}", points(page.width), points(page.height));
        add(&mut out, format_args!("#page({size}, margin: 0pt)[\n"));
        for mark in &page.marks {
            add_mark(&mut out, mark, &mut pictures);
        }
        add(&mut out, format_args!("] // {}\n", at + 1));
    }
    out
}

fn add(out: &mut String, what: std::fmt::Arguments<'_>) {
    // Writing into a String can't fail.
    let _ = out.write_fmt(what);
}

/// `pictures` counts those that were named already.
fn add_mark(out: &mut String, mark: &Mark, pictures: &mut usize) {
    match mark {
        Mark::Text { x, baseline, face, size, text, color, clip } => {
            let corner = clip.map_or((0.0, 0.0), |clip| (clip.x, clip.y));
            let text = format!(
                "place(top + left, dx: {}, dy: {}, block(width: {ENDLESS}, text(font: {}, size: {}, fill: {}, {})))",
                points(x - corner.0),
                points(baseline - corner.1),
                quoted(&family(*face)),
                points(*size),
                paint(*color),
                quoted(text)
            );
            match clip {
                None => add(out, format_args!("#{text}\n")),
                Some(Area { x, y, width, height }) => add(
                    out,
                    format_args!(
                        "#place(top + left, dx: {}, dy: {}, block(width: {}, height: {}, clip: true, {text}))\n",
                        points(*x),
                        points(*y),
                        points(*width),
                        points(*height)
                    ),
                ),
            }
        }
        Mark::Line { from, to, thickness, color } => add(
            out,
            format_args!(
                "#place(top + left, line(start: ({}, {}), end: ({}, {}), stroke: (paint: {}, thickness: {}, cap: \"butt\")))\n",
                points(from.0),
                points(from.1),
                points(to.0),
                points(to.1),
                paint(*color),
                points(*thickness)
            ),
        ),
        Mark::Fill(area, color) => add(
            out,
            format_args!(
                "#place(top + left, dx: {}, dy: {}, rect(width: {}, height: {}, stroke: none, fill: {}))\n",
                points(area.x),
                points(area.y),
                points(area.width),
                points(area.height),
                paint(*color)
            ),
        ),
        Mark::Picture(area, picture) => {
            let (width, height) = picture.size();
            add(
                out,
                format_args!(
                    "#place(top + left, dx: {}, dy: {}, image(read(\"/picture-{pictures}\", encoding: none), \
                     format: (encoding: \"rgba8\", width: {width}, height: {height}), width: {}, height: {}, fit: \"stretch\"))\n",
                    points(area.x),
                    points(area.y),
                    points(area.width),
                    points(area.height)
                ),
            );
            *pictures += 1;
        }
        Mark::Shape { outlines, color, edge, thickness } => {
            let place = |(x, y): &(f64, f64)| format!("({}, {})", points(*x), points(*y));
            let mut parts = String::new();
            for outline in outlines {
                for (at, corner) in outline.iter().enumerate() {
                    add(&mut parts, format_args!(", curve.{}({})", if at == 0 { "move" } else { "line" }, place(corner)));
                }
                parts.push_str(", curve.close(mode: \"straight\")");
            }
            add(
                out,
                format_args!(
                    "#place(top + left, curve(fill: {}, fill-rule: \"even-odd\", stroke: (paint: {}, thickness: {}, join: \"round\"){parts}))\n",
                    paint(*color),
                    paint(*edge),
                    points(*thickness)
                ),
            );
        }
        Mark::Dot(area, color) => add(
            out,
            format_args!(
                "#place(top + left, dx: {}, dy: {}, ellipse(width: {}, height: {}, stroke: none, fill: {}))\n",
                points(area.x),
                points(area.y),
                points(area.width),
                points(area.height),
                paint(*color)
            ),
        ),
    }
}

/// Hundredths of an inch as Typst reads a length.
fn points(units: f64) -> String {
    format!("{:.4}pt", units * POINTS)
}

fn paint(Color(red, green, blue): Color) -> String {
    format!("rgb({red}, {green}, {blue})")
}

/// A text as a Typst string, so that nothing in it is taken for a command.
fn quoted(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 2);
    out.push('"');
    for c in text.chars() {
        match c {
            '"' | '\\' => out.extend(['\\', c]),
            c if c.is_control() => add(&mut out, format_args!("\\u{{{:x}}}", u32::from(c))),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn text_stays_text() {
        assert_eq!(quoted("a \"b\" \\ #panic() \n"), "\"a \\\"b\\\" \\\\ #panic() \\u{a}\"");
    }

    #[test]
    fn lengths_are_points() {
        assert_eq!(points(100.0), "72.0000pt");
        assert_eq!(points(-10.0), "-7.2000pt");
    }
}
