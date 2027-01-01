// SPDX-License-Identifier: AGPL-3.0-or-later
//! The pictures on a sheet: the practice's own, such as its logo, a patient's that was chosen for the sheet, and the tooth chart that the page has drawn. Each is
//! taken apart by `crates/pixels` first, so no foreign file comes as far as the PDF.

use super::{filled::color_of, unable, whole};
use crate::{App, pass_on, pictures::points_of, refusal::Refusal, sessions::Session};
use api_client::Failure;
use axum::body::Bytes;
use base64::{Engine, prelude::BASE64_STANDARD};
use paper::{Color, Content, Picture};
use serde::Deserialize;
use std::{collections::HashMap, fmt::Write};
use tokio::task::spawn_blocking;

/// The most points of all pictures of a paper: one of 16 million, as from a camera.
const MOST_POINTS: u64 = 1 << 24;
/// The most pictures of a paper.
const MOST: usize = 30;
/// The largest tooth chart that a page may send.
const LARGEST_CHART: usize = 1 << 20;

/// What a field wants to show.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Wanted {
    /// A file of the practice, by its name in the layout.
    Practice(String),
    /// A picture of a claim form, by its name in the form.
    ClaimForm(String),
    /// An image of the patient's, by its `DocNum`.
    Document(i64),
}

/// The pictures that are here.
#[derive(Default)]
pub struct Pictures {
    /// Somebody has chosen a paper without its pictures, and the page has said so before.
    pub are_left_out: bool,
    /// None: the store hasn't the file, or a damaged one.
    pub found: HashMap<Wanted, Option<Picture>>,
    /// Points to an inch of those that are found, if the file says it in a way that is read.
    pub per_inch: HashMap<Wanted, [f32; 2]>,
    pub tooth_chart: Option<Picture>,
    pub legend: Option<Content>,
}

impl Pictures {
    /// Whether this one should be here and isn't in the store.
    pub fn lacks(&self, wanted: Option<Wanted>) -> bool {
        !self.are_left_out && wanted.is_some_and(|wanted| matches!(self.found.get(&wanted), Some(None)))
    }
}

/// Of `getDocumentView`: what is done with an image before it is shown.
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct View {
    document: Changes,
    #[serde(default)]
    adjustments: Option<Filters>,
}

/// `DocumentAdjust`.
#[derive(Deserialize)]
#[serde(default, rename_all = "PascalCase")]
struct Filters {
    gamma: f64,
    sharpen: i32,
    smooth: String,
    is_auto_contrast: bool,
    is_inverted: bool,
}

impl Default for Filters {
    fn default() -> Self {
        Self { gamma: 1.0, sharpen: 0, smooth: "Off".into(), is_auto_contrast: false, is_inverted: false }
    }
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "PascalCase")]
struct Changes {
    is_flipped: bool,
    degrees_rotated: f64,
    crop_w: i32,
    crop_h: i32,
    windowing_min: i32,
    windowing_max: i32,
}

