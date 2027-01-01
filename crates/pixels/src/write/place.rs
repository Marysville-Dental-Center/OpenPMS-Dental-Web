// SPDX-License-Identifier: AGPL-3.0-or-later
//! What an X-ray shows and which way up, told from the slot of the mount that it was taken for. Translated from `IntraOralAnatomy`
//! and `ToothNumbers`.

use super::{Local, NotWritten};

/// Where an image goes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Place {
    /// The mount.
    pub mount: Mount,
    /// Its slot.
    pub slot: Slot,
}

/// A mount, as its row in the database says.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Mount {
    /// Its key, 16 bytes that the API gives: the same for every image of the mount, in every program. It names the study. Nothing about the practice
    /// can be read from it, so it is never made from a number in the database alone.
    pub key: [u8; 16],
    /// Its date and time.
    pub created: Local,
    /// Whether it shows what is taken for it as in a mirror (`FlipOnAcquire`).
    pub is_flipped: bool,
}

/// A slot of a mount.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Slot {
    /// Its teeth, as they are stored: `2,3,30,31`, or letters for primary ones.
    pub teeth: String,
    /// Its place in the mount's order.
    pub order: i32,
    /// How far what is taken for it is turned for display, clockwise (`RotateOnAcquire`).
    pub degrees: i32,
}

/// A tooth by ISO 3950.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Tooth {
    /// 1 to 4 permanent (upper right, upper left, lower left, lower right), 5 to 8 primary in the same order.
    quadrant: u8,
    /// From the middle outward.
    position: u8,
}

/// The anatomy that a DICOM file tells.
#[derive(Debug, PartialEq, Eq)]
pub(super) struct Anatomy {
    pub teeth: Vec<Tooth>,
    /// R, L or B for both.
    pub side: &'static str,
    /// The code of the jaw in SNOMED CT (PS3.16 CID 4016), and its name.
    pub region: [&'static str; 2],
    /// To which side of the patient the stored rows run, and the columns.
    pub orientation: [char; 2],
}

const PERMANENT: [&str; 8] =
    ["central incisor", "lateral incisor", "canine", "first premolar", "second premolar", "first molar", "second molar", "third molar"];
const PRIMARY: [&str; 5] = ["central incisor", "lateral incisor", "canine", "first molar", "second molar"];

impl Tooth {
    /// From the number that Open Dental stores whatever it shows: 1 to 32, or A to T.
    fn stored(number: &str) -> Option<Self> {
        let (at, in_quadrant, first) = match number.as_bytes() {
            [c] if c.is_ascii_alphabetic() => (c.to_ascii_uppercase() - b'A', 5, 5),
            [b'1'..=b'9'] | [b'1'..=b'9', b'0'..=b'9'] => (number.parse::<u8>().ok()? - 1, 8, 1),
            _ => return None,
        };
        let (quadrant, place) = (at / in_quadrant, at % in_quadrant);
        // The numbers run from the upper right over to the left, and below from the left back.
        let position = if quadrant.is_multiple_of(2) { in_quadrant - place } else { place + 1 };
        (quadrant < 4).then_some(Self { quadrant: first + quadrant, position })
    }

    fn is_upper(self) -> bool {
        matches!(self.quadrant, 1 | 2 | 5 | 6)
    }

    fn is_right(self) -> bool {
        matches!(self.quadrant, 1 | 4 | 5 | 8)
    }

    fn is_front(self) -> bool {
        self.position <= 3
    }

    pub fn code(self) -> String {
        format!("{}{}", self.quadrant, self.position)
    }

    pub fn name(self) -> String {
        let (kind, names) = if self.quadrant > 4 { ("Deciduous", &PRIMARY[..]) } else { ("Permanent", &PERMANENT[..]) };
        let jaw = if self.is_upper() { "maxillary" } else { "mandibular" };
        let side = if self.is_right() { "right" } else { "left" };
        let name = names.get(usize::from(self.position) - 1).copied().unwrap_or_default();
        format!("{kind} {jaw} {side} {name}")
    }
}

/// The teeth of a slot, each once.
fn teeth(stored: &str) -> Result<Vec<Tooth>, NotWritten> {
    let mut out = Vec::new();
    for entry in stored.split(',').map(str::trim).filter(|e| !e.is_empty()) {
        let tooth = Tooth::stored(entry).ok_or(NotWritten::Place("the slot has a tooth that isn't 1 to 32 or A to T"))?;
        if !out.contains(&tooth) {
            out.push(tooth);
        }
    }
    if out.is_empty() { Err(NotWritten::Place("the slot has no teeth")) } else { Ok(out) }
}

/// Whether it can be told from a slot which way up its images are. Only then does a DICOM file come of them, and more than 8 bits are of use.
///
/// # Errors
/// Why it can't.
pub fn view(slot: &Slot, is_flipped: bool) -> Result<(), &'static str> {
    Anatomy::of(slot, is_flipped).map(drop).map_err(|why| if let NotWritten::Place(why) = why { why } else { "its place isn't known" })
}

