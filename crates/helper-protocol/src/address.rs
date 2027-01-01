// SPDX-License-Identifier: AGPL-3.0-or-later
//! The web server's addresses for helpers. They never change: a helper with images on its disk must find them with every later version of the server.

use crate::{ImageKey, Role};
use std::str::FromStr;

/// Here the helper connects, by WebSocket.
pub const CONNECTION: &str = "/helper/connection";
/// The header of an upload with the ticket of [`crate::FromServer::Send`], in hexadecimal digits.
pub const TICKET: &str = "openpms-ticket";

/// Here a file of an image is put, by `PUT`.
pub fn upload(image: ImageKey, role: Role) -> String {
    format!("/helper/images/{image}/{}", role.name())
}

impl Role {
    /// Its name in an address, which is also that in messages.
    pub fn name(self) -> &'static str {
        match self {
            Self::Picture => "picture",
            Self::Display => "display",
            Self::Description => "description",
        }
    }
}

impl FromStr for Role {
    type Err = ();

    fn from_str(name: &str) -> Result<Self, ()> {
        [Self::Picture, Self::Display, Self::Description].into_iter().find(|role| role.name() == name).ok_or(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_role_has_the_same_name_in_an_address_and_in_a_message() {
        for role in [Role::Picture, Role::Display, Role::Description] {
            assert_eq!(serde_json::to_string(&role).expect("JSON"), format!("\"{}\"", role.name()));
            assert_eq!(role.name().parse(), Ok(role));
        }
        assert_eq!("Picture".parse::<Role>(), Err(()));
    }

    #[test]
    fn the_addresses_never_change() {
        let image = ImageKey::from_random([2; 16]);
        assert_eq!(upload(image, Role::Picture), "/helper/images/02020202-0202-4202-8202-020202020202/picture");
        assert_eq!((CONNECTION, TICKET), ("/helper/connection", "openpms-ticket"));
    }
}