impl View {
    /// It is shown as it is stored.
    fn is_plain(&self) -> bool {
        let Changes { is_flipped, degrees_rotated, crop_w, crop_h, windowing_min, windowing_max } = self.document;
        let has_window = windowing_max != 0 && (windowing_min, windowing_max) != (0, 255);
        let has_filters = self.adjustments.as_ref().is_some_and(|Filters { gamma, sharpen, smooth, is_auto_contrast, is_inverted }| {
            (gamma - 1.0).abs() > 1e-6 || *sharpen != 0 || smooth != "Off" || *is_auto_contrast || *is_inverted
        });
        !is_flipped && degrees_rotated.abs() < 1e-6 && (crop_w, crop_h) == (0, 0) && !has_window && !has_filters
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Definitions {
    items: Vec<Definition>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Definition {
    item_order: i32,
    item_color: i32,
}

/// A name as it can stand in an address.
fn escaped(name: &str) -> String {
    name.bytes().fold(String::new(), |mut text, byte| {
        if byte.is_ascii_alphanumeric() || b"-_.".contains(&byte) {
            text.push(byte.into());
        } else {
            let _ = write!(text, "%{byte:02X}");
        }
        text
    })
}

/// The file, if the store has it.
async fn file(app: &App, session: &Session, wanted: &Wanted, needed: &Needed<'_>) -> Result<Option<Bytes>, Refusal> {
    let reason = needed.stored.map(|sheet| format!("?SheetNum={sheet}")).unwrap_or_default();
    let clinic = needed.clinic;
    let address = match wanted {
        Wanted::Practice(name) => {
            let clinic = if clinic > 0 { format!("&ClinicNum={clinic}") } else { String::new() };
            format!("/practicefiles/File?Folder=SheetImages&Name={}{clinic}", escaped(name))
        }
        Wanted::ClaimForm(name) => format!("/practicefiles/File?Folder=ClaimForms&Name={}", escaped(name)),
        Wanted::Document(number) => {
            let view = match whole(pass_on::read(app, session, &format!("/documents/{number}/View{reason}"), None).await?).await {
                Err(Failure::Refused(problem)) if problem.code == "not_found" => return Ok(None),
                view => view?,
            };
            let view: View = serde_json::from_slice(&view).map_err(|_| Failure::Unreadable)?;
            if !view.is_plain() {
                let title = "An image on this sheet is turned, cropped or changed, which the web app can't print yet. The Windows app can.";
                return Err(unable("paper_picture", title));
            }
            format!("/documents/{number}/File{reason}")
        }
    };
    match whole(pass_on::read(app, session, &address, None).await?).await {
        Ok(file) => Ok(Some(file)),
        Err(Failure::Refused(problem)) if matches!(problem.code.as_str(), "file_missing" | "file_damaged") => Ok(None),
        Err(failure) => Err(failure.into()),
    }
}

fn unreadable() -> Refusal {
    unable("paper_picture", "A picture on this paper can't be read. It must be a PNG, JPEG, GIF or BMP.")
}

/// Takes the files apart, off the threads that answer requests. `left` is how many points they may still have.
async fn read(app: &App, file: Bytes, left: &mut u64) -> Result<Picture, Refusal> {
    // By its first lines, before there is room for any point.
    let points = points_of(&file).ok_or_else(unreadable)?;
    let too_many = || unable("paper_picture", "The pictures on this paper have too many points. Please make them smaller.");
    *left = left.checked_sub(points).ok_or_else(too_many)?;
    let _place = app.papers.places.acquire().await;
    let made = spawn_blocking(move || {
        let colors = pixels::colors(&file).ok()?;
        Picture::new(colors.width, colors.height, colors.points.into())
    });
    made.await.ok().flatten().ok_or_else(unreadable)
}

/// What a sheet needs.
pub struct Needed<'a> {
    pub pictures: Vec<Wanted>,
    /// The clinic may have pictures of its own.
    pub clinic: i64,
    /// The number of a stored sheet. Whoever may open the sheet may open its pictures.
    pub stored: Option<i64>,
    /// A PNG in Base64.
    pub tooth_chart: Option<&'a str>,
    pub has_legend: bool,
}

/// Fetches what a sheet needs, in the name of who is signed in. Gives the bytes too, for the paper's mark.
pub async fn fetch(app: &App, session: &Session, needed: Needed<'_>) -> Result<(Pictures, Vec<u8>), Refusal> {
    let (mut pictures, mut bytes, mut left) = (Pictures::default(), Vec::new(), MOST_POINTS);
    for one in &needed.pictures {
        if pictures.found.contains_key(one) {
            continue;
        }
        if pictures.found.len() >= MOST {
            return Err(unable("paper_picture", "This paper has too many pictures."));
        }
        let picture = match file(app, session, one, &needed).await? {
            Some(file) => {
                bytes.extend_from_slice(&file);
                pictures.per_inch.extend(pixels::per_inch(&file).map(|two| (one.clone(), two)));
                Some(read(app, file, &mut left).await?)
            }
            None => None,
        };
        pictures.found.insert(one.clone(), picture);
    }
    if let Some(chart) = needed.tooth_chart {
        let wrong = || unable("bad_tooth_chart", "The picture of the tooth chart isn't a PNG of at most 1 MB.");
        let png = BASE64_STANDARD.decode(chart).ok().filter(|png| png.len() <= LARGEST_CHART && png.starts_with(b"\x89PNG")).ok_or_else(wrong)?;
        bytes.extend_from_slice(&png);
        pictures.tooth_chart = Some(read(app, png.into(), &mut left).await.map_err(|_| wrong())?);
    }
    if needed.has_legend {
        pictures.legend = Some(legend(app, session).await?);
    }
    Ok((pictures, bytes))
}

/// The patient's own picture, for the day report; None: there is none.
pub async fn of_patient(app: &App, session: &Session, patient: i64) -> Result<Option<Picture>, Refusal> {
    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    struct Family {
        picture: Option<Shown>,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    struct Shown {
        doc_num: i64,
    }
    let answer = pass_on::read_again(app, session, &format!("/familymodules/{patient}?Parts=Picture")).await?;
    let family: Family = api_client::read_json(answer).await?;
    let Some(Shown { doc_num }) = family.picture else { return Ok(None) };
    let needed = Needed { pictures: Vec::new(), clinic: 0, stored: None, tooth_chart: None, has_legend: false };
    match file(app, session, &Wanted::Document(doc_num), &needed).await? {
        Some(file) => read(app, file, &mut MOST_POINTS.clone()).await.map(Some),
        None => Err(unable("paper_picture", "The patient's picture isn't in the practice's store.")),
    }
}

/// The colors stand at their places among those definitions that aren't hidden.
async fn legend(app: &App, session: &Session) -> Result<Content, Refusal> {
    let answer = pass_on::read(app, session, "/definitions?Category=ChartGraphicColors&IsHidden=false", None).await?;
    let mut all: Definitions = api_client::read_json(answer).await?;
    all.items.sort_by_key(|one| one.item_order);
    let color = |at: usize| all.items.get(at).map_or(Color::BLACK, |one| color_of(one.item_color));
    Ok(Content::ToothChartLegend { planned: color(0), completed: color(1), existing_completed: color(2), existing: color(3), referred: color(4) })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_name_stays_one_value_of_the_address() {
        assert_eq!(escaped("logo 1.png"), "logo%201.png");
        assert_eq!(escaped("north/é&Name=x"), "north%2F%C3%A9%26Name%3Dx");
    }

    #[test]
    fn only_an_image_without_changes_is_plain() {
        let is_plain = |view: serde_json::Value| serde_json::from_value::<View>(view).expect("as the API writes it").is_plain();
        assert!(is_plain(json!({ "Document": { "DegreesRotated": 0, "WindowingMax": 255 }, "Adjustments": null })));
        for change in
            [json!({ "DegreesRotated": 90 }), json!({ "IsFlipped": true }), json!({ "CropW": 5 }), json!({ "WindowingMin": 10, "WindowingMax": 200 })]
        {
            assert!(!is_plain(json!({ "Document": change })), "{change}");
        }
        let none = json!({ "Gamma": 1.0, "Sharpen": 0, "Smooth": "Off", "IsAutoContrast": false, "IsInverted": false });
        assert!(is_plain(json!({ "Document": {}, "Adjustments": none })));
        assert!(!is_plain(json!({ "Document": {}, "Adjustments": { "Gamma": 2 } })));
        assert!(!is_plain(json!({ "Document": {}, "Adjustments": { "IsInverted": true } })));
    }
}
