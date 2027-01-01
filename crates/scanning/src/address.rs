// SPDX-License-Identifier: AGPL-3.0-or-later
//! The address of a scanner, and the path of a job from what the scanner calls it.

use crate::{Error, Result};
use http::Uri;

/// Longer than any address a scanner has a reason to name.
const LONGEST: usize = 1024;

/// Where one scanner is.
#[derive(Clone, Debug)]
pub(crate) struct Address {
    pub https: bool,
    /// As in the address, an IPv6 address in brackets.
    host: String,
    pub port: u16,
    /// What all its paths begin with, without a slash at the end.
    base: String,
}

impl Address {
    /// Reads `http://` or `https://`, a host, perhaps a port, perhaps a path. Without a path it is `/eSCL`. It stands in an
    /// example in sane-airscan; that nearly all scanners use it is not verified.
    pub fn parse(text: &str) -> Result<Self> {
        let (https, host, port, path) = split(text.trim()).ok_or(Error::BadEntry)?;
        let base = match path.trim_end_matches('/') {
            "" => "/eSCL",
            path => path,
        };
        if !is_plain_path(base) {
            return Err(Error::BadEntry);
        }
        Ok(Self { https, host, port: port.unwrap_or(default_port(https)), base: base.to_owned() })
    }

    /// The host as the system's functions want it, without brackets.
    pub fn bare_host(&self) -> &str {
        self.host.trim_start_matches('[').trim_end_matches(']')
    }

    /// The host as it is written in the `Host` line of a request.
    pub fn host_line(&self, always_with_port: bool) -> String {
        if always_with_port || self.port != default_port(self.https) { format!("{}:{}", self.host, self.port) } else { self.host.clone() }
    }

    /// A path of the scanner, such as `ScannerStatus`.
    pub fn path(&self, name: &str) -> String {
        format!("{}/{name}", self.base)
    }

    /// The path of a job, with its query if there is one, from the `Location` the scanner gave.
    ///
    /// Only these two are taken. Whatever host, port and scheme stand before them are passed over: the connection goes to the address from Setup all
    /// the same. sane-airscan does so with the host, as scanners misname themselves.
    pub fn own_path(&self, location: &str) -> Result<String> {
        let location = location.trim();
        if location.is_empty() || location.len() > LONGEST {
            return Err(Error::NotUnderstood);
        }
        let (place, query) = location.split_once('?').map_or((location, None), |(place, query)| (place, Some(query)));
        let after_scheme = match place.split_once("://") {
            Some((scheme, rest)) if !scheme.contains('/') => Some(rest),
            // An address without its scheme, which names a host all the same.
            _ => place.strip_prefix("//"),
        };
        let path = if place.is_empty() {
            return Err(Error::NotUnderstood);
        } else if let Some(rest) = after_scheme {
            rest.find('/').map(|start| rest[start..].to_owned()).ok_or(Error::NotUnderstood)?
        } else if place.starts_with('/') {
            place.to_owned()
        } else if place.split('/').next().is_some_and(|first| first.contains(':')) {
            return Err(Error::NotUnderstood);
        } else {
            self.path(place)
        };
        let path = path.trim_end_matches('/');
        if !is_plain_path(path) {
            return Err(Error::NotUnderstood);
        }
        match query {
            None | Some("") => Ok(path.to_owned()),
            Some(query) if query.bytes().all(is_plain) => Ok(format!("{path}?{query}")),
            Some(_) => Err(Error::NotUnderstood),
        }
    }
}

/// The path of something below a path, before the query if there is one.
pub(crate) fn below(path: &str, name: &str) -> String {
    match path.split_once('?') {
        Some((path, query)) => format!("{path}/{name}?{query}"),
        None => format!("{path}/{name}"),
    }
}

fn default_port(https: bool) -> u16 {
    if https { 443 } else { 80 }
}

/// Takes an address apart: HTTPS or not, host, port if it is named, path. Nothing if it has parts that have no place in it.
fn split(text: &str) -> Option<(bool, String, Option<u16>, String)> {
    let uri: Uri = text.parse().ok()?;
    let https = match uri.scheme_str()?.to_ascii_lowercase().as_str() {
        "https" => true,
        "http" => false,
        _ => return None,
    };
    let authority = uri.authority()?;
    let host = authority.host();
    // What follows the host must be a port. This also finds a name and password before the host, and a port that isn't a number.
    let port = match authority.as_str().strip_prefix(host)? {
        "" => None,
        rest => Some(rest.strip_prefix(':')?.parse::<u16>().ok().filter(|port| *port != 0)?),
    };
    if host.is_empty() || uri.query().is_some() || text.contains('#') {
        return None;
    }
    Some((https, host.to_ascii_lowercase(), port, uri.path().to_owned()))
}

