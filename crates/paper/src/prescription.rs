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

/// Whether the sheet is refused, once everything has grown. Several prescriptions are never on more than one page. One alone is always one page, and what
/// was moved below its end is lost: `stood` is where each field was before.
pub(crate) fn check(prescribed: Prescribed, fields: &[Field], stood: &[i32], pages: i32, (width, height): (i32, i32)) -> Result<(), PaperError> {
    // A line across the whole sheet is its border, and no line to sign on.
    let is_to_sign = |field: &Field| match field.content {
        Content::Signature(_) => true,
        Content::Line(_) => field.height == 0 && field.width.abs() < width * 3 / 4,
        _ => false,
    };
    let is_lost = |(field, y): (&Field, &i32)| field.y > *y && is_to_sign(field) && field.y + field.height > height;
    let is_apart = match prescribed {
        Prescribed::No => false,
        Prescribed::Several => pages > 1,
        Prescribed::One => fields.iter().zip(stood).any(is_lost),
    };
    if is_apart { Err(PaperError::Apart) } else { Ok(()) }
}
