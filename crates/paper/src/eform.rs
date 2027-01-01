// SPDX-License-Identifier: AGPL-3.0-or-later
//! An electronic form on paper: its questions with their answers in order, side by side where the form has them so, as on a wide screen. After the print of the
//! Windows app (`CtrlEFormFill.Pd_PrintPage`, which draws what its screen shows) and `EFormFields.CalcFieldWidth`.
//!
//! Sizes are those of the form, 96 to an inch, and become hundredths of an inch here. A row goes to the next page whole if it has no room; one that is higher than a
//! page is cut between two lines. An answer that is longer than its box makes the box higher. So nothing is cut off.

use crate::{
    drawing::{Area, Mark, Page},
    error::PaperError,
    fonts::{Fonts, Found},
    layout::{Align, Color, Font, MOST_PAGES},
};

/// Hundredths of an inch in one unit of the form.
const UNIT: f64 = 100.0 / 96.0;
const WIDTH: f64 = 850.0;
const HEIGHT: f64 = 1100.0;
const LEFT: f64 = 50.0;
const TOP: f64 = 50.0;
/// Where the fields end. Below it stands the foot.
const BOTTOM: f64 = 1040.0;
const FOOT: f64 = 1060.0;
/// The widest form that the page has room for, in units of the form.
pub const WIDEST_FORM: f64 = (WIDTH - 2.0 * LEFT) / UNIT;

/// Left of a field, in units of the form, as all below.
const PAGE_MARGIN: f64 = 5.0;
/// Between a field's edge and what stands in it, with the edge itself.
const PADDING: f64 = 5.0;
/// Below what stands in a field with an edge, and below the edge, where the screen has a shadow.
const BOXED_FOOT: f64 = 3.0;
const BOXED_BELOW: f64 = 5.0;
/// The lowest box for an answer.
const ANSWER: f64 = 20.0;
/// Between a box's edge and the words in it.
const AIR: f64 = 2.0;
/// Between two choices.
const BETWEEN_CHOICES: f64 = 10.0;
/// The size of the box for a signature, as wide as it is stored.
const SIGNATURE: (f64, f64) = (362.0, 79.0);
/// Two edges that only meet don't cross.
const NOTHING: f64 = 0.01;
/// The most fields, and bytes of text, of a form.
const MOST_FIELDS: usize = 5_000;
const MOST_TEXT: usize = 2_000_000;

const EDGE: Color = Color(190, 190, 190);
const GROUND: Color = Color(245, 245, 245);
const RED: Color = Color(255, 0, 0);
const GREY: Color = Color(105, 105, 105);

/// How words look.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Look {
    /// The size of the letters, 96 to an inch.
    pub size: f64,
    /// Bold or regular.
    pub bold: bool,
    /// Slanted.
    pub italic: bool,
    /// With a line below.
    pub underline: bool,
    /// The color of the letters.
    pub color: Color,
    /// The color behind them.
    pub ground: Option<Color>,
}

impl Look {
    /// Black and regular.
    pub fn plain(size: f64) -> Self {
        Self { size, bold: false, italic: false, underline: false, color: Color::BLACK, ground: None }
    }
}

/// Words of one look.
#[derive(Clone, Debug, PartialEq)]
pub struct Words {
    /// A line break in it begins a new line.
    pub text: String,
    /// How they look.
    pub look: Look,
}

/// A paragraph of a text that the form shows.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Paragraph {
    /// Its words, in order.
    pub words: Vec<Words>,
    /// Its even side.
    pub align: Align,
    /// How much further right its first line begins.
    pub indent: f64,
    /// Free room around it: left, top, right, bottom.
    pub margin: [f64; 4],
    /// What stands left of its first line, such as the dot of a list.
    pub mark: Option<String>,
}

/// The words at a field that say what is asked.
#[derive(Clone, Debug)]
pub struct FormLabel {
    /// The words.
    pub words: Words,
    /// A red star stands behind it.
    pub is_required: bool,
}

/// How wide what stands in a field is.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum FieldWidth {
    /// As much as there is, or 100 beside others.
    Free,
    /// So much, or less if the form is narrower.
    Fixed(f64),
    /// A share of the row in percent, all its margins in it, and no less than the second number.
    Share(f64, f64),
}

/// Where the words stand at a group of choices.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LabelPlace {
    /// Above the choices.
    Above,
    /// Left of them.
    Left,
    /// Right of them.
    Right,
}

/// What somebody has signed with.
#[derive(Clone, Debug)]
pub enum Signed {
    /// By hand: the lines, in a box of this width and height.
    Drawn(Vec<Vec<(f64, f64)>>, (f64, f64)),
    /// Electronically: these words.
    Written(String),
}

