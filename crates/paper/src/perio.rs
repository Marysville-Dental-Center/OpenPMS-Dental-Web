// SPDX-License-Identifier: AGPL-3.0-or-later
//! The page of a perio exam, as `FormPerio.DrawPrintPage` and `ContrPerio.DrawChart` of the Windows app print it. Places are hundredths of an inch; the chart
//! counts them as pixels.
//!
//! What the numbers are, and which of them are red, is decided by whoever fills the page.

use crate::{
    drawing::{Area, Mark, Page},
    error::PaperError,
    fonts::Fonts,
    grid::line,
    layout::{Align, Color, Font},
    perio_marks::{self, PerioMark},
    text::{Letters, PAPER},
};

/// Where the chart's corner is on the page.
const CHART: (i32, i32) = (100, 158);
const LABELS: i32 = 72;
const TOOTH: i32 = 33;
const PROBING: i32 = 15;
const SHORT: i32 = 12;
const TEETH: i32 = 16;
/// Rows of probing on each side: that of the exam, and those of earlier ones.
pub const PROBING_ROWS: usize = 6;
/// The rows of each section that aren't probing. From top to bottom: upper facial, upper lingual, lower lingual, lower facial.
pub const SHORT_ROWS: [usize; 4] = [6, 3, 5, 6];
/// Three for a tooth.
pub const COLUMNS: usize = 48;

const BEHIND: Color = Color(225, 225, 225);
const MINOR: Color = Color(192, 192, 192);
const RED: Color = Color(255, 0, 0);
const OLD: Color = Color(128, 128, 128);
const OLD_RED: Color = Color(200, 80, 80);

/// What stands at one place of the chart.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct PerioCell {
    /// The number as it is shown, such as `3` or `+2`. Empty: none.
    pub text: String,
    /// It is beyond the practice's limit.
    pub is_red: bool,
    /// It is of an earlier exam.
    pub is_old: bool,
    /// The colors of the marks above a number of probing: plaque, calculus, bleeding, suppuration.
    pub marks: [Option<Color>; 4],
}

/// One row of a section.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct PerioRow {
    /// What stands at its left.
    pub label: String,
    /// From the left, [`COLUMNS`] of them, or none at all.
    pub cells: Vec<PerioCell>,
}

/// A perio exam, ready to be drawn.
#[derive(Clone, Debug, Default)]
pub struct PerioPage {
    /// The title, the practice, the patient and the day.
    pub heading: [String; 4],
    /// The names of teeth 1 to 32.
    pub teeth: Vec<String>,
    /// The teeth that are skipped, 1 to 32.
    pub skipped: Vec<usize>,
    /// For each section its rows from the teeth outward: those of [`SHORT_ROWS`], then up to [`PROBING_ROWS`] of probing.
    pub sections: [Vec<PerioRow>; 4],
    /// The lines below the chart. Those that say what a mark means have it before them.
    pub below: Vec<(Option<(PerioMark, Color)>, String)>,
}

/// The upper edges of the chart's rows.
struct Places {
    /// For each section, from the teeth outward.
    rows: [Vec<i32>; 4],
    /// Of the upper and the lower teeth.
    teeth: [i32; 2],
    height: i32,
}

const WIDTH: i32 = 1 + LABELS + 1 + 16 * TOOTH - 1;

/// `FillPosArrays`.
fn places() -> Places {
    let mut y = 0;
    let section = |short: usize, is_upward: bool, y: &mut i32| {
        let heights = (0..short + PROBING_ROWS).map(|at| if at < short { SHORT } else { PROBING } + 1);
        let mut tops = Vec::new();
        let mut place = |height: i32| {
            tops.push(*y);
            *y += height;
        };
        if is_upward {
            heights.rev().for_each(&mut place)
        } else {
            heights.for_each(&mut place)
        }
        if is_upward {
            tops.reverse();
        }
        tops
    };
    let upper_facial = section(SHORT_ROWS[0], true, &mut y);
    let upper = y;
    y += TEETH + 1;
    let upper_lingual = section(SHORT_ROWS[1], false, &mut y);
    // A double line between above and below.
    y += 1;
    let lower_lingual = section(SHORT_ROWS[2], true, &mut y);
    let lower = y;
    y += TEETH + 1;
    let lower_facial = section(SHORT_ROWS[3], false, &mut y);
    Places { rows: [upper_facial, upper_lingual, lower_lingual, lower_facial], teeth: [upper, lower], height: y }
}

fn area(x: f64, y: f64, width: f64, height: f64) -> Area {
    Area { x, y, width, height }
}

