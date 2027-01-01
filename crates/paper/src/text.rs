// SPDX-License-Identifier: AGPL-3.0-or-later
//! Text as GDI+ draws it, the graphics library with which the Windows app prints.
//!
//! **Units.** A printer's `Graphics` counts in hundredths of an inch, and the layouts do too, so places are taken as they are. The app prints
//! with `OriginAtMargins` and margins of 0. .NET then moves the origin by the edge that the printer can't reach, so 0,0 is the corner of the
//! paper and not of the printable area. A font's size is in points: 9 points are 9 / 72 * 100 = 12.5 units.
//!
//! **Sideways.** `DrawString` and `MeasureString` with an ordinary `StringFormat` leave a sixth of the font's size free at both ends of each line
//! (Microsoft's article 307208). So text begins that much right of its field, and a line has a third of the size less than the field's width.
//!
//! **Downwards.** The first line begins at the field's top. Its letters stand on a line that is the font's ascent lower, and each
//! further line is one line spacing lower ([`Heights`](crate::fonts::Heights)). `MeasureString` adds an eighth of the size below the last
//! line; Wine's tests, which run on Windows, expect the same.
//!
//! **Line breaks.** GDI+ breaks lines by the widths of the font's design and not by those of the screen or printer, so that a text breaks the same
//! everywhere. An ordinary `StringFormat` counts 3 percent more for each letter than it has (its tracking), while a printer draws it in its own width: measured on
//! Windows' PDF printer at 600 dpi with Arial, Microsoft Sans Serif and Times New Roman at 8, 10 and 11 points. Not measured: bold text, and other printers. It knows no kerning unless asked. Spaces at the end of a line may reach past it. A word longer than a line is broken anywhere.
//!
//! **Too long.** Lines are drawn as long as their top is inside the field, and what reaches past its foot is cut off. The last of these lines
//! is filled up to the last letter that fits (`StringTrimming.Character`, the default) and not to the last word.
//!
//! Not settled without a print from Windows: whether lines break after a hyphen (done here, if a letter follows), and from where tab stops
//! count (here from the first letter).

use crate::{
    drawing::{Area, Mark},
    fonts::Found,
    layout::{Align, Color, Font},
};

/// Free room at each end of a line, as a part of the font's size.
const SIDE: f64 = 1.0 / 6.0;
/// How much wider a letter counts where lines are broken and placed than it is drawn.
const SPREAD: f64 = 1.03;
/// What `MeasureString` adds below, as a part of the font's size.
const FOOT: f64 = 1.0 / 8.0;
/// Differences that come from counting only.
const NOTHING: f64 = 1e-6;
/// Units in an inch on paper.
pub(crate) const PAPER: f64 = 100.0;
/// Units in an inch on the picture with which the Windows app measures.
pub(crate) const SCREEN: f64 = 96.0;
/// Where tabs go, by the Windows app's `SetTabStops`.
pub(crate) const TABS: Option<f64> = Some(50.0);

/// A font in one size.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Letters<'a> {
    found: Found<'a>,
    /// The font's size in the units that are counted in.
    pub(crate) size: f64,
}

/// What of the last line is kept when there is more text than room.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Trim {
    /// Every letter that fits.
    Letter,
    /// Every word that fits.
    Word,
}

/// One line: which part of the text it shows, and where the next one begins, counted in bytes. Its width is the one that counts, not the one that is drawn.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Line {
    start: usize,
    end: usize,
    next: usize,
    width: f64,
}

impl<'a> Letters<'a> {
    pub(crate) fn new(found: Found<'a>, font: &Font, units_per_inch: f64) -> Self {
        Self { found, size: font.size / 72.0 * units_per_inch }
    }

    fn ascent(&self) -> f64 {
        self.found.heights.ascent * self.size
    }

    fn descent(&self) -> f64 {
        self.found.heights.descent * self.size
    }

    /// `Font.GetHeight`: from line to line.
    pub(crate) fn pitch(&self) -> f64 {
        self.found.heights.pitch * self.size
    }

    /// The lines of a text in a field. Without a width or height there is no limit.
    fn lines(&self, text: &str, width: Option<f64>, height: Option<f64>, trim: Trim, tabs: Option<f64>) -> Vec<Line> {
        // GDI+ takes a width of 0 as none.
        let room = width.filter(|w| *w > 0.0).map(|w| (w - 2.0 * SIDE * self.size).max(0.0) + NOTHING);
        let mut lines = Vec::new();
        let mut start = 0;
        let mut top = 0.0;
        while start < text.len() && height.is_none_or(|h| top + NOTHING < h) {
            top += self.pitch();
            let last = height.is_some_and(|h| top + NOTHING >= h);
            let line = self.line(text, start, room, last && trim == Trim::Letter, tabs);
            start = line.next;
            lines.push(line);
        }
        lines
    }

