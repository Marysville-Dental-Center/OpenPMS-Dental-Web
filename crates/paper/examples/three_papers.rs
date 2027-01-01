// SPDX-License-Identifier: AGPL-3.0-or-later
//! Writes a statement, a claim form and a label with invented content, to lay them over what the Windows app prints.
//!
//! `cargo run -p paper --example three_papers -- <folder to write to> <folder with fonts>...`

use paper::{Drawer, Fonts, MICROSOFT_SANS_SERIF, Page, StandIn, TypstDrawer, claim_pages, pages, samples};
use std::{env, error::Error, fs, path::PathBuf};

fn main() -> Result<(), Box<dyn Error>> {
    let mut folders = env::args_os().skip(1).map(PathBuf::from);
    let out = folders.next().ok_or("Name the folder to write to, then the folders with fonts.")?;
    let folders: Vec<PathBuf> = folders.collect();
    if folders.is_empty() {
        return Err("Name at least one folder with fonts.".into());
    }
    let stand_in = StandIn { named: "Microsoft Sans Serif".to_owned(), drawn: "Liberation Sans".to_owned(), heights: Some(MICROSOFT_SANS_SERIF) };
    let fonts = Fonts::read(&folders)?.with_stand_in(stand_in);
    let (form, filled) = samples::claim();
    let (statement, label) = (samples::statement(), samples::sample_label());
    for (named, drawn) in fonts.standing_in(statement.fonts().iter().chain(&label.fonts())) {
        println!("{named} is drawn with {drawn}, whose letters are not equally wide.");
    }
    let papers: [(&str, Vec<Page>); 3] =
        [("statement", pages(&statement, &fonts)?), ("claim", claim_pages(&form, &filled, &fonts)?), ("label", pages(&label, &fonts)?)];
    let drawer = TypstDrawer::new(&fonts)?;
    fs::create_dir_all(&out)?;
    for (name, pages) in papers {
        let file = out.join(format!("{name}.pdf"));
        fs::write(&file, drawer.pdf(name, &pages)?)?;
        println!("{}: {} page(s)", file.display(), pages.len());
    }
    Ok(())
}
