// SPDX-License-Identifier: AGPL-3.0-or-later
//! A prescription stays on one paper, as `SheetPrescriptionRoom` of the Windows app has it: a long name or address grows only into the free room above what is
//! prescribed and moves other names and addresses there, never the drug, the directions, the signature or the prescription beside it. What doesn't fit then gets smaller
//! letters, as any text. A sheet on which a signature would leave its drug's paper is none.

use crate::{
    error::PaperError,
    layout::{Content, Field, Growth, Is, Prescribed},
};
use std::collections::{HashMap, VecDeque};

/// A field's box is a little higher than its letters: this much of it may stand in the next field's.
const OVERLAP: i32 = 1;

fn is(field: &Field) -> Option<Is> {
    if let Content::Text { whole: Some(whole), .. } = &field.content { Some(whole.is) } else { None }
}

/// Whether a field only takes the room that is free.
pub(crate) fn is_limited(field: &Field) -> bool {
    is(field) == Some(Is::Address) && matches!(field.growth, Growth::DownLocal | Growth::DownGlobal)
}

/// Moves the names and addresses below a field down as far as it needs and nothing else is in the way. Returns how much the field may grow.
pub(crate) fn make_room(fields: &mut [Field], at: usize, growth: i32, page: i32) -> i32 {
    for amount in (1..=growth).rev() {
        if let Some(moved) = find_moved(fields, at, amount, page) {
            for (other, y) in moved {
                fields[other].y = y;
            }
            return amount;
        }
    }
    0
}

/// Where the fields go when this one grows by so much. None: something is in the way that has to stay.
fn find_moved(fields: &[Field], at: usize, growth: i32, page: i32) -> Option<HashMap<usize, i32>> {
    let mut moved: HashMap<usize, i32> = HashMap::new();
    let mut next = VecDeque::from([(at, fields[at].y + fields[at].height + growth)]);
    while let Some((above, bottom)) = next.pop_front() {
        if bottom > page {
            return None;
        }
        for (below, field) in fields.iter().enumerate().filter(|(below, field)| *below != at && is_below(field, &fields[above]) && is_seen(field)) {
            let y = moved.get(&below).copied().unwrap_or(field.y);
            if y >= bottom {
                continue;
            }
            if is(field) != Some(Is::Address) {
                if y >= bottom - OVERLAP {
                    continue;
                }
                return None;
            }
            for with in words_before(fields, field).chain([below]) {
                moved.insert(with, bottom);
                next.push_back((with, bottom + fields[with].height));
            }
        }
    }
    Some(moved)
}

/// What stands in the same column further down. What overlaps already, as a picture behind the text does, is not below.
fn is_below(field: &Field, above: &Field) -> bool {
    // A line can go to the left.
    let left = |one: &Field| one.x.min(one.x + one.width);
    let right = |one: &Field| one.x.max(one.x + one.width);
    field.y > above.y && field.y >= above.y + above.height - OVERLAP && left(field) < right(above) && right(field) > left(above)
}

fn is_seen(field: &Field) -> bool {
    match &field.content {
        Content::Strokes { .. } => false,
        Content::Text { text, .. } => !text.trim().is_empty(),
        _ => true,
    }
}

/// The fixed words before a name or address on its line, such as "City:". They go with it.
fn words_before<'a>(fields: &'a [Field], field: &'a Field) -> impl Iterator<Item = usize> + 'a {
    let is_before = move |one: &Field| one.y == field.y && one.x < field.x;
    let filled = fields.iter().filter(move |one| is_before(one) && matches!(is(one), Some(Is::Address | Is::Filled))).map(|one| one.x).max();
    let is_word = move |one: &Field| is_before(one) && is(one) == Some(Is::Fixed) && filled.is_none_or(|x| x <= one.x);
    fields.iter().enumerate().filter(move |(_, one)| is_word(one)).map(|(at, _)| at)
}

/// A line to sign on, or a box for it. A line across the whole sheet is its border.
fn is_to_sign(field: &Field, width: i32) -> bool {
    match field.content {
        Content::Signature(_) => true,
        Content::Line(_) => field.height == 0 && field.width.abs() < width * 3 / 4,
        _ => false,
    }
}

