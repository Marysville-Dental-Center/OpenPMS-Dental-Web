// SPDX-License-Identifier: AGPL-3.0-or-later
//! The fonts of a folder, and which of them is used for a font that a layout names.
//!
//! Layouts name Windows fonts, which don't come with a Linux server. For some there are free fonts whose letters are equally wide ([`MATCHES`]).
//! Everything else is in the folder itself, or somebody has said what stands in for it ([`StandIn`]), or the nearest one is taken ([`NEAREST`]): a paper in other
//! letters is better than none. That is never done in silence: [`Fonts::replaced`] names it, for whoever prints.

use crate::{error::PaperError, layout::Font};
use std::{
    collections::{BTreeSet, HashMap},
    fs,
    path::{Path, PathBuf},
    sync::Arc,
};

/// Windows fonts and the free fonts with the same letter widths.
pub const MATCHES: [(&str, &str); 4] =
    [("Arial", "Liberation Sans"), ("Times New Roman", "Liberation Serif"), ("Courier New", "Liberation Mono"), ("Calibri", "Carlito")];

/// Usual fonts of Windows that no free font matches, and what looks most like them. For any other it is [`OTHERWISE`].
pub const NEAREST: [(&str, &str); 17] = [
    ("Baskerville Old Face", "Liberation Serif"),
    ("Book Antiqua", "Liberation Serif"),
    ("Bookman Old Style", "Liberation Serif"),
    ("Cambria", "Liberation Serif"),
    ("Century", "Liberation Serif"),
    ("Century Schoolbook", "Liberation Serif"),
    ("Constantia", "Liberation Serif"),
    ("Garamond", "Liberation Serif"),
    ("Georgia", "Liberation Serif"),
    ("Palatino Linotype", "Liberation Serif"),
    ("Times", "Liberation Serif"),
    ("Cascadia Mono", "Liberation Mono"),
    ("Consolas", "Liberation Mono"),
    ("Courier", "Liberation Mono"),
    ("Lucida Console", "Liberation Mono"),
    ("Lucida Sans Typewriter", "Liberation Mono"),
    ("OCR A Extended", "Liberation Mono"),
];
/// What is drawn for a font that nobody here knows.
pub const OTHERWISE: &str = "Liberation Sans";

/// Heights of a font, as parts of its size. They decide where lines stand; the widths of letters are another matter.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Heights {
    /// From the top of a line to the foot of the letters.
    pub ascent: f64,
    /// From the foot of the letters to the lowest point.
    pub descent: f64,
    /// From one line to the next.
    pub pitch: f64,
}

/// The heights of Microsoft Sans Serif, for a font that stands in for it: 1888, 430 and 2318 of 2048.
///
/// The Windows app uses this font for labels and for the cells of every grid, and no free font has its letter widths. These are the numbers of the real file.
pub const MICROSOFT_SANS_SERIF: Heights = Heights { ascent: 1888.0 / 2048.0, descent: 430.0 / 2048.0, pitch: 2318.0 / 2048.0 };

/// The heights of Tahoma, as GDI+ gives them on Windows, bold the same: 2049, 423 and 2472 of 2048. The Windows app's payment plan is written in it.
pub const TAHOMA: Heights = Heights { ascent: 2049.0 / 2048.0, descent: 423.0 / 2048.0, pitch: 2472.0 / 2048.0 };
/// Fonts that are drawn with the nearest one, but whose own heights are known: then the lines stand where they would.
pub const KNOWN_HEIGHTS: [(&str, Heights); 1] = [("Tahoma", TAHOMA)];

/// Somebody's decision that one font is drawn with another whose letters are not equally wide. Left edges and lines stay where they were;
/// right edges, centers and line breaks can move.
#[derive(Clone, Debug)]
pub struct StandIn {
    /// The font that layouts name.
    pub named: String,
    /// The font that is drawn.
    pub drawn: String,
    /// The heights of the named font, if they are known. Otherwise those of the drawn one.
    pub heights: Option<Heights>,
}

/// One file's font, regular or bold.
#[derive(Debug)]
pub(crate) struct Face {
    pub(crate) data: Arc<[u8]>,
    pub(crate) index: u32,
    family: String,
    bold: bool,
    slanted: bool,
    /// So many units of its design are one size of the font.
    units: u16,
    /// Its maker lets everybody install it, and it has the file for itself.
    may_be_given: bool,
    widths: HashMap<char, f64>,
    heights: Heights,
}

