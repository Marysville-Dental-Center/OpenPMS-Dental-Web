// SPDX-License-Identifier: AGPL-3.0-or-later
//! Three papers with invented content, to lay over what the Windows app prints: a statement, a claim form and a label.
//!
//! The places are those of the layouts that come with the public Windows app: `Statement.xml`, `ClaimFormADA 2024.xml` and
//! `LabelPatientMail.xml`. Of the claim form only the fields' places are here and no picture of the form, as that isn't ours to give away; the Windows app
//! has none either. People, addresses, codes and services are made up.

use crate::{
    claim::{ClaimField, ClaimForm},
    layout::{Align, Color, Column, Content, Field, Font, Grid, Growth, Layout, Prescribed, Row},
};

const DARK_RED: Color = Color(139, 0, 0);
const LIGHT_GRAY: Color = Color(211, 211, 211);
/// How many visits each of the two patients of the statement had. Enough for a second page.
const VISITS: [usize; 2] = [14, 16];

fn text(place: [i32; 4], font: Font, align: Align, text: &str) -> Field {
    let [x, y, width, height] = place;
    Field {
        x,
        y,
        width,
        height,
        growth: Growth::None,
        content: Content::Text { text: text.to_owned(), font, align, color: Color::BLACK, whole: None },
    }
}

fn growing(growth: Growth, field: Field) -> Field {
    Field { growth, ..field }
}

fn colored(color: Color, mut field: Field) -> Field {
    if let Content::Text { color: old, .. } = &mut field.content {
        *old = color;
    }
    field
}

fn line(x: i32, y: i32, width: i32, color: Color) -> Field {
    Field { x, y, width, height: 0, growth: Growth::None, content: Content::Line(color) }
}

fn grid(place: [i32; 4], grid: Grid) -> Field {
    let [x, y, width, height] = place;
    Field { x, y, width, height, growth: Growth::DownGlobal, content: Content::Grid(grid) }
}

fn columns(columns: &[(&str, i32, Align)]) -> Vec<Column> {
    columns.iter().map(|(heading, width, align)| Column { heading: (*heading).to_owned(), width: *width, align: *align }).collect()
}

fn row(title: Option<&str>, cells: &[&str]) -> Row {
    Row { title: title.map(str::to_owned), cells: cells.iter().map(|cell| (*cell).to_owned()).collect(), ..Row::default() }
}

/// A label with a name and an address, 3.46 by 1.08 inches.
pub fn label(name: &str, address: &str, city: &str) -> Layout {
    let font = || Font::new("Microsoft Sans Serif", 12.0);
    Layout {
        width: 346,
        height: 108,
        one_page: true,
        landscape: true,
        may_cut: false,
        prescribed: Prescribed::No,
        fields: vec![
            text([25, 10, 300, 19], font(), Align::Left, name),
            growing(Growth::DownLocal, text([25, 29, 300, 19], font(), Align::Left, address)),
            text([25, 48, 300, 19], font(), Align::Left, city),
        ],
    }
}

/// The label of an invented patient whose address has two lines.
pub fn sample_label() -> Layout {
    label("José Åke Muster", "12 Invented Lane\r\nApt 3", "Exampleton, XX 00000")
}