    fn line(&self, text: &str, start: usize, room: Option<f64>, fill: bool, tabs: Option<f64>) -> Line {
        let mut line = Line { start, end: start, next: text.len(), width: 0.0 };
        // Where the line would end if the next word didn't fit.
        let mut possible: Option<Line> = None;
        let mut width = 0.0;
        let mut letters = text[start..].char_indices().map(|(at, c)| (start + at, c)).peekable();
        while let Some((at, c)) = letters.next() {
            let after = at + c.len_utf8();
            match c {
                '\r' | '\n' => {
                    let both = c == '\r' && letters.peek().is_some_and(|(_, c)| *c == '\n');
                    return Line { next: after + usize::from(both), ..line };
                }
                ' ' | '\t' => {
                    width += if c == ' ' { self.spread(c) } else { tabs.map_or(0.0, |stop| stop - width % stop) };
                    possible = Some(Line { next: after, ..line });
                }
                _ => {
                    width += self.spread(c);
                    if at > start && room.is_some_and(|room| width > room) {
                        return possible.filter(|_| !fill).unwrap_or(Line { next: at, ..line });
                    }
                    line = Line { end: after, width, ..line };
                    if c == '-' && letters.peek().is_some_and(|(_, c)| c.is_alphabetic()) {
                        possible = Some(Line { next: after, ..line });
                    }
                }
            }
        }
        line
    }

    fn width(&self, c: char) -> f64 {
        self.found.width(c) * self.size
    }

    fn spread(&self, c: char) -> f64 {
        self.width(c) * SPREAD
    }

    /// How high a text is in a field of this width, by `MeasureString`.
    pub(crate) fn height(&self, text: &str, width: f64, height: Option<f64>) -> f64 {
        let count = self.lines(text, Some(width), height, Trim::Word, TABS).len();
        if count == 0 {
            return 0.0;
        }
        let needed = count as f64 * self.pitch() + FOOT * self.size;
        height.map_or(needed, |h| needed.min(h))
    }

    /// Whether a text is drawn to its end in a field, its last line no more than half below the letters' feet outside. A width or height of 0 is no limit.
    pub(crate) fn shows_all(&self, text: &str, width: f64, height: f64) -> bool {
        let limit = |length: f64| (length > 0.0).then_some(length);
        let lines = self.lines(text, limit(width), limit(height), Trim::Letter, TABS);
        let shown = lines.last().map_or(0, |line| line.next);
        let foot = (lines.len().max(1) - 1) as f64 * self.pitch() + self.ascent() + self.descent() / 2.0;
        text[shown..].trim().is_empty() && (height <= 0.0 || foot <= height)
    }

    /// How far down a text reaches in a field of this width: where the letters of its last line stand, and where their tails end.
    pub(crate) fn reach(&self, text: &str, width: f64) -> (f64, f64) {
        let lines = self.lines(text, Some(width), None, Trim::Word, TABS).len().max(1);
        let baseline = (lines - 1) as f64 * self.pitch() + self.ascent();
        (baseline, baseline + self.descent())
    }

    /// How wide a text is that nothing breaks, by `MeasureString`.
    pub(crate) fn wide(&self, text: &str) -> f64 {
        let widest = self.lines(text, None, None, Trim::Word, None).iter().fold(0.0, |most: f64, line| most.max(line.width));
        if text.is_empty() { 0.0 } else { widest + 2.0 * SIDE * self.size }
    }

    /// How much of a text fits into so many whole lines, in bytes.
    pub(crate) fn fitting(&self, text: &str, width: f64, lines: f64) -> usize {
        // Half a line less, so that counting can't make one too many of it.
        let height = (lines - 0.5) * self.pitch();
        self.lines(text, Some(width), Some(height), Trim::Word, TABS).last().map_or(0, |line| line.next)
    }

    /// Draws a text into a field. A width or height of 0 is no limit, as in GDI+.
    pub(crate) fn draw(&self, text: &str, field: Area, align: Align, tabs: Option<f64>, color: Color, marks: &mut Vec<Mark>) {
        let limit = |length: f64| (length > 0.0).then_some(length);
        let height = limit(field.height);
        let side = SIDE * self.size;
        for (at, line) in self.lines(text, limit(field.width), height, Trim::Letter, tabs).into_iter().enumerate() {
            let x = match align {
                Align::Left => field.x + side,
                Align::Center => field.x + (field.width - line.width) / 2.0,
                Align::Right => field.x + field.width - side - line.width,
            };
            let baseline = field.y + at as f64 * self.pitch() + self.ascent();
            let cut = height.is_some_and(|h| baseline + self.descent() > field.y + h);
            // Without a width the line can't be too wide, and the cut goes across all of it.
            let wide = if field.width > 0.0 { field.width } else { line.width + 2.0 * side };
            let clip = cut.then_some(Area { width: wide, ..field });
            self.parts(&text[line.start..line.end], x, tabs, |x, part| {
                marks.push(Mark::Text { x, baseline, face: self.found.face, size: self.size, text: part, color, clip });
            });
        }
    }

    /// The parts of a line between tabs, each with its place.
    fn parts(&self, line: &str, x: f64, tabs: Option<f64>, mut each: impl FnMut(f64, String)) {
        let mut width = 0.0;
        for (at, part) in line.split('\t').enumerate() {
            if at > 0 {
                width += tabs.map_or(0.0, |stop| stop - width % stop);
            }
            let shown: String = part.chars().filter(|c| !c.is_control()).collect();
            if !shown.trim().is_empty() {
                each(x + width, shown);
            }
            width += part.chars().map(|c| self.spread(c)).sum::<f64>();
        }
    }
}
