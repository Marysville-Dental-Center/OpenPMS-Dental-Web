// SPDX-License-Identifier: AGPL-3.0-or-later
//! Puts the built page (`web/dist`) into the program. Without a built page the list is empty and the program says so.

use std::{env, fmt::Write, fs, io, path::Path};

fn main() -> io::Result<()> {
    let root = Path::new(&env::var("CARGO_MANIFEST_DIR").expect("set by Cargo")).join("../../web/dist");
    println!("cargo::rerun-if-changed={}", root.display());
    let mut files = Vec::new();
    if root.is_dir() {
        collect(&root.canonicalize()?, "", &mut files)?;
    }
    files.sort();
    let mut code = String::from("&[\n");
    for (address, file) in files {
        writeln!(code, "    ({address:?}, include_bytes!({file:?})),").expect("writing to a string");
    }
    code.push(']');
    fs::write(Path::new(&env::var("OUT_DIR").expect("set by Cargo")).join("page_files.rs"), code)
}

fn collect(folder: &Path, address: &str, files: &mut Vec<(String, String)>) -> io::Result<()> {
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        let address = format!("{address}/{}", entry.file_name().to_string_lossy());
        if entry.file_type()?.is_dir() {
            collect(&entry.path(), &address, files)?;
        } else {
            files.push((address, entry.path().to_string_lossy().into_owned()));
        }
    }
    Ok(())
}
