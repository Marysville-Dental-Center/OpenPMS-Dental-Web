// SPDX-License-Identifier: AGPL-3.0-or-later
//! The locked store (docs/helper.md, "The locked store"): every image, and every note about one, until the API has it.
//!
//! One file for each, named by its key. It is written under another name, pushed through to the disk and only then renamed. So whatever is there at
//! the next start under the other name is either whole, and then it is taken, or cut off, and then it was never said to be stored.
mod disk;
mod seal;
#[cfg(test)]
mod tests;

pub use disk::{Disk, Folder};
pub use seal::Keeper;

use helper_protocol::{Image, ImageKey, Key, Note, NoteKey};
use seal::{Bad, Sealed};
use serde::{Serialize, de::DeserializeOwned};
use sha2::{Digest, Sha256};
use std::{fmt, io};

const IMAGE: &str = ".image";
const NOTE: &str = ".note";
/// Behind the name of a file that is being written.
const NEW: &str = ".new";
/// Behind the name of one that was cut off.
const BROKEN: &str = ".broken";

/// Why the store couldn't do it. It never holds anything of what is in a file.
#[derive(Debug)]
pub enum Fault {
    /// The disk.
    Disk(io::Error),
    /// The computer's key can't be used now. The file is as it was.
    Locked(io::Error),
    /// This isn't what was written.
    Damaged,
    /// What was to be written doesn't fit its own description.
    Misfit,
}

impl fmt::Display for Fault {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Disk(e) => write!(f, "the disk: {e}"),
            Self::Locked(e) => write!(f, "the computer's key can't be used: {e}"),
            Self::Damaged => f.write_str("the file is damaged"),
            Self::Misfit => f.write_str("the files don't fit their description"),
        }
    }
}
impl std::error::Error for Fault {}

impl From<io::Error> for Fault {
    fn from(e: io::Error) -> Self {
        Self::Disk(e)
    }
}
impl From<Bad> for Fault {
    fn from(bad: Bad) -> Self {
        match bad {
            Bad::Keeper(e) => Self::Locked(e),
            Bad::Seal => Self::Damaged,
        }
    }
}

/// What is there at the start.
#[derive(Debug, Default)]
pub struct Found {
    /// The images that wait.
    pub images: Vec<Image>,
    /// The notes.
    pub notes: Vec<Note>,
    /// Files that were cut off while they were written, by their new name. Nobody was told that they are stored. They stay, for whoever wants to
    /// look.
    pub set_aside: Vec<String>,
    /// Files that were whole once and can't be read, and why. They stay as they are: with the right key they may be read again.
    pub unreadable: Vec<(String, Fault)>,
}

/// The store on this disk, with this keeper of the computer's key.
#[derive(Debug)]
pub struct Store<D, K> {
    disk: D,
    keeper: K,
}

impl<D: Disk, K: Keeper> Store<D, K> {
    /// Opens it and says what is in it. Files of other names are left alone.
    pub fn open(disk: D, keeper: K) -> io::Result<(Self, Found)> {
        let mut store = Self { disk, keeper };
        let mut found = Found::default();
        let mut names = store.disk.names()?;
        names.sort();
        // First those that a cut may have left behind. One is newer than the file whose place it was to take.
        for new in names.iter().filter(|n| n.ends_with(NEW)) {
            let name = new.trim_end_matches(NEW);
            let whole = match name.strip_suffix(IMAGE).map(str::parse) {
                Some(Ok(key)) => store.read_image(new, key).map(|_| ()),
                _ => match name.strip_suffix(NOTE).map(str::parse::<NoteKey>) {
                    Some(Ok(key)) => store.read::<Note, _>(new, key).map(|_| ()),
                    _ => continue,
                },
            };
            match whole {
                Ok(()) => store.disk.rename(new, name)?,
                Err(Fault::Damaged | Fault::Misfit) => {
                    let aside = format!("{name}{BROKEN}");
                    store.disk.rename(new, &aside)?;
                    found.set_aside.push(aside);
                }
                Err(fault) => found.unreadable.push((new.clone(), fault)),
            }
        }
        store.disk.sync_folder()?;
        for name in store.disk.names()? {
            let fault = if let Some(Ok(key)) = name.strip_suffix(IMAGE).map(str::parse) {
                store.describe(&name, key).map(|image| found.images.push(image)).err()
            } else if let Some(Ok(key)) = name.strip_suffix(NOTE).map(str::parse::<NoteKey>) {
                store.read(&name, key).map(|(note, _): (Note, _)| found.notes.push(note)).err()
            } else {
                None
            };
            found.unreadable.extend(fault.map(|f| (name, f)));
        }
        found.images.sort_by_key(|i| (i.taken_at, i.image));
        found.notes.sort_by_key(|n| (n.at, n.note));
        Ok((store, found))
    }

    /// Writes an image with its files, in the order of [`Image::files`]. When it returns, a power cut can't take it any more.
    pub fn put_image(&mut self, image: &Image, files: &[&[u8]]) -> Result<(), Fault> {
        let fits = image.files.len() == files.len() && image.files.iter().zip(files).all(|(d, f)| d.bytes == f.len() as u64);
        if !fits {
            return Err(Fault::Misfit);
        }
        self.put(&format!("{}{IMAGE}", image.image), image.image, image, files)
    }

