// SPDX-License-Identifier: AGPL-3.0-or-later
//! Which helpers there are, and which browser is beside which (docs/helper.md, "Pairing").

use helper_protocol::{CODE_LENGTH, CODE_SIGNS};
use ring::digest::{SHA256, digest};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, time::Duration};
use subtle::ConstantTimeEq;

/// A code is good for so long.
pub const CODE_LIFE: Duration = Duration::from_secs(5 * 60);
/// After so many wrong ones since it was made, a code is void, whoever typed them.
const WRONG: u8 = 5;

/// A helper that was paired. Nothing of it is a secret.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Known {
    /// Its public key.
    pub key: Vec<u8>,
    /// The computer's name, as it gave it itself.
    pub computer: String,
    /// Who paired it, and when, in milliseconds since 1970 (UTC).
    pub by: i64,
    pub at: i64,
    /// When it was last there, the same way. Kept when a connection begins and when it ends; of one that stands, only the hub knows it to the second.
    #[serde(default)]
    pub seen: i64,
}

/// All that is kept of the pairings, and has to outlive a restart. If it is lost, the helpers are paired again; their images stay with them.
#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Book {
    /// The highest number there ever was. None is given twice, or the mark of an old browser would fit a new helper.
    last: u64,
    helpers: BTreeMap<u64, Known>,
    /// The browsers: the SHA-256 of the mark, in hexadecimal, and the helper beside it. Who reads this has no mark.
    marks: BTreeMap<String, u64>,
}

fn hash(mark: &str) -> String {
    digest(&SHA256, mark.as_bytes()).as_ref().iter().map(|byte| format!("{byte:02x}")).collect()
}

impl Book {
    pub fn helper(&self, number: u64) -> Option<&Known> {
        self.helpers.get(&number)
    }

    /// All, with their numbers.
    pub fn all(&self) -> impl Iterator<Item = (u64, &Known)> {
        self.helpers.iter().map(|(number, known)| (*number, known))
    }

    /// It was there at this time. Whether that is news.
    pub fn seen(&mut self, number: u64, ms: i64) -> bool {
        self.helpers.get_mut(&number).is_some_and(|known| std::mem::replace(&mut known.seen, ms) != ms)
    }

    /// The helper beside the browser with this mark.
    pub fn beside(&self, mark: &str) -> Option<u64> {
        self.marks.get(&hash(mark)).copied()
    }

    /// Keeps a helper and the browser beside it. A helper that is known by its key keeps its number: that is a second browser on the same computer.
    pub fn pair(&mut self, known: Known, mark: &str) -> u64 {
        let number = self.helpers.iter().find(|(_, other)| other.key == known.key).map(|(number, _)| *number).unwrap_or_else(|| {
            self.last += 1;
            self.last
        });
        self.helpers.insert(number, known);
        self.marks.insert(hash(mark), number);
        number
    }

    /// Ends a helper, and the marks of all browsers beside it.
    pub fn remove(&mut self, number: u64) -> bool {
        self.marks.retain(|_, helper| *helper != number);
        self.helpers.remove(&number).is_some()
    }
}

/// The codes that are shown somewhere now.
#[derive(Debug, Default)]
pub struct Codes(Vec<Code>);

#[derive(Debug)]
struct Code {
    text: String,
    /// The connection whose helper shows it.
    connection: u64,
    until: Duration,
    wrong: u8,
}

impl Codes {
    /// A new one for this connection, in the place of the one it had.
    pub fn make(&mut self, connection: u64, random: &[u8; 32], at: Duration) -> String {
        self.forget(connection);
        let signs = CODE_SIGNS.as_bytes();
        // There are 32 signs, so every one is as likely as any other.
        let text: String = random.iter().take(CODE_LENGTH).map(|byte| signs[usize::from(*byte) % signs.len()] as char).collect();
        self.0.push(Code { text: text.clone(), connection, until: at + CODE_LIFE, wrong: 0 });
        text
    }

    pub fn forget(&mut self, connection: u64) {
        self.0.retain(|code| code.connection != connection);
    }

    /// Takes the code out that was typed, and says whose it was. A wrong one counts against all that are open: nobody can know which was meant.
    pub fn typed(&mut self, typed: &str, at: Duration) -> Option<u64> {
        let typed: String = typed.chars().filter(|c| !c.is_whitespace() && *c != '-').map(|c| c.to_ascii_uppercase()).collect();
        let is_it = |code: &Code| at < code.until && bool::from(code.text.as_bytes().ct_eq(typed.as_bytes()));
        if let Some(place) = self.0.iter().position(is_it) {
            return Some(self.0.swap_remove(place).connection);
        }
        self.0.iter_mut().for_each(|code| code.wrong += 1);
        None
    }

    /// The connections whose code is over or void, and that need another.
    pub fn over(&mut self, at: Duration) -> Vec<u64> {
        self.0.extract_if(.., |code| at >= code.until || code.wrong >= WRONG).map(|code| code.connection).collect()
    }
}
