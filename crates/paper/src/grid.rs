// SPDX-License-Identifier: AGPL-3.0-or-later
//! Tables, as `GridOD.SheetDrawRow`, `SheetDrawHeader` and `SheetDrawingJob.DrawFieldGridHelper` of the Windows app print them.
//!
//! The height of a row is measured in pixels of a screen with 96 to the inch and then used as hundredths of an inch. To make up for it, the app
//! prints cells at 0.96 of their size: 8.5 points are 11.33 pixels, and 0.96 * 8.5 points are 11.33 hundredths of an inch. So cells break
//! on paper as they were measured. Headings and titles are printed at their full size.

use crate::{
    drawing::{Area, Mark},
    error::PaperError,
    fonts::Fonts,
    layout::{Align, Color, Font, Grid, Row},
    sheet::Margins,
    text::{Letters, PAPER, SCREEN, TABS},
};

/// The font of every grid: `FontFamily.GenericSansSerif`, which is Microsoft Sans Serif on Windows.
const FAMILY: &str = "Microsoft Sans Serif";
/// At zoom 0. The Windows app makes it larger on a computer that is zoomed, on paper too.
const SIZE: f64 = 8.5;
const CELL_SHRINK: f64 = 0.96;
const TITLE: i32 = 18;
const HEADER: i32 = 15;
/// Between two parts with a title.
const GAP: i32 = 20;
/// How far a title stands out to the left.
const TITLE_OUT: i32 = 10;

const HEADER_BACK: Color = Color(211, 211, 211);
const HEADER_TOP: Color = Color(102, 102, 122);
const BETWEEN_ROWS: Color = Color(220, 220, 220);
const BELOW_LAST: Color = Color(120, 120, 120);

/// Where a row goes and what is drawn with it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Place {
    y: i32,
    height: i32,
    header: bool,
    last_of_part: bool,
}

/// What is needed to know where a grid's rows go.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Spot {
    pub(crate) x: i32,
    pub(crate) y: i32,
    /// Of the field. The table itself is as wide as its columns.
    pub(crate) width: i32,
    pub(crate) page_height: i32,
    pub(crate) margins: Margins,
}

fn cell_font(grid: &Grid, row: &Row) -> Font {
    let mut font = grid.font.clone().unwrap_or_else(|| Font::new(FAMILY, SIZE));
    font.bold = row.bold;
    font
}

fn header_font() -> Font {
    Font::bold(FAMILY, SIZE)
}

fn title_font() -> Font {
    Font::bold("Arial", 10.0)
}

/// The fonts of a grid.
pub(crate) fn fonts(grid: &Grid) -> Vec<Font> {
    let mut fonts: Vec<Font> = grid.rows.iter().map(|row| cell_font(grid, row)).collect();
    if !grid.rows.is_empty() {
        fonts.push(header_font());
    }
    if grid.title.is_some() || grid.rows.iter().any(|row| row.title.is_some()) {
        fonts.push(title_font());
    }
    fonts.dedup();
    fonts
}

/// `GridOD.ComputeRowHeightOne`, for a grid on a sheet.
fn row_height(grid: &Grid, row: &Row, fonts: &Fonts) -> Result<i32, PaperError> {
    let font = cell_font(grid, row);
    // The app's own number for each font, "to match the RichTextBox".
    let spacing = if ["Arial", "Courier New"].iter().any(|f| f.eq_ignore_ascii_case(&font.family)) { 1.055 } else { 1.05 };
    let mut most: i32 = 0;
    let mut one_line = 0.0;
    for (column, cell) in grid.columns.iter().zip(&row.cells) {
        let letters = Letters::new(fonts.find_for(&font, cell)?, &font, SCREEN);
        one_line = letters.pitch();
        most = most.max((letters.height(cell, f64::from(column.width), None) * spacing).floor() as i32);
    }
    // Without any text `Font.Height` counts, which is rounded up.
    Ok(if most < 4 { f64::ceil(one_line) as i32 } else { most })
}