    /// Writes a note, in the place of the one with the same key if there is one.
    pub fn put_note(&mut self, note: &Note) -> Result<(), Fault> {
        self.put(&format!("{}{NOTE}", note.note), note.note, note, &[])
    }

    fn put<T>(&mut self, name: &str, key: Key<T>, head: &impl Serialize, files: &[&[u8]]) -> Result<(), Fault> {
        let head = serde_json::to_vec(head).map_err(|_| Fault::Misfit)?;
        let new = format!("{name}{NEW}");
        let written = self.write(&new, key.bytes(), &head, files).and_then(|()| {
            self.disk.rename(&new, name)?;
            Ok(self.disk.sync_folder()?)
        });
        if written.is_err() {
            // What is left of it would only take room. If that fails too, the next start looks at it.
            let _ = self.disk.remove(&new);
        }
        written
    }

    fn write(&mut self, new: &str, key: &[u8; 16], head: &[u8], files: &[&[u8]]) -> Result<(), Fault> {
        let (mut sealed, start) = Sealed::new(&self.keeper, key, head, files.iter().map(|f| f.len()).sum())?;
        self.disk.create(new)?;
        self.disk.append(new, &start)?;
        // The pieces go over the borders of the files, so that only the very last one may be short.
        let mut piece = Vec::with_capacity(seal::PIECE + seal::TAG);
        for mut rest in files.iter().copied() {
            while !rest.is_empty() {
                let n = rest.len().min(seal::PIECE - piece.len());
                piece.extend_from_slice(&rest[..n]);
                rest = &rest[n..];
                if piece.len() == seal::PIECE {
                    self.disk.append(new, sealed.close(&mut piece)?)?;
                    piece.clear();
                }
            }
        }
        if !piece.is_empty() {
            self.disk.append(new, sealed.close(&mut piece)?)?;
        }
        Ok(self.disk.sync(new)?)
    }

    /// The image with its files, checked against the marks that were made when they arrived.
    pub fn image(&self, key: ImageKey) -> Result<(Image, Vec<Vec<u8>>), Fault> {
        self.read_image(&format!("{key}{IMAGE}"), key)
    }

    fn read_image(&self, name: &str, key: ImageKey) -> Result<(Image, Vec<Vec<u8>>), Fault> {
        let (image, mut rest): (Image, Vec<u8>) = self.read(name, key)?;
        let mut files = Vec::new();
        for file in &image.files {
            let n = usize::try_from(file.bytes).ok().filter(|n| *n <= rest.len()).ok_or(Fault::Damaged)?;
            let after = rest.split_off(n);
            if Sha256::digest(&rest)[..] != file.sha256 {
                return Err(Fault::Damaged);
            }
            files.push(std::mem::replace(&mut rest, after));
        }
        if image.image == key && rest.is_empty() { Ok((image, files)) } else { Err(Fault::Damaged) }
    }

    /// Only what an image belongs to, without reading all of it. That it is as long as it should be is looked at.
    fn describe(&self, name: &str, key: ImageKey) -> Result<Image, Fault> {
        let length = self.disk.length(name)?;
        let start = self.disk.read(name, seal::MAX_START)?;
        let (_, head, at) = Sealed::open(&self.keeper, key.bytes(), &start, length)?;
        let image: Image = serde_json::from_slice(&head).map_err(|_| Fault::Damaged)?;
        let files = image.files.iter().try_fold(0_u64, |sum, f| sum.checked_add(f.bytes)).ok_or(Fault::Damaged)?;
        let pieces = files.div_ceil(seal::PIECE as u64);
        let is_whole = pieces.checked_mul(seal::TAG as u64).and_then(|n| n.checked_add(files)?.checked_add(at as u64)) == Some(length);
        if image.image == key && is_whole { Ok(image) } else { Err(Fault::Damaged) }
    }

    fn read<H: DeserializeOwned, T>(&self, name: &str, key: Key<T>) -> Result<(H, Vec<u8>), Fault> {
        let all = self.disk.read(name, usize::MAX)?;
        let (mut sealed, head, at) = Sealed::open(&self.keeper, key.bytes(), &all, all.len() as u64)?;
        let head = serde_json::from_slice(&head).map_err(|_| Fault::Damaged)?;
        let mut files = Vec::with_capacity(all.len() - at);
        for piece in all[at..].chunks(seal::PIECE + seal::TAG) {
            files.extend_from_slice(&sealed.next(piece)?);
        }
        Ok((head, files))
    }

    /// Deletes an image's file. Only after the API has filed it, or a person has discarded it. That it is gone already is fine.
    pub fn delete_image(&mut self, key: ImageKey) -> io::Result<()> {
        self.delete(&format!("{key}{IMAGE}"))
    }

    /// Deletes a note's file.
    pub fn delete_note(&mut self, key: NoteKey) -> io::Result<()> {
        self.delete(&format!("{key}{NOTE}"))
    }

    fn delete(&mut self, name: &str) -> io::Result<()> {
        // If the power goes off now, it comes back and is offered once more. Whoever has it then only says so again.
        for name in [format!("{name}{NEW}"), name.into()] {
            match self.disk.remove(&name) {
                Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
                _ => {}
            }
        }
        self.disk.sync_folder()
    }
}
