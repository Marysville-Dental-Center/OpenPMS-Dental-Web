// SPDX-License-Identifier: AGPL-3.0-or-later
//! The chart on paper: its entries in a table that goes over as many pages as it needs, each with its note below it. After `ControlChart.pd2_PrintPage` and
//! `ControlChart.PrintDay` of the Windows app, with what was left out said at the top.
//!
//! Nothing is cut off and nothing gets dots: a dose stands in such a note. What can't be drawn makes no paper.

use crate::{
    drawing::{Area, Mark, Page, Picture},
    error::PaperError,
    fonts::Fonts,
    layout::{Align, Color, Font, MOST_PAGES},
    text::{Letters, PAPER, TABS},
};

const WIDTH: f64 = 850.0;
const HEIGHT: f64 = 1100.0;
const LEFT: f64 = 25.0;
const TOP: f64 = 40.0;
const WIDE: f64 = 800.0;
/// Where the entries end. Below it stands the foot.
const BOTTOM: f64 = 1040.0;
const FOOT: f64 = 1052.0;
const HEADINGS: f64 = 15.0;
/// What the line for the signature needs below the last entry.
const SIGNATURE: f64 = 45.0;
/// Between a text and the lines around it.
const AIR: f64 = 2.0;
/// The most columns and entries of one paper.
const MOST_COLUMNS: usize = 60;
const MOST_ROWS: usize = 20_000;

const HEADINGS_GROUND: Color = Color(211, 211, 211);
const LINES: Color = Color(190, 190, 190);

/// A column of the table.
#[derive(Clone, Debug)]
pub struct ChartColumn {
    /// What stands above it.
    pub heading: String,
    /// In hundredths of an inch. All are made narrower together if they are wider than the page.
    pub width: f64,
    /// How its cells are aligned.
    pub align: Align,
}

/// An entry of the chart.
#[derive(Clone, Debug)]
pub struct ChartRow {
    /// One text for each column.
    pub cells: Vec<String>,
    /// Stands below the cells. Empty: none.
    pub note: String,
    /// The color of its letters. One that is too light for white paper is made darker.
    pub color: Color,
    /// The color behind it.
    pub ground: Option<Color>,
}

/// What stands above the table.
#[derive(Clone, Debug)]
pub enum ChartHead {
    /// On every page: the title in the middle, the day at the right, and the patient's line, or the shorter one where that is too wide.
    EveryPage {
        /// Today's date.
        day: String,
        /// The patient's name and number.
        patient: String,
        /// The same with an initial.
        shorter: String,
    },
    /// On the first page only: lines in the middle, and the patient's picture at the left.
    FirstPage {
        /// Practice, patient, birth date and so on.
        lines: Vec<String>,
        /// 80 by 80 at most.
        picture: Option<Picture>,
    },
}

/// A chart, ready to be drawn.
#[derive(Clone, Debug)]
pub struct ChartPaper {
    /// At the top.
    pub title: String,
    /// What stands above the table.
    pub head: ChartHead,
    /// What is shown and what isn't, above the table of the first page.
    pub about: Vec<String>,
    /// The columns.
    pub columns: Vec<ChartColumn>,
    /// The entries, in their order.
    pub rows: Vec<ChartRow>,
    /// Such as "Signature____", below the last entry.
    pub signature: Option<String>,
    /// At the foot of each page, before its number.
    pub foot: String,
}

fn cell_font() -> Font {
    Font::new("Microsoft Sans Serif", 8.5)
}

fn bold(size: f64) -> Font {
    Font::bold("Arial", size)
}

/// Dark enough to be read on white.
fn readable(Color(red, green, blue): Color) -> Color {
    let light = (299 * u32::from(red) + 587 * u32::from(green) + 114 * u32::from(blue)) / 1000;
    if light <= 150 {
        return Color(red, green, blue);
    }
    let darker = |part: u8| (u32::from(part) * 130 / light).min(255) as u8;
    Color(darker(red), darker(green), darker(blue))
}

