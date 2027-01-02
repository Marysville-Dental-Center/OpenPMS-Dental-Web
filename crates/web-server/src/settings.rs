// SPDX-License-Identifier: AGPL-3.0-or-later
//! What the server must know to start. Everything else is a setting of the practice in Open PMS.

use crate::{
    copies::Place,
    hand,
    listen::Certificate,
    scans::Sizes,
    sign_in::{Directory, Tickets, Ways},
};
use rustls::{
    ClientConfig, RootCertStore,
    pki_types::{CertificateDer, pem::PemObject},
};
use std::{
    env,
    error::Error,
    fs,
    net::{IpAddr, SocketAddr},
    ops::RangeInclusive,
    path::PathBuf,
    sync::Arc,
    time::Duration,
};

/// Where Ubuntu and Debian put Liberation and Carlito.
const FONTS: &str = "/usr/share/fonts/truetype/liberation:/usr/share/fonts/truetype/crosextra";

type Fault = Box<dyn Error + Send + Sync>;

pub struct Settings {
    pub listen: SocketAddr,
    /// The names, with their port, under which browsers may ask. Another name in a request is a trick.
    pub names: Vec<String>,
    pub https: Option<Arc<Certificate>>,
    /// A proxy on this computer stands in front. It has the certificate for the browsers, and says whose browser asks.
    pub behind_proxy: bool,
    pub ways: Ways,
    pub scans: Sizes,
    /// The folders with the fonts for papers.
    pub fonts: Vec<PathBuf>,
    /// The print system of this computer.
    pub print_system: SocketAddr,
    /// Where the copies of the schedule are kept.
    pub copies: Option<Place>,
    /// So long a patient may have a browser that was handed over.
    pub hand: hand::Time,
    /// Everything can be looked at, and nothing is saved.
    pub reading_only: bool,
    /// The same directory as in `ways`, to see whether it can be reached (`check`).
    pub directory: Option<windows_sign_in::Directory>,
    /// The file with the pairings of helpers. Without it none can come in.
    #[cfg(feature = "helper")]
    pub helpers: Option<PathBuf>,
    /// `https://name:port`
    pub api: String,
    pub authority: PathBuf,
    pub certificate: PathBuf,
    pub key: PathBuf,
}

fn given(name: &str) -> Option<String> {
    env::var(name).ok().filter(|value| !value.trim().is_empty())
}

fn needed(name: &str) -> Result<String, Fault> {
    given(name).ok_or_else(|| format!("{name} is missing (docs/web-server.md, \"Starting it\")").into())
}