/// A font file, for a program that measures texts as this crate does: the page on which layouts are edited.
#[derive(Debug)]
pub struct FontFile<'a> {
    /// The name that the file gives itself.
    pub family: &'a str,
    /// Bold or regular.
    pub bold: bool,
    /// The widths are counted in these: so many are one size of the font.
    pub units: u16,
    /// Each letter with its width, by their codes.
    pub widths: Vec<(char, u16)>,
    /// The file itself. None: its maker doesn't let it be given to everybody, or it holds several fonts.
    pub data: Option<&'a Arc<[u8]>>,
}

/// A font as a layout can name it.
#[derive(Debug, PartialEq)]
pub struct NamedFont {
    /// The name in the layout.
    pub name: String,
    /// Bold or regular.
    pub bold: bool,
    /// Its place among [`Fonts::files`].
    pub file: usize,
    /// It is drawn with one whose letters are not equally wide.
    pub is_stand_in: bool,
    /// Where its lines stand.
    pub heights: Heights,
}

/// A font that was found for a name.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Found<'a> {
    /// Its place among [`Fonts::faces`].
    pub(crate) face: usize,
    pub(crate) heights: Heights,
    widths: &'a HashMap<char, f64>,
}

impl Found<'_> {
    /// The width of a character as a part of the font's size. Controls have none.
    pub(crate) fn width(&self, c: char) -> f64 {
        self.widths.get(&c).copied().unwrap_or(0.0)
    }
}

/// All fonts that paper can be drawn with.
#[derive(Debug, Default)]
pub struct Fonts {
    /// The upright ones first.
    faces: Vec<Face>,
    stand_ins: Vec<StandIn>,
    unreadable: Vec<PathBuf>,
}

impl Fonts {
    /// Reads every `.ttf`, `.otf` and `.ttc` file of the folders and of the folders in them. Of two files with the same font the first counts.
    pub fn read<P: AsRef<Path>>(folders: &[P]) -> Result<Self, PaperError> {
        let mut files = Vec::new();
        for folder in folders {
            list(folder.as_ref(), &mut files)?;
        }
        let mut fonts = Self::default();
        for file in files {
            let data: Arc<[u8]> = fs::read(&file).map_err(|why| PaperError::Folder(file.clone(), why))?.into();
            let count = ttf_parser::fonts_in_collection(&data).unwrap_or(1);
            let mut read = 0;
            for index in 0..count {
                let Ok(parsed) = ttf_parser::Face::parse(&data, index) else { continue };
                read += 1;
                // A font with changeable weight has no one width for a letter.
                if !parsed.is_variable() {
                    fonts.faces.extend(face(&parsed, &data, index));
                }
            }
            if read == 0 {
                fonts.unreadable.push(file);
            }
        }
        fonts.faces.sort_by_key(|face| face.slanted);
        Ok(fonts)
    }

    /// Says what stands in for a font. This is a setting of the practice.
    #[must_use]
    pub fn with_stand_in(mut self, stand_in: StandIn) -> Self {
        self.stand_ins.push(stand_in);
        self
    }

    /// Files that look like fonts and aren't.
    pub fn unreadable(&self) -> &[PathBuf] {
        &self.unreadable
    }

