// SPDX-License-Identifier: AGPL-3.0-or-later
//! What the API has filled in, as `crates/paper` takes it. What can't be drawn yet is refused by its name: a paper that lacks something without a word would be
//! sent.

mod own;
mod typed;
mod whole;

use super::{
    deposit::{cents, day, money},
    pictures::{Pictures, Wanted},
    unable,
};
use crate::refusal::Refusal;
use paper::{Align, Area, ClaimField, ClaimForm, Color, Column, Content, Field, Font, Grid, Growth, Layout, Prescribed, Row, Whole};
use serde::Deserialize;
pub use typed::{SignedBy, Typed};
pub use whole::LABEL_CITY;
use whole::{About, drugs_of, rooms_of, used, whole_of};

/// Pictures of forms that the Windows app doesn't draw either, as they are bought with the form printed on them (`ClaimFormItems.IsUnshippedBackground`).
const PREPRINTED: [&str; 7] =
    ["ADA2006.gif", "ADA2012.gif", "ADA2012_J430D.gif", "ADA2018_J432.gif", "ADA2019_J430.gif", "ADA2024_J430.gif", "DC-217.gif"];

/// One that is built into the Windows app, and that no server has.
const BUILT_IN_FORM: &str = "1500_02_12.gif";

/// A form, and for each page a text for each of its fields.
pub type FilledClaim = (ClaimForm, Vec<Vec<String>>);

