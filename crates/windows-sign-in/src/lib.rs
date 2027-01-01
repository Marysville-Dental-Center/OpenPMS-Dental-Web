// SPDX-License-Identifier: AGPL-3.0-or-later
//! Finds out which Windows account somebody has: from the browser's Kerberos ticket, or by asking the practice's directory about a name and a password.
//!
//! The browser is asked with `WWW-Authenticate: Negotiate` and answers with `Authorization: Negotiate <ticket>`. The system's Kerberos library checks the ticket with the key of the
//! server's own account in the practice's directory. NTLM, which browsers send when they have no ticket, is refused.

mod directory;
#[cfg(feature = "kerberos")]
mod door;

#[cfg(feature = "kerberos")]
pub use door::{Door, Passed};

pub use directory::{Answer, Directory};

use base64::{Engine, prelude::BASE64_STANDARD};
use std::fmt;

/// No ticket is as long. Windows keeps them below 64 KB.
const LONGEST: usize = 96 << 10;

/// A person's Windows account.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Account {
    /// `anna`
    pub name: String,
    /// `EXAMPLE.TEST`
    pub realm: String,
}

impl Account {
    /// Reads `anna@EXAMPLE.TEST`. A computer (`FRONT-1$`) or a service (`HTTP/pms.example.test`) is nobody who can sign in.
    #[must_use]
    pub fn read(principal: &str) -> Option<Self> {
        let (name, realm) = principal.rsplit_once('@')?;
        let is_person = !name.is_empty() && !realm.is_empty() && !name.ends_with('$') && !name.contains(['/', '\\', '@']);
        is_person.then(|| Self { name: name.into(), realm: realm.into() })
    }
}

/// Why nobody is signed in. Then the form with name and password comes.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Refused {
    /// The browser sent nothing: it has no ticket, or isn't told to show one here.
    Nothing,
    /// It sent NTLM: it found no ticket for this server.
    Ntlm,
    /// What it sent is no ticket.
    Unreadable,
    /// The ticket is good, but the clocks of the two computers differ by more than five minutes.
    Clock,
    /// It is a computer's or a service's.
    Nobody,
    /// The Kerberos library refused it. Its words are for the log; they name no person.
    Ticket(String),
}

impl fmt::Display for Refused {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Nothing => f.write_str("the browser showed no Windows account"),
            Self::Ntlm => f.write_str("the browser found no Kerberos ticket and offered NTLM"),
            Self::Unreadable => f.write_str("what the browser sent is no ticket"),
            Self::Clock => f.write_str("the clock of the computer and the clock of the server differ by more than five minutes"),
            Self::Nobody => f.write_str("the ticket belongs to a computer or a service"),
            Self::Ticket(why) => write!(f, "the ticket was refused: {why}"),
        }
    }
}

impl std::error::Error for Refused {}

/// The ticket in an `Authorization` header.
///
/// # Errors
/// When there is none, or something else.
pub fn ticket(authorization: Option<&str>) -> Result<Vec<u8>, Refused> {
    let (scheme, value) = authorization.and_then(|value| value.split_once(' ')).ok_or(Refused::Nothing)?;
    if !scheme.eq_ignore_ascii_case("negotiate") {
        return Err(Refused::Nothing);
    }
    let value = value.trim();
    if value.len() > LONGEST {
        return Err(Refused::Unreadable);
    }
    let ticket = BASE64_STANDARD.decode(value).map_err(|_| Refused::Unreadable)?;
    if ticket.starts_with(b"NTLMSSP\0") { Err(Refused::Ntlm) } else { Ok(ticket) }
}

/// The header for the answer: the server's own proof to the browser.
#[must_use]
pub fn proof(token: &[u8]) -> String {
    format!("Negotiate {}", BASE64_STANDARD.encode(token))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_person_is_an_account() {
        let anna = Account { name: "anna".into(), realm: "EXAMPLE.TEST".into() };
        assert_eq!(Account::read("anna@EXAMPLE.TEST"), Some(anna));
        for not in ["FRONT-1$@EXAMPLE.TEST", "HTTP/pms.example.test@EXAMPLE.TEST", "anna", "@EXAMPLE.TEST", "anna@", "a@b@EXAMPLE.TEST", ""] {
            assert_eq!(Account::read(not), None, "{not}");
        }
    }

    #[test]
    fn what_is_no_ticket_is_told_apart() {
        assert_eq!(ticket(None), Err(Refused::Nothing));
        assert_eq!(ticket(Some("Basic YTpi")), Err(Refused::Nothing));
        assert_eq!(ticket(Some("Negotiate TlRMTVNTUAABAAAA")), Err(Refused::Ntlm));
        assert_eq!(ticket(Some("Negotiate ???")), Err(Refused::Unreadable));
        assert_eq!(ticket(Some(&format!("Negotiate {}", "A".repeat(LONGEST + 4)))), Err(Refused::Unreadable));
        assert_eq!(ticket(Some("negotiate YII=")), Ok(vec![0x60, 0x82]));
    }
}