/// What a field shows.
#[derive(Clone, Debug)]
pub enum FormContent {
    /// A text of the form itself.
    Text(Vec<Paragraph>),
    /// A question and what was typed.
    Answer {
        /// What is asked.
        label: FormLabel,
        /// What was typed.
        answer: Words,
        /// With an edge all around. Otherwise a line below.
        is_framed: bool,
    },
    /// A box that can be ticked.
    Check {
        /// Right of the box.
        label: FormLabel,
        /// Ticked.
        is_ticked: bool,
    },
    /// Choices of which one is marked.
    Choices {
        /// What is asked.
        label: FormLabel,
        /// Where that stands.
        place: LabelPlace,
        /// Its width where it stands left. 0: as its words need.
        label_width: f64,
        /// The choices, and whether each is marked.
        choices: Vec<(Words, bool)>,
        /// Words below them.
        about: Option<Words>,
    },
    /// A box to sign in.
    Signature {
        /// Above it.
        label: FormLabel,
        /// None: an empty box.
        signed: Option<Signed>,
        /// Below it, such as when it was signed.
        caption: Option<String>,
    },
    /// A list that the patient has filled, such as medications.
    Table {
        /// Above it.
        title: FormLabel,
        /// The heading and the width of each column. All are made narrower together if they are wider than the field.
        columns: Vec<(Words, f64)>,
        /// The entries, a text for each column.
        rows: Vec<Vec<Words>>,
    },
    /// A line across the page, where the screen has a new page.
    PageBreak,
}

/// A field of a form.
#[derive(Clone, Debug)]
pub struct FormField {
    /// Its width.
    pub width: FieldWidth,
    /// Free room at its right.
    pub space_right: f64,
    /// It has an edge.
    pub is_boxed: bool,
    /// Another answer has hidden it. It isn't drawn, and the others in its row keep the widths that they have beside it.
    pub is_hidden: bool,
    /// What it shows.
    pub content: FormContent,
}

/// Fields that stand side by side.
#[derive(Clone, Debug)]
pub struct FormRow {
    /// From left to right.
    pub fields: Vec<FormField>,
    /// Free room below the row.
    pub space_below: f64,
}

/// A filled form, ready to be drawn.
#[derive(Clone, Debug)]
pub struct FormPaper {
    /// As wide as the form wants to be, 96 to an inch. [`WIDEST_FORM`] at most.
    pub width: f64,
    /// Its rows.
    pub rows: Vec<FormRow>,
    /// At the foot of each page, before its number.
    pub foot: String,
}

/// Something that no end of a page may cut: a line of text, a box to tick. Places count from the top of its row.
struct Piece {
    top: f64,
    bottom: f64,
    marks: Vec<Mark>,
}

/// What is drawn of a row, and the edges that go on over the end of a page.
#[derive(Default)]
struct Drawn {
    pieces: Vec<Piece>,
    edges: Vec<Area>,
    height: f64,
}

/// One line of words: each part with its place from the line's beginning.
struct Line<'a> {
    parts: Vec<(f64, f64, usize, String, Found<'a>)>,
    width: f64,
    ascent: f64,
    height: f64,
}

/// The pages of a form.
pub fn form_pages(paper: &FormPaper, fonts: &Fonts) -> Result<Vec<Page>, PaperError> {
    paper.check()?;
    let form = Form { fonts };
    let width = paper.width.min(WIDEST_FORM);
    let (mut pages, mut y) = (vec![Vec::new()], TOP);
    for row in &paper.rows {
        for drawn in form.row(&row.fields, width)? {
            place(&drawn, &mut pages, &mut y)?;
        }
        if row.fields.iter().any(|field| !field.is_hidden) {
            y += row.space_below * UNIT;
        }
    }
    let count = pages.len();
    let finish = |(at, mut marks): (usize, Vec<Mark>)| {
        let look = Look { color: GREY, ..Look::plain(8.0 / UNIT) };
        let number = form.lines(&[Words { text: format!("Page {} / {count}", at + 1), look }], None, 0.0)?;
        let wide = number.first().map_or(0.0, |line| line.width);
        let foot = form.lines(&[Words { text: paper.foot.clone(), look }], Some(WIDTH - 2.0 * LEFT - wide - 20.0), 0.0)?;
        for (lines, x) in [(&foot, LEFT), (&number, WIDTH - LEFT - wide)] {
            if let Some(line) = lines.first() {
                marks.extend(line.marks(x, FOOT, &[look]));
            }
        }
        Ok(Page { width: WIDTH, height: HEIGHT, marks })
    };
    pages.into_iter().enumerate().map(finish).collect()
}

impl FormPaper {
    fn check(&self) -> Result<(), PaperError> {
        let fields = || self.rows.iter().flat_map(|row| &row.fields);
        let is_size = |size: f64| size.is_finite() && (0.0..=5_000.0).contains(&size);
        let widths = |field: &FormField| match field.width {
            FieldWidth::Free => true,
            FieldWidth::Fixed(width) => is_size(width),
            FieldWidth::Share(share, least) => is_size(share) && is_size(least),
        };
        if !(50.0..=5_000.0).contains(&self.width)
            || !fields().all(|field| widths(field) && is_size(field.space_right))
            || !self.rows.iter().all(|row| is_size(row.space_below))
        {
            return Err(PaperError::Layout("a width or a distance"));
        }
        let text: usize = fields().flat_map(|field| field.content.words()).map(|words| words.text.len()).sum();
        if fields().count() > MOST_FIELDS || text > MOST_TEXT {
            return Err(PaperError::Layout("it has too much text"));
        }
        if fields().flat_map(|field| field.content.words()).any(|words| !(2.0..=400.0).contains(&words.look.size)) {
            return Err(PaperError::Layout("the size of a font"));
        }
        Ok(())
    }
}