/// The answer of `fillClaimForms`.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct ClaimForms {
    forms: Vec<Form>,
    claims: Vec<Claim>,
    refused: Vec<Refused>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Form {
    claim_form_num: i64,
    font_name: String,
    font_size: f64,
    print_images: bool,
    offset_x: i32,
    offset_y: i32,
    width: i32,
    height: i32,
    items: Vec<Item>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Item {
    #[serde(default)]
    format_string: String,
    #[serde(default)]
    image_file_name: String,
    #[serde(default)]
    field_name: String,
    x_pos: f64,
    y_pos: f64,
    width: f64,
    height: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Claim {
    #[serde(default)]
    claim_num: i64,
    claim_form_num: Option<i64>,
    pages: Vec<Vec<String>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Refused {
    claim_num: i64,
    reason: String,
}

impl ClaimForms {
    /// Each claim: its number, its form, and the texts of its pages.
    pub fn papers(self, pictures: &Pictures) -> Result<Vec<(i64, FilledClaim)>, Refusal> {
        if let Some(Refused { claim_num, reason }) = self.refused.into_iter().next() {
            let title = match reason.as_str() {
                "no_claim_form" => "This claim has no claim form, and neither has its plan.",
                "patient_gone" => "The patient of this claim isn't there any more.",
                _ => "This claim isn't there any more.",
            };
            return Err(unable("claim_not_filled", title).with("ClaimNum", Some(claim_num)).with("Reason", Some(reason)));
        }
        let forms = &self.forms;
        let paper = |claim: Claim| {
            let form = forms.iter().find(|form| Some(form.claim_form_num) == claim.claim_form_num);
            let form = form.ok_or_else(|| unable("paper_layout", "The form of this claim didn't come with it."))?;
            Ok((claim.claim_num, (form.paper(pictures)?, claim.pages)))
        };
        self.claims.into_iter().map(paper).collect()
    }

    /// What the forms want to show.
    pub fn pictures(&self) -> Result<Vec<Wanted>, Refusal> {
        let each: Vec<Vec<Wanted>> = self.forms.iter().map(Form::pictures).collect::<Result<_, _>>()?;
        Ok(each.concat())
    }
}

impl Form {
    /// The form with its items' names in place of their texts, for who sets it up. Fixed words stand as they are.
    pub fn preview(&self, pictures: &Pictures) -> Result<FilledClaim, Refusal> {
        let text = |item: &Item| match item.field_name.as_str() {
            _ if !item.image_file_name.is_empty() => String::new(),
            "FixedText" => item.format_string.clone(),
            name => name.to_owned(),
        };
        Ok((self.paper(pictures)?, vec![self.items.iter().map(text).collect()]))
    }

    /// The form to be filled in by hand: its pictures, and no text at all, as the Windows app prints it.
    pub fn blank(&self, pictures: &Pictures) -> Result<FilledClaim, Refusal> {
        Ok((self.paper(pictures)?, vec![vec![String::new(); self.items.len()]]))
    }

    /// The items whose picture is printed.
    fn drawn(&self) -> impl Iterator<Item = &Item> {
        let is_drawn = |item: &&Item| self.print_images && !item.image_file_name.is_empty() && !PREPRINTED.contains(&item.image_file_name.as_str());
        self.items.iter().filter(is_drawn)
    }

    /// What it wants to show. Refused: one that only the Windows app has or can draw.
    pub fn pictures(&self) -> Result<Vec<Wanted>, Refusal> {
        let wanted = |item: &Item| {
            let name = &item.image_file_name;
            if name == BUILT_IN_FORM {
                return Err(unable(
                    "paper_picture",
                    "The picture of this claim form is built into the Windows app, which can print it. The web app can't.",
                ));
            }
            if matches!(ending(name).as_str(), "emf" | "wmf") {
                let title = "The picture of this claim form is a drawing (.emf or .wmf), which the web app can't print. The Windows app can.";
                return Err(unable("paper_picture", title));
            }
            Ok(Wanted::ClaimForm(name.clone()))
        };
        self.drawn().map(wanted).collect()
    }

    fn paper(&self, found: &Pictures) -> Result<ClaimForm, Refusal> {
        let mut pictures = Vec::new();
        for item in self.drawn().filter(|_| !found.are_left_out) {
            let wanted = Wanted::ClaimForm(item.image_file_name.clone());
            // The Windows app prints without it, for paper that has the form on it. Nobody here knows what paper is in the printer, so a person says it.
            let gone = || unable("paper_picture", "The picture of this claim form isn't in the practice's store.");
            let picture = found.found.get(&wanted).cloned().flatten().ok_or_else(gone)?;
            let size = size_on_form(item, picture.size(), found.per_inch.get(&wanted).copied());
            let (width, height) = size.ok_or_else(|| {
                unable(
                    "paper_picture",
                    "The picture of this claim form doesn't say in a way that the web app reads how large it is on paper. Saved as a PNG it does.",
                )
            })?;
            pictures.push((Area { x: item.x_pos, y: item.y_pos, width, height }, picture));
        }
        // The text of a picture's item is empty, so it draws nothing.
        let fields = self.items.iter().map(|item| ClaimField {
            name: item.field_name.clone(),
            x: item.x_pos,
            y: item.y_pos,
            width: item.width,
            height: item.height,
        });
        Ok(ClaimForm {
            font: Font::new(&self.font_name, self.font_size),
            offset_x: self.offset_x.into(),
            offset_y: self.offset_y.into(),
            width: self.width.into(),
            height: self.height.into(),
            pictures,
            fields: fields.collect(),
        })
    }
}

/// The ending of a file's name, in small letters.
fn ending(name: &str) -> String {
    name.rsplit_once('.').map(|(_, ending)| ending.to_ascii_lowercase()).unwrap_or_default()
}

/// How large a picture stands on a claim form, in hundredths of an inch, as `ClaimFormBackground.GetSize` of the Windows app has it: by its name a `.gif` fills
/// its item, and any other is as large as its points to an inch make it, in whole units.
fn size_on_form(item: &Item, (width, height): (u32, u32), per_inch: Option<[f32; 2]>) -> Option<(f64, f64)> {
    if ending(&item.image_file_name) == "gif" {
        return Some((item.width, item.height));
    }
    let [right, down] = per_inch?;
    let side = |points: u32, per_inch: f32| f64::from((points as f32 / per_inch * 100.0).trunc());
    Some((side(width, right), side(height, down)))
}

/// The answer of `fillSheet`.
#[derive(Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct FilledSheet {
    sheet: Sheet,
    fields: Vec<Filled>,
    #[serde(default)]
    grids: Vec<ProcedureGrid>,
    #[serde(default)]
    treat_plan_grids: Vec<PlanGrid>,
    #[serde(default)]
    treat_plan_signatures: Vec<Signature>,
    /// Only of a sheet that is stored.
    #[serde(default)]
    signatures: Vec<Signature>,
}

#[derive(Clone, Default, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Sheet {
    pub sheet_type: String,
    pub width: i32,
    pub height: i32,
    pub is_landscape: bool,
    #[serde(default)]
    pub font_name: String,
    #[serde(default)]
    pub pat_num: Option<i64>,
    #[serde(default)]
    pub clinic_num: Option<i64>,
    #[serde(default)]
    pub sheet_num: Option<i64>,
    #[serde(default)]
    pub doc_num: Option<i64>,
    #[serde(default)]
    pub is_deleted: bool,
    #[serde(default)]
    pub date_time_sheet: Option<String>,
}

/// Of `getPatient`.
#[derive(Clone, Default, Deserialize)]
#[serde(default, rename_all = "PascalCase")]
pub struct Person {
    pub f_name: String,
    pub middle_i: String,
    pub l_name: String,
}

#[derive(Clone, Default, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub struct Filled {
    pub field_type: String,
    #[serde(default)]
    pub field_name: String,
    #[serde(default)]
    pub field_value: String,
    #[serde(default)]
    pub font_size: f64,
    #[serde(default)]
    pub font_name: String,
    #[serde(default)]
    pub font_is_bold: bool,
    pub x_pos: i32,
    pub y_pos: i32,
    pub width: i32,
    pub height: i32,
    #[serde(default)]
    pub growth_behavior: String,
    #[serde(default)]
    pub text_align: String,
    #[serde(default)]
    pub item_color: i32,
    /// Of a stored sheet, as the two below.
    #[serde(default)]
    pub sheet_field_num: Option<i64>,
    #[serde(default)]
    pub date_time_sig: Option<String>,
    #[serde(default)]
    pub user_signed: Option<i64>,
    #[serde(default)]
    pub reportable_name: String,
    #[serde(default)]
    pub ui_label_mobile: String,
    /// Of a layout: for which language the field is. Blank: for all that have none of their own.
    #[serde(default)]
    pub language: String,
    /// Of a box for a signature: it takes an electronic one, and only providers sign there.
    #[serde(default)]
    pub can_electronically_sign: bool,
    #[serde(default)]
    pub is_sig_prov_restricted: bool,
    /// Nobody may change its text in the sheet.
    #[serde(default)]
    pub is_locked: bool,
    /// Of a person's name what may stand in its place where it has no room (`FilledSheet::know`).
    #[serde(skip)]
    pub shorter: Vec<String>,
    /// It has been looked up who the patient is, also if nobody was found.
    #[serde(skip)]
    pub is_looked_up: bool,
    /// The patient's last name stands in it.
    #[serde(skip)]
    pub has_last_name: bool,
    /// It is drawn for who sets up the layout.
    #[serde(skip)]
    pub is_preview: bool,
}