impl Settings {
    pub fn read() -> Result<Self, Fault> {
        let listen: SocketAddr = given("OPENPMS_WEB_LISTEN").as_deref().unwrap_or("127.0.0.1:8080").parse()?;
        let https = match given("OPENPMS_WEB_CERTIFICATE") {
            Some(chain) => Some(Certificate::read(chain.into(), needed("OPENPMS_WEB_KEY")?.into())?),
            None => None,
        };
        may_listen(listen, https.is_some(), cfg!(feature = "trial"))?;
        let behind_proxy = is_on("OPENPMS_WEB_BEHIND_PROXY", given("OPENPMS_WEB_BEHIND_PROXY").as_deref())?;
        if behind_proxy && (listen.ip() != IpAddr::from([127, 0, 0, 1]) || https.is_some()) {
            return Err(
                "With OPENPMS_WEB_BEHIND_PROXY the server listens on 127.0.0.1 and has no certificate of its own: both are the proxy's.".into()
            );
        }
        let names = match given("OPENPMS_WEB_NAMES") {
            Some(names) => names,
            None if https.is_some() || behind_proxy => {
                return Err("OPENPMS_WEB_NAMES is missing: the name that stands in the browsers' address line.".into());
            }
            None => format!("127.0.0.1:{0},localhost:{0}", listen.port()),
        };
        let names: Vec<_> = names.split(',').map(|name| name.trim().to_ascii_lowercase()).collect();
        let host = names.first().and_then(|name| name.split(':').next()).unwrap_or_default();
        let directory = directory()?;
        let ways = Ways { directory: directory.clone().map(asked), tickets: tickets(host)?, ..Ways::default() };
        #[cfg(feature = "helper")]
        let helpers = given("OPENPMS_WEB_HELPERS").map(PathBuf::from);
        #[cfg(feature = "helper")]
        if helpers.is_some() && https.is_none() {
            return Err("OPENPMS_WEB_HELPERS needs HTTPS: a helper checks the server's certificate.".into());
        }
        Ok(Self {
            #[cfg(feature = "helper")]
            helpers,
            listen,
            https,
            behind_proxy,
            ways,
            scans: scans(given("OPENPMS_WEB_SCAN_MB"), given("OPENPMS_WEB_SCANS_MB"))?,
            fonts: env::split_paths(&given("OPENPMS_WEB_FONTS").unwrap_or_else(|| FONTS.into())).collect(),
            print_system: print_system(given("OPENPMS_WEB_PRINT_SYSTEM"))?,
            hand: time_in_hand(given)?,
            reading_only: is_on("OPENPMS_WEB_READING_ONLY", given("OPENPMS_WEB_READING_ONLY").as_deref())?,
            directory,
            copies: copies()?,
            names,
            api: needed("OPENPMS_API_ADDRESS")?,
            authority: needed("OPENPMS_API_AUTHORITY")?.into(),
            certificate: needed("OPENPMS_API_CERTIFICATE")?.into(),
            key: needed("OPENPMS_API_KEY")?.into(),
        })
    }
}

/// How much scanned pages may take in memory. To be measured with a real scanner; until then 128 MB are taken to hold 60 sheets with both sides.
fn scans(one: Option<String>, all: Option<String>) -> Result<Sizes, Fault> {
    let read = |name: &str, given: Option<String>, usual: usize| match given {
        None => Ok(usual),
        Some(text) => text.trim().parse().ok().filter(|mb| (1..=65536).contains(mb)).ok_or(format!("{name} must be a number of MB from 1 to 65536.")),
    };
    let (one, all) = (read("OPENPMS_WEB_SCAN_MB", one, 128)?, read("OPENPMS_WEB_SCANS_MB", all, 512)?);
    if one > all {
        return Err("OPENPMS_WEB_SCAN_MB is more than OPENPMS_WEB_SCANS_MB, so nobody could scan.".into());
    }
    Ok(Sizes { one: one << 20, all: all << 20 })
}

/// Only this computer's own: what is printed goes there without encryption.
fn print_system(given: Option<String>) -> Result<SocketAddr, Fault> {
    let address = given.as_deref().unwrap_or("127.0.0.1:631").trim().parse::<SocketAddr>().ok().filter(|address| address.ip().is_loopback());
    address.ok_or_else(|| "OPENPMS_WEB_PRINT_SYSTEM must be an address of this computer with its port, such as 127.0.0.1:631.".into())
}

/// Copies of the schedule need a folder and a key. The key is a file that the system unlocks for this program alone, and no setting.
fn copies() -> Result<Option<Place>, Fault> {
    let Some(folder) = given("OPENPMS_WEB_COPIES") else { return Ok(None) };
    let file = needed("OPENPMS_WEB_COPIES_KEY")?;
    let key = fs::read(&file).map_err(|e| format!("{file}: {e}"))?;
    if key.len() != 32 {
        return Err(format!("{file}: the key for the copies of the schedule has 32 bytes.").into());
    }
    let end_with_session = match given("OPENPMS_WEB_COPIES_END_WITH_SESSION").as_deref() {
        None | Some("no") => false,
        Some("yes") => true,
        Some(_) => return Err("OPENPMS_WEB_COPIES_END_WITH_SESSION is yes or no.".into()),
    };
    Ok(Some(Place { folder: folder.into(), key, practice: needed("OPENPMS_API_ADDRESS")?, end_with_session }))
}