struct Drawing<'a> {
    fonts: &'a Fonts,
    marks: Vec<Mark>,
}

impl Drawing<'_> {
    fn text(&mut self, text: &str, font: &Font, room: Area, align: Align, color: Color) -> Result<(), PaperError> {
        if !text.is_empty() {
            Letters::new(self.fonts.find_for(font, text)?, font, PAPER).draw(text, room, align, None, color, &mut self.marks);
        }
        Ok(())
    }

    fn line(&mut self, from: (i32, i32), to: (i32, i32), color: Color) {
        let place = |(x, y): (i32, i32)| (CHART.0 + x, CHART.1 + y);
        self.marks.push(line(place(from), place(to), color));
    }

    fn fill(&mut self, x: i32, y: i32, width: i32, height: i32, color: Color) {
        self.marks.push(Mark::Fill(area((CHART.0 + x).into(), (CHART.1 + y).into(), width.into(), height.into()), color));
    }

    /// `DrawBackground` and `DrawSkippedTeeth`.
    fn behind(&mut self, places: &Places, skipped: &[usize]) {
        for (section, short) in SHORT_ROWS.into_iter().enumerate() {
            let rows = &places.rows[section][..short];
            let top = rows.iter().min().copied().unwrap_or_default() + 1;
            let bottom = rows.iter().max().copied().unwrap_or_default() + SHORT + 1;
            self.fill(0, top, WIDTH, bottom - top, BEHIND);
        }
        for tooth in skipped.iter().filter(|tooth| (1..=32).contains(*tooth)) {
            let (at, top, last) =
                if *tooth <= 16 { (*tooth, 1, &places.rows[1]) } else { (33 - *tooth, *places.rows[2].last().unwrap_or(&0), &places.rows[3]) };
            let bottom = last.last().copied().unwrap_or_default() + PROBING;
            self.fill(first_column(at), top, TOOTH, bottom - top, BEHIND);
        }
    }

    /// `DrawGridlines`.
    fn lines(&mut self, places: &Places) {
        let Places { rows, teeth, height } = places;
        for y in rows.iter().flatten().chain(teeth) {
            self.line((0, *y), (WIDTH, *y), MINOR);
        }
        for at in 1..=16 {
            let color = if at == 1 || at == 9 { Color::BLACK } else { MINOR };
            self.line((first_column(at), 0), (first_column(at), *height), color);
        }
        for x in [0, WIDTH] {
            self.line((x, 0), (x, *height), Color::BLACK);
        }
        // Around the short rows, between the last of them and probing, and above and below the chart.
        let black = [0, rows[0][5], teeth[0], rows[1][0], rows[1][3], rows[2][4], teeth[1], rows[3][0], rows[3][6], *height];
        for y in black {
            self.line((0, y), (WIDTH, y), Color::BLACK);
        }
        let middle = rows[2].last().copied().unwrap_or_default();
        self.marks.push(Mark::Line {
            from: (CHART.0.into(), (CHART.1 + middle).into()),
            to: ((CHART.0 + WIDTH).into(), (CHART.1 + middle).into()),
            thickness: 2.0,
            color: Color::BLACK,
        });
    }

    /// The words at the left of a row, even at their right.
    fn label(&mut self, text: &str, y: i32, is_probing: bool) -> Result<(), PaperError> {
        let font = chart_font(false);
        let wide = Letters::new(self.fonts.find_for(&font, text)?, &font, PAPER).wide(text);
        let x = f64::from(CHART.0 + LABELS + 1) - wide - 1.0;
        let y = CHART.1 + y - 1 + if is_probing { 3 } else { 0 };
        self.text(text, &font, area(x, y.into(), 0.0, 0.0), Align::Left, Color::BLACK)
    }

    /// The part of `DrawRow` for one number.
    fn cell(&mut self, cell: &PerioCell, column: usize, y: i32, is_probing: bool) -> Result<(), PaperError> {
        let x = f64::from(CHART.0 + first_column(1)) + column as f64 * f64::from(TOOTH) / 3.0;
        let mut y = f64::from(CHART.1 + y);
        if is_probing {
            // The first pixel each way is the grid's line.
            self.marks.extend(perio_marks::site(area(x + 1.0, y + 1.0, f64::from(TOOTH) / 3.0 - 1.0, 4.5), &cell.marks));
            y += 4.0;
        }
        let color = match (cell.is_old, cell.is_red) {
            (false, false) => Color::BLACK,
            (false, true) => RED,
            (true, false) => OLD,
            (true, true) => OLD_RED,
        };
        // Two signs need smaller letters, which aren't bold, and begin further left; a sign of its own even more.
        let (font, left) = match cell.text.chars().count() {
            0 | 1 => (chart_font(cell.is_red), 0.0),
            _ if cell.text.starts_with(['+', '-']) => (Font::new(CHART_FONT, 7.0), 3.0),
            _ => (Font::new(CHART_FONT, 7.0), 2.0),
        };
        let down = if left > 0.0 { 1.0 } else { 0.0 };
        self.text(&cell.text, &font, area(x - left, y + down, 0.0, 0.0), Align::Left, color)
    }
}