impl Anatomy {
    pub fn of(slot: &Slot, is_flipped: bool) -> Result<Self, NotWritten> {
        let teeth = teeth(&slot.teeth)?;
        let all = |is: fn(Tooth) -> bool| teeth.iter().all(|t| is(*t));
        // To which side of the patient the picture's right side is when it hangs in the mount as one looks at the patient.
        let right = if all(Tooth::is_front) {
            'L'
        } else if all(|t| !t.is_front() && t.is_right()) {
            'A'
        } else if all(|t| !t.is_front() && !t.is_right()) {
            'P'
        } else {
            return Err(NotWritten::Place("the slot has front and back teeth, or back teeth of both sides, so that its view isn't known"));
        };
        let orientation = orientation(right, slot.degrees, is_flipped).ok_or(NotWritten::Place("the slot is turned by other than 90 degrees"))?;
        let side = if all(Tooth::is_right) {
            "R"
        } else if all(|t| !t.is_right()) {
            "L"
        } else {
            "B"
        };
        let region = if all(Tooth::is_upper) {
            ["70925003", "Maxilla"]
        } else if all(|t| !t.is_upper()) {
            ["91609006", "Mandible"]
        } else {
            ["661005", "Jaw region"]
        };
        Ok(Self { teeth, side, region, orientation })
    }
}