/// The statement of an invented family.
pub fn statement() -> Layout {
    let small = || Font::new("Arial", 8.0);
    let usual = || Font::new("Arial", 9.0);
    let larger = || Font::new("Arial", 10.0);
    let note = "Thank you for your visit. This note is invented and long enough to need more than one line, so that the lines of the \
                statement can be compared with those of the Windows app, word by word, and so that what stands below has to make room for it.";
    let words = |x, y, width, words| text([x, y, width, 14], small(), Align::Left, words);
    let below = |place, font, note| growing(Growth::DownGlobal, text(place, font, Align::Left, note));
    let plan = || grid([170, 576, 510, 49], Grid { may_vanish: true, ..Grid::default() });
    let old_plan = Field { y: 506, ..plan() };
    let fields = vec![
        words(445, 315, 42, "NAME"),
        line(566, 201, 200, Color::BLACK),
        words(445, 190, 125, "CREDIT CARD TYPE"),
        grid([445, 120, 321, 31], enclosed()),
        text([310, 102, 230, 13], usual(), Align::Center, "Account Number 912"),
        text([310, 88, 230, 13], usual(), Align::Center, "12/31/2026"),
        growing(
            Growth::DownLocal,
            text([40, 75, 250, 80], larger(), Align::Left, "Example Dental\r\n1 Example Avenue\r\nExampleton, XX 00000\r\n(555) 555-0100"),
        ),
        line(573, 301, 193, Color::BLACK),
        line(488, 326, 278, Color::BLACK),
        below([50, 703, 725, 14], usual(), note),
        text([705, 405, 80, 14], usual(), Align::Right, "120.00"),
        below([50, 688, 725, 14], usual(), "Maria: Monday, January 11, 2027, 9:00 AM"),
        grid([65, 646, 720, 31], account()),
        old_plan,
        colored(DARK_RED, below([50, 495, 725, 14], Font::bold("Arial", 10.0), "An invented note in bold")),
        text([705, 420, 80, 14], Font::bold("Arial", 9.0), Align::Right, "1,084.50"),
        text([554, 420, 150, 14], Font::bold("Arial", 9.0), Align::Right, "Balance:"),
        text([554, 405, 150, 14], usual(), Align::Right, "- Ins Est:"),
        words(445, 340, 80, "SIGNATURE"),
        grid([60, 444, 650, 31], aging()),
        text([705, 390, 80, 14], usual(), Align::Right, "1,204.50"),
        text([554, 390, 150, 14], usual(), Align::Right, "Total:"),
        colored(
            LIGHT_GRAY,
            text([225, 365, 400, 10], Font::new("Arial", 6.0), Align::Left, "PLEASE DETACH AND RETURN THE UPPER PORTION WITH YOUR PAYMENT"),
        ),
        line(0, 359, 850, LIGHT_GRAY),
        line(521, 351, 245, Color::BLACK),
        text([310, 65, 230, 22], Font::bold("Arial", 15.0), Align::Center, "STATEMENT"),
        words(445, 215, 12, "#"),
        words(445, 240, 75, "3 DIGIT CSV"),
        text([85, 244, 250, 115], larger(), Align::Left, "Jordan Muster\r\n12 Invented Lane\r\nApt 3\r\nExampleton, XX 00000"),
        line(521, 251, 245, Color::BLACK),
        words(445, 265, 59, "EXPIRES"),
        line(505, 276, 261, Color::BLACK),
        words(445, 290, 127, "AMOUNT APPROVED"),
        line(458, 226, 308, Color::BLACK),
        plan(),
    ];
    Layout { width: 850, height: 1100, one_page: false, landscape: false, may_cut: false, prescribed: Prescribed::No, fields }
}

fn enclosed() -> Grid {
    Grid {
        columns: columns(&[("Amount Due", 107, Align::Center), ("Date Due", 107, Align::Center), ("Amount Enclosed", 107, Align::Left)]),
        rows: vec![row(None, &["1,084.50", "01/30/2027", ""])],
        ..Grid::default()
    }
}

fn aging() -> Grid {
    Grid {
        columns: columns(&[("0-30", 75, Align::Center), ("31-60", 75, Align::Center), ("61-90", 75, Align::Center), ("over 90", 75, Align::Center)]),
        rows: vec![row(None, &["1,204.50", "0.00", "0.00", "0.00"])],
        ..Grid::default()
    }
}

