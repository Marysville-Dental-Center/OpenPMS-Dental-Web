// SPDX-License-Identifier: AGPL-3.0-or-later
//! Filled layouts. They hold patient data, and so does their `Debug` output: keep both out of logs.
//!
//! A layout comes as the API gives it: fields with their places in hundredths of an inch from the page's upper left corner.

use crate::{drawing::Picture, error::PaperError};

/// The longest edge of a page: 50 inches. Nothing that is printed here comes near it.
const LONGEST_EDGE: i32 = 5_000;
/// How far from the page's corner a field may be, and how large it may be.
const FARTHEST: i32 = 1_000_000;
/// The largest font, in points.
const LARGEST_FONT: f64 = 300.0;
/// The most fields of a layout.
const MOST_FIELDS: usize = 2_000;
/// The most rows of all tables of a layout.
const MOST_ROWS: usize = 50_000;
/// The most bytes of all texts of a layout.
const MOST_TEXT: usize = 2_000_000;
/// The most points of all drawings of a layout.
const MOST_POINTS: usize = 200_000;
/// The most pages of one paper. A year's statement has some ten.
pub(crate) const MOST_PAGES: usize = 500;

/// The font of a field.
#[derive(Clone, Debug, PartialEq)]
pub struct Font {
    /// The name as the layout has it, usually that of a Windows font.
    pub family: String,
    /// In points.
    pub size: f64,
    /// Bold or regular.
    pub bold: bool,
}

impl Font {
    /// A regular font.
    pub fn new(family: &str, size: f64) -> Self {
        Self { family: family.to_owned(), size, bold: false }
    }

    /// A bold font.
    pub fn bold(family: &str, size: f64) -> Self {
        Self { bold: true, ..Self::new(family, size) }
    }

    /// Whether the size can be that of a font on paper.
    pub(crate) fn check(&self) -> Result<(), PaperError> {
        if self.size > 0.0 && self.size <= LARGEST_FONT { Ok(()) } else { Err(PaperError::Layout("the size of a font")) }
    }

    /// As a person would say it, without the size.
    pub(crate) fn spoken(&self) -> String {
        if self.bold { format!("{} bold", self.family) } else { self.family.clone() }
    }
}

/// The font of a tooth chart's legend.
pub(crate) fn legend_font() -> Font {
    Font::new("Arial", 9.0)
}

/// Red, green, blue.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Color(pub u8, pub u8, pub u8);

impl Color {
    /// Black.
    pub const BLACK: Self = Self(0, 0, 0);
    /// White.
    pub const WHITE: Self = Self(255, 255, 255);
}

/// The side on which the lines of a text are even.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Align {
    /// Left.
    #[default]
    Left,
    /// Center.
    Center,
    /// Right.
    Right,
}

/// What a field does with the fields around it when its content needs more room than the layout gives.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Growth {
    /// It keeps its height.
    #[default]
    None,
    /// It grows and moves down what it would touch.
    DownLocal,
    /// It grows and moves down everything that begins below its top.
    DownGlobal,
    /// It grows and moves nothing: what is below stands on it. So is the word in an empty place of a sheet for several prescriptions.
    FillDown,
}

/// A table column.
#[derive(Clone, Debug)]
pub struct Column {
    /// What stands above it.
    pub heading: String,
    /// In hundredths of an inch.
    pub width: i32,
    /// How its cells are aligned. Headings are always centered.
    pub align: Align,
}

/// A table row.
#[derive(Clone, Debug, Default)]
pub struct Row {
    /// A new part of the table begins here and has this title, like the name of a patient on a statement.
    pub title: Option<String>,
    /// The text of each column.
    pub cells: Vec<String>,
    /// All cells are bold.
    pub bold: bool,
    /// The color of its text. Black if nothing is said.
    pub color: Option<Color>,
    /// The line below it is black, as below a sum.
    pub black_below: bool,
}

/// A table that is as long as its rows need.
#[derive(Clone, Debug, Default)]
pub struct Grid {
    /// The font of the cells. Without one it is the font of every grid of the Windows app.
    pub font: Option<Font>,
    /// The columns. Their widths are the table's width, whatever the field says.
    pub columns: Vec<Column>,
    /// The rows.
    pub rows: Vec<Row>,
    /// A line of bold text over its first row, in the middle of the field.
    pub title: Option<String>,
    /// Without rows it takes no room, and what is below moves up. The Windows app does this for the payment plans of a statement and the benefits of a
    /// treatment plan.
    pub may_vanish: bool,
}

