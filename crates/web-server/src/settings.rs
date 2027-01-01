// SPDX-License-Identifier: AGPL-3.0-or-later
//! What the server must know to start. Everything else is a setting of the practice in Open PMS.

use std::{env, error::Error, net::SocketAddr, path::PathBuf};

pub struct Settings {
    pub listen: SocketAddr,
    /// The names, with their port, under which browsers may ask. Another name in a request is a trick.
    pub names: Vec<String>,
    /// `https://name:port`
    pub api: String,
    pub authority: PathBuf,
    pub certificate: PathBuf,
    pub key: PathBuf,
}

impl Settings {
    pub fn read() -> Result<Self, Box<dyn Error + Send + Sync>> {
        let needed = |name: &str| env::var(name).map_err(|_| format!("{name} is missing (docs/web-server.md, \"Starting it\")"));
        let listen: SocketAddr = env::var("OPENPMS_WEB_LISTEN").as_deref().unwrap_or("127.0.0.1:8080").parse()?;
        if !listen.ip().is_loopback() {
            return Err("This version has no HTTPS yet, so it listens only on this computer itself (127.0.0.1).".into());
        }
        let port = listen.port();
        let names = env::var("OPENPMS_WEB_NAMES").unwrap_or_else(|_| format!("127.0.0.1:{port},localhost:{port}"));
        Ok(Self {
            listen,
            names: names.split(',').map(|name| name.trim().to_ascii_lowercase()).collect(),
            api: needed("OPENPMS_API_ADDRESS")?,
            authority: needed("OPENPMS_API_AUTHORITY")?.into(),
            certificate: needed("OPENPMS_API_CERTIFICATE")?.into(),
            key: needed("OPENPMS_API_KEY")?.into(),
        })
    }
}
