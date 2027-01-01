// SPDX-License-Identifier: AGPL-3.0-or-later
//! Turns a filled layout into pages, as the Windows app does when it prints: `SheetPrintingJob.TryPrint` with `SheetUtil.CalculateHeights`.
//!
//! 1. From top to bottom each field that may grow is measured and moves others down ([`grow`]). In the same round a box for a signature that the end of a page
//!    would cut moves to the next page, with all that is below it.
//!    A text that must be whole ([`Content::Text`]) grows here too if its field would cut it.
//! 2. Texts that reach over the end of a page are cut between two lines ([`cut`]).
//! 3. Each page is drawn. Fields go on counting from the first page's top; a later page begins at the height of a page less both margins.
//!
//! The app's **PDF** of a sheet is not its **print**. `GraphicsHelper.DrawStringX` begins text at the field's edge and not a sixth of the
//! font's size further right, sets lines 4 percent closer, and its grids have offsets of their own. This is the print, which is
//! also the only way in which the app makes claim forms and labels.

use crate::{
    drawing::{Area, Mark, Page},
    error::PaperError,
    fonts::Fonts,
    grid,
    layout::{Align, Color, Content, Field, Font, Growth, Layout, MOST_PAGES, legend_font},
    text::{Letters, PAPER, SCREEN, TABS},
};
use std::{cmp::Ordering, collections::HashSet};

/// Fonts print 100 / 96 larger than they were on the screen, so `GraphicsHelper.DrawString` makes each field so much larger.
const PRINT_LARGER: f64 = 1.04;
/// The reverse, when `MeasureStringH` counts what fits on a page.
const PRINT_ROOM: f64 = 0.96;
/// How thick the lines of a ticked check box are (`DrawFieldCheckBox`).
const CROSS: f64 = 1.6;
/// More rounds than any text has pages. Only a font as high as a page would need more.
const ROUNDS: usize = 1000;

/// What stays free on each page when there are several.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Margins {
    pub(crate) top: i32,
    pub(crate) bottom: i32,
}

/// The pages of a layout.
pub fn pages(layout: &Layout, fonts: &Fonts) -> Result<Vec<Page>, PaperError> {
    layout.check()?;
    let missing = fonts.missing(&layout.fonts());
    if !missing.is_empty() {
        return Err(PaperError::FontsMissing(missing));
    }
    let mut sheet = Sheet { layout: layout.clone(), fonts };
    sheet.grow()?;
    sheet.check_pages()?;
    if !layout.one_page {
        sheet.cut()?;
    }
    sheet.layout.fields.sort_by(layers);
    sheet.check_whole()?;
    let count = sheet.check_pages()?;
    let rows = sheet.rows()?;
    (0..count).map(|at| sheet.page(at, count, &rows)).collect()
}

/// What is drawn first lies lowest, each kind from top to bottom (`SheetFields.SortDrawingOrderLayers`).
fn layers(a: &Field, b: &Field) -> Ordering {
    let layer = |field: &Field| match field.content {
        Content::Picture { .. } => 0,
        Content::Strokes { .. } => 1,
        Content::Line(_) | Content::Rectangle(_) => 2,
        Content::Grid(_) => 3,
        Content::Text { .. } => 4,
        Content::Cross => 5,
        Content::Signature(_) => 6,
        Content::ToothChartLegend { .. } => 7,
    };
    layer(a).cmp(&layer(b)).then(a.y.cmp(&b.y))
}

struct Sheet<'a> {
    layout: Layout,
    fonts: &'a Fonts,
}