struct Drawing<'a> {
    fonts: &'a Fonts,
    paper: &'a ChartPaper,
    /// The left edge of each column, and the right one of the last.
    edges: Vec<f64>,
    pages: Vec<Vec<Mark>>,
    y: f64,
    /// Entries stand on this page already.
    has_rows: bool,
}

impl<'a> Drawing<'a> {
    fn marks(&mut self) -> &mut Vec<Mark> {
        if self.pages.is_empty() {
            self.pages.push(Vec::new());
        }
        let last = self.pages.len() - 1;
        &mut self.pages[last]
    }

    fn letters(&self, text: &str, font: &Font) -> Result<Letters<'a>, PaperError> {
        Ok(Letters::new(self.fonts.find_for(font, text)?, font, PAPER))
    }

    fn text(&mut self, text: &str, font: &Font, room: Area, align: Align, color: Color) -> Result<(), PaperError> {
        if !text.is_empty() {
            let letters = self.letters(text, font)?;
            letters.draw(text, room, align, TABS, color, self.marks());
        }
        Ok(())
    }

    fn rule(&mut self, from: (f64, f64), to: (f64, f64), color: Color) {
        self.marks().push(Mark::Line { from, to, thickness: 1.0, color });
    }

    fn left(&self) -> f64 {
        self.edges[0]
    }

    fn right(&self) -> f64 {
        self.edges[self.edges.len() - 1]
    }

    /// Where the table begins on the first page.
    fn first_head(&mut self) -> Result<(), PaperError> {
        let paper = self.paper;
        self.y = match &paper.head {
            ChartHead::EveryPage { .. } => every_page_head(),
            ChartHead::FirstPage { lines, picture } => {
                self.text(&paper.title, &bold(13.0), area(LEFT, TOP, WIDE, 0.0), Align::Center, Color::BLACK)?;
                let mut y = TOP + 24.0;
                for line in lines {
                    self.text(line, &bold(10.0), area(LEFT, y, WIDE, 0.0), Align::Center, Color::BLACK)?;
                    y += 18.0;
                }
                if let Some(picture) = picture {
                    let (width, height) = picture.size();
                    let scale = 80.0 / f64::from(width.max(height));
                    let place = area(LEFT, TOP, f64::from(width) * scale, f64::from(height) * scale);
                    self.marks().push(Mark::Picture(place, picture.clone()));
                    y = y.max(TOP + 86.0);
                }
                y + 8.0
            }
        };
        for line in &paper.about {
            let font = Font::new("Arial", 9.0);
            let high = self.letters(line, &font)?.height(line, WIDE, None);
            self.text(line, &font, area(LEFT, self.y, WIDE, 0.0), Align::Left, Color::BLACK)?;
            self.y += high;
        }
        if !paper.about.is_empty() {
            self.y += 8.0;
        }
        if self.y > BOTTOM / 2.0 {
            return Err(PaperError::Layout("what stands above its table is too long"));
        }
        Ok(())
    }

    fn headings(&mut self) -> Result<(), PaperError> {
        let (paper, y) = (self.paper, self.y);
        let (left, right) = (self.left(), self.right());
        self.marks().push(Mark::Fill(area(left, y, right - left, HEADINGS), HEADINGS_GROUND));
        for (at, column) in paper.columns.iter().enumerate() {
            let (from, to) = (self.edges[at], self.edges[at + 1]);
            let font = Font::bold("Microsoft Sans Serif", 8.5);
            let wide = self.letters(&column.heading, &font)?.wide(&column.heading);
            // A heading that is wider than its column is made smaller, as it must stay on one line.
            let font = Font { size: font.size * ((to - from) / wide.max(1.0)).min(1.0), ..font };
            self.text(&column.heading, &font, area(from, y + 1.0, to - from, 0.0), Align::Center, Color::BLACK)?;
            self.rule((to, y), (to, y + HEADINGS), Color::BLACK);
        }
        for (from, to) in [((left, y), (right, y)), ((left, y), (left, y + HEADINGS)), ((left, y + HEADINGS), (right, y + HEADINGS))] {
            self.rule(from, to, Color::BLACK);
        }
        self.y += HEADINGS;
        self.has_rows = false;
        Ok(())
    }

    fn next_page(&mut self) -> Result<(), PaperError> {
        if self.pages.len() >= MOST_PAGES {
            return Err(PaperError::Layout("it has too many pages"));
        }
        let (left, right, y) = (self.left(), self.right(), self.y);
        self.rule((left, y), (right, y), Color::BLACK);
        self.pages.push(Vec::new());
        self.y = if matches!(self.paper.head, ChartHead::EveryPage { .. }) { every_page_head() } else { TOP };
        self.headings()
    }

    /// The ground, and the lines at both sides, of a part of an entry.
    fn sides(&mut self, height: f64, ground: Option<Color>) {
        let (left, right, y) = (self.left(), self.right(), self.y);
        if let Some(ground) = ground {
            self.marks().push(Mark::Fill(area(left, y, right - left, height), ground));
        }
        self.rule((left, y), (left, y + height), Color::BLACK);
        self.rule((right, y), (right, y + height), Color::BLACK);
    }

    fn row(&mut self, row: &ChartRow, bottom: f64) -> Result<(), PaperError> {
        let paper = self.paper;
        let (font, color) = (cell_font(), if row.ground.is_some() { row.color } else { readable(row.color) });
        let mut high: f64 = 0.0;
        for (at, cell) in row.cells.iter().enumerate() {
            high = high.max(self.letters(cell, &font)?.height(cell, self.edges[at + 1] - self.edges[at], None));
        }
        let pitch = self.letters("", &font)?.pitch();
        let high = high.max(pitch) + AIR;
        // The note is below the third column and those behind it, or all of them where there are fewer.
        let from = if paper.columns.len() < 3 { self.left() } else { self.edges[2] };
        let (note_wide, letters) = (self.right() - from, self.letters(&row.note, &font)?);
        let lines = |text: &str| ((letters.height(text, note_wide, None) / pitch).floor() as usize).max(usize::from(!text.is_empty()));
        let beside = lines(&row.note).min(2) as f64 * pitch + if row.note.is_empty() { 0.0 } else { AIR };
        if self.y + high + beside > bottom && self.has_rows {
            self.next_page()?;
        }
        if self.y + high + beside > bottom {
            return Err(PaperError::Layout("a cell of it is longer than a page"));
        }
        self.sides(high, row.ground);
        for (at, (cell, column)) in row.cells.iter().zip(&paper.columns).enumerate() {
            let (left, right) = (self.edges[at], self.edges[at + 1]);
            self.text(cell, &font, area(left, self.y + 1.0, right - left, 0.0), column.align, color)?;
            self.rule((right, self.y), (right, self.y + high), LINES);
        }
        self.y += high;
        self.has_rows = true;

        let mut rest = row.note.as_str();
        while !rest.is_empty() {
            let (all, mut fit) = (lines(rest), ((bottom - self.y - AIR) / pitch).floor().max(0.0) as usize);
            if fit < all.min(2) {
                self.next_page()?;
                continue;
            }
            // One line alone isn't left for the next page.
            if all == fit + 1 && fit > 2 {
                fit -= 1;
            }
            let end = if all <= fit { rest.len() } else { letters.fitting(rest, note_wide, fit as f64) };
            if end == 0 {
                return Err(PaperError::Layout("a note of it has no room"));
            }
            let part = &rest[..end];
            let high = letters.height(part, note_wide, None) + AIR;
            self.sides(high, row.ground);
            self.text(part, &font, area(from, self.y, note_wide, 0.0), Align::Left, color)?;
            self.y += high;
            self.has_rows = true;
            rest = &rest[end..];
            if !rest.is_empty() {
                self.next_page()?;
            }
        }
        let (left, right, y) = (self.left(), self.right(), self.y);
        self.rule((left, y), (right, y), LINES);
        Ok(())
    }

    /// Head and foot of each page, once it is known how many there are.
    fn around(&mut self) -> Result<(), PaperError> {
        let (paper, body) = (self.paper, std::mem::take(&mut self.pages));
        let count = body.len();
        for (at, marks) in body.into_iter().enumerate() {
            self.pages.push(marks);
            let number = format!("Page {} / {count}", at + 1);
            if let ChartHead::EveryPage { day, patient, shorter } = &paper.head {
                self.text(&paper.title, &bold(13.0), area(LEFT, TOP, WIDE, 0.0), Align::Center, Color::BLACK)?;
                self.text(day, &bold(10.0), area(LEFT, TOP + 2.0, WIDE, 0.0), Align::Right, Color::BLACK)?;
                let name = if self.letters(patient, &bold(10.0))?.wide(patient) > 700.0 { shorter } else { patient };
                self.text(name, &bold(10.0), area(LEFT, TOP + 22.0, WIDE, 0.0), Align::Center, Color::BLACK)?;
                self.text(&number, &bold(10.0), area(LEFT, TOP + 40.0, WIDE, 0.0), Align::Right, Color::BLACK)?;
            }
            let font = Font::new("Arial", 8.0);
            self.text(&paper.foot, &font, area(LEFT, FOOT, WIDE - 90.0, 0.0), Align::Left, Color::BLACK)?;
            self.text(&number, &font, area(LEFT, FOOT, WIDE, 0.0), Align::Right, Color::BLACK)?;
        }
        Ok(())
    }
}

