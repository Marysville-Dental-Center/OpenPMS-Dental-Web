// SPDX-License-Identifier: AGPL-3.0-or-later
//! Draws PDFs from filled layouts and hands them to printers in the network. So far it draws.
//!
//! A statement or label ([`Layout`]) goes through [`pages`], a claim form ([`ClaimForm`]) through [`claim_pages`]. Both give finished [`Page`]s:
//! every line of text, line and area with its place. They follow the code with which the Windows app prints; what was taken from where
//! stands at the top of each file, and in NOTICE with its license. A [`Drawer`] then makes the PDF, and [`TypstDrawer`] is the only one.
//!
//! **Not taken over yet:** colored backgrounds of rows, single cells with a color of their own, the feet of tables and the titles of
//! payment plans, text from right to left, and the other fonts that the Windows app takes for scripts which a font lacks. Text without a picture in its font is
//! refused and named, never left out.
//!
//! Layouts and pages hold patient data, and so does their `Debug` output: keep them out of logs.

mod chart;
mod claim;
mod drawing;
mod eform;
mod error;
mod fonts;
mod grid;
mod layout;
mod perio;
mod perio_marks;
mod prescription;
pub mod samples;
mod sheet;
mod text;
mod typst_drawer;

pub use chart::{ChartColumn, ChartHead, ChartPaper, ChartRow, chart_pages};
pub use claim::{ClaimField, ClaimForm, claim_cuts, claim_pages};
pub use drawing::{Area, Drawer, Mark, Page, Picture};
pub use eform::{
    FieldWidth, FormContent, FormField, FormLabel, FormPaper, FormRow, LabelPlace, Look, Paragraph, Signed, WIDEST_FORM, Words, form_pages,
};
pub use error::PaperError;
pub use fonts::{FontFile, Fonts, Heights, KNOWN_HEIGHTS, MATCHES, MICROSOFT_SANS_SERIF, NEAREST, NamedFont, OTHERWISE, StandIn, TAHOMA};
pub use layout::{Align, Color, Column, Content, Field, Font, Grid, Growth, Is, Layout, Part, Prescribed, Row, Whole};
pub use perio::{COLUMNS, PROBING_ROWS, PerioCell, PerioPage, PerioRow, SHORT_ROWS, perio_page};
pub use perio_marks::PerioMark;
pub use sheet::pages;
pub use typst_drawer::TypstDrawer;