/// Whether a path has only ordinary characters and no part that leads upward.
fn is_plain_path(path: &str) -> bool {
    path.len() > 1 && path.starts_with('/') && path.bytes().all(is_plain) && !path.split('/').any(|part| part == "." || part == "..")
}

fn is_plain(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || b"/-._~%:@!$&'()*+,;=".contains(&byte)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn own(location: &str) -> Result<String> {
        Address::parse("http://192.0.2.20").expect("a good address").own_path(location)
    }

    #[test]
    fn an_address_has_a_scheme_a_host_and_little_else() {
        let plain = Address::parse("http://scanner.example.com").expect("a good address");
        assert_eq!((plain.https, plain.port, plain.path("ScannerStatus").as_str()), (false, 80, "/eSCL/ScannerStatus"));
        let full = Address::parse(" https://[2001:db8::1]:8443/scan/eSCL/ ").expect("a good address");
        assert_eq!((full.https, full.port, full.path("ScanJobs").as_str()), (true, 8443, "/scan/eSCL/ScanJobs"));
        assert_eq!((full.bare_host(), full.host_line(false).as_str()), ("2001:db8::1", "[2001:db8::1]:8443"));
        assert_eq!((plain.host_line(false).as_str(), plain.host_line(true).as_str()), ("scanner.example.com", "scanner.example.com:80"));
        for bad in [
            "",
            "192.0.2.20",
            "ftp://192.0.2.20",
            "http://",
            "http://a:b@192.0.2.20",
            "http://192.0.2.20:99999",
            "http://192.0.2.20:0",
            "http://192.0.2.20:",
            "http://192.0.2.20/?a=b",
            "http://192.0.2.20/../x",
            "http://192.0.2.20/#x",
        ] {
            assert_eq!(Address::parse(bad).err(), Some(Error::BadEntry), "{bad}");
        }
    }

    #[test]
    fn of_a_location_only_path_and_query_are_taken() {
        for location in [
            "http://192.0.2.20/eSCL/ScanJobs/7",
            "http://192.0.2.20:8080/eSCL/ScanJobs/7/",
            "HTTPS://192.0.2.99/eSCL/ScanJobs/7",
            "http://192.0.2.20@192.0.2.99/eSCL/ScanJobs/7",
            "http://localhost/eSCL/ScanJobs/7",
            // sane-airscan: the Xerox B205 and B215 give a broken IPv6 address like this.
            "http://[fe80/eSCL/ScanJobs/7",
            "//192.0.2.99/eSCL/ScanJobs/7",
            "/eSCL/ScanJobs/7",
            "ScanJobs/7",
            "ScanJobs/7?",
        ] {
            assert_eq!(own(location).as_deref(), Ok("/eSCL/ScanJobs/7"), "{location}");
        }
        for location in ["http://192.0.2.99/eSCL/ScanJobs/7?a=1", "/eSCL/ScanJobs/7/?a=1", "ScanJobs/7?a=1"] {
            assert_eq!(own(location).as_deref(), Ok("/eSCL/ScanJobs/7?a=1"), "{location}");
        }
        assert_eq!(below("/eSCL/ScanJobs/7", "NextDocument"), "/eSCL/ScanJobs/7/NextDocument");
        assert_eq!(below("/eSCL/ScanJobs/7?a=1", "NextDocument"), "/eSCL/ScanJobs/7/NextDocument?a=1");
    }

    #[test]
    fn a_location_without_a_usable_path_is_not_understood() {
        for location in [
            "",
            "/",
            "?a=1",
            "//192.0.2.20",
            "http://192.0.2.20",
            "http://192.0.2.20/",
            "http://192.0.2.20?a=1",
            "file:/etc/hosts",
            "/eSCL/../admin",
            "http://192.0.2.20/eSCL/../admin",
            "/eSCL/Scan Jobs",
            "/eSCL/ScanJobs/7#a",
            "/eSCL/ScanJobs/7?a=1 2",
            "/eSCL/\u{e4}",
        ] {
            assert_eq!(own(location), Err(Error::NotUnderstood), "{location}");
        }
    }
}
