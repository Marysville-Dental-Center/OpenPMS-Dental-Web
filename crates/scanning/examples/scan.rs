// SPDX-License-Identifier: AGPL-3.0-or-later
//! Shows what a scanner in the network can do, and saves its pages to a folder. For trying out, not for a practice's papers: the pages lie there
//! unlocked.

use scanning::{
    CertificateMark, ColorMode, Entry, Format, Limits, PageSize, ScanSettings, Scanner, SignIn, Source, SourceCapabilities, certificate_mark,
};
use std::{
    env,
    error::Error,
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    process::ExitCode,
};

const HELP: &str = "\
Shows what a scanner can do and saves its pages to a folder.

  scan ADDRESS [FOLDER] [OPTIONS]

  ADDRESS          as in Setup: http://192.0.2.20 or https://192.0.2.20
  FOLDER           where the pages go; without it nothing is scanned
  --mark MARK      the mark of the certificate (SHA-256), needed for https. Without it the mark is shown, and nothing else is done
  --source SOURCE  flatbed (without it), feeder or both-sides
  --dpi NUMBER     300 without it
  --color COLOR    gray (without it), color or black
  --format FORMAT  jpeg (without it) or pdf
  --size SIZE      letter (without it), legal or a4

If the scanner asks for a name and password, they are taken from SCANNER_NAME and SCANNER_PASSWORD, so that they aren't in the list of programs.
They need an https address.";

struct Wanted {
    address: String,
    folder: Option<PathBuf>,
    mark: Option<CertificateMark>,
    settings: ScanSettings,
}

fn wanted(mut words: impl Iterator<Item = String>) -> Result<Wanted, Box<dyn Error>> {
    let mut places = Vec::new();
    let mut mark: Option<CertificateMark> = None;
    let mut settings =
        ScanSettings { source: Source::Flatbed, resolution: 300, color: ColorMode::Gray, format: Format::Jpeg, size: PageSize::LETTER };
    while let Some(word) = words.next() {
        if !word.starts_with("--") {
            places.push(word);
            continue;
        }
        if word == "--help" {
            return Err(HELP.into());
        }
        let value = words.next().ok_or_else(|| format!("{word} needs a value."))?;
        match (word.as_str(), value.as_str()) {
            ("--mark", mark_) => mark = Some(mark_.parse().map_err(|_| "The mark must have 64 hexadecimal digits.")?),
            ("--dpi", number) => settings.resolution = number.parse()?,
            ("--source", "flatbed") => settings.source = Source::Flatbed,
            ("--source", "feeder") => settings.source = Source::Feeder,
            ("--source", "both-sides") => settings.source = Source::FeederBothSides,
            ("--color", "gray") => settings.color = ColorMode::Gray,
            ("--color", "color") => settings.color = ColorMode::Color,
            ("--color", "black") => settings.color = ColorMode::BlackAndWhite,
            ("--format", "jpeg") => settings.format = Format::Jpeg,
            ("--format", "pdf") => settings.format = Format::Pdf,
            ("--size", "letter") => settings.size = PageSize::LETTER,
            ("--size", "legal") => settings.size = PageSize::LEGAL,
            ("--size", "a4") => settings.size = PageSize::A4,
            _ => return Err(format!("{word} {value} is not known.\n\n{HELP}").into()),
        }
    }
    let mut places = places.into_iter();
    let address = places.next().ok_or(HELP)?;
    let folder = places.next().map(PathBuf::from);
    if places.next().is_some() { Err(HELP.into()) } else { Ok(Wanted { address, folder, mark, settings }) }
}

fn show(name: &str, source: Option<&SourceCapabilities>) {
    let Some(source) = source else {
        println!("{name}: no");
        return;
    };
    match source.largest() {
        Some(size) => println!("{name}: up to {:.1} by {:.1} inches", f64::from(size.width) / 300.0, f64::from(size.height) / 300.0),
        None => println!("{name}: yes, without saying how large"),
    }
    for color in source.colors() {
        for format in source.formats() {
            for resolutions in source.resolutions(color, format) {
                let range = resolutions.range.map(|(from, to, step)| format!("{from} to {to} in steps of {step}")).unwrap_or_default();
                let exact: Vec<String> = resolutions.exact.iter().map(u32::to_string).collect();
                println!("  {color:?}, {format:?}: {}{range} dpi", exact.join(", "));
            }
        }
    }
}

/// Saves a page as a new file that only this user can read.
fn save(folder: &Path, number: usize, format: Format, content: &[u8]) -> std::io::Result<PathBuf> {
    let file = folder.join(format!("page-{number:03}.{}", if format == Format::Pdf { "pdf" } else { "jpg" }));
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    options.open(&file)?.write_all(content)?;
    Ok(file)
}

#[tokio::main(flavor = "current_thread")]
async fn main() -> ExitCode {
    match run().await {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("{error}");
            ExitCode::FAILURE
        }
    }
}

async fn run() -> Result<(), Box<dyn Error>> {
    let wanted = wanted(env::args().skip(1))?;
    let limits = Limits::default();
    if wanted.mark.is_none() && wanted.address.starts_with("https:") {
        println!("The certificate's mark is\n{}", certificate_mark(&wanted.address, &limits).await?);
        println!("Compare it with the one the scanner shows itself, then give it with --mark.");
        return Ok(());
    }
    let sign_in = env::var("SCANNER_NAME").ok().map(|name| SignIn::new(name, env::var("SCANNER_PASSWORD").unwrap_or_default()));
    let entry = Entry { name: "Scanner".into(), address: wanted.address, sign_in, certificate: wanted.mark };
    let scanner = Scanner::new(&entry, limits)?;
    let capabilities = scanner.capabilities().await?;
    println!("{}", capabilities.model.as_deref().unwrap_or("A scanner that doesn't say its name"));
    show("Flatbed", capabilities.flatbed.as_ref());
    show("Feeder", capabilities.feeder.as_ref());
    show("Feeder, both sides", capabilities.feeder_both_sides.as_ref());
    let status = scanner.status().await?;
    println!("Now: {:?}, feeder {:?}", status.state, status.feeder);

    let Some(folder) = wanted.folder else { return Ok(()) };
    fs::create_dir_all(&folder)?;
    let mut job = scanner.start(&capabilities, &wanted.settings).await?;
    let mut number = 0;
    let went: Result<(), Box<dyn Error>> = loop {
        match job.next_page().await {
            Ok(Some(page)) => {
                number += 1;
                match save(&folder, number, page.format, &page.content) {
                    Ok(file) => println!("{}", file.display()),
                    Err(error) => break Err(error.into()),
                }
            }
            Ok(None) => break Ok(()),
            Err(error) => break Err(error.into()),
        }
    };
    // Also after an error, and waited for, as the program ends here.
    let ended = job.end().await;
    went.and(ended.map_err(Into::into))
}
