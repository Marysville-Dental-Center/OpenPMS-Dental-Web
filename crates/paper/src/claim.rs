// SPDX-License-Identifier: AGPL-3.0-or-later
//! Claim forms, as `FormClaimPrint.pd2_PrintPage` of the Windows app prints them.
//!
//! They aren't sheets: no field grows, none is made larger for paper, tabs are ignored, and text that is too long is cut at the last letter
//! that fits. Many fields, the boxes that get an X, have a width and height of 0, which means no limit.

use crate::{
    drawing::{Area, Mark, Page, Picture},
    error::PaperError,
    fonts::Fonts,
    layout::{Align, Color, Font, MOST_PAGES},
    text::{Letters, PAPER},
};

/// How far from the page's corner anything of a form may be.
const FARTHEST: f64 = 5_000.0;

/// One field of a claim form, in hundredths of an inch.
#[derive(Clone, Debug)]
pub struct ClaimField {
    /// The name by which the API fills it. For amounts it also decides that the field's place is its right edge.
    pub name: String,
    /// From the left edge.
    pub x: f64,
    /// From the top.
    pub y: f64,
    /// Width, or 0 for no limit.
    pub width: f64,
    /// Height, or 0 for no limit.
    pub height: f64,
}

/// A claim form without its values.
#[derive(Clone, Debug)]
pub struct ClaimForm {
    /// The one font of all fields.
    pub font: Font,
    /// Moves everything to the right, for a printer that doesn't meet the boxes. Each practice sets it.
    pub offset_x: f64,
    /// Moves everything down.
    pub offset_y: f64,
    /// Width of the page.
    pub width: f64,
    /// Height of the page.
    pub height: f64,
    /// What is drawn below all texts, each picture as large as its area. The offsets move them too.
    pub pictures: Vec<(Area, Picture)>,
    /// The fields.
    pub fields: Vec<ClaimField>,
}

/// The pages of a claim: for each page a text for each field of the form, in the same order. Another number of texts is refused, as they would
/// stand in the wrong boxes or be left out.
pub fn claim_pages(form: &ClaimForm, filled: &[Vec<String>], fonts: &Fonts) -> Result<Vec<Page>, PaperError> {
    form.font.check()?;
    if filled.len() > MOST_PAGES {
        return Err(PaperError::Layout("it has too many pages"));
    }
    if filled.iter().any(|texts| texts.len() != form.fields.len()) {
        return Err(PaperError::Layout("the form and what is filled in have different numbers of fields"));
    }
    let pictures = form.pictures.iter().flat_map(|(area, _)| [area.x, area.y, area.width, area.height]);
    let places = form.fields.iter().flat_map(|field| [field.x, field.y, field.width, field.height]).chain(pictures);
    if !places.chain([form.offset_x, form.offset_y, form.width, form.height]).all(|n| n.abs() <= FARTHEST) || form.width <= 0.0 || form.height <= 0.0
    {
        return Err(PaperError::Layout("a place or size in it"));
    }
    filled.iter().map(|texts| page(form, texts, fonts)).collect()
}

/// The names of the fields whose text is longer than their box on the form, so that its end isn't printed. Each once.
pub fn claim_cuts(form: &ClaimForm, filled: &[Vec<String>], fonts: &Fonts) -> Result<Vec<String>, PaperError> {
    let mut cut: Vec<String> = Vec::new();
    for texts in filled {
        for (field, text) in form.fields.iter().zip(texts).filter(|(_, text)| !text.is_empty()) {
            let letters = Letters::new(fonts.find_for(&form.font, text)?, &form.font, PAPER);
            if !letters.shows_all(text, field.width, field.height) && !cut.contains(&field.name) {
                cut.push(field.name.clone());
            }
        }
    }
    Ok(cut)
}

fn page(form: &ClaimForm, texts: &[String], fonts: &Fonts) -> Result<Page, PaperError> {
    let below = form.pictures.iter().filter(|(area, _)| area.width > 0.0 && area.height > 0.0);
    let moved = |area: &Area| Area { x: area.x + form.offset_x, y: area.y + form.offset_y, ..*area };
    let mut marks: Vec<Mark> = below.map(|(area, picture)| Mark::Picture(moved(area), picture.clone())).collect();
    for (field, text) in form.fields.iter().zip(texts).filter(|(_, text)| !text.is_empty()) {
        let letters = Letters::new(fonts.find_for(&form.font, text)?, &form.font, PAPER);
        let mut x = field.x + form.offset_x;
        if ends_at_its_place(&field.name) {
            // The measured width has the free room of both ends in it, so the last letter ends a sixth of the size before the place.
            x -= letters.wide(text);
        }
        let room = Area { x, y: field.y + form.offset_y, width: field.width, height: field.height };
        letters.draw(text, room, Align::Left, None, Color::BLACK, &mut marks);
    }
    Ok(Page { width: form.width, height: form.height, marks })
}

/// The Windows app's list of amounts.
fn ends_at_its_place(name: &str) -> bool {
    const OTHERS: [&str; 21] = [
        "TotalFee",
        "MedInsAAmtDue",
        "MedInsBAmtDue",
        "MedInsCAmtDue",
        "MedInsAPriorPmt",
        "MedInsBPriorPmt",
        "MedInsCPriorPmt",
        "MedValAmount39a",
        "MedValAmount39b",
        "MedValAmount39c",
        "MedValAmount39d",
        "MedValAmount40a",
        "MedValAmount40b",
        "MedValAmount40c",
        "MedValAmount40d",
        "MedValAmount41a",
        "MedValAmount41b",
        "MedValAmount41c",
        "MedValAmount41d",
        "ICDindicatorAB",
        "OutsideLabFee",
    ];
    if OTHERS.contains(&name) {
        return true;
    }
    let Some(rest) = name.strip_prefix('P') else { return false };
    let kind = rest.trim_start_matches(|c: char| c.is_ascii_digit());
    let Ok(line) = rest[..rest.len() - kind.len()].parse::<u32>() else { return false };
    match kind {
        "Fee" => (1..=15).contains(&line),
        "Lab" | "FeeMinusLab" => (1..=10).contains(&line),
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::ends_at_its_place;

    #[test]
    fn only_amounts_end_at_their_place() {
        for name in ["P1Fee", "P15Fee", "P10Lab", "P3FeeMinusLab", "TotalFee", "ICDindicatorAB", "MedValAmount41d"] {
            assert!(ends_at_its_place(name), "{name}");
        }
        for name in ["P16Fee", "P11Lab", "P1Code", "PFee", "PatientCity", "PriInsZip", "Fee"] {
            assert!(!ends_at_its_place(name), "{name}");
        }
    }
}