impl Sheet<'_> {
    fn margins(&self) -> Margins {
        if self.layout.one_page { Margins { top: 0, bottom: 0 } } else { Margins { top: 40, bottom: 60 } }
    }

    /// The part of a page that moves on from one to the next.
    fn printable(&self) -> i32 {
        self.layout.height - self.margins().top - self.margins().bottom
    }

    fn spot(&self, field: &Field) -> grid::Spot {
        grid::Spot { x: field.x, y: field.y, width: field.width, page_height: self.layout.height, margins: self.margins() }
    }

    /// The first part of `SheetUtil.CalculateHeights`.
    fn grow(&mut self) -> Result<(), PaperError> {
        self.layout.fields.sort_by_key(|field| (field.y, field.x));
        for at in 0..self.layout.fields.len() {
            if matches!(self.layout.fields[at].content, Content::Signature(_)) {
                self.keep_whole(at);
                continue;
            }
            if self.layout.fields[at].growth == Growth::None && self.cuts(at)? {
                self.layout.fields[at].growth = Growth::DownLocal;
            }
            let field = &self.layout.fields[at];
            let growth = field.growth;
            if growth == Growth::None {
                continue;
            }
            let inside = self.inside();
            let (needed, may_vanish) = match &field.content {
                Content::Text { .. } => (self.text_height(at, None)?, false),
                Content::Grid(grid) => (grid::height(grid, self.spot(field), self.fonts)?, grid.may_vanish),
                _ => continue,
            };
            // What is below makes room for the field as it is printed, but the field keeps the height that was measured.
            let printed = (f64::from(needed) * PRINT_LARGER).ceil() as i32;
            let old = field.height;
            if printed <= old && !may_vanish {
                continue;
            }
            self.layout.fields[at].height = needed;
            let places: Vec<i32> = self.layout.fields.iter().map(|field| field.y).collect();
            match growth {
                Growth::DownLocal => self.move_touched(at, printed - old),
                Growth::DownGlobal if printed < old => self.move_up(at, old),
                Growth::DownGlobal => self.move_below(at, printed - old),
                Growth::None => {}
            }
            let Content::Text { whole: Some(what), .. } = &self.layout.fields[at].content else { continue };
            // What it has moved off a paper that is one page would be missing too. So everything moves only as far as it has to, if that is enough.
            let what = what.clone();
            if self.layout.one_page && self.inside() < inside {
                self.layout.fields.iter_mut().zip(places).for_each(|(field, y)| field.y = y);
                self.make_room(at, printed);
            }
            if self.layout.one_page && self.inside() < inside {
                return Err(PaperError::NoRoom(what));
            }
        }
        Ok(())
    }

    /// How many fields end on the first page.
    fn inside(&self) -> usize {
        self.layout.fields.iter().filter(|field| field.y + field.height <= self.layout.height).count()
    }

    /// Whether a text that must be whole would be cut by its field.
    fn cuts(&self, at: usize) -> Result<bool, PaperError> {
        let field = &self.layout.fields[at];
        let Content::Text { text, font, whole: Some(_), .. } = &field.content else { return Ok(false) };
        let letters = Letters::new(self.fonts.find_for(font, text)?, font, PAPER);
        Ok(!letters.shows_all(text, f64::from(field.width) * PRINT_LARGER, f64::from(field.height) * PRINT_LARGER))
    }

    /// At the end every text that must be whole has to be there, on the paper.
    fn check_whole(&self) -> Result<(), PaperError> {
        for (at, field) in self.layout.fields.iter().enumerate() {
            let Content::Text { text, font, align, whole: Some(what), .. } = &field.content else { continue };
            if text.trim().is_empty() {
                continue;
            }
            let letters = Letters::new(self.fonts.find_for(font, text)?, font, PAPER);
            let (wide, widest) = (f64::from(field.width) * PRINT_LARGER, letters.widest(text, f64::from(field.width) * PRINT_LARGER));
            let right = match align {
                Align::Center if wide > 0.0 => (wide + widest) / 2.0,
                Align::Right => wide,
                Align::Left | Align::Center => widest,
            };
            let is_outside = field.x < 0 || field.y < 0 || f64::from(field.x) + right > f64::from(self.layout.width);
            // The eighth below its last line is no letter's.
            let end = f64::from(field.y) + letters.height(text, wide, None) - letters.size / 8.0;
            if is_outside || self.layout.one_page && end > f64::from(self.layout.height) || self.cuts(at)? {
                return Err(PaperError::NoRoom(what.clone()));
            }
        }
        Ok(())
    }

    /// A box for a signature goes to the next page if the end of its page would cut it. One that is higher than a page stays, and so does one on a paper that is
    /// always one page: there the Windows app would move it off the paper.
    ///
    /// For a page that lies on its side the Windows app counts the pages here by the longer edge, so that the box stands lower on the next page than it would
    /// have to. Here it stands at the same place.
    fn keep_whole(&mut self, at: usize) {
        let Layout { width, height, one_page, landscape, .. } = self.layout;
        let Margins { top, bottom } = self.margins();
        let edge = if landscape { width } else { height };
        let printable = edge - top - bottom;
        let (y, high) = (self.layout.fields[at].y, self.layout.fields[at].height);
        let end = self.page_end(y);
        if one_page || printable < 1 || high > printable || y > end || y + high <= end {
            return;
        }
        let pages = (f64::from(y - top) / f64::from(printable)).ceil() as i32;
        let down = pages * printable + top + 1 - y;
        self.move_below(at, down);
        self.layout.fields[at].y += down;
    }

    /// `GraphicsHelper.MeasureStringH`.
    fn text_height(&self, at: usize, room: Option<i32>) -> Result<i32, PaperError> {
        let field = &self.layout.fields[at];
        let Content::Text { text, font, whole, .. } = &field.content else { return Ok(field.height) };
        self.height_of(text, font, whole.is_some(), field.width, room)
    }

    fn height_of(&self, text: &str, font: &Font, is_whole: bool, width: i32, room: Option<i32>) -> Result<i32, PaperError> {
        let found = self.fonts.find_for(font, text)?;
        let wide = f64::from(width);
        let height = Letters::new(found, font, SCREEN).height(text, wide, room.map(f64::from)).floor() as i32;
        // In print a field is a little narrower than its letters are larger, so now and then a text has one line more than was measured.
        let printed = Letters::new(found, font, PAPER);
        if !is_whole || height <= 0 || printed.shows_all(text, wide * PRINT_LARGER, f64::from(height) * PRINT_LARGER) {
            return Ok(height);
        }
        let needed = (printed.height(text, wide * PRINT_LARGER, None) / PRINT_LARGER).ceil() as i32;
        Ok(room.map_or(needed, |room| needed.min(room)).max(height))
    }

    /// `SheetUtil.MoveAllDownBelowThis`.
    fn move_below(&mut self, at: usize, amount: i32) {
        let y = self.layout.fields[at].y;
        self.layout.fields.iter_mut().filter(|field| field.y > y).for_each(|field| field.y += amount);
    }

    /// `SheetUtil.MoveAllDownWhichIntersect`: what the grown field touches, what that touches, and what stands beside any of it.
    fn move_touched(&mut self, at: usize, amount: i32) {
        let fields = &self.layout.fields;
        let top = fields[at].y;
        let touches = |from: &Field, other: &Field| {
            // One more, as edges that only meet don't count.
            from.x < other.x + other.width
                && other.x < from.x + from.width
                && from.y < other.y + other.height
                && other.y < from.y + from.height + amount + 1
        };
        let below = |other: usize| other != at && fields[other].y > top;
        let mut moved: Vec<usize> = (0..fields.len()).filter(|&other| below(other) && touches(&fields[at], &fields[other])).collect();
        let mut is_moved: HashSet<usize> = moved.iter().copied().collect();
        let mut heights: HashSet<i32> = moved.iter().map(|&other| fields[other].y).collect();
        let mut next = 0;
        while next < moved.len() {
            let from = moved[next];
            for (other, field) in fields.iter().enumerate() {
                let beside = heights.contains(&field.y);
                if below(other) && (beside || touches(&fields[from], field)) && is_moved.insert(other) {
                    heights.insert(field.y);
                    moved.push(other);
                }
            }
            next += 1;
        }
        for other in moved {
            self.layout.fields[other].y += amount;
        }
    }

    /// Moves what is below only so far that nothing stands on a field that has become so high, nor on what was moved for it. What stands side by side stays so. The
    /// Windows app has no such way: it moves all by the whole growth, and counts that twice where it looks for what is in the way.
    fn make_room(&mut self, at: usize, height: i32) {
        let fields = &mut self.layout.fields;
        let Field { x, y: top, width, .. } = fields[at];
        // Left and right edge, and the foot.
        let mut in_the_way = vec![(x, x + width, top + height)];
        let mut below: Vec<(i32, usize)> =
            fields.iter().enumerate().filter(|(other, field)| *other != at && field.y > top).map(|(other, field)| (field.y, other)).collect();
        below.sort_unstable();
        for beside in below.chunk_by(|one, other| one.0 == other.0) {
            let down = |&(y, other): &(i32, usize)| {
                let Field { x, width, .. } = fields[other];
                in_the_way.iter().filter(|(left, right, _)| *left < x + width && x < *right).map(|(_, _, foot)| foot - y).max().unwrap_or(0)
            };
            let down = beside.iter().map(down).max().unwrap_or(0);
            if down > 0 {
                for (_, other) in beside {
                    let field = &mut fields[*other];
                    field.y += down;
                    in_the_way.push((field.x, field.x + field.width, field.y + field.height));
                }
            }
        }
    }

    /// `SheetUtil.MoveAllUpBelowThis`, for a field that became lower than it was.
    fn move_up(&mut self, at: usize, old: i32) {
        let fields = &self.layout.fields;
        let (mut top, bottom) = (fields[at].y, fields[at].y + old);
        let mut amount = old - fields[at].height;
        // Fields that have vanished already don't count.
        let others: Vec<&Field> =
            fields.iter().enumerate().filter(|(other, field)| *other != at && field.height > 0).map(|(_, field)| field).collect();
        if others.iter().any(|field| field.y == top) {
            return;
        }
        // The lowest foot of what reaches into the field's place from above.
        let reaching = others.iter().filter(|f| f.y < top && f.y + f.height > top && f.y + f.height < bottom).map(|f| f.y + f.height).max();
        if let Some(reaching) = reaching
            && amount > bottom - reaching
        {
            top = reaching;
            amount = bottom - reaching;
        }
        if let Some(beginning) = others.iter().filter(|f| f.y > top && f.y < bottom).map(|f| f.y).min() {
            amount = amount.min(beginning - top);
        }
        self.layout.fields.iter_mut().filter(|field| field.y > top).for_each(|field| field.y -= amount);
    }

    /// `Sheets.CalculatePageCount`.
    fn page_count(&self) -> i32 {
        let end = self.layout.fields.iter().map(|field| field.y + field.height).max().unwrap_or(0);
        if self.layout.one_page || end <= self.layout.height || self.printable() < 1 {
            return 1;
        }
        let pages = f64::from(end - self.margins().top) / f64::from(self.printable());
        (pages.ceil() as i32).max(1)
    }

    /// The number of pages, if it is one that somebody can want.
    fn check_pages(&self) -> Result<i32, PaperError> {
        let count = self.page_count();
        if count as usize > MOST_PAGES { Err(PaperError::Layout("it has too many pages")) } else { Ok(count) }
    }

    /// For each field the places of its rows, none if it isn't a table. Worked out once and not again for each page.
    fn rows(&self) -> Result<Vec<Vec<grid::Place>>, PaperError> {
        let fields = self.layout.fields.iter();
        fields
            .map(|field| match &field.content {
                Content::Grid(grid) => grid::places(grid, self.spot(field), self.fonts).map(|(places, _)| places),
                _ => Ok(Vec::new()),
            })
            .collect()
    }

    /// `SheetPrinting.BottomCurPage`: where the page ends on which this place is.
    fn page_end(&self, y: i32) -> i32 {
        if self.page_count() == 1 {
            return self.layout.height;
        }
        let mut end = self.layout.height - self.margins().bottom;
        while end < y {
            end += self.printable();
        }
        end
    }

    /// The second part of `CalculateHeights`: `CalculateHeightsPageBreakForText` for each text.
    fn cut(&mut self) -> Result<(), PaperError> {
        self.layout.fields.sort_by(layers);
        for at in 0..self.layout.fields.len() {
            let mut next = Some(at);
            for _ in 0..ROUNDS {
                let Some(at) = next else { break };
                next = self.cut_one(at)?;
            }
        }
        Ok(())
    }

    /// Cuts one text at the end of its page, or moves it to the next. Returns the field that has to be looked at again.
    fn cut_one(&mut self, at: usize) -> Result<Option<usize>, PaperError> {
        let Content::Text { text, font, whole, .. } = self.layout.fields[at].content.clone() else { return Ok(None) };
        let letters = Letters::new(self.fonts.find_for(&font, &text)?, &font, SCREEN);
        let page_end = self.page_end(self.layout.fields[at].y);
        let room = page_end - self.layout.fields[at].y;
        let needed = self.text_height(at, Some(room))?;
        let field = &mut self.layout.fields[at];
        let growth = field.growth;
        let more = needed - field.height;
        if growth != Growth::None && more > 0 {
            field.height = needed;
            match growth {
                Growth::DownLocal => self.move_touched(at, more),
                Growth::DownGlobal => self.move_below(at, more),
                Growth::None => {}
            }
        }
        let Field { y, width, height, .. } = self.layout.fields[at];
        let font_height = letters.pitch().ceil();
        if y + height <= page_end || text.is_empty() || font_height + 2.0 > f64::from(self.printable()) {
            return Ok(None);
        }
        let usable = f64::from(room) * PRINT_ROOM;
        let kept = letters.fitting(&text, f64::from(width) * PRINT_ROOM, (usable / letters.pitch()).floor());
        if kept == 0 || usable < font_height + 2.0 {
            let down = page_end + 1 - y;
            self.move_touched(at, down);
            self.layout.fields[at].y += down;
            return Ok(Some(at));
        }
        let mut rest = self.layout.fields[at].clone();
        set_text(&mut rest, &text[kept..]);
        set_text(&mut self.layout.fields[at], &text[..kept]);
        self.layout.fields[at].height = needed;
        rest.y += needed;
        rest.height = self.height_of(&text[kept..], &font, whole.is_some(), width, None)?;
        // What is below was placed for one field of the old height; both together can be higher.
        let growth = rest.height + needed - height;
        rest.height -= growth;
        let new = self.layout.fields.len();
        self.layout.fields.push(rest);
        self.move_touched(new, growth + 1);
        self.layout.fields[new].height += growth;
        self.layout.fields[new].y += 1;
        Ok(Some(new))
    }

    /// `pd_PrintPage`.
    fn page(&self, at: i32, count: i32, rows: &[Vec<grid::Place>]) -> Result<Page, PaperError> {
        let above = at * self.printable();
        let Margins { top, bottom } = self.margins();
        let (width, height) = (f64::from(self.layout.width), f64::from(self.layout.height));
        let mut marks = Vec::new();
        for (field, rows) in self.layout.fields.iter().zip(rows) {
            let later = field.y >= above + self.layout.height - bottom && at < count - 1;
            // A line has no height. One just at the end of a page would be on neither of the two, as in the Windows app; here the next page has it.
            let end = field.y + field.height - top;
            let earlier = at > 0 && (end < above || end == above && field.height != 0);
            if !later && !earlier {
                self.draw(field, rows, above, &mut marks)?;
            }
        }
        // What reaches into the margins between two pages is covered.
        if at > 0 {
            marks.push(Mark::Fill(Area { x: 0.0, y: 0.0, width, height: f64::from(top) }, Color::WHITE));
        }
        if count > 1 {
            marks.push(Mark::Fill(Area { x: 0.0, y: height - f64::from(bottom), width, height: f64::from(bottom) }, Color::WHITE));
        }
        Ok(Page { width, height, marks })
    }

    fn draw(&self, field: &Field, rows: &[grid::Place], above: i32, marks: &mut Vec<Mark>) -> Result<(), PaperError> {
        let y = field.y - above;
        match &field.content {
            Content::Text { text, font, align, color, .. } => {
                if !text.trim().is_empty() {
                    let letters = Letters::new(self.fonts.find_for(font, text)?, font, PAPER);
                    let larger = |length: i32| f64::from(length) * PRINT_LARGER;
                    let room = Area { x: field.x.into(), y: y.into(), width: larger(field.width), height: larger(field.height) };
                    letters.draw(text, room, *align, TABS, *color, marks);
                }
            }
            Content::Line(color) => marks.push(grid::line((field.x, y), (field.x + field.width, y + field.height), *color)),
            Content::Rectangle(color) => marks.extend(grid::outline(field.x, y, field.width, field.height, *color)),
            Content::Cross => {
                let (left, top, right, below) = (field.x, y, field.x + field.width, y + field.height);
                for (from, to) in [((left, top), (right, below)), ((right, top), (left, below))] {
                    let place = |(x, y): (i32, i32)| (f64::from(x), f64::from(y));
                    marks.push(Mark::Line { from: place(from), to: place(to), thickness: CROSS, color: Color::BLACK });
                }
            }
            Content::Picture { picture, keeps_shape } => {
                let (mut wide, mut high) = (f64::from(field.width), f64::from(field.height));
                let (mut right, mut down) = (0.0, 0.0);
                if *keeps_shape && wide > 0.0 && high > 0.0 {
                    let (width, height) = picture.size();
                    let scale = (wide / f64::from(width)).min(high / f64::from(height));
                    let (kept_wide, kept_high) = (f64::from(width) * scale, f64::from(height) * scale);
                    (right, down) = (((wide - kept_wide) / 2.0).trunc(), ((high - kept_high) / 2.0).trunc());
                    (wide, high) = (kept_wide.trunc(), kept_high.trunc());
                }
                if wide > 0.0 && high > 0.0 {
                    let place = Area { x: f64::from(field.x) + right, y: f64::from(y) + down, width: wide, height: high };
                    marks.push(Mark::Picture(place, picture.clone()));
                }
            }
            Content::ToothChartLegend { existing, completed, existing_completed, referred, planned } => {
                let halves = [[existing, existing], [completed, existing_completed], [referred, referred], [planned, planned]];
                self.legend(halves, y, marks)?;
            }
            Content::Strokes { strokes, thickness } => {
                let place = |(dx, dy): (f64, f64)| (f64::from(field.x) + dx, f64::from(y) + dy);
                let lines = strokes.iter().flat_map(|stroke| stroke.windows(2));
                marks.extend(lines.map(|two| Mark::Line { from: place(two[0]), to: place(two[1]), thickness: *thickness, color: Color::BLACK }));
            }
            Content::Grid(grid) => grid::draw(grid, rows, self.spot(field), above, self.fonts, marks)?,
            Content::Signature(parts) => {
                for part in parts {
                    self.draw(&Field { x: field.x + part.x, y: field.y + part.y, ..part.clone() }, &[], above, marks)?;
                }
            }
        }
        Ok(())
    }
}