/// Whether the sheet is refused, once everything has grown. A sheet for several has one page, or each prescription is whole on one of its pages. One alone is always one page,
/// and what was moved below its end is lost: `stood` is where each field was before.
pub(crate) fn check(prescribed: Prescribed, fields: &[Field], stood: &[i32], pages: i32, (width, height): (i32, i32)) -> Result<(), PaperError> {
    let is_lost = |(field, y): (&Field, &i32)| field.y > *y && is_to_sign(field, width) && field.y + field.height > height;
    let is_apart = match prescribed {
        Prescribed::No => false,
        Prescribed::Several => pages > 1 && !is_each_whole(fields, stood, (width, height)),
        Prescribed::One => fields.iter().zip(stood).any(is_lost),
    };
    if is_apart { Err(PaperError::Apart) } else { Ok(()) }
}

/// One prescription's part of a sheet.
struct Place {
    page: i32,
    top: i32,
    left: i32,
    right: i32,
    drug: i32,
    /// An unused one, with its large word. It needs no signature.
    is_unused: bool,
    /// The topmost of its fields was moved down.
    is_moved: bool,
    is_signed: bool,
}

/// For a practice's own layout with several pages (`SheetPrescriptionRoom.IsEachPlaceOnOnePage`): each place has all that is numbered as its own on one page, and every line or
/// box for a signature is on the page of the place that it stands in, one below each drug. In doubt false: a layout that is refused can be changed, a loose signature can't be
/// called back.
fn is_each_whole(fields: &[Field], stood: &[i32], (width, height): (i32, i32)) -> bool {
    // What stands above the first page's margin is on the first page.
    let page_of = |y: i32| (y - 40).max(0) / (height - 100).max(1);
    let part = |field: &Field| if let Content::Text { whole: Some(whole), .. } = &field.content { whole.part } else { None };
    let mut places = Vec::new();
    for number in 1..=6 {
        let own: Vec<(&Field, i32)> = fields
            .iter()
            .zip(stood.iter().copied())
            .filter(|(field, _)| part(field).is_some_and(|part| part.place == number) && is_seen(field))
            .collect();
        let Some((drug, _)) = own.iter().find(|(field, _)| part(field).is_some_and(|part| part.is_drug)) else { continue };
        let page = page_of(drug.y);
        if own.iter().any(|(field, _)| page_of(field.y) != page || page_of(field.y + field.height - 1) != page) {
            return false;
        }
        let edges = |field: &Field| (field.x.min(field.x + field.width), field.x.max(field.x + field.width));
        let top = own.iter().min_by_key(|(field, _)| field.y).map(|(field, stood)| (field.y, field.y > *stood));
        let (top, is_moved) = top.unwrap_or_default();
        places.push(Place {
            page,
            top,
            left: own.iter().map(|(field, _)| edges(field).0).min().unwrap_or(0),
            right: own.iter().map(|(field, _)| edges(field).1).max().unwrap_or(0),
            drug: drug.y,
            is_unused: drug.growth == Growth::FillDown,
            is_moved,
            is_signed: false,
        });
    }
    for (field, stood) in fields.iter().zip(stood).filter(|(field, _)| is_to_sign(field, width)) {
        let (left, right) = (field.x.min(field.x + field.width), field.x.max(field.x + field.width));
        let above = places.iter_mut().filter(|place| place.top <= field.y && place.left < right && place.right > left);
        let nearest = above.reduce(|one, other| if other.top > one.top { other } else { one });
        let Some(place) = nearest.filter(|place| place.page == page_of(field.y) && place.page == page_of(field.y + (field.height - 1).max(0))) else {
            return false;
        };
        // The line of the place above, moved into the head of this one.
        if field.y > *stood && field.y < place.drug && !place.is_moved {
            return false;
        }
        // A line above the drug is the head's.
        place.is_signed |= field.y > place.drug;
    }
    // One line for all of them, or a fixed text to sign on, would leave a paper with a drug that nobody signed.
    !places.is_empty() && places.iter().all(|place| place.is_signed || place.is_unused)
}
