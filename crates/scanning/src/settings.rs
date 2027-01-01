// SPDX-License-Identifier: AGPL-3.0-or-later
//! What a person chooses for a scan, and how the scanner is told.

use crate::{Capabilities, Error, Result};

/// Where the paper lies.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Source {
    /// On the glass: one page.
    Flatbed,
    /// In the feeder, the front of each sheet.
    Feeder,
    /// In the feeder, both sides of each sheet.
    FeederBothSides,
}

/// How colors are kept.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum ColorMode {
    /// Only black and white.
    BlackAndWhite,
    /// 256 grays.
    Gray,
    /// Full color.
    Color,
}

impl ColorMode {
    pub(crate) const ALL: [Self; 3] = [Self::BlackAndWhite, Self::Gray, Self::Color];

    /// Its name, as in sane-airscan.
    pub(crate) fn name(self) -> &'static str {
        match self {
            Self::BlackAndWhite => "BlackAndWhite1",
            Self::Gray => "Grayscale8",
            Self::Color => "RGB24",
        }
    }
}

/// The kind of file a page comes as.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Format {
    /// One picture for each page.
    Jpeg,
    /// A PDF. Whether a scanner sends one for each page or one for all of them is up to it (not verified).
    Pdf,
}

impl Format {
    pub(crate) const ALL: [Self; 2] = [Self::Jpeg, Self::Pdf];

    pub(crate) fn name(self) -> &'static str {
        match self {
            Self::Jpeg => "image/jpeg",
            Self::Pdf => "application/pdf",
        }
    }

    /// The kind of a file by how it begins. What the scanner calls it isn't asked; that this may be wrong is not verified.
    pub(crate) fn of(content: &[u8]) -> Option<Self> {
        if content.starts_with(&[0xff, 0xd8, 0xff]) {
            Some(Self::Jpeg)
        } else if content.starts_with(b"%PDF-") {
            Some(Self::Pdf)
        } else {
            None
        }
    }
}

/// The part of the glass or sheet that is scanned, from its upper left corner, in 300ths of an inch.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct PageSize {
    /// From left to right.
    pub width: u32,
    /// From top to bottom.
    pub height: u32,
}

impl PageSize {
    /// 8½ by 11 inches.
    pub const LETTER: Self = Self { width: 2550, height: 3300 };
    /// 8½ by 14 inches.
    pub const LEGAL: Self = Self { width: 2550, height: 4200 };
    /// 210 by 297 millimeters.
    pub const A4: Self = Self { width: 2480, height: 3508 };
}

/// What to scan and how.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ScanSettings {
    /// Where the paper lies.
    pub source: Source,
    /// Dots per inch.
    pub resolution: u32,
    /// How colors are kept.
    pub color: ColorMode,
    /// The kind of file.
    pub format: Format,
    /// The size of the paper.
    pub size: PageSize,
}

impl ScanSettings {
    /// The XML for a new job, if the scanner has said that it can do this.
    pub(crate) fn request(&self, capabilities: &Capabilities) -> Result<String> {
        let source = capabilities.source(self.source).ok_or(Error::NotOffered)?;
        if !source.offers(self.color, self.format, self.resolution) {
            return Err(Error::NotOffered);
        }
        let PageSize { width, height } = source.fit(self.size).ok_or(Error::NotOffered)?;
        let format = self.format.name();
        // sane-airscan: a scanner that lists its formats as `DocumentFormatExt` wants the choice under that name too.
        let format_again =
            if source.names_formats_twice { format!("<scan:DocumentFormatExt>{format}</scan:DocumentFormatExt>") } else { String::new() };
        let (place, sides) = match self.source {
            Source::Flatbed => ("Platen", ""),
            Source::Feeder => ("Feeder", "<scan:Duplex>false</scan:Duplex>"),
            Source::FeederBothSides => ("Feeder", "<scan:Duplex>true</scan:Duplex>"),
        };
        // The order of the parts, and version 2.0 for every scanner, are as sane-airscan sends them. Only names and numbers of our own are put in.
        Ok(format!(
            "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\
             <scan:ScanSettings xmlns:pwg=\"http://www.pwg.org/schemas/2010/12/sm\" xmlns:scan=\"http://schemas.hp.com/imaging/escl/2011/05/03\">\
             <pwg:Version>2.0</pwg:Version>\
             <pwg:ScanRegions><pwg:ScanRegion>\
             <pwg:ContentRegionUnits>escl:ThreeHundredthsOfInches</pwg:ContentRegionUnits>\
             <pwg:XOffset>0</pwg:XOffset><pwg:YOffset>0</pwg:YOffset>\
             <pwg:Width>{width}</pwg:Width><pwg:Height>{height}</pwg:Height>\
             </pwg:ScanRegion></pwg:ScanRegions>\
             <pwg:InputSource>{place}</pwg:InputSource>\
             <scan:ColorMode>{color}</scan:ColorMode>\
             <pwg:DocumentFormat>{format}</pwg:DocumentFormat>{format_again}\
             <scan:XResolution>{dpi}</scan:XResolution><scan:YResolution>{dpi}</scan:YResolution>{sides}\
             </scan:ScanSettings>",
            color = self.color.name(),
            dpi = self.resolution,
        ))
    }
}