fn account() -> Grid {
    let mut rows = Vec::new();
    for (patient, visits) in ["Maria Muster", "José Åke Muster"].into_iter().zip(VISITS) {
        let first = patient.split(' ').next().unwrap_or_default();
        for visit in 1..=visits {
            let date = format!("12/{visit:02}/2026");
            let service = if visit % 5 == 0 {
                format!("Invented service number {visit} with a description that is longer than its column and goes on below")
            } else {
                format!("Invented service number {visit}")
            };
            let (charge, balance) = (format!("{visit}0.50"), format!("{}.00", visit * 10));
            let title = (visit == 1).then_some(patient);
            rows.push(row(title, &[&date, first, &format!("X{visit:04}"), "14", &service, &charge, "", &balance]));
        }
    }
    Grid {
        columns: columns(&[
            ("Date", 75, Align::Left),
            ("Patient", 100, Align::Left),
            ("Code", 45, Align::Left),
            ("Tooth", 45, Align::Left),
            ("Description", 275, Align::Left),
            ("Charges", 60, Align::Right),
            ("Credits", 60, Align::Right),
            ("Balance", 60, Align::Right),
        ]),
        rows,
        ..Grid::default()
    }
}

/// A claim form and the one page that is filled into it.
pub fn claim() -> (ClaimForm, Vec<Vec<String>>) {
    let fields = CLAIM
        .iter()
        .map(|(name, [x, y, width, height], _)| ClaimField {
            name: (*name).to_owned(),
            x: f64::from(*x),
            y: f64::from(*y),
            width: f64::from(*width),
            height: f64::from(*height),
        })
        .collect();
    let form = ClaimForm { font: Font::new("Arial", 9.0), offset_x: 0.0, offset_y: 0.0, width: 850.0, height: 1100.0, pictures: Vec::new(), fields };
    (form, vec![CLAIM.iter().map(|(_, _, value)| (*value).to_owned()).collect()])
}