/// `GridOD.ComputeSheetSupplemental`: the place of each row, and how high it all is. A row that doesn't fit on a page goes to the next.
pub(crate) fn places(grid: &Grid, spot: Spot, fonts: &Fonts) -> Result<(Vec<Place>, i32), PaperError> {
    let printable = spot.page_height - spot.margins.top - spot.margins.bottom;
    let mut places: Vec<Place> = Vec::with_capacity(grid.rows.len());
    let mut y = spot.y;
    let mut page_end = spot.page_height - spot.margins.bottom;
    while y > page_end && printable > 0 {
        page_end += printable;
    }
    for (at, row) in grid.rows.iter().enumerate() {
        let title = if row.title.is_some() || at == 0 && grid.title.is_some() { TITLE } else { 0 };
        let mut header = at == 0;
        if at > 0 && row.title.is_some() {
            y += GAP;
            places[at - 1].last_of_part = true;
            header = true;
        }
        let height = row_height(grid, row, fonts)?;
        let needed = height + title + if header { HEADER } else { 0 };
        if y + needed >= page_end {
            if at > 0 {
                places[at - 1].last_of_part = true;
            }
            y = page_end + 1;
            page_end += printable;
            header = true;
        }
        places.push(Place { y, height, header, last_of_part: at + 1 == grid.rows.len() });
        y += title + if header { HEADER } else { 0 } + height;
    }
    Ok((places, if grid.rows.is_empty() { 0 } else { y - spot.y }))
}

/// How high the grid is, with the gaps that page breaks leave.
pub(crate) fn height(grid: &Grid, spot: Spot, fonts: &Fonts) -> Result<i32, PaperError> {
    places(grid, spot, fonts).map(|(_, height)| height)
}

/// Draws the rows that are on the page which begins at `above`.
pub(crate) fn draw(grid: &Grid, places: &[Place], spot: Spot, above: i32, fonts: &Fonts, marks: &mut Vec<Mark>) -> Result<(), PaperError> {
    for (at, (row, place)) in grid.rows.iter().zip(places).enumerate() {
        if place.y - spot.margins.top < above || place.y - spot.page_height + spot.margins.bottom > above {
            continue;
        }
        let mut y = place.y - above;
        if let Some(title) = grid.title.as_ref().filter(|_| at == 0) {
            draw_middle_title(grid, title, spot, y, fonts, marks)?;
            y += TITLE;
        } else if let Some(title) = &row.title {
            draw_title(grid, title, spot.x, y, fonts, marks)?;
            y += TITLE;
        }
        if place.header {
            draw_header(grid, spot.x, y, fonts, marks)?;
            y += HEADER;
        }
        draw_row(grid, at, Place { y, ..*place }, spot.x, fonts, marks)?;
    }
    Ok(())
}

fn width(grid: &Grid) -> i32 {
    grid.columns.iter().map(|column| column.width).sum()
}

/// The name of a patient, as `DrawFieldGridHelper` prints it above `StatementMain`.
fn draw_title(grid: &Grid, title: &str, x: i32, y: i32, fonts: &Fonts, marks: &mut Vec<Mark>) -> Result<(), PaperError> {
    marks.push(Mark::Fill(area(x - TITLE_OUT, y, width(grid) + TITLE_OUT, TITLE), Color::WHITE));
    let font = title_font();
    let letters = Letters::new(fonts.find_for(&font, title)?, &font, PAPER);
    letters.draw(title, area(x - TITLE_OUT, y, 0, 0), Align::Left, None, Color::BLACK, marks);
    Ok(())
}

/// The title of a table of its own, as `DrawFieldGridHelper` prints it above the benefits of a treatment plan.
fn draw_middle_title(grid: &Grid, title: &str, spot: Spot, y: i32, fonts: &Fonts, marks: &mut Vec<Mark>) -> Result<(), PaperError> {
    marks.push(Mark::Fill(area(spot.x, y, width(grid), TITLE), Color::WHITE));
    let font = title_font();
    let letters = Letters::new(fonts.find_for(&font, title)?, &font, PAPER);
    let begin = f64::from(spot.x) + (f64::from(spot.width) - letters.wide(title)) / 2.0;
    letters.draw(title, Area { x: begin, ..area(spot.x, y, 0, 0) }, Align::Left, None, Color::BLACK, marks);
    Ok(())
}