/// What kind of text a field has.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Is {
    /// A name or an address. Where one that grows leaves others no room on a paper that is always one page, all of these get smaller together. On a prescription
    /// it only takes the room that is free.
    Address,
    /// Words of the layout.
    Fixed,
    /// Any other that the program fills in.
    Filled,
    /// What somebody has typed or chosen.
    Typed,
}

/// Whether a sheet is a prescription, which stays on one paper with its signature.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Prescribed {
    /// Any other sheet, also the instructions for a patient.
    #[default]
    No,
    /// One prescription.
    One,
    /// A sheet for several.
    Several,
}

/// Which prescription of a sheet for several a filled text belongs to.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Part {
    /// The number of its place, from 1 on.
    pub place: usize,
    /// It is the drug, or the word in an unused place.
    pub is_drug: bool,
}

/// A text whose end is never missing without a word.
#[derive(Clone, Debug, PartialEq)]
pub struct Whole {
    /// What it is, for the person who prints: "Directions (Sig)".
    pub name: String,
    /// Where it has no room it is set smaller, down to so many points, if it has room then. None: it keeps its size.
    pub smallest: Option<f64>,
    /// Without room there is no paper ([`PaperError::NoRoom`]). Otherwise somebody is asked whether it may be cut ([`PaperError::Cut`]).
    pub refuses: bool,
    /// What kind of text it is.
    pub is: Is,
    /// On a sheet for several prescriptions.
    pub part: Option<Part>,
    /// Half of the tails of its last line's letters have to be there. Otherwise its feet are enough, as everybody can read that.
    pub tails: bool,
    /// What stands there instead once somebody has agreed that it is cut, the first of these that has room: of a name, so that the last name is never what is
    /// missing. None: its end is missing.
    pub shorter: Vec<String>,
    /// Without room for one of these, or where there are none, there is no paper either. Otherwise its end is missing.
    pub needs_shortest: bool,
}

/// What a field shows.
#[derive(Clone, Debug)]
pub enum Content {
    /// Text that is broken into lines where the field is full.
    Text {
        /// The text, with line breaks and tabs.
        text: String,
        /// Its font.
        font: Font,
        /// Its even side.
        align: Align,
        /// Its color.
        color: Color,
        /// What becomes of it when its field has no room for all of it. None: it is cut off there, without a word.
        whole: Option<Whole>,
    },
    /// A line from the field's upper left corner to its lower right one.
    Line(Color),
    /// The outline of the field.
    Rectangle(Color),
    /// A table.
    Grid(Grid),
    /// The two lines of a check box that is ticked.
    Cross,
    /// A picture.
    Picture {
        /// Its points.
        picture: Picture,
        /// It keeps its shape and stands in the middle of the field. Otherwise it is as wide and as high as the field.
        keeps_shape: bool,
    },
    /// What the colors of a tooth chart mean, in the middle of the page, whatever the field's left edge is.
    ToothChartLegend {
        /// Existing work of others.
        existing: Color,
        /// Work that was completed.
        completed: Color,
        /// Completed work that was there before.
        existing_completed: Color,
        /// Referred to somebody else.
        referred: Color,
        /// Planned.
        planned: Color,
    },
    /// Lines that somebody has drawn, each from point to point.
    Strokes {
        /// The points, from the field's upper left corner.
        strokes: Vec<Vec<(f64, f64)>>,
        /// How thick the lines are.
        thickness: f64,
    },
    /// A box to sign in, signed or not, which the end of a page never cuts in two. What stands in it is placed from the box's upper left corner and doesn't grow.
    Signature(Vec<Field>),
}

/// One field of a layout.
#[derive(Clone, Debug)]
pub struct Field {
    /// From the left edge of the page.
    pub x: i32,
    /// From the top of the first page. On later pages it goes on counting, without their margins.
    pub y: i32,
    /// Width.
    pub width: i32,
    /// Height.
    pub height: i32,
    /// What happens when the content needs more.
    pub growth: Growth,
    /// What it shows.
    pub content: Content,
}