impl FormContent {
    /// All words but those of a signature.
    fn words(&self) -> Vec<&Words> {
        match self {
            Self::Text(paragraphs) => paragraphs.iter().flat_map(|one| &one.words).collect(),
            Self::Answer { label, answer, .. } => vec![&label.words, answer],
            Self::Check { label, .. } | Self::Signature { label, .. } => vec![&label.words],
            Self::Choices { label, choices, about, .. } => {
                [&label.words].into_iter().chain(choices.iter().map(|(words, _)| words)).chain(about).collect()
            }
            Self::Table { title, columns, rows } => {
                [&title.words].into_iter().chain(columns.iter().map(|(words, _)| words)).chain(rows.iter().flatten()).collect()
            }
            Self::PageBreak => Vec::new(),
        }
    }
}

/// Puts a row on the page, or on the next ones.
fn place(drawn: &Drawn, pages: &mut Vec<Vec<Mark>>, y: &mut f64) -> Result<(), PaperError> {
    if *y + drawn.height > BOTTOM + NOTHING && *y > TOP && drawn.height <= BOTTOM - TOP {
        pages.push(Vec::new());
        *y = TOP;
    }
    let mut begin = 0.0;
    loop {
        // The lowest place that cuts nothing.
        let mut end = (begin + BOTTOM - *y).min(drawn.height);
        while let Some(cut) = drawn.pieces.iter().find(|one| one.top < end - NOTHING && one.bottom > end + NOTHING && end < drawn.height - NOTHING) {
            end = cut.top;
        }
        if end > begin + NOTHING || drawn.height <= NOTHING {
            let down = *y - begin;
            let Some(page) = pages.last_mut() else { return Err(PaperError::NoPages) };
            for edge in &drawn.edges {
                let (top, bottom) = (edge.y.max(begin), (edge.y + edge.height).min(end));
                if bottom > top {
                    page.extend(outline(Area { y: top + down, height: bottom - top, ..*edge }));
                }
            }
            let here = drawn.pieces.iter().filter(|one| one.top >= begin - NOTHING && one.bottom <= end + NOTHING);
            page.extend(here.flat_map(|one| &one.marks).map(|mark| moved(mark, down)));
            *y += end - begin;
            begin = end;
        } else if *y <= TOP {
            return Err(PaperError::Layout("a line of it is higher than a page"));
        }
        if begin >= drawn.height - NOTHING {
            return Ok(());
        }
        if pages.len() >= MOST_PAGES {
            return Err(PaperError::Layout("it has too many pages"));
        }
        pages.push(Vec::new());
        *y = TOP;
    }
}

fn line(from: (f64, f64), to: (f64, f64), color: Color) -> Mark {
    Mark::Line { from, to, thickness: 0.8, color }
}

fn outline(Area { x, y, width, height }: Area) -> [Mark; 4] {
    let (right, below) = (x + width, y + height);
    [line((x, y), (right, y), EDGE), line((right, y), (right, below), EDGE), line((right, below), (x, below), EDGE), line((x, below), (x, y), EDGE)]
}

fn moved(mark: &Mark, down: f64) -> Mark {
    let lower = |area: &Area| Area { y: area.y + down, ..*area };
    match mark.clone() {
        Mark::Text { x, baseline, face, size, text, color, clip } => {
            Mark::Text { x, baseline: baseline + down, face, size, text, color, clip: clip.as_ref().map(lower) }
        }
        Mark::Line { from, to, thickness, color } => Mark::Line { from: (from.0, from.1 + down), to: (to.0, to.1 + down), thickness, color },
        Mark::Fill(area, color) => Mark::Fill(lower(&area), color),
        Mark::Dot(area, color) => Mark::Dot(lower(&area), color),
        Mark::Shape { outlines, color, edge, thickness } => {
            let outlines = outlines.into_iter().map(|outline| outline.into_iter().map(|(x, y)| (x, y + down)).collect()).collect();
            Mark::Shape { outlines, color, edge, thickness }
        }
        Mark::Picture(area, picture) => Mark::Picture(lower(&area), picture),
    }
}

