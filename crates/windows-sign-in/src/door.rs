// SPDX-License-Identifier: AGPL-3.0-or-later
//! Checks tickets with the system's Kerberos library.

use crate::{Account, Refused};
use libgssapi::{
    context::{SecurityContext, ServerCtx},
    credential::{Cred, CredUsage},
    error::Error,
    name::Name,
    oid::{GSS_MECH_KRB5, GSS_MECH_SPNEGO, GSS_NT_HOSTBASED_SERVICE, OidSet},
};
use std::fmt;

/// `KRB5KRB_AP_ERR_SKEW` of the Kerberos library (-1765328347).
const SKEW: u32 = 2_529_638_949;

/// The server's own account in the directory, which the browsers' tickets are for.
#[derive(Clone)]
pub struct Door(Cred);

/// Somebody whose ticket is good.
#[derive(Debug)]
pub struct Passed {
    /// Whose.
    pub account: Account,
    /// The server's proof for the browser, for [`crate::proof`].
    pub proof: Option<Vec<u8>>,
}

impl fmt::Debug for Door {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Door")
    }
}

impl Door {
    /// `host` is the name in the browsers' address line. The key of `HTTP/<host>` is in the key table that the system's settings or `KRB5_KTNAME` name.
    ///
    /// # Errors
    /// When there is no such key.
    pub fn open(host: &str) -> Result<Self, Error> {
        let name = Name::new(format!("HTTP@{host}").as_bytes(), Some(GSS_NT_HOSTBASED_SERVICE))?.canonicalize(Some(GSS_MECH_KRB5))?;
        let mut ways = OidSet::new();
        ways.add(GSS_MECH_KRB5)?;
        ways.add(GSS_MECH_SPNEGO)?;
        Cred::acquire(Some(&name), None, CredUsage::Accept, Some(&ways)).map(Self)
    }

    /// Whose ticket it is. It works with the processor only, apart from a short note on the disk against tickets that are shown twice.
    ///
    /// # Errors
    /// When nobody is to be signed in with it.
    pub fn check(&self, ticket: &[u8]) -> Result<Passed, Refused> {
        let refused = |error: Error| {
            let text = error.to_string();
            // Inside SPNEGO the library gives the code a number of its own, and only the text is left.
            if error.minor == SKEW || text.contains("Clock skew") { Refused::Clock } else { Refused::Ticket(text) }
        };
        let mut context = ServerCtx::new(Some(self.0.clone()));
        let proof = context.step(ticket, None).map_err(refused)?;
        if !context.is_complete() {
            // Another round would have to come over the same connection, which is how NTLM works and not Kerberos.
            return Err(Refused::Unreadable);
        }
        let name = context.source_name().and_then(|name| name.display_name()).map_err(refused)?;
        let account = std::str::from_utf8(&name).ok().and_then(Account::read).ok_or(Refused::Nobody)?;
        Ok(Passed { account, proof: proof.map(|token| token.to_vec()) })
    }
}