/// A statement, a label, or any other sheet of the Windows app.
#[derive(Clone, Debug)]
pub struct Layout {
    /// Width of the page as one reads it, in hundredths of an inch. For a layout that lies on its side this is the longer edge.
    pub width: i32,
    /// Height of the page as one reads it.
    pub height: i32,
    /// Labels and prescriptions are always one page and use all of it. Others leave room at the top and bottom when they need several.
    pub one_page: bool,
    /// It lies on its side. Its width and height are given as one reads it all the same; only the place of a signature on a later page needs this.
    pub landscape: bool,
    /// Somebody was asked and wants the paper also where texts end at the foot of their fields ([`PaperError::Cut`]).
    pub may_cut: bool,
    /// Names and addresses of a prescription move nothing that is prescribed, and it is never on two papers ([`PaperError::Apart`]).
    pub prescribed: Prescribed,
    /// The fields, filled.
    pub fields: Vec<Field>,
}

impl Layout {
    /// Whether the numbers can be those of a paper. Below these limits no sum of places can become too large to count.
    pub(crate) fn check(&self) -> Result<(), PaperError> {
        let wrong = |what| Err(PaperError::Layout(what));
        if ![self.width, self.height].iter().all(|edge| (1..=LONGEST_EDGE).contains(edge)) {
            return wrong("the size of its page");
        }
        if self.fields.len() > MOST_FIELDS {
            return wrong("it has too many fields");
        }
        let (mut rows, mut text, mut points) = (0, 0, 0);
        for field in self.with_parts() {
            if ![field.x, field.y, field.width, field.height].iter().all(|n| (-FARTHEST..=FARTHEST).contains(n)) {
                return wrong("the place or size of a field");
            }
            match &field.content {
                Content::Text { text: shown, .. } => text += shown.len(),
                Content::Grid(grid) => {
                    if grid.columns.len() > MOST_FIELDS || !grid.columns.iter().all(|column| (0..=LONGEST_EDGE).contains(&column.width)) {
                        return wrong("the columns of a table");
                    }
                    rows += grid.rows.len();
                    text += grid.rows.iter().flat_map(|row| &row.cells).map(String::len).sum::<usize>();
                }
                Content::Strokes { strokes, thickness } => {
                    points += strokes.iter().map(Vec::len).sum::<usize>();
                    let most = f64::from(FARTHEST);
                    let is_near = |n: &f64| n.abs() <= most;
                    if !strokes.iter().flatten().all(|(x, y)| is_near(x) && is_near(y)) || !(0.0..=100.0).contains(thickness) {
                        return wrong("a drawing");
                    }
                }
                Content::Signature(parts) => {
                    if parts.iter().any(|part| matches!(part.content, Content::Grid(_) | Content::Signature(_))) {
                        return wrong("a signature");
                    }
                }
                Content::Line(_) | Content::Rectangle(_) | Content::Cross | Content::Picture { .. } | Content::ToothChartLegend { .. } => {}
            }
        }
        if points > MOST_POINTS {
            return wrong("a drawing has too many points");
        }
        if rows > MOST_ROWS || text > MOST_TEXT {
            return wrong("it has too much text");
        }
        self.fonts().iter().try_for_each(Font::check)
    }

    /// The fields, and after each what stands in it.
    fn with_parts(&self) -> impl Iterator<Item = &Field> {
        self.fields.iter().flat_map(|field| {
            let parts = if let Content::Signature(parts) = &field.content { &parts[..] } else { &[] };
            std::iter::once(field).chain(parts)
        })
    }

    /// Every font that is needed, for a check before anything is printed.
    pub fn fonts(&self) -> Vec<Font> {
        let mut fonts = Vec::new();
        for field in self.with_parts() {
            match &field.content {
                Content::Text { font, .. } => fonts.push(font.clone()),
                Content::Grid(grid) => fonts.extend(crate::grid::fonts(grid)),
                Content::ToothChartLegend { .. } => fonts.push(legend_font()),
                Content::Line(_)
                | Content::Rectangle(_)
                | Content::Cross
                | Content::Picture { .. }
                | Content::Strokes { .. }
                | Content::Signature(_) => {}
            }
        }
        fonts
    }
}