    /// The names of these fonts that can't be drawn, each once: all of them where there is no font at all.
    pub fn missing<'a>(&self, wanted: impl IntoIterator<Item = &'a Font>) -> Vec<String> {
        let missing: BTreeSet<String> = wanted.into_iter().filter(|font| self.find(font).is_none()).map(Font::spoken).collect();
        missing.into_iter().collect()
    }

    /// The names of these fonts that are drawn with one whose letters are not equally wide, and with which. For the same check.
    pub fn standing_in<'a>(&self, wanted: impl IntoIterator<Item = &'a Font>) -> Vec<(String, String)> {
        let mut pairs = BTreeSet::new();
        for font in wanted {
            if self.exact(font).is_none()
                && let Some((stand_in, _)) = self.stand_in(font)
            {
                pairs.insert((font.spoken(), stand_in.drawn.clone()));
            }
        }
        pairs.into_iter().collect()
    }

    /// The names of these fonts that are drawn with the nearest one, as nobody has them or has said what stands in, each once. Whoever prints is told.
    pub fn replaced<'a>(&self, wanted: impl IntoIterator<Item = &'a Font>) -> Vec<String> {
        let is_replaced = |font: &&Font| self.exact(font).is_none() && self.stand_in(font).is_none();
        let names: BTreeSet<&str> = wanted.into_iter().filter(is_replaced).map(|font| font.family.as_str()).collect();
        // A layout that names none asks for none.
        names.into_iter().filter(|name| !name.trim().is_empty()).map(str::to_owned).collect()
    }

    /// All fonts that layouts are drawn with. Layouts have no slanted text.
    pub fn files(&self) -> Vec<FontFile<'_>> {
        fn file(face: &Face) -> FontFile<'_> {
            let Face { family, bold, units, may_be_given, widths, data, .. } = face;
            let mut widths: Vec<_> = widths.iter().map(|(c, width)| (*c, (width * f64::from(*units)).round() as u16)).collect();
            widths.sort_unstable();
            FontFile { family, bold: *bold, units: *units, widths, data: may_be_given.then_some(data) }
        }
        self.faces.iter().filter(|face| !face.slanted).map(file).collect()
    }

    /// All names that a layout can use, regular and bold, each once. Any other is [replaced](Self::replaced).
    pub fn names(&self) -> Vec<NamedFont> {
        let known = self.faces.iter().filter(|face| !face.slanted).map(|face| face.family.as_str());
        let known = known.chain(MATCHES.iter().map(|(windows, _)| *windows)).chain(self.stand_ins.iter().map(|one| one.named.as_str()));
        let names: BTreeSet<&str> = known.collect();
        let fonts = names.into_iter().flat_map(|name| [Font::new(name, 1.0), Font::bold(name, 1.0)]);
        let named = fonts.filter_map(|font| {
            let Found { face: file, heights, .. } = self.find(&font)?;
            Some(NamedFont { is_stand_in: self.exact(&font).is_none(), name: font.family, bold: font.bold, file, heights })
        });
        named.collect()
    }

    pub(crate) fn faces(&self) -> &[Face] {
        &self.faces
    }

    pub(crate) fn find(&self, font: &Font) -> Option<Found<'_>> {
        if let Some(at) = self.exact(font) {
            return Some(self.found(at, self.faces[at].heights));
        }
        if let Some((stand_in, at)) = self.stand_in(font) {
            return Some(self.found(at, stand_in.heights.unwrap_or(self.faces[at].heights)));
        }
        let at = self.nearest(font)?;
        let known = KNOWN_HEIGHTS.iter().find(|(named, _)| named.eq_ignore_ascii_case(font.family.trim()));
        Some(self.found(at, known.map_or(self.faces[at].heights, |(_, heights)| *heights)))
    }

    /// The font, and that it has a picture for each character of the text.
    pub(crate) fn find_for(&self, font: &Font, text: &str) -> Result<Found<'_>, PaperError> {
        self.find_slanted(font, false, text)
    }

    /// The same, slanted or upright. Only forms have slanted text, and nothing stands in for a slanted font.
    pub(crate) fn find_slanted(&self, font: &Font, slanted: bool, text: &str) -> Result<Found<'_>, PaperError> {
        let spoken = || if slanted { format!("{} italic", font.spoken()) } else { font.spoken() };
        let found = if slanted { self.slanted(font) } else { self.find(font) };
        let found = found.ok_or_else(|| PaperError::FontsMissing(vec![spoken()]))?;
        if text.chars().any(runs_left) {
            return Err(PaperError::RightToLeft);
        }
        let characters: BTreeSet<char> = text.chars().filter(|c| !c.is_control() && !found.widths.contains_key(c)).collect();
        if characters.is_empty() {
            Ok(found)
        } else {
            Err(PaperError::CharactersMissing { font: spoken(), characters: characters.into_iter().collect() })
        }
    }

    fn found(&self, face: usize, heights: Heights) -> Found<'_> {
        Found { face, heights, widths: &self.faces[face].widths }
    }

    fn slanted(&self, font: &Font) -> Option<Found<'_>> {
        let names = [Some(font.family.as_str()), Self::matching(font)];
        let is_it = |face: &Face, name: &str| face.slanted && face.bold == font.bold && face.family.eq_ignore_ascii_case(name);
        let at = names.into_iter().flatten().find_map(|name| self.faces.iter().position(|face| is_it(face, name)))?;
        Some(self.found(at, self.faces[at].heights))
    }

    fn matching(font: &Font) -> Option<&'static str> {
        MATCHES.iter().find(|(windows, _)| windows.eq_ignore_ascii_case(&font.family)).map(|(_, free)| *free)
    }

    fn exact(&self, font: &Font) -> Option<usize> {
        let matching = Self::matching(font);
        self.named(&font.family, font.bold).or_else(|| self.named(matching?, font.bold))
    }

    fn stand_in(&self, font: &Font) -> Option<(&StandIn, usize)> {
        let stand_in = self.stand_ins.iter().find(|s| s.named.eq_ignore_ascii_case(&font.family))?;
        Some((stand_in, self.named(&stand_in.drawn, font.bold)?))
    }

    /// Of the kind that is asked for and as bold, as far as there is one. None: there is no font.
    fn nearest(&self, font: &Font) -> Option<usize> {
        let like = NEAREST.iter().find(|(named, _)| named.eq_ignore_ascii_case(font.family.trim())).map_or(OTHERWISE, |(_, drawn)| *drawn);
        let upright = |is_it: &dyn Fn(&Face) -> bool| self.faces.iter().position(|face| !face.slanted && is_it(face));
        self.named(like, font.bold)
            .or_else(|| self.named(like, !font.bold))
            .or_else(|| upright(&|face| face.bold == font.bold))
            .or_else(|| upright(&|_| true))
    }

    fn named(&self, family: &str, bold: bool) -> Option<usize> {
        self.faces.iter().position(|face| !face.slanted && face.bold == bold && face.family.eq_ignore_ascii_case(family))
    }
}

