// SPDX-License-Identifier: AGPL-3.0-or-later
//! What the store needs of a disk, so that a test can put one in its place that fails.
use std::{
    fs::{self, File, OpenOptions},
    io::{self, Read, Write},
    path::PathBuf,
};

/// One folder on a disk. Names are without a path.
pub trait Disk {
    /// The files in it.
    fn names(&self) -> io::Result<Vec<String>>;
    /// Makes an empty file, also in the place of one.
    fn create(&mut self, name: &str) -> io::Result<()>;
    /// Writes behind what the file holds.
    fn append(&mut self, name: &str, bytes: &[u8]) -> io::Result<()>;
    /// Comes back when the file's bytes are on the disk itself.
    fn sync(&mut self, name: &str) -> io::Result<()>;
    /// Gives a file another name, in one step, also in the place of a file with that name.
    fn rename(&mut self, from: &str, to: &str) -> io::Result<()>;
    /// Comes back when new, changed and deleted names are on the disk itself.
    fn sync_folder(&mut self) -> io::Result<()>;
    /// Deletes a file.
    fn remove(&mut self, name: &str) -> io::Result<()>;
    /// Its bytes.
    fn length(&self, name: &str) -> io::Result<u64>;
    /// What it begins with, at most so many bytes.
    fn read(&self, name: &str, most: usize) -> io::Result<Vec<u8>>;
}

/// A real folder. Who may look into it is set by the setup.
#[derive(Debug)]
pub struct Folder {
    path: PathBuf,
    /// The file that is being written.
    open: Option<(String, File)>,
}

impl Folder {
    /// This folder; it is made if it isn't there.
    pub fn new(path: PathBuf) -> io::Result<Self> {
        fs::create_dir_all(&path)?;
        Ok(Self { path, open: None })
    }

    fn file(&mut self, name: &str) -> io::Result<&mut File> {
        match &mut self.open {
            Some((open, file)) if open == name => Ok(file),
            _ => Err(io::Error::other("not the file that is being written")),
        }
    }

    /// Windows refuses to rename or delete a file while a virus scanner looks at it, which takes a moment.
    fn patiently(what: impl Fn() -> io::Result<()>) -> io::Result<()> {
        let mut result = what();
        for _ in 0..20 {
            match &result {
                Err(e) if cfg!(windows) && matches!(e.raw_os_error(), Some(5 | 32 | 33)) => std::thread::sleep(std::time::Duration::from_millis(50)),
                _ => break,
            }
            result = what();
        }
        result
    }
}

impl Disk for Folder {
    fn names(&self) -> io::Result<Vec<String>> {
        // Names that aren't text aren't the store's.
        fs::read_dir(&self.path)?.map(|e| Ok(e?.file_name().into_string().ok())).filter_map(Result::transpose).collect()
    }

    fn create(&mut self, name: &str) -> io::Result<()> {
        self.open = None;
        let file = OpenOptions::new().write(true).create(true).truncate(true).open(self.path.join(name))?;
        self.open = Some((name.into(), file));
        Ok(())
    }

    fn append(&mut self, name: &str, bytes: &[u8]) -> io::Result<()> {
        self.file(name)?.write_all(bytes)
    }

    fn sync(&mut self, name: &str) -> io::Result<()> {
        self.file(name)?.sync_all()?;
        // Windows doesn't rename an open file.
        self.open = None;
        Ok(())
    }

    fn rename(&mut self, from: &str, to: &str) -> io::Result<()> {
        Self::patiently(|| fs::rename(self.path.join(from), self.path.join(to)))
    }

    /// Windows has no such call for a folder. It isn't needed there: a file that was pushed through is there after a power cut, if only under its
    /// name from before.
    fn sync_folder(&mut self) -> io::Result<()> {
        if cfg!(windows) { Ok(()) } else { File::open(&self.path)?.sync_all() }
    }

    fn remove(&mut self, name: &str) -> io::Result<()> {
        self.open = None;
        Self::patiently(|| fs::remove_file(self.path.join(name)))
    }

    fn length(&self, name: &str) -> io::Result<u64> {
        Ok(fs::metadata(self.path.join(name))?.len())
    }

    fn read(&self, name: &str, most: usize) -> io::Result<Vec<u8>> {
        let mut bytes = Vec::new();
        File::open(self.path.join(name))?.take(most as u64).read_to_end(&mut bytes)?;
        Ok(bytes)
    }
}