/// How wide what stands in each field of a row is, in units of the form (`EFormFields.CalcFieldWidth`).
fn widths(fields: &[FormField], all: f64) -> Vec<f64> {
    let around = |field: &FormField| field.space_right + if field.is_boxed { 2.0 * PADDING } else { PADDING };
    let room = (all - PAGE_MARGIN).max(0.0);
    let shares: Vec<(f64, f64)> = fields
        .iter()
        .map(|field| match field.width {
            FieldWidth::Share(share, least) => (if share == 0.0 { 100.0 } else { share }, least),
            _ => (0.0, 0.0),
        })
        .collect();
    let sum: f64 = shares.iter().map(|(share, _)| share).sum();
    // Less than all is allowed, more isn't.
    let scale = if sum > 100.0 { 100.0 / sum } else { 1.0 };
    let least = |at: usize| shares[at].1 + around(&fields[at]);
    let mut whole: Vec<f64> =
        (0..fields.len()).map(|at| (shares[at].0 * scale * room / 100.0).max(if shares[at].1 > 0.0 { least(at) } else { 0.0 })).collect();
    let above = |whole: &[f64], at: usize| if shares[at].1 > 0.0 { whole[at] - least(at) } else { whole[at] };
    let is_shared = |at: &usize| shares[*at].0 > 0.0;
    let too_wide = (0..fields.len()).filter(is_shared).map(|at| whole[at]).sum::<f64>() - room;
    let spare: f64 = (0..fields.len()).filter(is_shared).map(|at| above(&whole, at)).sum();
    if too_wide > 0.1 && spare > 0.0 {
        for at in (0..fields.len()).filter(is_shared) {
            let smaller = whole[at] - too_wide * above(&whole, at) / spare;
            whole[at] = smaller.max(if shares[at].1 > 0.0 { least(at) } else { 0.0 });
        }
    }
    if sum >= 100.0 && (0..fields.len()).all(|at| is_shared(&at)) {
        fill(&mut whole, room);
    }
    let content = |(field, whole): (&FormField, f64)| {
        let free = (room - around(field)).max(0.0);
        match field.width {
            FieldWidth::Free if fields.len() > 1 => free.min(100.0),
            FieldWidth::Free => free,
            FieldWidth::Fixed(width) => width.min(free),
            FieldWidth::Share(..) => (whole - around(field)).clamp(0.0, free),
        }
    };
    fields.iter().zip(whole).map(content).collect()
}

/// Where the shares have no room beside each other, each line of them is filled; the last one grows as much as the one before that grew most.
fn fill(whole: &mut [f64], room: f64) {
    let mut lines: Vec<std::ops::Range<usize>> = Vec::new();
    let mut wide = 0.0;
    for (at, one) in whole.iter().enumerate() {
        match lines.last_mut() {
            Some(line) if wide + one <= room + 0.1 => line.end = at + 1,
            _ => {
                wide = 0.0;
                lines.push(at..at + 1);
            }
        }
        wide += one;
    }
    let count = lines.len();
    if count < 2 {
        return;
    }
    let mut most: f64 = 0.0;
    for (number, line) in lines.into_iter().enumerate() {
        let is_one = line.len() == 1;
        let fields = &mut whole[line];
        let sum: f64 = fields.iter().sum();
        // One that is wider than the page becomes as wide as that.
        let own = room / sum;
        let times = if number + 1 == count && most > 0.0 && own > 1.0 { 1.0 + most } else { own };
        fields.iter_mut().for_each(|field| *field *= times);
        if !is_one {
            most = most.max(own - 1.0);
        }
    }
}

/// A field with its place in its row and its width.
type Placed<'a> = (f64, f64, &'a FormField);

struct Form<'a> {
    fonts: &'a Fonts,
}

