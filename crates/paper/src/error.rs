// SPDX-License-Identifier: AGPL-3.0-or-later
//! What can go wrong when paper is made. No text of a layout is ever part of a message, as it can be about a patient. Only
//! [`PaperError::CharactersMissing`] names single characters of it, for the person who prints; keep that one out of logs.

use std::{error::Error, fmt, io, path::PathBuf};

/// Why there is no PDF.
#[derive(Debug)]
pub enum PaperError {
    /// A folder or file of fonts couldn't be read.
    Folder(PathBuf, io::Error),
    /// The layout names fonts that nobody has. Each once, as a person would say it.
    FontsMissing(Vec<String>),
    /// A font has no picture for these characters.
    CharactersMissing {
        /// The font that the layout names.
        font: String,
        /// Each character once.
        characters: Vec<char>,
    },
    /// The layout has text that runs from right to left, which isn't drawn yet.
    RightToLeft,
    /// The layout has a size, place, font size or amount of content that no paper has. What exactly.
    Layout(&'static str),
    /// Texts whose end must not be missing have no room. What they are, such as "Directions (Sig)".
    NoRoom(Vec<String>),
    /// Texts have no room, and nobody has said yet that they may be cut ([`Layout::may_cut`](crate::Layout::may_cut)). What they are.
    Cut(Vec<String>),
    /// A prescription would stand on two papers, its signature on another one than its drug.
    Apart,
    /// There is no page to print.
    NoPages,
    /// The library that draws refused. Its own words.
    Drawing(String),
}

impl fmt::Display for PaperError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Folder(path, why) => write!(f, "The fonts in {} can't be read: {why}", path.display()),
            Self::FontsMissing(names) => write!(f, "The layout uses fonts that this server doesn't have: {}", names.join(", ")),
            Self::CharactersMissing { font, characters } => {
                write!(f, "The font {font} has no picture for:")?;
                characters.iter().try_for_each(|c| write!(f, " U+{:04X}", u32::from(*c)))
            }
            Self::RightToLeft => write!(f, "Text that runs from right to left can't be drawn yet"),
            Self::Layout(what) => write!(f, "This can't be printed: {what}"),
            Self::NoRoom(what) => write!(f, "A part would be missing, because this text doesn't fit into its field: {}", what.join(", ")),
            Self::Cut(what) => write!(f, "A part of this text will be missing, because it doesn't fit into its field: {}", what.join(", ")),
            Self::Apart => write!(
                f,
                "The signature of a prescription would stand on another paper than its drug. Print several one by one, or have the sheet laid out with more room in Setup, Sheets"
            ),
            Self::NoPages => write!(f, "There is nothing to print"),
            Self::Drawing(why) => write!(f, "The PDF couldn't be drawn: {why}"),
        }
    }
}

impl Error for PaperError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        match self {
            Self::Folder(_, why) => Some(why),
            _ => None,
        }
    }
}