/// A table of chosen or completed procedures.
#[derive(Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct ProcedureGrid {
    field_name: String,
    rows: Vec<Procedure>,
}

#[derive(Clone, Default, Deserialize)]
#[serde(default, rename_all = "PascalCase")]
struct Procedure {
    proc_date: Option<String>,
    prov_abbr: String,
    proc_code: String,
    descript: String,
    tooth_num: String,
    surf: String,
    proc_fee: f64,
    note: String,
}

impl Procedure {
    fn chosen(&self) -> Vec<String> {
        [&self.proc_code, &self.descript, &self.tooth_num, &self.surf].map(Clone::clone).into()
    }

    /// The fee with its sign, one below zero in brackets, as the Windows app writes it.
    fn chosen_with_fee(&self) -> Vec<String> {
        let fee = format!("${}", money(cents(self.proc_fee.abs()), true));
        let mut cells = self.chosen();
        cells.push(if self.proc_fee < 0.0 { format!("({fee})") } else { fee });
        cells
    }

    fn completed(&self) -> Vec<String> {
        let words = [&self.prov_abbr, &self.proc_code, &self.tooth_num, &self.surf, &self.descript, &self.note].map(Clone::clone);
        [day(self.proc_date.as_deref())].into_iter().chain(words).collect()
    }
}

/// What stands in the cells of a row.
type Cells = fn(&Procedure) -> Vec<String>;

impl ProcedureGrid {
    /// With the columns of `SheetUtil.GetGridColumnsAvailable`. None: another table than these.
    fn paper(&self) -> Option<Grid> {
        const CHOSEN: [(&str, i32); 5] = [("Code", 65), ("Description", 440), ("Th", 30), ("Surf", 40), ("Fee", 65)];
        const COMPLETED: [(&str, i32); 7] =
            [("Date", 65), ("Prov", 70), ("Proc Code", 90), ("Tth", 25), ("Surf", 35), ("Description", 200), ("Note", 200)];
        let (columns, cells): (&[(&str, i32)], Cells) = match self.field_name.as_str() {
            "ProcsWithFee" => (&CHOSEN, Procedure::chosen_with_fee),
            "ProcsNoFee" => (&CHOSEN[..4], Procedure::chosen),
            "ReferralLetterProceduresCompleted" => (&COMPLETED, Procedure::completed),
            _ => return None,
        };
        let column = |(heading, width): &(&str, i32)| Column { heading: (*heading).into(), width: *width, align: Align::Left };
        let rows = self.rows.iter().map(|one| Row { cells: cells(one), ..Row::default() });
        Some(Grid { columns: columns.iter().map(column).collect(), rows: rows.collect(), ..Grid::default() })
    }
}

