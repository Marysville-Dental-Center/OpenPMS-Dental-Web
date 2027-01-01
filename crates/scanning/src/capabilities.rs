// SPDX-License-Identifier: AGPL-3.0-or-later
//! What the scanner says it can do: `ScannerCapabilities`.

use crate::{ColorMode, Error, Format, PageSize, Result, Source, connection::Called, xml::Element};

/// The most characters of a maker's text that are kept.
const LONGEST_TEXT: usize = 100;
/// How much a sheet may be larger than what the scanner takes and still be offered, cut to it: an eighth of an inch.
/// Not verified: scanners round their sizes.
const ROUNDING: u32 = 38;
/// The most sets of choices that are read for one place. Each can point to a shared one, so without a limit a small answer could make much work.
const MOST_PROFILES: usize = 100;

/// What a scanner can do.
#[derive(Clone, Debug)]
pub struct Capabilities {
    /// Maker and model, as the scanner says it.
    pub model: Option<String>,
    /// The glass.
    pub flatbed: Option<SourceCapabilities>,
    /// The feeder, the front of each sheet.
    pub feeder: Option<SourceCapabilities>,
    /// The feeder, both sides. Not verified: some scanners promise it wrongly. **Test** in Setup shows it.
    pub feeder_both_sides: Option<SourceCapabilities>,
    /// How it wants to be called when a job is made.
    pub(crate) called_for_job: Called,
    /// How it wants to be called otherwise.
    pub(crate) called: Called,
}

/// What a scanner can do with paper from one place.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SourceCapabilities {
    smallest: PageSize,
    /// Nothing if the scanner doesn't say it.
    largest: Option<PageSize>,
    /// Each is a set of choices that go together. Not verified: sane-airscan puts all sets of a source into one.
    profiles: Vec<Profile>,
    pub(crate) names_formats_twice: bool,
}

/// The resolutions a scanner offers, in dots per inch.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Resolutions {
    /// These, from small to large.
    pub exact: Vec<u32>,
    /// And all from the first to the second in steps of the third.
    pub range: Option<(u32, u32, u32)>,
}

impl Resolutions {
    /// Whether this resolution is offered.
    pub fn has(&self, resolution: u32) -> bool {
        self.exact.contains(&resolution)
            || self.range.is_some_and(|(from, to, step)| (from..=to).contains(&resolution) && (resolution - from).is_multiple_of(step))
    }

    fn is_empty(&self) -> bool {
        self.exact.is_empty() && self.range.is_none()
    }

    fn read(supported: &Element) -> Self {
        let mut exact: Vec<u32> = supported
            .all("DiscreteResolutions")
            .flat_map(|list| list.all("DiscreteResolution"))
            .filter_map(|one| {
                // A resolution that differs by direction would distort the page.
                one.number_of("XResolution").filter(|x| *x > 0 && one.number_of("YResolution") == Some(*x))
            })
            .collect();
        exact.sort_unstable();
        exact.dedup();
        // sane-airscan: where both are given, the list is the one to trust.
        let range = if exact.is_empty() { supported.first("ResolutionRange").and_then(Self::range) } else { None };
        Self { exact, range }
    }