/// Hebrew, Arabic and their neighbors, and the marks that turn the direction.
fn runs_left(c: char) -> bool {
    matches!(u32::from(c), 0x0590..=0x08FF | 0x200F | 0x202B | 0x202E | 0x2067 | 0xFB1D..=0xFDFF | 0xFE70..=0xFEFC | 0x10800..=0x10FFF | 0x1E800..=0x1EFFF)
}

fn list(folder: &Path, files: &mut Vec<PathBuf>) -> Result<(), PaperError> {
    let wrong = |why| PaperError::Folder(folder.to_path_buf(), why);
    let mut inside = Vec::new();
    for entry in fs::read_dir(folder).map_err(wrong)? {
        inside.push(entry.map_err(wrong)?.path());
    }
    // So that the same folder gives the same fonts on every computer.
    inside.sort();
    for path in inside {
        if path.is_dir() {
            list(&path, files)?;
        } else if path.extension().and_then(|e| e.to_str()).is_some_and(|e| ["ttf", "otf", "ttc"].iter().any(|k| e.eq_ignore_ascii_case(k))) {
            files.push(path);
        }
    }
    Ok(())
}

fn face(parsed: &ttf_parser::Face<'_>, data: &Arc<[u8]>, index: u32) -> Option<Face> {
    let name = |id| parsed.names().into_iter().filter(|n| n.name_id == id).find_map(|n| n.to_string());
    let em = f64::from(parsed.units_per_em());
    let mut widths = HashMap::new();
    for table in parsed.tables().cmap?.subtables {
        if !table.is_unicode() {
            continue;
        }
        table.codepoints(|code| {
            if let Some(c) = char::from_u32(code)
                && let Some(glyph) = parsed.glyph_index(c)
                && let Some(width) = parsed.glyph_hor_advance(glyph)
            {
                widths.insert(c, f64::from(width) / em);
            }
        });
    }
    Some(Face {
        data: data.clone(),
        index,
        family: name(ttf_parser::name_id::FAMILY)?,
        bold: parsed.is_bold(),
        slanted: parsed.is_italic(),
        units: parsed.units_per_em(),
        may_be_given: parsed.permissions() == Some(ttf_parser::Permissions::Installable) && ttf_parser::fonts_in_collection(data).is_none(),
        widths,
        heights: heights(parsed),
    })
}

/// The heights as Windows takes them from a font file: `FontFamily.GetCellAscent`, `GetCellDescent` and `GetLineSpacing` are `usWinAscent`,
/// `usWinDescent`, and both with what is left of the gap that `hhea` asks for (Microsoft's recipe for the external leading).
fn heights(parsed: &ttf_parser::Face<'_>) -> Heights {
    let em = f64::from(parsed.units_per_em());
    let wide = parsed.tables().hhea;
    let (above, below) = (f64::from(wide.ascender), -f64::from(wide.descender));
    let (ascent, descent) = match parsed.tables().os2 {
        // ttf-parser turns the sign of this descent; the file has it as a distance.
        Some(os2) => (f64::from(os2.windows_ascender()), f64::from(os2.windows_descender()).abs()),
        None => (above, below),
    };
    let leading = (f64::from(wide.line_gap) - ((ascent + descent) - (above + below))).max(0.0);
    Heights { ascent: ascent / em, descent: descent / em, pitch: (ascent + descent + leading) / em }
}