/// A table of a treatment plan, in words.
#[derive(Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct PlanGrid {
    field_name: String,
    title: String,
    columns: Vec<PlanColumn>,
    rows: Vec<PlanRow>,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct PlanColumn {
    text: String,
    column_width: i32,
    is_right: bool,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct PlanRow {
    kind: String,
    color: i32,
    cells: Vec<String>,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Signature {
    /// Of a treatment plan.
    #[serde(default)]
    r#box: String,
    /// Of a stored sheet.
    #[serde(default)]
    sheet_field_num: Option<i64>,
    is_signed: bool,
    valid: Option<bool>,
    #[serde(default)]
    strokes: Option<Vec<Vec<(f64, f64)>>>,
    #[serde(default)]
    box_width: f64,
    #[serde(default)]
    box_height: f64,
    #[serde(default)]
    text: Option<String>,
    /// The name of the user who signed it; empty when that user is gone. None: an older server, which doesn't say it.
    #[serde(default)]
    signed_by: Option<String>,
    /// A name that was typed in a web form.
    #[serde(default)]
    is_typed_in_web_forms: bool,
}

/// 0 is no color, which counts as black.
pub fn color_of(argb: i32) -> Color {
    let [_, red, green, blue] = argb.to_be_bytes();
    Color(red, green, blue)
}

/// A picture inside the Windows app, which no store has.
const BUILT_IN: &str = "Patient Info.gif";

fn not_drawn(what: &str) -> Refusal {
    unable("paper_picture", &format!("This layout has {what}, which the web app can't print yet. The Windows app can."))
}

impl FilledSheet {
    /// One that is filled here.
    pub fn new(sheet: Sheet, fields: Vec<Filled>) -> Self {
        Self { sheet, fields, grids: Vec::new(), treat_plan_grids: Vec::new(), treat_plan_signatures: Vec::new(), signatures: Vec::new() }
    }

    /// The text of a field. In a built-in layout a static text has its own words as a name.
    #[cfg(test)]
    pub fn value(&self, name: &str) -> Option<String> {
        self.fields.iter().find(|field| field.field_name == name).map(|field| field.field_value.clone())
    }

    /// The pictures that its fields name.
    pub fn pictures(&self) -> Vec<Wanted> {
        self.fields.iter().filter_map(Filled::picture).collect()
    }

    fn has_special(&self, name: &str) -> bool {
        self.fields.iter().any(|field| field.field_type == "Special" && field.field_name == name)
    }

    pub fn has_tooth_chart(&self) -> bool {
        self.has_special("toothChart")
    }

    pub fn has_legend(&self) -> bool {
        self.has_special("toothChartLegend")
    }

    /// Whose sheet it is, if it is a patient's.
    pub fn patient(&self) -> Option<i64> {
        self.sheet.pat_num.filter(|number| *number > 0)
    }

    /// Who the patient is, or nobody: where that name has no room, titles and middle names give way, and fixed words with it in them are seen to be a name.
    pub fn know(&mut self, person: &Person) {
        let last = person.l_name.trim();
        for field in &mut self.fields {
            field.is_looked_up = true;
            field.has_last_name = !last.is_empty() && field.field_value.contains(last);
            field.shorter = whole::shorter_of(field, person, &self.sheet.sheet_type);
        }
    }

    /// A built-in prescription by its name: an older API has less room for the directions.
    pub fn put_in_place(&mut self, built_in: &str) {
        own::put_in_place(&mut self.fields, built_in);
    }

    pub fn kind(&self) -> &str {
        &self.sheet.sheet_type
    }

    /// Of a stored sheet.
    pub fn number(&self) -> Option<i64> {
        self.sheet.sheet_num
    }

    pub fn is_deleted(&self) -> bool {
        self.sheet.is_deleted
    }

    /// The PDF that was made of it. Then the Windows app shows that one.
    pub fn filed_as(&self) -> Option<i64> {
        self.sheet.doc_num.filter(|number| *number > 0)
    }

    pub fn clinic(&self) -> i64 {
        self.sheet.clinic_num.unwrap_or(0)
    }

    /// `may_cut`: somebody was asked and wants it also where texts are cut.
    pub fn layout(self, pictures: &Pictures, may_cut: bool) -> Result<Layout, Refusal> {
        let Self { sheet, fields, grids, mut treat_plan_grids, treat_plan_signatures, signatures } = self;
        // `Sheet.WidthPage` and `Sheet.HeightPage`.
        let (width, height) = if sheet.is_landscape { (sheet.height, sheet.width) } else { (sheet.width, sheet.height) };
        // `Sheets.SheetTypeIsSinglePage`, of the kinds that are filled.
        let one_page =
            ["LabelPatient", "LabelCarrier", "LabelReferral", "LabelAppointment", "Rx", "DepositSlip", "Check"].contains(&sheet.sheet_type.as_str());
        // Then what is on its page is what was signed.
        let is_signed =
            signatures.iter().any(|one| one.is_signed) || fields.iter().any(|field| field.field_type == "SigBox" && field.field_value.len() > 1);
        let of = if fields.iter().any(|field| field.is_preview) { Vec::new() } else { rooms_of(&fields, &sheet.sheet_type) };
        let used = used(&fields, &of, &sheet.sheet_type);
        let drugs = drugs_of(&fields, &sheet.sheet_type);
        let is_to_sign = fields.iter().any(|field| field.field_type == "SigBox");
        let is_preview = fields.iter().any(|field| field.is_preview);
        let mut drawn = Vec::with_capacity(fields.len());
        for (place, field) in fields.into_iter().enumerate().filter(|(place, _)| used[*place]) {
            let content = match field.field_type.as_str() {
                "Grid" => {
                    let name = &field.field_name;
                    let of_plan =
                        treat_plan_grids.iter().position(|grid| grid.field_name == *name).map(|at| treat_plan_grids.swap_remove(at).paper());
                    let of_procedures = || grids.iter().find(|grid| grid.field_name == *name).and_then(ProcedureGrid::paper);
                    Some(Content::Grid(of_plan.or_else(of_procedures).ok_or_else(|| not_drawn("a table of an unknown kind"))?))
                }
                "SigBox" | "SigBoxPractice" => {
                    let name = if field.field_type == "SigBox" { "Patient" } else { "Practice" };
                    let mut parts = Vec::new();
                    if let Some(signature) =
                        signatures.iter().find(|one| one.sheet_field_num.is_some() && one.sheet_field_num == field.sheet_field_num)
                    {
                        parts = signature.signed(&field, &sheet.font_name)?;
                    }
                    match signatures.iter().chain(&treat_plan_signatures).find(|one| one.is_of(&field, name)) {
                        Some(signature) => parts.extend(signature.paper(&field)?),
                        None if field.is_preview => parts.extend(field.outlined()),
                        // A new sheet isn't signed yet.
                        None if field.field_value.is_empty() => {}
                        None => return Err(not_drawn("a signature")),
                    }
                    // Also an empty one is there, as it goes to the next page when it has no room.
                    Some(Content::Signature(parts))
                }
                "Image" | "PatImage" if pictures.lacks(field.picture()) && (is_signed || field.field_type == "PatImage") => {
                    drawn.extend(field.missing());
                    None
                }
                "Image" | "PatImage" | "Special" => field.shown(pictures)?,
                _ => field.paper(&sheet.font_name, &sheet.sheet_type, About { drug: drugs[place].as_deref(), is_to_sign })?,
            };
            drawn.extend(content.map(|content| field.at(content)));
        }
        let prescribed = match sheet.sheet_type.as_str() {
            "Rx" if !is_preview => Prescribed::One,
            "RxMulti" if !is_preview => Prescribed::Several,
            _ => Prescribed::No,
        };
        Ok(Layout { width, height, one_page, landscape: sheet.is_landscape, may_cut, prescribed, fields: drawn })
    }
}

impl Filled {
    /// The field as who sets up the layout sees it: its name where a text will stand, and a frame with its name for what comes only with a patient.
    pub fn preview(self) -> Vec<Self> {
        let field = Self { is_preview: true, ..self };
        field.previewed()
    }

    fn previewed(self) -> Vec<Self> {
        let name = if self.field_name.is_empty() { self.field_type.clone() } else { self.field_name.clone() };
        match self.field_type.as_str() {
            "OutputText" | "InputField" => vec![Self { field_value: name, ..self }],
            "CheckBox" => vec![Self { field_value: "X".into(), ..self }],
            "StaticText" | "Line" | "Rectangle" | "Image" | "Drawing" => vec![self],
            "SigBox" | "SigBoxPractice" => vec![Self { growth_behavior: String::new(), ..self }],
            "Parameter" | "MobileHeader" | "MobileStaticText" => Vec::new(),
            _ => {
                let frame = Self { field_type: "Rectangle".into(), growth_behavior: String::new(), item_color: 0, ..self.clone() };
                let words = Self {
                    field_type: "StaticText".into(),
                    field_value: name,
                    font_name: "Arial".into(),
                    font_size: 8.0,
                    growth_behavior: String::new(),
                    x_pos: self.x_pos + 2,
                    y_pos: self.y_pos + 2,
                    ..self
                };
                vec![frame, words]
            }
        }
    }

    /// In the box for a signature: its edge, and what it is.
    fn outlined(&self) -> [Field; 2] {
        let name = if self.field_name.is_empty() { &self.field_type } else { &self.field_name };
        let words = Content::Text { text: name.clone(), font: Font::new("Arial", 8.0), align: Align::Left, color: Color::BLACK, whole: None };
        [
            Field { x: 0, y: 0, width: self.width, height: self.height, growth: Growth::None, content: Content::Rectangle(Color::BLACK) },
            Field { x: 2, y: 2, width: self.width, height: self.height, growth: Growth::None, content: words },
        ]
    }

    /// In the place of a picture that isn't in the store any more, or is damaged (`SheetDrawingJob.DrawFieldPicture`). Otherwise nobody could tell from the page. A
    /// logo on a sheet that nobody has signed just leaves its place empty.
    fn missing(&self) -> [Field; 2] {
        let words = Content::Text {
            text: "This picture is missing.".into(),
            font: Font::new("Arial", 8.25),
            align: Align::Left,
            color: Color::BLACK,
            whole: None,
        };
        let place = |inside: i32, content| Field {
            x: self.x_pos + inside,
            y: self.y_pos + inside,
            width: (self.width - 2 * inside).max(1),
            height: (self.height - 2 * inside).max(1),
            growth: Growth::None,
            content,
        };
        [place(0, Content::Rectangle(Color::BLACK)), place(2, words)]
    }

    /// What it shows; None: nothing.
    fn paper(&self, sheet_font: &str, kind: &str, about: About) -> Result<Option<Content>, Refusal> {
        let is_empty = self.field_value.is_empty();
        Ok(Some(match self.field_type.as_str() {
            "OutputText" | "StaticText" | "InputField" => Content::Text {
                text: self.field_value.clone(),
                font: Font { family: self.font_name.clone(), size: self.font_size, bold: self.font_is_bold },
                align: match self.text_align.as_str() {
                    "Center" => Align::Center,
                    "Right" => Align::Right,
                    _ => Align::Left,
                },
                color: color_of(self.item_color),
                whole: self.whole(kind, about),
            },
            "Line" => Content::Line(color_of(self.item_color)),
            "Rectangle" => Content::Rectangle(color_of(self.item_color)),
            "CheckBox" if self.field_value == "X" => Content::Cross,
            // What is chosen stands before the first semicolon, and its letters are as high as the box lets them (`DrawFieldComboBox`).
            "ComboBox" if !is_empty && !self.field_value.starts_with(';') => Content::Text {
                text: self.field_value.split(';').next().unwrap_or_default().into(),
                font: Font::new(sheet_font, f64::from(self.height) * 0.58),
                align: Align::Left,
                color: Color::BLACK,
                whole: self.whole(kind, about),
            },
            // The points count from the page's corner (`DrawFieldDrawing`).
            "Drawing" if !is_empty => Content::Strokes { strokes: vec![self.points()?], thickness: 2.0 },
            "Parameter" | "CheckBox" | "ComboBox" | "Drawing" | "MobileHeader" | "MobileStaticText" => return Ok(None),
            _ => return Err(not_drawn("a field of a kind")),
        }))
    }

    /// What becomes of a text that has no room. None: it is a name that a preview shows.
    fn whole(&self, kind: &str, about: About) -> Option<Whole> {
        (!self.is_preview).then(|| whole_of(self, kind, about))
    }

    /// The picture it names, if it is one that can be fetched.
    fn picture(&self) -> Option<Wanted> {
        match self.field_type.as_str() {
            "Image" if !self.field_name.is_empty() && self.field_name != BUILT_IN => Some(Wanted::Practice(self.field_name.clone())),
            "PatImage" => self.field_value.parse().ok().map(Wanted::Document),
            _ => None,
        }
    }

    /// A picture, or what belongs to the tooth chart; None: nothing.
    fn shown(&self, pictures: &Pictures) -> Result<Option<Content>, Refusal> {
        let is_patients = self.field_type == "PatImage";
        match (self.field_type.as_str(), self.field_name.as_str()) {
            ("Special", "toothChart") => {
                let chart = pictures.tooth_chart.clone().map(|picture| Content::Picture { picture, keeps_shape: true });
                return if chart.is_some() || pictures.are_left_out { Ok(chart) } else { Err(not_drawn("a tooth chart that the page didn't send")) };
            }
            ("Special", "toothChartLegend") => return Ok(pictures.legend.clone().filter(|_| !pictures.are_left_out)),
            ("Special", _) => return Err(not_drawn("a field of the Chart")),
            _ if pictures.are_left_out => return Ok(None),
            // Nobody has chosen a picture for it.
            ("PatImage", _) if self.field_value.is_empty() => return Ok(None),
            _ => {}
        }
        let why = if is_patients { "a mount" } else { "a picture that comes with the Windows app" };
        let wanted = self.picture().ok_or_else(|| not_drawn(why))?;
        let picture = pictures.found.get(&wanted).ok_or_else(|| not_drawn("a picture"))?;
        Ok(picture.clone().map(|picture| Content::Picture { picture, keeps_shape: is_patients }))
    }

    fn points(&self) -> Result<Vec<(f64, f64)>, Refusal> {
        let point = |pair: &str| {
            let (x, y) = pair.split_once(',')?;
            Some((f64::from(x.trim().parse::<i32>().ok()? - self.x_pos), f64::from(y.trim().parse::<i32>().ok()? - self.y_pos)))
        };
        let all: Option<Vec<_>> = self.field_value.split(';').filter(|pair| !pair.is_empty()).map(point).collect();
        all.ok_or_else(|| unable("paper_layout", "A drawing on this sheet can't be read."))
    }

    fn at(&self, content: Content) -> Field {
        let growth = match self.growth_behavior.as_str() {
            "DownLocal" => Growth::DownLocal,
            "DownGlobal" => Growth::DownGlobal,
            "FillDown" => Growth::FillDown,
            _ => Growth::None,
        };
        Field { x: self.x_pos, y: self.y_pos, width: self.width, height: self.height, growth, content }
    }
}

impl PlanGrid {
    fn paper(self) -> Grid {
        let column = |column: PlanColumn| Column {
            heading: column.text,
            width: column.column_width,
            align: if column.is_right { Align::Right } else { Align::Left },
        };
        let row = |row: PlanRow| {
            let is_sum = matches!(row.kind.as_str(), "Subtotal" | "Total");
            Row { title: None, cells: row.cells, bold: is_sum, color: Some(color_of(row.color)), black_below: is_sum }
        };
        Grid {
            font: None,
            title: Some(self.title).filter(|title| !title.is_empty()),
            may_vanish: self.field_name != "TreatPlanMain",
            columns: self.columns.into_iter().map(column).collect(),
            rows: self.rows.into_iter().map(row).collect(),
        }
    }
}

/// The day and the time of a signature, as the Windows app writes them: `1/5/2026 3:04:05 PM`.
pub fn moment(text: &str) -> Option<String> {
    let (date, time) = (text.get(..10)?, text.get(11..19)?);
    let hour: u32 = time.get(..2)?.parse().ok()?;
    let half = if hour < 12 { "AM" } else { "PM" };
    (date >= "1880-12-31").then(|| format!("{} {}{} {half}", day(Some(date)), (hour + 11) % 12 + 1, &time[2..]))
}

impl Signature {
    fn is_of(&self, field: &Filled, name: &str) -> bool {
        if self.sheet_field_num.is_some() { self.sheet_field_num == field.sheet_field_num } else { self.r#box == name }
    }

    /// The lines at the foot of a signature on a stored sheet, placed from the box's corner: when, and by whom. They stand there also when what is
    /// above was changed after it was signed.
    fn signed(&self, field: &Filled, font: &str) -> Result<Vec<Field>, Refusal> {
        if !self.is_signed {
            return Ok(Vec::new());
        }
        let line = |text: String, up: i32| Field {
            x: 1,
            y: field.height - up,
            width: field.width - 4,
            height: 14,
            growth: Growth::None,
            content: Content::Text { text, font: Font::new(font, 8.25), align: Align::Left, color: Color::BLACK, whole: None },
        };
        let mut lines = Vec::new();
        if let Some(when) = field.date_time_sig.as_deref().and_then(moment) {
            let words = if self.is_typed_in_web_forms { "Typed Signature in Webforms:" } else { "Signed:" };
            lines.push(line(format!("{words} {when}"), 15));
        }
        if field.user_signed.is_some_and(|user| user > 0) {
            let name = self.signed_by.as_deref().ok_or_else(|| not_drawn("a signature whose signer's name the server doesn't say yet"))?;
            if !name.is_empty() {
                lines.push(line(format!("By: {name}"), 29));
            }
        }
        Ok(lines)
    }

    /// As the picture of the signature box, which is drawn two narrower and lower than its field (`DrawFieldSigBox`).
    fn paper(&self, field: &Filled) -> Result<Option<Field>, Refusal> {
        let at = |down: i32, content| Some(Field { x: 0, y: down, width: field.width, height: field.height - down, growth: Growth::None, content });
        match (self.is_signed, self.valid) {
            // One that the plan has changed after is an empty box.
            (false, _) | (_, Some(false)) => return Ok(None),
            (true, None) => return Err(not_drawn("a signature that only the signature pad's own software can read")),
            (true, Some(true)) => {}
        }
        if let Some(text) = self.text.as_ref().filter(|text| !text.is_empty()) {
            // 8.25 points on a screen of 96 to the inch, each of which is a hundredth of an inch here.
            let font = Font::new("Microsoft Sans Serif", 8.25 * 0.96);
            let content = Content::Text { text: text.clone(), font, align: Align::Center, color: Color::BLACK, whole: None };
            // It begins in the middle of its box.
            return Ok(at(field.height / 2, content));
        }
        let Some(strokes) = &self.strokes else { return Err(not_drawn("a signature that the server doesn't give as it is drawn yet")) };
        if self.box_width <= 0.0 || self.box_height <= 0.0 {
            return Err(unable("paper_layout", "The box of a signature has no size."));
        }
        let (wide, high) = (f64::from(field.width - 2) / self.box_width, f64::from(field.height - 2) / self.box_height);
        let strokes = strokes.iter().map(|stroke| stroke.iter().map(|(x, y)| (x * wide, y * high)).collect()).collect();
        Ok(at(0, Content::Strokes { strokes, thickness: 2.0 * f64::midpoint(wide, high) }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_moment_is_written_as_in_the_windows_app() {
        let good = [
            ("2026-01-05T15:04:05-08:00", "1/5/2026 3:04:05 PM"),
            ("2026-12-31T00:00:09-08:00", "12/31/2026 12:00:09 AM"),
            ("2026-12-31T12:30:00.123-08:00", "12/31/2026 12:30:00 PM"),
        ];
        for (text, written) in good {
            assert_eq!(moment(text).as_deref(), Some(written));
        }
        for none in ["", "2026-01-05", "0001-01-01T00:00:00", "nonsense"] {
            assert_eq!(moment(none), None, "{none}");
        }
    }

    #[test]
    fn the_picture_of_a_claim_form_is_as_large_as_in_the_windows_app() {
        let item = |name: &str| Item {
            format_string: String::new(),
            image_file_name: name.into(),
            field_name: String::new(),
            x_pos: 0.0,
            y_pos: 0.0,
            width: 840.0,
            height: 1090.0,
        };
        // 300 to an inch, as a PNG says it in points to a meter.
        let scanned = Some([11_811.0 * 0.0254; 2]);
        assert_eq!(size_on_form(&item("ours.png"), (2550, 3300), scanned), Some((850.0, 1100.0)));
        assert_eq!(size_on_form(&item("ours.jpg"), (100, 50), Some([96.0, 200.0])), Some((104.0, 25.0)), "whole units, the rest falls away");
        assert_eq!(size_on_form(&item("ours.GIF"), (2550, 3300), None), Some((840.0, 1090.0)), "it fills its item");
        assert_eq!(size_on_form(&item("ours.jpg"), (100, 50), None), None);
    }
}
