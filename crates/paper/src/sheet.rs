// SPDX-License-Identifier: AGPL-3.0-or-later
//! Turns a filled layout into pages, as the Windows app does when it prints: `SheetPrintingJob.TryPrint` with `SheetUtil.CalculateHeights`.
//!
//! 0. On a paper that is always one page names and addresses get smaller together until nothing ends below the page (`smaller_together`). Not on prescriptions: there
//!    they only take the room that is free ([`prescription`]).
//! 1. From top to bottom each field that may grow is measured and moves others down ([`grow`]). In the same round a box for a signature that the end of a page
//!    would cut moves to the next page, with all that is below it.
//! 2. Texts that reach over the end of a page are cut between two lines ([`cut`]).
//! 3. A text that has no room in its field now gets smaller if it may and has room then; any other is refused or named (`SheetTextFit`, [`make_fit`]). Nothing
//!    moves any more for it.
//! 4. Each page is drawn. Fields go on counting from the first page's top; a later page begins at the height of a page less both margins.
//!
//! The app's **PDF** of a sheet is not its **print**. `GraphicsHelper.DrawStringX` begins text at the field's edge and not a sixth of the
//! font's size further right, sets lines 4 percent closer, and its grids have offsets of their own. This is the print, which is
//! also the only way in which the app makes claim forms and labels.

use crate::{
    drawing::{Area, Mark, Page},
    error::PaperError,
    fonts::Fonts,
    grid,
    layout::{Align, Color, Content, Field, Font, Growth, Is, Layout, MOST_PAGES, Prescribed, Whole, legend_font},
    prescription,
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
/// By how much a text gets smaller at a time, in points.
const SMALLER: f64 = 0.5;
/// What counting alone can make of a difference, as the Windows app allows it.
const NEARLY: f64 = 0.1;

/// What stays free on each page when there are several.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Margins {
    pub(crate) top: i32,
    pub(crate) bottom: i32,
}

/// The pages of a layout.
pub fn pages(layout: &Layout, fonts: &Fonts) -> Result<Vec<Page>, PaperError> {
    let (sheet, count) = laid(layout, fonts)?;
    let rows = sheet.rows()?;
    (0..count).map(|at| sheet.page(at, count, &rows)).collect()
}