fn draw_header(grid: &Grid, x: i32, y: i32, fonts: &Fonts, marks: &mut Vec<Mark>) -> Result<(), PaperError> {
    let right = x + width(grid);
    marks.push(Mark::Fill(area(x, y, width(grid), HEADER), HEADER_BACK));
    marks.push(line((x, y), (right, y), HEADER_TOP));
    let font = header_font();
    let mut left = x;
    for (at, column) in grid.columns.iter().enumerate() {
        if at > 0 {
            marks.push(line((left, y), (left, y + HEADER), Color::BLACK));
        }
        let letters = Letters::new(fonts.find_for(&font, &column.heading)?, &font, PAPER);
        let begin = f64::from(left) + (f64::from(column.width) - letters.wide(&column.heading)) / 2.0;
        let spot = Area { x: begin, y: f64::from(y + 1), width: 0.0, height: 0.0 };
        letters.draw(&column.heading, spot, Align::Left, None, Color::BLACK, marks);
        left += column.width;
    }
    marks.extend(outline(x, y, width(grid), HEADER, Color::BLACK));
    Ok(())
}

fn draw_row(grid: &Grid, at: usize, place: Place, x: i32, fonts: &Fonts, marks: &mut Vec<Mark>) -> Result<(), PaperError> {
    let Place { y, height, .. } = place;
    marks.push(Mark::Fill(area(x + 1, y + 1, width(grid), height - 1), Color::WHITE));
    let below = y + 1 + height;
    let row = &grid.rows[at];
    // The last row has its own line, whatever it says (`SheetDrawRow`).
    let below_color = match row.black_below {
        _ if at + 1 == grid.rows.len() => BELOW_LAST,
        true => Color::BLACK,
        false => BETWEEN_ROWS,
    };
    let font = cell_font(grid, row);
    let printed = Font { size: font.size * CELL_SHRINK, ..font };
    let mut left = x;
    for (number, column) in grid.columns.iter().enumerate() {
        let right = left + column.width;
        marks.push(line((right, y + 1), (right, below), BETWEEN_ROWS));
        marks.push(line((left + i32::from(number > 0), below), (right, below), below_color));
        if let Some(cell) = row.cells.get(number) {
            let letters = Letters::new(fonts.find_for(&printed, cell)?, &printed, PAPER);
            // Right-aligned cells begin two further left and are two wider, so their right edge stays.
            let wider = if column.align == Align::Right { 2 } else { 0 };
            let spot = area(left + 1 - wider, y + 2, column.width + wider, height);
            letters.draw(cell, spot, column.align, TABS, row.color.unwrap_or(Color::BLACK), marks);
        }
        left = right;
    }
    marks.push(line((x, y), (x, below), Color::BLACK));
    marks.push(line((left, y), (left, below), Color::BLACK));
    if place.last_of_part {
        marks.push(line((x, below), (left, below), Color::BLACK));
    }
    Ok(())
}

fn area(x: i32, y: i32, width: i32, height: i32) -> Area {
    Area { x: x.into(), y: y.into(), width: width.into(), height: height.into() }
}

/// A line as `Pens.Black` and its like draw it: one unit thick, and its middle is on the place.
pub(crate) fn line(from: (i32, i32), to: (i32, i32), color: Color) -> Mark {
    Mark::Line { from: (from.0.into(), from.1.into()), to: (to.0.into(), to.1.into()), thickness: 1.0, color }
}

/// The four sides of a rectangle.
pub(crate) fn outline(x: i32, y: i32, width: i32, height: i32, color: Color) -> [Mark; 4] {
    let (right, below) = (x + width, y + height);
    [
        line((x, y), (right, y), color),
        line((right, y), (right, below), color),
        line((right, below), (x, below), color),
        line((x, below), (x, y), color),
    ]
}