impl Sheet<'_> {
    /// `SheetPrinting.DrawToothChartLegend`.
    fn legend(&self, halves: [[&Color; 2]; 4], y: i32, marks: &mut Vec<Mark>) -> Result<(), PaperError> {
        const WORDS: [&str; 4] = ["Existing", "Complete", "Referred Out", "Treatment Planned"];
        let font = legend_font();
        let mut widths = [0.0; 4];
        for (wide, word) in widths.iter_mut().zip(WORDS) {
            *wide = Letters::new(self.fonts.find_for(&font, word)?, &font, SCREEN).wide(word).ceil();
        }
        // Between the words, and the four boxes.
        let mut x = (f64::from(self.layout.width) - widths.iter().sum::<f64>() - 123.0) / 2.0;
        let y = f64::from(y);
        for ((word, wide), [left, right]) in WORDS.into_iter().zip(widths).zip(halves) {
            marks.push(Mark::Fill(Area { x, y, width: 7.0, height: 14.0 }, *left));
            marks.push(Mark::Fill(Area { x: x + 7.0, y, width: 7.0, height: 14.0 }, *right));
            let letters = Letters::new(self.fonts.find_for(&font, word)?, &font, PAPER);
            letters.draw(word, Area { x: x + 16.0, y, width: 0.0, height: 0.0 }, Align::Left, None, Color::BLACK, marks);
            x += wide + 39.0;
        }
        Ok(())
    }
}

fn set_text(field: &mut Field, new: &str) {
    if let Content::Text { text, .. } = &mut field.content {
        *text = new.to_owned();
    }
}
