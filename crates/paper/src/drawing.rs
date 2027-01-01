// SPDX-License-Identifier: AGPL-3.0-or-later
//! Finished pages, where every mark has its place, and the one interface behind which the library stands that makes a PDF of them.

use crate::{error::PaperError, layout::Color};

/// Points in a hundredth of an inch.
pub(crate) const POINTS: f64 = 0.72;

/// A part of the page, in hundredths of an inch.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Area {
    /// From the left edge.
    pub x: f64,
    /// From the top.
    pub y: f64,
    /// Width.
    pub width: f64,
    /// Height.
    pub height: f64,
}

/// Something on a page. Places are hundredths of an inch from the upper left corner.
#[derive(Clone, Debug, PartialEq)]
pub enum Mark {
    /// One line of text. Nothing breaks it again.
    Text {
        /// Where the first letter begins.
        x: f64,
        /// The line on which the letters stand.
        baseline: f64,
        /// The font's place among the fonts that the drawer was made with.
        face: usize,
        /// In hundredths of an inch.
        size: f64,
        /// The text.
        text: String,
        /// Its color.
        color: Color,
        /// Only what is inside is seen.
        clip: Option<Area>,
    },
    /// A straight line.
    Line {
        /// Where it begins.
        from: (f64, f64),
        /// Where it ends.
        to: (f64, f64),
        /// How thick it is.
        thickness: f64,
        /// Its color.
        color: Color,
    },
    /// A filled rectangle.
    Fill(Area, Color),
    /// A filled ellipse, as large as the area lets it be.
    Dot(Area, Color),
}

/// A finished page.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Page {
    /// Width in hundredths of an inch.
    pub width: f64,
    /// Height in hundredths of an inch.
    pub height: f64,
    /// What is on it, the lowest first.
    pub marks: Vec<Mark>,
}

/// Makes a PDF of finished pages. Everything that decides where something stands has happened before, so that one library can be
/// exchanged for another without moving anything.
pub trait Drawer {
    /// The PDF. The title is shown by viewers and must not name a patient.
    fn pdf(&self, title: &str, pages: &[Page]) -> Result<Vec<u8>, PaperError>;
}