/// So long a patient may have a browser that was handed over, and so much more when they ask.
fn time_in_hand(given: impl Fn(&str) -> Option<String>) -> Result<hand::Time, Fault> {
    let usual = hand::Time::default();
    let number = |name: &str, usual: u64, fits: RangeInclusive<u64>| match given(name) {
        None => Ok(usual),
        Some(number) => number
            .trim()
            .parse()
            .ok()
            .filter(|number| fits.contains(number))
            .ok_or_else(|| Fault::from(format!("{name} is a whole number from {} to {}.", fits.start(), fits.end()))),
    };
    let minutes = |name, usual: Duration, fits| Ok::<_, Fault>(Duration::from_secs(number(name, usual.as_secs() / 60, fits)? * 60));
    Ok(hand::Time {
        longest: minutes("OPENPMS_WEB_HAND_MINUTES", usual.longest, 1..=720)?,
        more: minutes("OPENPMS_WEB_HAND_MORE_MINUTES", usual.more, 0..=720)?,
        times: u32::try_from(number("OPENPMS_WEB_HAND_MORE_TIMES", usual.times.into(), 0..=10)?)?,
    })
}

/// Other computers reach the server only with HTTPS, and a test build never.
fn may_listen(listen: SocketAddr, has_https: bool, is_trial: bool) -> Result<(), Fault> {
    if listen.ip().is_loopback() {
        Ok(())
    } else if is_trial {
        Err("This is a test build, in which anybody can sign in as anybody. It listens only on this computer itself (127.0.0.1).".into())
    } else if has_https {
        Ok(())
    } else {
        Err("Without HTTPS the server listens only on this computer itself (127.0.0.1). OPENPMS_WEB_CERTIFICATE and OPENPMS_WEB_KEY are missing."
            .into())
    }
}

/// The practice's directory, for name and password.
fn directory() -> Result<Option<windows_sign_in::Directory>, Fault> {
    let Some(addresses) = given("OPENPMS_DIRECTORY_ADDRESS") else { return Ok(None) };
    let file = needed("OPENPMS_DIRECTORY_AUTHORITY")?;
    let mut roots = RootCertStore::empty();
    for certificate in CertificateDer::pem_file_iter(&file).map_err(|e| format!("{file}: {e}"))? {
        roots.add(certificate.map_err(|e| format!("{file}: {e}"))?)?;
    }
    if roots.is_empty() {
        return Err(format!("{file}: no certificate in it").into());
    }
    let tls = ClientConfig::builder_with_provider(api_client::provider())
        .with_safe_default_protocol_versions()?
        .with_root_certificates(roots)
        .with_no_client_auth();
    let addresses: Vec<_> = addresses.split(',').map(str::trim).collect();
    let directory = windows_sign_in::Directory::new(&addresses, &needed("OPENPMS_DIRECTORY_DOMAIN")?, Arc::new(tls))?;
    Ok(Some(directory))
}

fn asked(directory: windows_sign_in::Directory) -> Directory {
    Box::new(move |account, password| {
        let directory = directory.clone();
        Box::pin(async move { directory.check(&account, &password).await })
    })
}

/// A word that isn't known stops the start: whoever meant "looking only" must not get a server that saves.
fn is_on(name: &str, given: Option<&str>) -> Result<bool, Fault> {
    match given.map(str::trim) {
        None | Some("no") => Ok(false),
        Some("yes") => Ok(true),
        Some(_) => Err(format!("{name} is yes or no.").into()),
    }
}

