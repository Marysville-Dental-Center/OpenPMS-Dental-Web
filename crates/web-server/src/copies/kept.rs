// SPDX-License-Identifier: AGPL-3.0-or-later
//! Where the copies lie, and what is still to be told of their use: files of the web server's own, each locked with the key from the system's key store.

use super::made::Copy;
use crate::{sessions::random, utc};
use api_client::CopyUse;
use ring::aead::{AES_256_GCM, Aad, LessSafeKey, Nonce, UnboundKey};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::{
    fs::{self, OpenOptions},
    io::{self, Write},
    os::unix::fs::{DirBuilderExt, OpenOptionsExt},
    path::{Path, PathBuf},
};
use zeroize::Zeroizing;

/// Another form of what is kept is another mark: an older copy is then thrown away, and not read wrongly.
const MARK: &str = "OPC1";
const COPY: &str = "copy";
const USE: &str = "use";
/// So many uses are kept until the API has them.
const MOST_USES: usize = 2000;

pub struct Kept {
    folder: PathBuf,
    key: LessSafeKey,
    /// Of which practice: the address of its API. A file of another one can't be opened.
    practice: String,
}

/// A use that the API hasn't confirmed.
#[derive(Serialize, Deserialize)]
pub struct Untold {
    pub user: i64,
    /// When, in milliseconds since 1970.
    pub at: i64,
    /// Always the same until the API has it, so that it is written once.
    pub key: String,
    pub uses: Vec<CopyUse>,
}

impl Kept {
    pub fn open(folder: PathBuf, key: &[u8], practice: String) -> io::Result<Self> {
        let key = UnboundKey::new(&AES_256_GCM, key).map_err(|_| io::Error::other("the key for the copies of the schedule has 32 bytes"))?;
        fs::DirBuilder::new().recursive(true).mode(0o700).create(&folder)?;
        Ok(Self { folder, key: LessSafeKey::new(key), practice })
    }

    fn bound(&self) -> Vec<u8> {
        [MARK.as_bytes(), b"\0", self.practice.as_bytes()].concat()
    }

    /// Writes it whole or not at all, in the place of `old`. Gives the new file.
    fn write(&self, kind: &str, what: &impl Serialize, old: Option<&Path>) -> io::Result<PathBuf> {
        let mut number = [0; 12];
        getrandom::fill(&mut number).map_err(|e| io::Error::other(e.to_string()))?;
        let mut content = Zeroizing::new(serde_json::to_vec(what)?);
        self.key
            .seal_in_place_append_tag(Nonce::assume_unique_for_key(number), Aad::from(self.bound()), &mut *content)
            .map_err(|_| io::Error::other("not locked"))?;
        // A name by chance: it says nothing of anybody.
        let path = old.map_or_else(|| self.folder.join(format!("{}.{kind}", random::<16>())), Path::to_owned);
        let beside = path.with_extension("new");
        let written = (|| {
            let mut file = OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).open(&beside)?;
            file.write_all(&number)?;
            file.write_all(&content)?;
            file.sync_all()?;
            fs::rename(&beside, &path)
        })();
        if written.is_err() {
            let _ = fs::remove_file(&beside);
        }
        written.map(|()| path)
    }

    /// None for what isn't ours, was changed, or is of another form.
    fn read<T: DeserializeOwned>(&self, path: &Path) -> Option<T> {
        let mut content = Zeroizing::new(fs::read(path).ok()?);
        let (number, locked) = content.split_first_chunk_mut::<12>()?;
        let plain = self.key.open_in_place(Nonce::assume_unique_for_key(*number), Aad::from(self.bound()), locked).ok()?;
        serde_json::from_slice(plain).ok()
    }

    fn files(&self, kind: &str) -> Vec<PathBuf> {
        let Ok(all) = fs::read_dir(&self.folder) else { return Vec::new() };
        all.filter_map(|one| Some(one.ok()?.path())).filter(|path| path.extension().is_some_and(|extension| extension == kind)).collect()
    }

    /// Every copy that is good now, with its file. What is over or can't be read is thrown away.
    pub fn copies(&self) -> Vec<(PathBuf, Copy)> {
        // What a write that was cut off has left.
        self.files("new").iter().for_each(|path| gone(path));
        let good = |path: &PathBuf| self.read::<Copy>(path).filter(|copy| copy.ends().is_some_and(|ends| ends > utc::now()));
        self.files(COPY)
            .into_iter()
            .filter_map(|path| {
                good(&path)
                    .or_else(|| {
                        gone(&path);
                        None
                    })
                    .map(|copy| (path, copy))
            })
            .collect()
    }

    pub fn copy(&self, path: &Path) -> Option<Copy> {
        self.read(path)
    }

    pub fn keep(&self, copy: &Copy, old: Option<&Path>) -> io::Result<PathBuf> {
        self.write(COPY, copy, old)
    }

    pub fn note(&self, untold: &Untold) -> io::Result<()> {
        if self.files(USE).len() >= MOST_USES {
            return Err(io::Error::other("too many uses are kept already"));
        }
        self.write(USE, untold, None).map(drop)
    }

    /// What the API still has to be told, the oldest first.
    pub fn untold(&self) -> Vec<(PathBuf, Untold)> {
        let mut all: Vec<(PathBuf, Untold)> = self.files(USE).into_iter().filter_map(|path| Some((path.clone(), self.read(&path)?))).collect();
        all.sort_by_key(|(_, one)| one.at);
        all
    }
}

pub fn gone(path: &Path) {
    let _ = fs::remove_file(path);
}