/// The mount shows a stored image first mirrored, then turned clockwise. Where its row and its column then point to on the screen tells where they
/// point to on the patient: what is to the right of the picture, its opposite, the feet or the head.
fn orientation(right: char, degrees: i32, is_flipped: bool) -> Option<[char; 2]> {
    let turns = degrees.rem_euclid(360);
    if turns % 90 != 0 {
        return None;
    }
    let left = match right {
        'L' => 'R',
        'A' => 'P',
        _ => 'A',
    };
    // Clockwise, beginning at the right.
    let sides = [right, 'F', left, 'H'];
    let after = |start: usize| sides[(start + turns as usize / 90) % 4];
    Some([after(if is_flipped { 2 } else { 0 }), after(1)])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn all_stored() -> impl Iterator<Item = String> {
        (1..=32).map(|n| n.to_string()).chain(('A'..='T').map(String::from))
    }

    fn code(number: &str) -> Option<String> {
        Tooth::stored(number).map(Tooth::code)
    }

    fn slot(teeth: &str, degrees: i32) -> Slot {
        Slot { teeth: teeth.into(), order: 1, degrees }
    }

    #[test]
    fn stored_numbers_become_those_of_iso_3950() {
        for (stored, iso) in [
            ("1", "18"),
            ("8", "11"),
            ("9", "21"),
            ("16", "28"),
            ("17", "38"),
            ("24", "31"),
            ("25", "41"),
            ("32", "48"),
            ("3", "16"),
            ("14", "26"),
            ("19", "36"),
            ("30", "46"),
            ("6", "13"),
            ("11", "23"),
            ("22", "33"),
            ("27", "43"),
            ("A", "55"),
            ("E", "51"),
            ("F", "61"),
            ("J", "65"),
            ("K", "75"),
            ("O", "71"),
            ("P", "81"),
            ("T", "85"),
            ("C", "53"),
            ("R", "83"),
            ("a", "55"),
        ] {
            assert_eq!(code(stored).as_deref(), Some(iso), "{stored}");
        }
        let mut codes: Vec<String> = all_stored().filter_map(|n| code(&n)).collect();
        codes.sort();
        codes.dedup();
        assert_eq!(codes.len(), 52, "each has its own");
        for wrong in ["", "0", "33", "51", "82", "AS", "TS", "U", "Z", "01", "+1", "1 2", "1-3", "3a", "-1", "99", "ab", "١", "256"] {
            assert_eq!(code(wrong), None, "{wrong}");
        }
    }

    #[test]
    fn a_tooth_has_its_jaw_side_and_name() {
        for (stored, name) in [
            ("3", "Permanent maxillary right first molar"),
            ("22", "Permanent mandibular left canine"),
            ("K", "Deciduous mandibular left second molar"),
            ("E", "Deciduous maxillary right central incisor"),
        ] {
            assert_eq!(Tooth::stored(stored).unwrap().name(), name);
        }
        for stored in all_stored() {
            let tooth = Tooth::stored(&stored).unwrap();
            let (right, upper, front) = match stored.parse::<u32>() {
                Ok(n) => (n <= 8 || n >= 25, n <= 16, (6..=11).contains(&n) || (22..=27).contains(&n)),
                Err(_) => {
                    let n = stored.as_bytes()[0] - b'A';
                    (n <= 4 || n >= 15, n <= 9, (2..=7).contains(&n) || (12..=17).contains(&n))
                }
            };
            assert_eq!((tooth.is_right(), tooth.is_upper(), tooth.is_front()), (right, upper, front), "{stored}");
            assert!(tooth.name().len() <= 64);
        }
    }

    #[test]
    fn a_list_of_teeth_is_read_as_it_is_stored() {
        let codes = |list| teeth(list).map(|t| t.into_iter().map(Tooth::code).collect::<Vec<_>>());
        assert_eq!(codes("2,3,30,31").unwrap(), ["17", "16", "46", "47"]);
        assert_eq!(codes(" 8 , 9,,9,a ").unwrap(), ["11", "21", "55"]);
        for list in ["", " ", ", ,", "2-5", "2,51", "3,AS", "2;3", "40"] {
            assert!(matches!(codes(list), Err(NotWritten::Place(_))), "{list}");
        }
    }

    /// The slots of the templates for mounts: each way that the image may be stored, without and with the mirror.
    #[test]
    fn each_slot_of_the_templates_has_its_orientation() {
        let full = |upright: bool| {
            let bitewings = if upright {
                [
                    ("2,3,30,31", 90, "FP", "HP", "R"),
                    ("4,5,28,29", 90, "FP", "HP", "R"),
                    ("14,15,18,19", 90, "FA", "HA", "L"),
                    ("12,13,20,21", 90, "FA", "HA", "L"),
                ]
            } else {
                [
                    ("2,3,30,31", 0, "AF", "PF", "R"),
                    ("4,5,28,29", 0, "AF", "PF", "R"),
                    ("14,15,18,19", 180, "AH", "PH", "L"),
                    ("12,13,20,21", 180, "AH", "PH", "L"),
                ]
            };
            bitewings.into_iter().chain([
                ("2,3", 0, "AF", "PF", "R"),
                ("4,5", 0, "AF", "PF", "R"),
                ("18,19", 180, "AH", "PH", "L"),
                ("20,21", 180, "AH", "PH", "L"),
                ("30,31", 0, "AF", "PF", "R"),
                ("28,29", 0, "AF", "PF", "R"),
                ("14,15", 180, "AH", "PH", "L"),
                ("12,13", 180, "AH", "PH", "L"),
                ("6,7", 90, "FR", "HR", "R"),
                ("8,9", 90, "FR", "HR", "B"),
                ("10,11", 90, "FR", "HR", "L"),
                ("26,27", 270, "HL", "FL", "R"),
                ("24,25", 270, "HL", "FL", "B"),
                ("22,23", 270, "HL", "FL", "L"),
            ])
        };
        for (teeth, degrees, plain, flipped, side) in full(false).chain(full(true)) {
            for (is_flipped, expected) in [(false, plain), (true, flipped)] {
                let anatomy = Anatomy::of(&slot(teeth, degrees), is_flipped).unwrap();
                assert_eq!(String::from_iter(anatomy.orientation), expected, "{teeth}, {degrees}, {is_flipped}");
                assert_eq!(anatomy.side, side, "{teeth}");
            }
        }
    }

    #[test]
    fn the_orientation_undoes_the_turn_and_then_the_mirror() {
        let of = |right, degrees, is_flipped| orientation(right, degrees, is_flipped).map(String::from_iter);
        for (degrees, plain, flipped) in [(0, "LF", "RF"), (90, "FR", "HR"), (180, "RH", "LH"), (270, "HL", "FL")] {
            for around in [-360, 0, 360] {
                assert_eq!(of('L', degrees + around, false).as_deref(), Some(plain));
                assert_eq!(of('L', degrees + around, true).as_deref(), Some(flipped));
            }
        }
        assert_eq!(of('A', 0, false).as_deref(), Some("AF"));
        assert_eq!(of('P', 0, false).as_deref(), Some("PF"));
        assert_eq!(of('L', 45, false), None);
    }

    #[test]
    fn jaws_and_sides() {
        let of = |teeth| Anatomy::of(&slot(teeth, 0), false).unwrap();
        assert_eq!(of("2,3,30,31").region, ["661005", "Jaw region"]);
        assert_eq!(of("14,15").region, ["70925003", "Maxilla"]);
        assert_eq!(of("24,25").region, ["91609006", "Mandible"]);
        assert_eq!((of("E,F").side, of("E,F").orientation), ("B", ['L', 'F']));
        assert_eq!(of("A,B,S,T").orientation, ['A', 'F']);
        assert_eq!(of("I,J,K,L").orientation, ['P', 'F']);
        for (teeth, degrees) in [("5,6", 0), ("3,14", 0), ("8,9", 45)] {
            assert!(matches!(Anatomy::of(&slot(teeth, degrees), false), Err(NotWritten::Place(_))), "{teeth}");
        }
    }
}