/// A layout whose fields stand where they are drawn, and on how many pages.
fn laid<'a>(layout: &Layout, fonts: &'a Fonts) -> Result<(Sheet<'a>, i32), PaperError> {
    layout.check()?;
    let missing = fonts.missing(&layout.fonts());
    if !missing.is_empty() {
        return Err(PaperError::FontsMissing(missing));
    }
    let mut sheet = Sheet { layout: layout.clone(), fonts };
    sheet.smaller_together()?;
    sheet.layout.fields.sort_by_key(|field| (field.y, field.x));
    let stood: Vec<i32> = sheet.layout.fields.iter().map(|field| field.y).collect();
    sheet.grow()?;
    sheet.trim_empty_end()?;
    prescription::check(layout.prescribed, &sheet.layout.fields, &stood, sheet.page_count(), (layout.width, layout.height))?;
    sheet.check_pages()?;
    if !layout.one_page {
        sheet.cut()?;
    }
    sheet.layout.fields.sort_by(layers);
    let count = sheet.check_pages()?;
    sheet.make_fit()?;
    Ok((sheet, count))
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

fn whole_of(field: &Field) -> Option<&Whole> {
    if let Content::Text { whole, .. } = &field.content { whole.as_ref() } else { None }
}

/// Sets a text a step smaller, if it may be.
fn smaller(field: &mut Field) -> bool {
    let Content::Text { font, whole: Some(Whole { smallest: Some(smallest), .. }), .. } = &mut field.content else { return false };
    let may = font.size - SMALLER >= *smallest;
    if may {
        font.size -= SMALLER;
    }
    may
}

fn is_level_line(field: &Field) -> bool {
    matches!(field.content, Content::Line(_)) && field.height == 0
}

/// `SheetTextDrawing.GetWidthToPrint`: up to 2 percent more than the field has, if the text then keeps a line that it would lose.
fn width_to_print(letters: &Letters<'_>, text: &str, field: &Field) -> i32 {
    let (width, text) = (field.width, text.trim_end());
    let more = (f64::from(width) * 1.02).ceil() as i32;
    let has_room = |width: i32| letters.reach(text, f64::from(width) * PRINT_LARGER).0 <= f64::from(field.height) * PRINT_LARGER;
    if text.is_empty() || width <= 0 || field.height <= 0 || has_room(width) || !has_room(more) { width } else { more }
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

    /// A long address moves what is below it off a label, which no field by itself shows. So names and addresses get smaller, all by the same steps, and the sheet
    /// is laid out anew each time, until nothing ends below the page or they are as small as they may be.
    fn smaller_together(&mut self) -> Result<(), PaperError> {
        if !self.layout.one_page || self.layout.prescribed != Prescribed::No {
            return Ok(());
        }
        // As with a text by itself (`has_room`): once they have to be smaller, half of the tails are to be seen too.
        for round in 0.. {
            let mut tried = Sheet { layout: self.layout.clone(), fonts: self.fonts };
            tried.grow()?;
            let mut is_below = false;
            for at in 0..tried.layout.fields.len() {
                is_below |= tried.ends_below(at, round > 0)?;
            }
            let names = self.layout.fields.iter_mut().filter(|field| whole_of(field).is_some_and(|whole| whole.is == Is::Address));
            if !is_below || !names.fold(false, |is, field| smaller(field) || is) {
                break;
            }
        }
        Ok(())
    }

    /// Whether a text goes on below the end of the page, in as much of it as its field shows.
    fn ends_below(&self, at: usize, with_tails: bool) -> Result<bool, PaperError> {
        let field = &self.layout.fields[at];
        let Content::Text { text, font, whole: Some(_), .. } = &field.content else { return Ok(false) };
        let text = text.trim_end();
        if text.is_empty() || field.width <= 2 || field.height <= 2 {
            return Ok(false);
        }
        let letters = Letters::new(self.fonts.find_for(font, text)?, font, PAPER);
        let (baseline, foot) = letters.reach(text, f64::from(width_to_print(&letters, text, field)) * PRINT_LARGER);
        let needed = if with_tails { f64::midpoint(baseline, foot) } else { baseline };
        Ok(needed.min(f64::from(field.height) * PRINT_LARGER) > f64::from(self.layout.height - field.y) + NEARLY)
    }

    /// The first part of `SheetUtil.CalculateHeights`.
    fn grow(&mut self) -> Result<(), PaperError> {
        self.layout.fields.sort_by_key(|field| (field.y, field.x));
        for at in 0..self.layout.fields.len() {
            if matches!(self.layout.fields[at].content, Content::Signature(_)) {
                self.keep_whole(at);
                continue;
            }
            let field = &self.layout.fields[at];
            let growth = field.growth;
            if growth == Growth::None {
                continue;
            }
            let (needed, may_vanish) = match &field.content {
                Content::Text { text, font, .. } => (self.printed_height(text, font, field.width)?, false),
                Content::Grid(grid) => (grid::height(grid, self.spot(field), self.fonts)?, grid.may_vanish),
                _ => continue,
            };
            // What is below makes room for the field as it is printed, but the field keeps the height that was measured.
            let printed = (f64::from(needed) * PRINT_LARGER).ceil() as i32;
            let old = field.height;
            if printed <= old && !may_vanish {
                continue;
            }
            if self.layout.prescribed != Prescribed::No && prescription::is_limited(field) {
                let room = prescription::make_room(&mut self.layout.fields, at, printed - old, self.layout.height);
                self.layout.fields[at].height = needed.min(old + room);
                continue;
            }
            self.layout.fields[at].height = needed;
            match growth {
                Growth::DownLocal => self.move_touched(at, printed - old),
                Growth::DownGlobal if printed < old => self.move_up(at, old),
                Growth::DownGlobal => self.move_below(at, printed - old),
                Growth::None | Growth::FillDown => {}
            }
        }
        Ok(())
    }

    /// `SheetTextFit.IsCut`: whether a text that isn't to end without a word isn't on the paper to its end.
    fn lacks(&self, at: usize, with_tails: bool) -> Result<bool, PaperError> {
        let field = &self.layout.fields[at];
        let Content::Text { text, font, whole: Some(Whole { tails, .. }), .. } = &field.content else { return Ok(false) };
        let text = text.trim_end();
        // One of 1 by 1 is one that nobody is to see.
        if text.is_empty() || field.width <= 0 || field.height <= 0 || field.width <= 2 && field.height <= 2 {
            return Ok(false);
        }
        // On a paper that is always one page, what a field that grew has below its end is lost.
        let page = if self.layout.one_page { self.layout.height - field.y } else { i32::MAX };
        if page <= 0 {
            return Ok(true);
        }
        let letters = Letters::new(self.fonts.find_for(font, text)?, font, PAPER);
        let (baseline, foot) = letters.reach(text, f64::from(width_to_print(&letters, text, field)) * PRINT_LARGER);
        let needed = if *tails || with_tails { f64::midpoint(baseline, foot) } else { baseline };
        Ok(needed > (f64::from(field.height) * PRINT_LARGER).min(page.into()) + NEARLY)
    }

    /// `SheetTextFit.MakeFit` and `SheetTextCutL.Ask`: sets smaller what may be and has room then. Refuses the paper, or names what is cut on it, unless somebody
    /// has said that it may be.
    fn make_fit(&mut self) -> Result<(), PaperError> {
        let (mut refused, mut asked) = (Vec::new(), Vec::new());
        for at in 0..self.layout.fields.len() {
            let Content::Text { font, whole: Some(whole), .. } = &self.layout.fields[at].content else { continue };
            let (own, whole) = (font.size, whole.clone());
            if self.has_room(at, own, whole.smallest)? {
                continue;
            }
            let mut is_short = false;
            for words in &whole.shorter {
                set_text(&mut self.layout.fields[at], words);
                is_short = self.has_room(at, own, whole.smallest)?;
                if is_short {
                    break;
                }
            }
            let has_failed = whole.needs_shortest && !is_short;
            let names = if whole.refuses || has_failed { &mut refused } else { &mut asked };
            if !names.contains(&whole.name) {
                names.push(whole.name);
            }
        }
        if !refused.is_empty() {
            return Err(PaperError::NoRoom(refused));
        }
        if asked.is_empty() || self.layout.may_cut { Ok(()) } else { Err(PaperError::Cut(asked)) }
    }

    /// Sets a text as much smaller as it has to be. Once it has to, half of its tails are to be seen too, if a size that it may have allows that: its feet alone are
    /// enough only where the layout's own size has room for them. Without room in any size it stays as large as the layout has it, as it is cut anyway.
    fn has_room(&mut self, at: usize, own: f64, smallest: Option<f64>) -> Result<bool, PaperError> {
        if !self.lacks(at, false)? {
            return Ok(true);
        }
        for with_tails in [true, false] {
            let mut size = own - SMALLER;
            while smallest.is_some_and(|smallest| size >= smallest) {
                self.set_size(at, size);
                if !self.lacks(at, with_tails)? {
                    return Ok(true);
                }
                size -= SMALLER;
            }
        }
        self.set_size(at, own);
        Ok(false)
    }

    fn set_size(&mut self, at: usize, size: f64) {
        if let Content::Text { font, .. } = &mut self.layout.fields[at].content {
            font.size = size;
        }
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
    fn text_height(&self, text: &str, font: &Font, width: i32, room: Option<i32>) -> Result<i32, PaperError> {
        let letters = Letters::new(self.fonts.find_for(font, text)?, font, SCREEN);
        Ok(letters.height(text, width.into(), room.map(f64::from)).floor() as i32)
    }

    /// The same for a field that grows. A printer sometimes needs a line more than was measured on the screen.
    fn printed_height(&self, text: &str, font: &Font, width: i32) -> Result<i32, PaperError> {
        let height = self.text_height(text, font, width, None)?;
        let (baseline, foot) = Letters::new(self.fonts.find_for(font, text)?, font, PAPER).reach(text.trim_end(), f64::from(width) * PRINT_LARGER);
        let is_enough = text.trim().is_empty() || baseline <= f64::from(height) * PRINT_LARGER;
        Ok(if is_enough { height } else { (foot / PRINT_LARGER).ceil() as i32 })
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
        self.pages_to(self.layout.fields.iter().map(|field| field.y + field.height).max().unwrap_or(0))
    }

    /// How many pages it takes until here.
    fn pages_to(&self, end: i32) -> i32 {
        if self.layout.one_page || end <= self.layout.height || self.printable() < 1 {
            return 1;
        }
        let pages = f64::from(end - self.margins().top) / f64::from(self.printable());
        (pages.ceil() as i32).max(1)
    }

    /// `SheetUtil.TrimEmptyEnd`: no paper without anything on it. Where only the empty end of a text field would be on the last page, as of the notes of a referral slip
    /// that a long address has moved, the field ends with the page before. Anything else there keeps the page. Who sets up a layout sees its fields as they are.
    fn trim_empty_end(&mut self) -> Result<(), PaperError> {
        let count = self.page_count();
        if count == 1 {
            return Ok(());
        }
        let mut shown = 0;
        for field in &self.layout.fields {
            shown = shown.max(self.foot_shown(field)?);
        }
        let shown = self.pages_to(shown);
        if shown < count {
            let end = if shown == 1 { self.layout.height } else { self.margins().top + shown * self.printable() };
            for field in self.layout.fields.iter_mut().filter(|field| whole_of(field).is_some() && field.y + field.height > end) {
                field.y = field.y.min(end);
                field.height = end - field.y;
            }
        }
        Ok(())
    }

    /// Where the last thing of a field that can be seen ends: a text has no frame of its own. By both measures, that of the screen and that of the paper.
    fn foot_shown(&self, field: &Field) -> Result<i32, PaperError> {
        let Content::Text { text, font, whole: Some(_), .. } = &field.content else { return Ok(field.y + field.height) };
        if text.trim().is_empty() {
            return Ok(0);
        }
        let height = f64::from(self.text_height(text, font, field.width, None)?) * PRINT_LARGER;
        let (_, foot) = Letters::new(self.fonts.find_for(font, text)?, font, PAPER).reach(text.trim_end(), f64::from(field.width) * PRINT_LARGER);
        Ok(field.y + field.height.min(height.max(foot).ceil() as i32 + 1))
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
        let Content::Text { text, font, .. } = self.layout.fields[at].content.clone() else { return Ok(None) };
        let letters = Letters::new(self.fonts.find_for(&font, &text)?, &font, SCREEN);
        let page_end = self.page_end(self.layout.fields[at].y);
        let room = page_end - self.layout.fields[at].y;
        let needed = self.text_height(&text, &font, self.layout.fields[at].width, Some(room))?;
        // What takes only the free room has it all by now.
        let is_still = self.layout.prescribed != Prescribed::No && prescription::is_limited(&self.layout.fields[at]);
        let field = &mut self.layout.fields[at];
        let growth = field.growth;
        let more = needed - field.height;
        if growth != Growth::None && more > 0 && !is_still {
            field.height = needed;
            match growth {
                Growth::DownLocal => self.move_touched(at, more),
                Growth::DownGlobal => self.move_below(at, more),
                Growth::None | Growth::FillDown => {}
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
        rest.height = self.printed_height(&text[kept..], &font, width)?;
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
        // A line without height just at the end of a page belongs to this one, over the white of the margin.
        let mut last_lines = Vec::new();
        for (field, rows) in self.layout.fields.iter().zip(rows) {
            let foot = above + self.layout.height - bottom;
            let is_last_line = is_level_line(field) && field.y == foot && at < count - 1;
            let later = field.y >= foot && at < count - 1;
            let end = field.y + field.height - top;
            let earlier = at > 0 && (end < above || end == above && (field.height != 0 || is_level_line(field)));
            if !later && !earlier {
                self.draw(field, rows, above, &mut marks)?;
            }
            if is_last_line {
                last_lines.push(field);
            }
        }
        // What reaches into the margins between two pages is covered.
        if at > 0 {
            marks.push(Mark::Fill(Area { x: 0.0, y: 0.0, width, height: f64::from(top) }, Color::WHITE));
        }
        if count > 1 {
            marks.push(Mark::Fill(Area { x: 0.0, y: height - f64::from(bottom), width, height: f64::from(bottom) }, Color::WHITE));
        }
        for line in last_lines {
            self.draw(line, &[], above, &mut marks)?;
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
                    let width = larger(width_to_print(&letters, text, field));
                    let room = Area { x: field.x.into(), y: y.into(), width, height: larger(field.height) };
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fonts::{MICROSOFT_SANS_SERIF, StandIn};
    use serde_json::Value;
    use std::path::Path;

    fn whole(value: &Value) -> i32 {
        value.as_i64().and_then(|n| i32::try_from(n).ok()).expect("a whole number")
    }

    fn words(value: &Value) -> &str {
        value.as_str().unwrap_or_default()
    }

    /// The name without the number of its place, and the place.
    fn parts(name: &str) -> (&str, usize) {
        let bare = name.trim_end_matches(|c| ('2'..='6').contains(&c));
        (bare, name[bare.len()..].parse().unwrap_or(1))
    }

    fn field(given: &Value, [patient, practice]: [&str; 2], sig: &str, count: usize) -> Field {
        let (name, place) = parts(words(&given["FieldName"]));
        let is_void = name == "Drug" && place > count;
        let text = match name {
            _ if given["FieldType"] != "OutputText" => words(&given["FieldValue"]).into(),
            "Drug" if is_void => "VOID".into(),
            _ if place > count => String::new(),
            "Drug" => format!("Synthetic{place} 500 mg tab"),
            "pat.address" => patient.into(),
            "clinic.address" => practice.into(),
            "Sig" => sig.into(),
            "pat.cityStateZip" | "clinic.cityStateZip" => "Sampletown, WA 98000".into(),
            _ => "Jane Sample".into(),
        };
        let is_address = ["pat.", "prov.", "clinic."].iter().any(|prefix| name.starts_with(prefix));
        let is = match words(&given["FieldType"]) {
            "StaticText" => Is::Fixed,
            _ if is_address => Is::Address,
            _ => Is::Filled,
        };
        let what = Whole {
            name: words(&given["FieldName"]).into(),
            smallest: Some(if is_address { 6.0 } else { 8.0 }),
            refuses: !is_address,
            is,
            part: None,
            tails: true,
            shorter: Vec::new(),
            needs_shortest: false,
        };
        let content = match words(&given["FieldType"]) {
            "Line" => Content::Line(Color::BLACK),
            "Rectangle" => Content::Rectangle(Color::BLACK),
            _ => Content::Text {
                text,
                font: Font::new(words(&given["FontName"]), if is_void { 50.0 } else { given["FontSize"].as_f64().expect("a size") }),
                align: Align::Left,
                color: Color::BLACK,
                whole: Some(what),
            },
        };
        let growth = match words(&given["GrowthBehavior"]) {
            _ if is_void => Growth::FillDown,
            "DownLocal" => Growth::DownLocal,
            _ => Growth::None,
        };
        let [x, y, width, height] = ["XPos", "YPos", "Width", "Height"].map(|one| whole(&given[one]));
        Field { x, y, width, height, growth, content }
    }

    /// The cases of the Windows app: each address with one to four lines, one to four prescriptions, short and long directions. The page holds the same file
    /// (`web/src/app/sheets/prescription.test.ts`).
    #[test]
    fn prescriptions_stand_where_the_windows_app_prints_them() {
        let fonts = Fonts::read(&[Path::new("/usr/share/fonts/truetype/liberation")]).expect("the folder with the fonts").with_stand_in(StandIn {
            named: "Microsoft Sans Serif".into(),
            drawn: "Liberation Sans".into(),
            heights: Some(MICROSOFT_SANS_SERIF),
        });
        let cases: Value = serde_json::from_str(include_str!("../tests/rx-multi.json")).expect("the cases");
        let layouts: Value = serde_json::from_str(include_str!("../../web-server/src/papers/filled/prescriptions.json")).expect("the layouts");
        let address = |lines: &str| {
            let lines = &cases["Addresses"][lines.parse::<usize>().expect("a number") - 1];
            lines.as_array().expect("lines").iter().map(words).collect::<Vec<_>>().join("\r\n")
        };
        // For "patient's lines-practice's lines" where the fields of the first place stand, as the Windows app printed them: name, top, height and points.
        for (lines, expected) in cases["Stands"].as_object().expect("the places") {
            let (patient, practice) = lines.split_once('-').expect("two numbers");
            let (patient, practice) = (address(patient), address(practice));
            for (sig, count) in cases["Sigs"].as_array().into_iter().flatten().flat_map(|sig| (1..=4).map(move |count| (words(sig), count))) {
                let fields =
                    layouts["RxMulti"].as_array().into_iter().flatten().map(|given| field(given, [&patient, &practice], sig, count)).collect();
                let layout =
                    Layout { width: 1100, height: 850, one_page: false, landscape: true, may_cut: false, prescribed: Prescribed::Several, fields };
                let (sheet, pages) = laid(&layout, &fonts).unwrap_or_else(|why| panic!("{lines}, {count}: {why}"));
                assert_eq!(pages, 1, "{lines}, {count}");
                for (place, row) in (1..=count).flat_map(|place| expected.as_array().into_iter().flatten().map(move |row| (place, row))) {
                    let down = if place > 2 { 424 } else { 0 };
                    let named = if place == 1 { words(&row[0]).to_owned() } else { format!("{}{place}", words(&row[0])) };
                    let found = sheet.layout.fields.iter().find(|field| whole_of(field).is_some_and(|whole| whole.name == named));
                    let found = found.expect("the field");
                    let Content::Text { font, .. } = &found.content else { panic!("no text") };
                    let stands = (found.y - down, found.height, Some(font.size));
                    assert_eq!(stands, (whole(&row[1]), whole(&row[2]), row[3].as_f64()), "{lines}, {count}: {named}");
                }
            }
        }
    }
}
