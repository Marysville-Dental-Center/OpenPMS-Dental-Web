// SPDX-License-Identifier: AGPL-3.0-or-later
//! What the web server and the helper say to each other (docs/helper.md, "Connection"), and in [`pipe`] what the helper and its sensor part do.
//!
//! Each message is one JSON text with its `kind`. [`FromServer::read`] and [`FromHelper::read`] are the only ways in: they refuse what is too long,
//! broken or out of its bounds. A field that isn't known is passed over, so that a later version may add one that an older side can do without. One
//! that it can't do without needs a new version of the protocol.
