// SPDX-License-Identifier: AGPL-3.0-or-later
//! Finished pages, where every mark has its place, and the one interface behind which the library stands that makes a PDF of them.

use std::{fmt, sync::Arc};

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

/// The points of a picture, from its upper left corner row by row: red, green, blue and opacity, a byte each.
#[derive(Clone, PartialEq, Eq)]
pub struct Picture {
    width: u32,
    height: u32,
    points: Arc<[u8]>,
}

impl Picture {
    /// None: there are no points, or not as many as the size says.
    pub fn new(width: u32, height: u32, points: Arc<[u8]>) -> Option<Self> {
        let needed = u64::from(width) * u64::from(height) * 4;
        (needed > 0 && needed == points.len() as u64).then_some(Self { width, height, points })
    }

    /// Width and height in points.
    pub fn size(&self) -> (u32, u32) {
        (self.width, self.height)
    }

    pub(crate) fn points(&self) -> &Arc<[u8]> {
        &self.points
    }
}

impl fmt::Debug for Picture {
    /// What is on it can be of a patient.
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "Picture({} by {})", self.width, self.height)
    }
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
    /// A filled shape with an edge around it. What lies within two of its outlines is free.
    Shape {
        /// The corners of each.
        outlines: Vec<Vec<(f64, f64)>>,
        /// What it is filled with.
        color: Color,
        /// The color of its edge.
        edge: Color,
        /// How thick the edge is.
        thickness: f64,
    },
    /// A picture, as large as the area.
    Picture(Area, Picture),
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