/// The browsers' tickets, if the server has a key for them.
fn tickets(host: &str) -> Result<Option<Tickets>, Fault> {
    let Some(realm) = given("OPENPMS_KERBEROS_REALM") else { return Ok(None) };
    #[cfg(feature = "kerberos")]
    {
        let door = windows_sign_in::Door::open(host).map_err(|e| format!("No key for HTTP/{host} in the key table (KRB5_KTNAME): {e}"))?;
        let check = move |ticket: &[u8]| door.check(ticket).map(|passed| crate::sign_in::Shown { account: passed.account, proof: passed.proof });
        Ok(Some(Tickets { realm, check: Box::new(check) }))
    }
    #[cfg(not(feature = "kerberos"))]
    {
        let _ = (host, realm);
        Err("This program was built without Kerberos (the feature `kerberos`), so OPENPMS_KERBEROS_REALM can't be used.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_memory_for_scans_can_be_set() {
        let sizes = |one: Option<&str>, all: Option<&str>| {
            scans(one.map(Into::into), all.map(Into::into)).ok().map(|sizes| (sizes.one >> 20, sizes.all >> 20))
        };
        assert_eq!(sizes(None, None), Some((128, 512)));
        assert_eq!(sizes(Some("64"), Some(" 1024 ")), Some((64, 1024)));
        for (one, all) in [(Some("0"), None), (Some("a"), None), (Some("-1"), None), (Some("600"), None), (None, Some("99999999999999999999"))] {
            assert_eq!(sizes(one, all), None, "{one:?} {all:?}");
        }
    }

    #[test]
    fn other_computers_need_https_and_never_reach_a_test_build() {
        let (own, all) = (SocketAddr::from(([127, 0, 0, 1], 8080)), SocketAddr::from(([0, 0, 0, 0], 443)));
        for (listen, has_https, is_trial, may) in
            [(own, false, false, true), (own, false, true, true), (all, false, false, false), (all, true, false, true), (all, true, true, false)]
        {
            assert_eq!(may_listen(listen, has_https, is_trial).is_ok(), may, "{listen} {has_https} {is_trial}");
        }
    }

    #[test]
    fn a_switch_is_yes_or_no() {
        let read = |given| is_on("OPENPMS_WEB_READING_ONLY", given).ok();
        assert_eq!((read(None), read(Some("no")), read(Some(" yes "))), (Some(false), Some(false), Some(true)));
        for unclear in ["Yes", "true", "1", "on"] {
            assert_eq!(read(Some(unclear)), None, "{unclear}");
        }
    }

    #[test]
    fn what_is_printed_stays_on_this_computer() {
        let read = |given: Option<&str>| print_system(given.map(Into::into)).map(|address| address.to_string()).ok();
        assert_eq!(read(None).as_deref(), Some("127.0.0.1:631"));
        assert_eq!(read(Some("[::1]:8631")).as_deref(), Some("[::1]:8631"));
        for bad in ["192.168.1.20:631", "0.0.0.0:631", "127.0.0.1", "printers.example.com:631"] {
            assert_eq!(read(Some(bad)), None, "{bad}");
        }
    }

    #[test]
    fn how_long_a_patient_may_have_it() {
        let read = |set: &'static [(&str, &str)]| time_in_hand(|name| set.iter().find(|(one, _)| *one == name).map(|(_, value)| (*value).to_owned()));
        let usual = read(&[]).expect("the usual");
        assert_eq!((usual.longest.as_secs(), usual.more.as_secs(), usual.times), (1800, 900, 2));
        let off = read(&[("OPENPMS_WEB_HAND_MORE_MINUTES", "0"), ("OPENPMS_WEB_HAND_MINUTES", " 10 ")]).expect("more is off");
        assert_eq!((off.longest.as_secs(), off.more.as_secs()), (600, 0));
        for wrong in [&[("OPENPMS_WEB_HAND_MINUTES", "0")], &[("OPENPMS_WEB_HAND_MORE_TIMES", "11")], &[("OPENPMS_WEB_HAND_MORE_MINUTES", "x")]] {
            assert!(read(wrong).is_err(), "{wrong:?}");
        }
    }
}