const CHART_FONT: &str = "Microsoft Sans Serif";

fn chart_font(bold: bool) -> Font {
    Font { bold, ..Font::new(CHART_FONT, 8.25) }
}

/// Where a tooth begins, counted from 1 at the left.
fn first_column(at: usize) -> i32 {
    1 + LABELS + 1 + (at as i32 - 1) * TOOTH
}

/// The page of a perio exam.
pub fn perio_page(exam: &PerioPage, fonts: &Fonts) -> Result<Page, PaperError> {
    let needed = [Font::new("Arial", 9.0), chart_font(false), chart_font(true)];
    let missing = fonts.missing(&needed);
    if !missing.is_empty() {
        return Err(PaperError::FontsMissing(missing));
    }
    let fits = |(rows, short): (&Vec<PerioRow>, usize)| {
        (short..=short + PROBING_ROWS).contains(&rows.len()) && rows.iter().all(|row| row.cells.is_empty() || row.cells.len() == COLUMNS)
    };
    if exam.teeth.len() != 32 || !exam.sections.iter().zip(SHORT_ROWS).all(fits) {
        return Err(PaperError::Layout("the rows of the perio chart"));
    }

    let places = places();
    let mut drawing = Drawing { fonts, marks: Vec::new() };
    drawing.behind(&places, &exam.skipped);
    drawing.lines(&places);
    for (section, rows) in exam.sections.iter().enumerate() {
        for (at, row) in rows.iter().enumerate() {
            let (y, is_probing) = (places.rows[section][at], at >= SHORT_ROWS[section]);
            drawing.label(&row.label, y, is_probing)?;
            for (column, cell) in row.cells.iter().enumerate() {
                drawing.cell(cell, column, y, is_probing)?;
            }
        }
    }
    for (at, name) in exam.teeth.iter().enumerate() {
        let (place, y) = if at < 16 { (at + 1, places.teeth[0]) } else { (32 - at, places.teeth[1]) };
        let room = area((CHART.0 + first_column(place) + 1).into(), (CHART.1 + y + 2).into(), (TOOTH - 3).into(), TEETH.into());
        drawing.text(name, &chart_font(true), room, Align::Center, Color::BLACK)?;
    }

    for (letter, y) in [("F", 92), ("L", 225), ("L", 429), ("F", 591)] {
        let corner = area((CHART.0 - 26).into(), (CHART.1 + y).into(), 0.0, 0.0);
        drawing.text(letter, &Font::new("Arial", 15.0), corner, Align::Left, Color::BLACK)?;
    }
    for (at, text) in exam.heading.iter().enumerate() {
        let (size, y) = if at == 0 { (15.0, 67) } else { (11.0, 72 + 20 * at as i32) };
        drawing.text(text, &Font::new("Arial", size), area(CHART.0.into(), y.into(), 650.0, 25.0), Align::Center, Color::BLACK)?;
    }
    for (at, (mark, text)) in exam.below.iter().enumerate() {
        let y = f64::from(860 + 20 * at as i32);
        let x = f64::from(CHART.0);
        if let Some((mark, color)) = mark {
            drawing.marks.push(perio_marks::one(area(x, y + 3.0, 9.0, 9.0), *mark, *color));
        }
        let begin = if mark.is_some() { x + 12.0 } else { x };
        drawing.text(text, &Font::new("Arial", 9.0), area(begin, y, 0.0, 0.0), Align::Left, Color::BLACK)?;
    }
    Ok(Page { width: 850.0, height: 1100.0, marks: drawing.marks })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The Windows app gives the chart a size of 602 by 681 for the print, and draws its lines one before the edge.
    #[test]
    fn the_chart_is_as_large_as_in_the_windows_app() {
        let places = places();
        assert_eq!((WIDTH, places.height), (601, 679));
        assert_eq!(places.teeth, [174, 488]);
        let ends = places.rows.map(|rows| (rows[0], rows[rows.len() - 1]));
        assert_eq!(ends, [(161, 0), (191, 310), (475, 327), (505, 663)]);
    }
}