    fn range(range: &Element) -> Option<(u32, u32, u32)> {
        // `XResolution` is the name in sane-airscan. Not verified: `XResolutionRange` and `YResolutionRange`.
        let of = |short: &str, long: &str| {
            let one = range.first(short).or_else(|| range.first(long))?;
            let (from, to) = (one.number_of("Min")?, one.number_of("Max")?);
            (from > 0 && from <= to).then(|| (from, to, one.number_of("Step").unwrap_or(1).max(1)))
        };
        let across = of("XResolution", "XResolutionRange")?;
        // Where the two directions differ, nothing is offered rather than something that distorts.
        of("YResolution", "YResolutionRange").is_none_or(|down| down == across).then_some(across)
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct Profile {
    colors: Vec<ColorMode>,
    formats: Vec<Format>,
    resolutions: Resolutions,
}

impl SourceCapabilities {
    /// The ways to keep colors that are offered.
    pub fn colors(&self) -> Vec<ColorMode> {
        ColorMode::ALL.into_iter().filter(|color| self.profiles.iter().any(|profile| profile.colors.contains(color))).collect()
    }

    /// The kinds of file that are offered.
    pub fn formats(&self) -> Vec<Format> {
        Format::ALL.into_iter().filter(|format| self.profiles.iter().any(|profile| profile.formats.contains(format))).collect()
    }

    /// The resolutions that go with this color mode and kind of file, one entry for each set of choices that has them.
    pub fn resolutions(&self, color: ColorMode, format: Format) -> Vec<Resolutions> {
        self.fitting(color, format).map(|profile| profile.resolutions.clone()).collect()
    }

    /// Whether these three go together.
    pub fn offers(&self, color: ColorMode, format: Format, resolution: u32) -> bool {
        self.fitting(color, format).any(|profile| profile.resolutions.has(resolution))
    }

    /// The size that is scanned when this one is asked for: the same, or cut by up to an eighth of an inch to what the scanner takes. Nothing if the
    /// scanner can't take it.
    pub fn fit(&self, size: PageSize) -> Option<PageSize> {
        let one = |wanted: u32, smallest: u32, largest: Option<u32>| {
            let cut = largest.map_or(wanted, |largest| wanted.min(largest));
            (cut > 0 && cut >= smallest && wanted - cut <= ROUNDING).then_some(cut)
        };
        Some(PageSize {
            width: one(size.width, self.smallest.width, self.largest.map(|size| size.width))?,
            height: one(size.height, self.smallest.height, self.largest.map(|size| size.height))?,
        })
    }

    /// The largest size, if the scanner says it.
    pub fn largest(&self) -> Option<PageSize> {
        self.largest
    }

    fn fitting(&self, color: ColorMode, format: Format) -> impl Iterator<Item = &Profile> {
        self.profiles.iter().filter(move |profile| profile.colors.contains(&color) && profile.formats.contains(&format))
    }

    /// Nothing if no set of choices is complete, as nothing could be asked for then. Names and the unit of the sizes are as sane-airscan reads them.
    fn read(caps: &Element, shared: Option<&Element>) -> Option<Self> {
        let mut names_formats_twice = false;
        let mut profiles = Vec::new();
        for written in caps.all("SettingProfiles").flat_map(|list| list.all("SettingProfile")).take(MOST_PROFILES) {
            // Not verified: shared sets of choices, written once for the whole scanner, with a `name` that the sources `ref` to.
            let found = match &written.reference {
                Some(name) => shared.and_then(|list| list.all("SettingProfile").find(|one| one.label.as_ref() == Some(name))),
                None => Some(written),
            };
            let Some(found) = found else { continue };
            let list = |outer: &'static str, inner: &'static str| {
                found.all(outer).flat_map(move |list| list.all(inner)).map(Element::text).collect::<Vec<_>>()
            };
            let colors = list("ColorModes", "ColorMode");
            let again = list("DocumentFormats", "DocumentFormatExt");
            let mut formats = list("DocumentFormats", "DocumentFormat");
            names_formats_twice |= !again.is_empty();
            formats.extend(again);
            let profile = Profile {
                colors: ColorMode::ALL.into_iter().filter(|color| colors.contains(&color.name())).collect(),
                formats: Format::ALL.into_iter().filter(|format| formats.iter().any(|name| name.eq_ignore_ascii_case(format.name()))).collect(),
                resolutions: found.first("SupportedResolutions").map(Resolutions::read).unwrap_or_default(),
            };
            if !profile.colors.is_empty() && !profile.formats.is_empty() && !profile.resolutions.is_empty() && !profiles.contains(&profile) {
                profiles.push(profile);
            }
        }
        if profiles.is_empty() {
            return None;
        }
        let size = |width, height| PageSize { width: caps.number_of(width).unwrap_or(0), height: caps.number_of(height).unwrap_or(0) };
        let largest = size("MaxWidth", "MaxHeight");
        Some(Self {
            smallest: size("MinWidth", "MinHeight"),
            largest: (largest.width > 0 && largest.height > 0).then_some(largest),
            profiles,
            names_formats_twice,
        })
    }
}

impl Capabilities {
    /// What the scanner can do with paper from this place, if it has it.
    pub fn source(&self, source: Source) -> Option<&SourceCapabilities> {
        match source {
            Source::Flatbed => self.flatbed.as_ref(),
            Source::Feeder => self.feeder.as_ref(),
            Source::FeederBothSides => self.feeder_both_sides.as_ref(),
        }
    }

    /// Reads the scanner's answer. `server` is the name of its web server.
    pub(crate) fn read(document: &[u8], server: Option<&str>) -> Result<Self> {
        let root = Element::read(document, "ScannerCapabilities")?;
        let shared = root.first("SettingProfiles");
        let source =
            |place: Option<&Element>, name| place.and_then(|place| place.first(name)).and_then(|caps| SourceCapabilities::read(caps, shared));
        let adf = root.first("Adf");
        let flatbed = source(root.first("Platen"), "PlatenInputCaps");
        let feeder = source(adf, "AdfSimplexInputCaps");
        let feeder_both_sides = source(adf, "AdfDuplexInputCaps").or_else(|| {
            // Not verified: `Duplex` as an option of the feeder. Such a scanner is taken to do the same with both sides as with one.
            let options = adf?.first("AdfOptions")?;
            options.all("AdfOption").any(|option| option.text() == "Duplex").then(|| feeder.clone())?
        });
        if flatbed.is_none() && feeder.is_none() && feeder_both_sides.is_none() {
            return Err(Error::NotUnderstood);
        }
        let model = root.text_of("MakeAndModel").map(shorten);
        let named = model.as_deref().unwrap_or_default();
        // sane-airscan: scanners of Epson want their port in the `Host` line also where it is the usual one.
        let epson =
            named.to_ascii_lowercase().starts_with("epson ") || root.text_of("Manufacturer").is_some_and(|maker| maker.eq_ignore_ascii_case("epson"));
        // Known from sane-airscan, not verified on a device: these two of HP, and most scanners whose web server has this name, make a job only when
        // they are called `localhost`. It is a word in the request; the request goes to the same scanner.
        let localhost = server == Some("HP_Compact_Server") || ["HP LaserJet MFP M630", "HP Color LaserJet FlowMFP M578"].contains(&named);
        let called = if epson { Called::WithPort } else { Called::Usual };
        Ok(Self { called_for_job: if localhost { Called::Localhost } else { called }, called, model, flatbed, feeder, feeder_both_sides })
    }
}

/// A maker's text that can be shown: not too long and without signs that control something.
fn shorten(text: &str) -> String {
    text.chars().filter(|c| !c.is_control()).take(LONGEST_TEXT).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ScanSettings;

    const PROFILE: &str = "<SettingProfile><ColorModes><ColorMode>Grayscale8</ColorMode><ColorMode>Infrared</ColorMode></ColorModes>\
        <DocumentFormats><DocumentFormat>application/pdf</DocumentFormat><DocumentFormat>image/x-own</DocumentFormat></DocumentFormats>\
        <SupportedResolutions><DiscreteResolutions>\
        <DiscreteResolution><XResolution>600</XResolution><YResolution>600</YResolution></DiscreteResolution>\
        <DiscreteResolution><XResolution>300</XResolution><YResolution>300</YResolution></DiscreteResolution>\
        <DiscreteResolution><XResolution>300</XResolution><YResolution>600</YResolution></DiscreteResolution>\
        </DiscreteResolutions></SupportedResolutions></SettingProfile>";
    const SIZE: &str = "<MinWidth>16</MinWidth><MaxWidth>2540</MaxWidth><MinHeight>16</MinHeight><MaxHeight>3300</MaxHeight>";

    fn read(inside: &str) -> Result<Capabilities> {
        Capabilities::read(format!("<ScannerCapabilities>{inside}</ScannerCapabilities>").as_bytes(), None)
    }

    fn glass(profile: &str) -> String {
        format!("<Platen><PlatenInputCaps>{SIZE}<SettingProfiles>{profile}</SettingProfiles></PlatenInputCaps></Platen>")
    }

    #[test]
    fn only_what_is_known_and_offered_can_be_chosen() {
        let read = read(&glass(PROFILE)).expect("capabilities");
        let flatbed = read.flatbed.as_ref().expect("a flatbed");
        assert_eq!((flatbed.colors(), flatbed.formats()), (vec![ColorMode::Gray], vec![Format::Pdf]));
        assert_eq!(flatbed.resolutions(ColorMode::Gray, Format::Pdf), [Resolutions { exact: vec![300, 600], range: None }]);
        let good = ScanSettings { source: Source::Flatbed, resolution: 300, color: ColorMode::Gray, format: Format::Pdf, size: PageSize::LETTER };
        let request = good.request(&read).expect("a request");
        // Cut to what the scanner takes.
        assert!(request.contains("<pwg:Width>2540</pwg:Width><pwg:Height>3300</pwg:Height>"), "{request}");
        assert!(
            request.contains("<pwg:InputSource>Platen</pwg:InputSource>") && !request.contains("Duplex") && !request.contains("DocumentFormatExt")
        );
        assert!(Element::read(request.as_bytes(), "ScanSettings").is_ok());
        for bad in [
            ScanSettings { source: Source::Feeder, ..good },
            ScanSettings { resolution: 200, ..good },
            ScanSettings { color: ColorMode::Color, ..good },
            ScanSettings { format: Format::Jpeg, ..good },
            ScanSettings { size: PageSize::LEGAL, ..good },
            ScanSettings { size: PageSize { width: 8, height: 8 }, ..good },
        ] {
            assert_eq!(bad.request(&read), Err(Error::NotOffered), "{bad:?}");
        }
    }

    #[test]
    fn choices_go_together_only_within_their_set() {
        let other = PROFILE.replace("Grayscale8", "RGB24").replace("application/pdf", "image/jpeg").replace("600", "1200");
        let read = read(&glass(&format!("{PROFILE}{other}"))).expect("capabilities");
        let flatbed = read.flatbed.expect("a flatbed");
        assert_eq!((flatbed.colors().len(), flatbed.formats().len()), (2, 2));
        assert!(flatbed.offers(ColorMode::Gray, Format::Pdf, 600) && flatbed.offers(ColorMode::Color, Format::Jpeg, 1200));
        assert!(!flatbed.offers(ColorMode::Gray, Format::Jpeg, 300) && !flatbed.offers(ColorMode::Color, Format::Jpeg, 600));
    }

    #[test]
    fn a_range_of_resolutions_has_steps() {
        let range = "<ResolutionRange><XResolution><Min>100</Min><Max>600</Max><Step>50</Step></XResolution></ResolutionRange>";
        let (before, rest) = PROFILE.split_once("<DiscreteResolutions>").expect("a list");
        let (_, after) = rest.split_once("</DiscreteResolutions>").expect("its end");
        let read = read(&glass(&format!("{before}{range}{after}"))).expect("capabilities");
        let flatbed = read.flatbed.expect("a flatbed");
        let offered = |resolution| flatbed.offers(ColorMode::Gray, Format::Pdf, resolution);
        assert!(offered(100) && offered(150) && offered(600));
        assert!(!offered(50) && !offered(120) && !offered(650));
    }

    #[test]
    fn both_sides_can_be_an_option_and_sets_can_be_shared() {
        let shared = PROFILE.replace("<SettingProfile>", "<SettingProfile name=\"p1\">");
        let read = read(&format!(
            "<SettingProfiles>{shared}</SettingProfiles><Adf><AdfSimplexInputCaps><SettingProfiles><SettingProfile ref=\"p1\"/><SettingProfile ref=\"p2\"/>\
             </SettingProfiles></AdfSimplexInputCaps><AdfOptions><AdfOption>Duplex</AdfOption></AdfOptions></Adf>"
        ))
        .expect("capabilities");
        assert!(read.flatbed.is_none() && read.feeder.is_some());
        assert_eq!(read.feeder, read.feeder_both_sides);
        // It says no size, so each is tried.
        assert_eq!(read.feeder.and_then(|feeder| feeder.fit(PageSize::LEGAL)), Some(PageSize::LEGAL));
    }

    #[test]
    fn without_anything_to_choose_it_is_not_understood() {
        for inside in [String::new(), glass(""), glass(&PROFILE.replace("Grayscale8", "Infrared")), glass(&PROFILE.replace("Resolution", "Dots"))] {
            assert_eq!(read(&inside).err(), Some(Error::NotUnderstood), "{inside}");
        }
    }

    #[test]
    fn makers_want_to_be_called_differently() {
        let called = |model: &str, server| {
            let text = format!("<ScannerCapabilities><MakeAndModel>{model}</MakeAndModel>{}</ScannerCapabilities>", glass(PROFILE));
            let read = Capabilities::read(text.as_bytes(), server).expect("capabilities");
            (read.called, read.called_for_job)
        };
        assert_eq!(called("Example Scanner 1", Some("nginx")), (Called::Usual, Called::Usual));
        assert_eq!(called("EPSON Example", None), (Called::WithPort, Called::WithPort));
        assert_eq!(called("HP LaserJet MFP M630", None), (Called::Usual, Called::Localhost));
        assert_eq!(called("Example Scanner 1", Some("HP_Compact_Server")), (Called::Usual, Called::Localhost));
        // Only the models that are named.
        assert_eq!(called("HP LaserJet MFP M631", None), (Called::Usual, Called::Usual));
    }
}