/// Name, place (from the left, from the top, width, height) and invented value.
const CLAIM: [(&str, [i32; 4], &str); 79] = [
    ("IsStandardClaim", [34, 74, 0, 0], "X"),
    ("SubscrLastFirst", [445, 136, 350, 14], "Muster, Maria"),
    ("PriInsCarrierName", [32, 146, 350, 14], "Example Dental Plan"),
    ("SubscrAddress", [445, 152, 350, 14], "12 Invented Lane"),
    ("PriInsAddress", [32, 162, 350, 14], "100 Sample Street"),
    ("SubscrCity", [445, 184, 185, 14], "Exampleton"),
    ("SubscrST", [643, 184, 40, 14], "XX"),
    ("SubscrZip", [695, 184, 100, 14], "00000"),
    ("PriInsCity", [32, 194, 185, 14], "Exampleton"),
    ("PriInsST", [230, 194, 40, 14], "XX"),
    ("PriInsZip", [282, 194, 100, 14], "00000"),
    ("PriInsElectID", [77, 218, 167, 14], "00000"),
    ("SubscrDOB", [445, 218, 90, 14], "01/02/1980"),
    ("SubscrIsFemale", [596, 218, 0, 0], "X"),
    ("SubscrID", [662, 218, 167, 14], "XYZ000123"),
    ("GroupNum", [445, 251, 114, 14], "G-000"),
    ("EmployerName", [579, 251, 250, 14], "Example Works"),
    ("RelatIsChild", [554, 303, 0, 0], "X"),
    ("PatientLastFirst", [445, 337, 350, 14], "Muster, José Åke"),
    ("PatientAddress", [445, 353, 350, 14], "12 Invented Lane"),
    ("PatientCity", [445, 385, 185, 14], "Exampleton"),
    ("PatientST", [642, 385, 40, 14], "XX"),
    ("PatientZip", [695, 385, 100, 14], "00000"),
    ("PatientDOB", [445, 418, 90, 14], "03/04/2012"),
    ("PatientPatNum", [662, 418, 167, 14], "912"),
    ("PatientIsMale", [574, 419, 0, 0], "X"),
    ("P1Date", [35, 484, 90, 14], "12/31/2026"),
    ("P1Code", [381, 484, 58, 14], "X0001"),
    ("P1UnitQty", [491, 484, 28, 14], "1"),
    ("P1Description", [521, 484, 239, 14], "Invented service one"),
    ("P1Fee", [829, 484, 68, 14], "85.00"),
    ("P2Date", [35, 500, 90, 14], "12/31/2026"),
    ("P2ToothNumber", [202, 500, 117, 14], "14"),
    ("P2Surface", [321, 500, 58, 14], "MO"),
    ("P2Code", [381, 500, 58, 14], "X0002"),
    ("P2UnitQty", [491, 500, 28, 14], "1"),
    ("P2Description", [521, 500, 239, 14], "Invented service two"),
    ("P2Fee", [829, 500, 68, 14], "210.50"),
    ("P3Date", [35, 517, 90, 14], "12/31/2026"),
    ("P3ToothNumber", [202, 517, 117, 14], "3"),
    ("P3Surface", [321, 517, 58, 14], "B"),
    ("P3Code", [381, 517, 58, 14], "X0003"),
    ("P3UnitQty", [491, 517, 28, 14], "1"),
    ("P3Description", [521, 517, 239, 14], "Invented service with a name that is much too long for its box"),
    ("P3Fee", [829, 517, 68, 14], "939.00"),
    ("Miss1", [35, 668, 0, 0], "X"),
    ("Miss16", [334, 668, 0, 0], "X"),
    ("Miss32", [35, 685, 0, 0], "X"),
    ("TotalFee", [829, 685, 68, 14], "1234.50"),
    (
        "Remarks",
        [86, 702, 743, 25],
        "Invented remark for the claim form. It is long enough to need a second line in its field, and everything in it is made up so that the line break can be looked at.",
    ),
    ("PlaceNumericCode", [511, 745, 27, 14], "11"),
    ("IsNotOrtho", [443, 791, 0, 0], "X"),
    ("PatientRelease", [39, 800, 240, 14], "Signature on file"),
    ("PatientReleaseDate", [306, 800, 90, 14], "12/31/2026"),
    ("IsNotReplacementProsth", [533, 823, 0, 0], "X"),
    ("PatientAssignment", [39, 862, 240, 14], "Signature on file"),
    ("PatientAssignmentDate", [306, 862, 90, 14], "12/31/2026"),
    ("TreatingDentistSignature", [429, 926, 245, 14], "Dana Example, DDS"),
    ("TreatingDentistSigDate", [707, 926, 90, 14], "12/31/2026"),
    ("BillingDentist", [34, 937, 350, 14], "Example Dental"),
    ("PayToDentistAddress", [34, 953, 350, 14], "1 Example Avenue"),
    ("TreatingDentistLicense", [701, 970, 128, 14], "DE000"),
    ("TreatingDentistNPI", [450, 972, 168, 14], "0000000000"),
    ("PayToDentistCity", [34, 985, 185, 14], "Exampleton"),
    ("PayToDentistST", [231, 985, 40, 14], "XX"),
    ("PayToDentistZip", [284, 985, 100, 14], "00000"),
    ("TreatingDentistAddress", [437, 1008, 350, 14], "1 Example Avenue"),
    ("BillingDentistNPI", [35, 1024, 111, 14], "0000000000"),
    ("BillingDentistLicenseNum", [166, 1024, 109, 14], "DE000"),
    ("BillingDentistSSNorTIN", [295, 1024, 114, 14], "000000000"),
    ("TreatingDentistCity", [437, 1024, 185, 14], "Exampleton"),
    ("TreatingDentistST", [634, 1024, 40, 14], "XX"),
    ("TreatingDentistZip", [686, 1024, 100, 14], "00000"),
    ("TreatingDentistPh123", [480, 1046, 30, 14], "555"),
    ("TreatingDentistPh456", [519, 1046, 30, 14], "555"),
    ("TreatingDentistPh78910", [558, 1046, 40, 14], "0100"),
    ("BillingDentistPh123", [82, 1047, 30, 14], "555"),
    ("BillingDentistPh456", [124, 1047, 30, 14], "555"),
    ("BillingDentistPh78910", [162, 1047, 50, 14], "0100"),
];