impl<'a> Form<'a> {
    /// The fields of a row, or of several where they have no room beside each other.
    fn row(&self, fields: &[FormField], width: f64) -> Result<Vec<Drawn>, PaperError> {
        let widths = widths(fields, width);
        let (mut rows, mut x) = (Vec::<Vec<Placed<'_>>>::new(), 0.0);
        for (field, wide) in fields.iter().zip(widths).filter(|(field, _)| !field.is_hidden) {
            let whole = wide + field.space_right + if field.is_boxed { 2.0 * PADDING } else { PADDING };
            match rows.last_mut() {
                Some(row) if x + whole <= width - PAGE_MARGIN + 0.1 => row.push((x, wide, field)),
                _ => {
                    x = 0.0;
                    rows.push(vec![(0.0, wide, field)]);
                }
            }
            x += whole;
        }
        rows.iter().map(|row| self.beside(row)).collect()
    }

    fn beside(&self, row: &[Placed<'_>]) -> Result<Drawn, PaperError> {
        let mut all = Drawn::default();
        // The words above the answers end at the same height.
        let mut words_end: f64 = 0.0;
        for (_, wide, field) in row {
            if let FormContent::Answer { label, .. } = &field.content {
                words_end = words_end.max(self.label_height(label, wide * UNIT)?);
            }
        }
        for (x, wide, field) in row {
            let (left, wide) = (LEFT + (PAGE_MARGIN + x + PADDING) * UNIT, wide * UNIT);
            let begin = all.pieces.len();
            let edges = all.edges.len();
            let top = if field.is_boxed { UNIT } else { 0.0 };
            let mut end = self.field(&field.content, (left, top, wide), words_end, &mut all)?;
            if field.is_boxed {
                end += BOXED_FOOT * UNIT;
                let edge = Area { x: left - PADDING * UNIT, y: 0.0, width: wide + 2.0 * PADDING * UNIT, height: end };
                all.edges.insert(edges, edge);
                // So that the end of a page keeps the edge with the last line.
                if let Some(last) = all.pieces[begin..].iter_mut().max_by(|one, other| one.bottom.total_cmp(&other.bottom)) {
                    last.bottom = last.bottom.max(end);
                }
                end += BOXED_BELOW * UNIT;
            }
            all.height = all.height.max(end);
        }
        Ok(all)
    }

    /// Draws what a field shows from this place on. Gives where it ends.
    fn field(&self, content: &FormContent, (x, top, wide): (f64, f64, f64), words_end: f64, out: &mut Drawn) -> Result<f64, PaperError> {
        let air = AIR * UNIT;
        Ok(match content {
            FormContent::Text(paragraphs) => {
                let mut y = top;
                for (at, one) in paragraphs.iter().enumerate() {
                    let [left, above, right, below] = one.margin.map(|margin| margin * UNIT);
                    // Of two margins that meet the larger one counts.
                    let before = at.checked_sub(1).map_or(0.0, |at| paragraphs[at].margin[3] * UNIT);
                    y += (above - before).max(0.0);
                    if let Some(mark) = &one.mark {
                        let look = one.words.first().map_or(Look::plain(11.5), |words| words.look);
                        let mark = self.lines(&[Words { text: mark.clone(), look: Look { underline: false, ground: None, ..look } }], None, 0.0)?;
                        if let Some(line) = mark.first() {
                            let place = x + left - line.width - 5.0;
                            out.pieces.push(Piece { top: y, bottom: y + line.height, marks: line.marks(place, y + line.ascent, &[look]) });
                        }
                    }
                    y = self.write(&one.words, (x + left, y, (wide - left - right).max(1.0)), one.align, one.indent * UNIT, out)? + below;
                }
                y
            }
            FormContent::Answer { label, answer, is_framed } => {
                let needed = self.label_height(label, wide)?;
                self.label(label, (x, top + words_end - needed, wide), out)?;
                let box_top = top + words_end + if words_end > 0.0 { air } else { 0.0 };
                let end =
                    self.write(std::slice::from_ref(answer), (x + air, box_top + air, (wide - 2.0 * air).max(1.0)), Align::Left, 0.0, out)? + air;
                let end = end.max(box_top + ANSWER * UNIT);
                if *is_framed {
                    out.edges.push(Area { x, y: box_top, width: wide, height: end - box_top });
                } else {
                    let below = Piece { top: end - 1.0, bottom: end, marks: vec![line((x, end - 0.5), (x + wide, end - 0.5), GREY)] };
                    out.pieces.push(below);
                }
                end
            }
            FormContent::Check { label, is_ticked } => {
                let size = label.words.look.size * UNIT;
                let (y, side) = (top + air, size);
                let mut marks = outline(Area { x, y, width: side, height: side }).map(|mark| colored(mark, GREY)).to_vec();
                if *is_ticked {
                    let at = |across: f64, down: f64| (x + side * across, y + side * down);
                    for (from, to) in [(at(0.18, 0.5), at(0.42, 0.78)), (at(0.42, 0.78), at(0.84, 0.22))] {
                        marks.push(Mark::Line { from, to, thickness: 1.6, color: Color::BLACK });
                    }
                }
                out.pieces.push(Piece { top, bottom: y + side + air, marks });
                let begin = x + side + 2.0 * air;
                self.label(label, (begin, y, (wide - side - 2.0 * air).max(1.0)), out)?.max(y + side + air)
            }
            FormContent::Choices { label, place, label_width, choices, about } => {
                let mut room = (x, top, wide);
                let mut end;
                let least = 25.0 * UNIT;
                let natural = self.label_width(label)? + BETWEEN_CHOICES * UNIT;
                match place {
                    LabelPlace::Above => {
                        end = self.label(label, room, out)?;
                        room.1 = end + if end > top { 3.0 * UNIT } else { 0.0 };
                    }
                    LabelPlace::Left => {
                        let words = if *label_width > 0.0 { label_width * UNIT } else { natural }.min(wide - least).max(1.0);
                        end = self.label(label, (x, top, words), out)?;
                        room = (x + words, top, (wide - words).max(1.0));
                    }
                    LabelPlace::Right => {
                        let all = self.choices_width(choices)?.min((wide - natural.min(wide / 2.0)).max(least));
                        end = self.label(label, (x + all, top, (wide - all).max(1.0)), out)?;
                        room.2 = all + NOTHING;
                    }
                }
                end = end.max(self.choices(choices, room, out)?);
                match about {
                    Some(about) => {
                        let left = 18.0 * UNIT;
                        self.write(std::slice::from_ref(about), (x + left, end + air, (wide - left).max(1.0)), Align::Left, 0.0, out)?
                    }
                    None => end,
                }
            }
            FormContent::Signature { label, signed, caption } => {
                let begin = self.label(label, (x, top, wide), out)?;
                let begin = begin + if begin > top { air } else { 0.0 };
                let width = (SIGNATURE.0 * UNIT).min(wide);
                let height = width * SIGNATURE.1 / SIGNATURE.0;
                let mut marks = outline(Area { x, y: begin, width, height }).to_vec();
                match signed {
                    Some(Signed::Drawn(strokes, (box_wide, box_high))) => {
                        if !(*box_wide > 0.0 && *box_high > 0.0) {
                            return Err(PaperError::Layout("the box of a signature"));
                        }
                        let at = |(across, down): (f64, f64)| {
                            (x + across.clamp(0.0, *box_wide) * width / box_wide, begin + down.clamp(0.0, *box_high) * height / box_high)
                        };
                        let pairs = strokes.iter().flat_map(|stroke| stroke.windows(2));
                        marks.extend(pairs.map(|two| Mark::Line { from: at(two[0]), to: at(two[1]), thickness: 1.8, color: Color::BLACK }));
                    }
                    Some(Signed::Written(words)) => {
                        let words = Words { text: words.clone(), look: Look::plain(11.0) };
                        let lines = self.lines(std::slice::from_ref(&words), Some(width - 2.0 * air), 0.0)?;
                        let high: f64 = lines.iter().map(|line| line.height).sum();
                        if high > height {
                            return Err(PaperError::Layout("the words of a signature"));
                        }
                        let mut y = begin + (height - high) / 2.0;
                        for line in &lines {
                            marks.extend(line.marks(x + (width - line.width) / 2.0, y + line.ascent, &[words.look]));
                            y += line.height;
                        }
                    }
                    None => {}
                }
                out.pieces.push(Piece { top: begin, bottom: begin + height, marks });
                match caption {
                    Some(caption) => {
                        let look = Look { color: GREY, ..Look::plain(11.5 * 0.9) };
                        self.write(&[Words { text: caption.clone(), look }], (x, begin + height + air, wide), Align::Left, 0.0, out)?
                    }
                    None => begin + height,
                }
            }
            FormContent::Table { title, columns, rows } => {
                let mut y = self.label(title, (x, top, wide), out)?;
                y += if y > top { air } else { 0.0 };
                let sum: f64 = columns.iter().map(|(_, width)| width * UNIT).sum();
                let scale = if sum > wide { wide / sum } else { 1.0 };
                let widths: Vec<f64> = columns.iter().map(|(_, width)| width * UNIT * scale).collect();
                let headings: Vec<_> = columns.iter().map(|(words, _)| words.clone()).collect();
                // Without an entry an empty line shows that there is none.
                let none = vec![headings.iter().map(|words| Words { text: String::new(), look: words.look }).collect()];
                for (at, row) in std::iter::once(&headings).chain(if rows.is_empty() { &none } else { rows }).enumerate() {
                    let (mut left, mut end, mut inside) = (x, y + 18.0 * UNIT, Drawn::default());
                    for (words, width) in row.iter().zip(&widths) {
                        let align = if at == 0 { Align::Center } else { Align::Left };
                        let room = (left + air, y + air, (width - 2.0 * air).max(1.0));
                        end = end.max(self.write(std::slice::from_ref(words), room, align, 0.0, &mut inside)? + air);
                        left += width;
                    }
                    left = x;
                    for width in &widths {
                        let cell = Area { x: left, y, width: *width, height: end - y };
                        if at == 0 {
                            out.pieces.push(Piece { top: y, bottom: end, marks: vec![Mark::Fill(cell, GROUND)] });
                        }
                        out.edges.push(cell);
                        left += width;
                    }
                    out.pieces.append(&mut inside.pieces);
                    y = end;
                }
                y
            }
            FormContent::PageBreak => {
                let y = top + 1.0;
                let across = line((LEFT + PAGE_MARGIN * UNIT, y), (WIDTH - LEFT, y), Color(112, 128, 144));
                out.pieces.push(Piece { top, bottom: top + 2.0, marks: vec![across] });
                top + 2.0
            }
        })
    }

    /// The words of a label with the star behind them.
    fn with_star(label: &FormLabel) -> Vec<Words> {
        let mut words = vec![label.words.clone()];
        if label.is_required {
            words.push(Words { text: " *".into(), look: Look { bold: true, color: RED, ..label.words.look } });
        }
        words
    }

    fn label(&self, label: &FormLabel, room: (f64, f64, f64), out: &mut Drawn) -> Result<f64, PaperError> {
        if label.words.text.is_empty() { Ok(room.1) } else { self.write(&Self::with_star(label), room, Align::Left, 0.0, out) }
    }

    fn label_height(&self, label: &FormLabel, wide: f64) -> Result<f64, PaperError> {
        if label.words.text.is_empty() {
            return Ok(0.0);
        }
        Ok(self.lines(&Self::with_star(label), Some(wide), 0.0)?.iter().map(|line| line.height).sum())
    }

    fn label_width(&self, label: &FormLabel) -> Result<f64, PaperError> {
        if label.words.text.is_empty() {
            return Ok(0.0);
        }
        Ok(self.lines(&Self::with_star(label), None, 0.0)?.iter().map(|line| line.width).fold(0.0, f64::max))
    }

    /// The circle of a choice, with the room between it and its words.
    fn circle(words: &Words) -> f64 {
        words.look.size * UNIT + 3.0
    }

    fn choices_width(&self, choices: &[(Words, bool)]) -> Result<f64, PaperError> {
        let mut all = 0.0;
        for (words, _) in choices {
            let wide = self.lines(std::slice::from_ref(words), None, 0.0)?.iter().map(|line| line.width).fold(0.0, f64::max);
            all += Self::circle(words) + wide + BETWEEN_CHOICES * UNIT;
        }
        Ok(all)
    }

    /// As many choices beside each other as there is room for.
    fn choices(&self, choices: &[(Words, bool)], (left, top, wide): (f64, f64, f64), out: &mut Drawn) -> Result<f64, PaperError> {
        let (mut x, mut y, mut end) = (left, top, top);
        for (words, is_marked) in choices {
            let one = std::slice::from_ref(words);
            let circle = Self::circle(words);
            let natural = self.lines(one, None, 0.0)?.iter().map(|line| line.width).fold(0.0, f64::max) + NOTHING;
            if x > left && x + circle + natural > left + wide {
                (x, y) = (left, end);
            }
            let size = words.look.size * UNIT * 0.9;
            let round = |inside: f64| Area { x: x + inside, y: y + 1.5 + inside, width: size - 2.0 * inside, height: size - 2.0 * inside };
            let mut marks = vec![Mark::Dot(round(0.0), GREY), Mark::Dot(round(0.9), Color::WHITE)];
            if *is_marked {
                marks.push(Mark::Dot(round(size * 0.24), Color::BLACK));
            }
            out.pieces.push(Piece { top: y, bottom: y + size + 3.0, marks });
            let words_end = self.write(one, (x + circle, y, natural.min((wide - circle).max(1.0))), Align::Left, 0.0, out)?;
            end = end.max(words_end).max(y + size + 3.0);
            x += circle + natural + BETWEEN_CHOICES * UNIT;
        }
        Ok(end)
    }

    /// Writes words into a room that is as high as they need. Gives where they end.
    fn write(&self, words: &[Words], (x, top, wide): (f64, f64, f64), align: Align, indent: f64, out: &mut Drawn) -> Result<f64, PaperError> {
        let looks: Vec<Look> = words.iter().map(|one| one.look).collect();
        let mut y = top;
        for (at, line) in self.lines(words, Some(wide), indent)?.iter().enumerate() {
            let begin = x + if at == 0 { indent } else { 0.0 };
            let free = x + wide - begin - line.width;
            let begin = match align {
                Align::Left => begin,
                Align::Center => begin + free / 2.0,
                Align::Right => begin + free,
            };
            out.pieces.push(Piece { top: y, bottom: y + line.height, marks: line.marks(begin, y + line.ascent, &looks) });
            y += line.height;
        }
        Ok(y)
    }

    /// Breaks words into lines: after a space, or anywhere in a word that is longer than a line. Without a width only where they have a line break.
    fn lines(&self, words: &[Words], width: Option<f64>, indent: f64) -> Result<Vec<Line<'a>>, PaperError> {
        let mut found = Vec::with_capacity(words.len());
        let mut letters: Vec<(char, usize, f64)> = Vec::new();
        for (at, one) in words.iter().enumerate() {
            let font = self.fonts.find_slanted(&Font { family: "Arial".into(), size: 1.0, bold: one.look.bold }, one.look.italic, &one.text)?;
            found.push(font);
            for c in one.text.chars().filter(|c| *c != '\r') {
                let c = if c == '\t' { ' ' } else { c };
                letters.push((c, at, if c == '\n' { 0.0 } else { font.width(c) * one.look.size * UNIT }));
            }
        }
        let mut lines = Vec::new();
        let mut start = 0;
        loop {
            let room = width.map(|width| width - if lines.is_empty() { indent } else { 0.0 } + NOTHING);
            let (mut wide, mut end, mut next, mut after_space) = (0.0, letters.len(), letters.len(), None);
            for (at, (c, _, width)) in letters.iter().enumerate().skip(start) {
                if *c == '\n' {
                    (end, next) = (at, at + 1);
                    break;
                }
                wide += width;
                if *c == ' ' {
                    after_space = Some(at + 1);
                } else if at > start && room.is_some_and(|room| wide > room) {
                    end = after_space.unwrap_or(at);
                    next = end;
                    break;
                }
            }
            let has_break = end < letters.len() && letters[end].0 == '\n';
            let shown = letters[start..end].iter().rposition(|(c, ..)| *c != ' ').map_or(start, |last| start + last + 1);
            // An empty line is as high as the letters that it would have.
            let look = letters.get(start).or(letters.last()).map_or(0, |(_, at, _)| *at);
            lines.push(Self::line(&letters[start..shown], words, &found, look));
            if next >= letters.len() {
                // A line break at the very end begins one more line.
                if has_break {
                    lines.push(Self::line(&[], words, &found, look));
                }
                return Ok(lines);
            }
            start = next;
        }
    }

    fn line(letters: &[(char, usize, f64)], words: &[Words], found: &[Found<'a>], look: usize) -> Line<'a> {
        let mut line = Line { parts: Vec::new(), width: 0.0, ascent: 0.0, height: 0.0 };
        for (c, at, width) in letters {
            match line.parts.last_mut() {
                Some((_, wide, of, text, _)) if of == at => {
                    text.push(*c);
                    *wide += width;
                }
                _ => line.parts.push((line.width, *width, *at, c.to_string(), found[*at])),
            }
            line.width += width;
        }
        let used = line.parts.iter().map(|(_, _, at, ..)| *at).chain(line.parts.is_empty().then_some(look));
        for at in used {
            let (Some(words), Some(found)) = (words.get(at), found.get(at)) else { continue };
            let size = words.look.size * UNIT;
            line.ascent = line.ascent.max(found.heights.ascent * size);
            line.height = line.height.max(found.heights.pitch * size);
        }
        line
    }
}

fn colored(mark: Mark, color: Color) -> Mark {
    if let Mark::Line { from, to, thickness, .. } = mark { Mark::Line { from, to, thickness, color } } else { mark }
}

impl Line<'_> {
    /// What is drawn of it when it begins at this place. `looks` are those of the words that it was made of.
    fn marks(&self, x: f64, baseline: f64, looks: &[Look]) -> Vec<Mark> {
        let mut marks = Vec::new();
        for (place, wide, at, text, found) in &self.parts {
            let Some(look) = looks.get(*at) else { continue };
            let (x, size) = (x + place, look.size * UNIT);
            if let Some(ground) = look.ground {
                marks.push(Mark::Fill(Area { x, y: baseline - self.ascent, width: *wide, height: self.height }, ground));
            }
            if !text.trim().is_empty() {
                marks.push(Mark::Text { x, baseline, face: found.face, size, text: text.clone(), color: look.color, clip: None });
            }
            if look.underline {
                let y = baseline + size * 0.12;
                marks.push(Mark::Line { from: (x, y), to: (x + wide, y), thickness: size * 0.06, color: look.color });
            }
        }
        marks
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn field(width: FieldWidth) -> FormField {
        FormField { width, space_right: 10.0, is_boxed: false, is_hidden: false, content: FormContent::PageBreak }
    }

    #[track_caller]
    fn are(fields: &[FormField], all: f64, expected: &[f64]) {
        let made = widths(fields, all);
        assert!(made.len() == expected.len() && made.iter().zip(expected).all(|(one, other)| (one - other).abs() < 0.01), "{made:?}");
    }

    #[test]
    fn shares_without_room_beside_each_other_fill_their_lines() {
        // Each needs 250 with its margins, so two of three stand beside each other. They grow by a fifth, and so does the one below.
        let third = || field(FieldWidth::Share(40.0, 235.0));
        are(&[third(), third(), third()], 605.0, &[285.0, 285.0, 285.0]);
        // None has room beside another.
        let wide = || field(FieldWidth::Share(50.0, 400.0));
        are(&[wide(), wide()], 605.0, &[585.0, 585.0]);
        // Less than all: nothing grows.
        let small = || field(FieldWidth::Share(30.0, 400.0));
        are(&[small(), small()], 605.0, &[400.0, 400.0]);
    }

    #[test]
    fn a_field_is_as_wide_as_the_form_says_and_lets() {
        // 605 less the page's margin of 5 are 600. Each field has 10 at its right and 5 at its left.
        are(&[field(FieldWidth::Free)], 605.0, &[585.0]);
        are(&[field(FieldWidth::Free), field(FieldWidth::Fixed(200.0))], 605.0, &[100.0, 200.0]);
        are(&[field(FieldWidth::Fixed(900.0))], 605.0, &[585.0]);
        // 40, 40 and 20 percent stand below 40 and 40.
        are(&[40.0, 40.0, 20.0].map(|share| field(FieldWidth::Share(share, 0.0))), 605.0, &[225.0, 225.0, 105.0]);
        are(&[40.0, 40.0].map(|share| field(FieldWidth::Share(share, 0.0))), 605.0, &[225.0, 225.0]);
        // More than all is made less.
        are(&[150.0, 150.0, 200.0].map(|share| field(FieldWidth::Share(share, 0.0))), 605.0, &[165.0, 165.0, 225.0]);
        // The first needs 300, and the others give it.
        are(
            &[field(FieldWidth::Share(20.0, 285.0)), field(FieldWidth::Share(40.0, 0.0)), field(FieldWidth::Share(40.0, 0.0))],
            605.0,
            &[285.0, 135.0, 135.0],
        );
    }
}