/// Where the table begins below a head that is on every page.
fn every_page_head() -> f64 {
    TOP + 70.0
}

fn area(x: f64, y: f64, width: f64, height: f64) -> Area {
    Area { x, y, width, height }
}

/// The pages of a chart.
pub fn chart_pages(paper: &ChartPaper, fonts: &Fonts) -> Result<Vec<Page>, PaperError> {
    let missing = fonts.missing(&[cell_font(), Font { bold: true, ..cell_font() }, bold(10.0), Font::new("Arial", 9.0)]);
    if !missing.is_empty() {
        return Err(PaperError::FontsMissing(missing));
    }
    let total: f64 = paper.columns.iter().map(|column| column.width).sum();
    let is_good = (1..=MOST_COLUMNS).contains(&paper.columns.len())
        && paper.columns.iter().all(|column| (1.0..=5000.0).contains(&column.width))
        && paper.rows.len() <= MOST_ROWS
        && paper.rows.iter().all(|row| row.cells.len() == paper.columns.len());
    if !is_good {
        return Err(PaperError::Layout("the columns of the chart"));
    }
    let scale = (WIDE / total).min(1.0);
    let mut edges = vec![LEFT + (WIDE - total * scale) / 2.0];
    for column in &paper.columns {
        edges.push(edges[edges.len() - 1] + column.width * scale);
    }

    let mut drawing = Drawing { fonts, paper, edges, pages: vec![Vec::new()], y: TOP, has_rows: false };
    drawing.first_head()?;
    drawing.headings()?;
    for (at, row) in paper.rows.iter().enumerate() {
        // With the last one there is room for the signature, which doesn't stand alone on a page.
        let keeps = if paper.signature.is_some() && at + 1 == paper.rows.len() { SIGNATURE } else { 0.0 };
        drawing.row(row, BOTTOM - keeps)?;
    }
    let (left, right, y) = (drawing.left(), drawing.right(), drawing.y);
    drawing.rule((left, y), (right, y), Color::BLACK);
    if let Some(signature) = &paper.signature {
        drawing.text(signature, &bold(10.0), area(LEFT, y + 22.0, WIDE, 0.0), Align::Left, Color::BLACK)?;
    }
    drawing.around()?;
    Ok(drawing.pages.into_iter().map(|marks| Page { width: WIDTH, height: HEIGHT, marks }).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn light_letters_become_dark_and_dark_ones_stay() {
        assert_eq!(readable(Color(0, 0, 180)), Color(0, 0, 180));
        for light in [Color(255, 255, 0), Color(255, 255, 255), Color(180, 255, 180)] {
            let Color(red, green, blue) = readable(light);
            assert!((299 * u32::from(red) + 587 * u32::from(green) + 114 * u32::from(blue)) / 1000 <= 150, "{light:?}");
        }
    }
}
