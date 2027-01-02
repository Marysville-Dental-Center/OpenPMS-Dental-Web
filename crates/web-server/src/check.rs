// SPDX-License-Identifier: AGPL-3.0-or-later
//! `check`: looks at all that the server needs, before its first start and after a change, and says in plain words what is missing. It saves nothing and asks about nobody.

use crate::{devices, health, page, settings::Settings};
use api_client::{Api, Failure};
use serde_json::Value;
use std::io::ErrorKind;
use tokio::net::TcpListener;

/// `ok`, `NO` (it can't work so) or `look` (for a person to judge).
struct Said {
    is_good: bool,
}

fn ok(what: &str) {
    println!("ok    {what}");
}

fn look(what: &str) {
    println!("look  {what}");
}

impl Said {
    fn no(&mut self, what: &str) {
        println!("NO    {what}");
        self.is_good = false;
    }
}

pub async fn all() -> bool {
    let mut said = Said { is_good: true };
    if cfg!(feature = "trial") {
        said.no("This is a test build: anybody could sign in as anybody.");
    }
    if page::is_built() {
        ok("The page is in the program.");
    } else {
        said.no("The program was built without the page.");
    }
    let settings = match Settings::read() {
        Ok(settings) => settings,
        Err(error) => {
            said.no(&format!("Settings: {error}"));
            return false;
        }
    };
    ok(&format!("Settings: it listens on {} as {}.", settings.listen, settings.names.join(", ")));
    match TcpListener::bind(settings.listen).await {
        Ok(_) => {}
        Err(error) if error.kind() == ErrorKind::AddrInUse => look("Its address is in use: right if this service runs already."),
        Err(error) => said.no(&format!("It can't listen on {}: {error}", settings.listen)),
    }
    if settings.behind_proxy {
        ok("A proxy on this computer stands in front, and has the certificate for the browsers.");
    } else if settings.https.is_none() {
        look("No HTTPS: only this computer itself can open the page.");
    }
    if settings.reading_only {
        look("Reading only: nothing can be saved (OPENPMS_WEB_READING_ONLY).");
    }
    if settings.fonts.iter().any(|folder| folder.is_dir()) {
        ok("Fonts for papers are there.");
    } else {
        said.no("No fonts for papers: install fonts-liberation and fonts-crosextra-carlito, or name their folders in OPENPMS_WEB_FONTS.");
    }
    directory(&settings, &mut said).await;
    match Api::new(&settings.api, &settings.authority, &settings.certificate, &settings.key) {
        Ok(api) => ask(&api, &mut said).await,
        Err(error) => said.no(&format!("The certificate for the API: {error}")),
    }
    said.is_good
}

async fn directory(settings: &Settings, said: &mut Said) {
    match &settings.directory {
        None if settings.ways.tickets.is_none() => said.no("Nobody can sign in: neither the directory nor Kerberos is set."),
        None => look("No directory (OPENPMS_DIRECTORY_ADDRESS): nobody can sign in with name and password."),
        Some(directory) => {
            let all = directory.reached().await;
            let is_any_there = all.iter().any(|(_, result)| result.is_ok());
            for (address, result) in all {
                match result {
                    Ok(()) => ok(&format!("The directory {address} answers, and its certificate is good.")),
                    Err(error) if is_any_there => look(&format!("The directory {address}: {error}")),
                    Err(error) => said.no(&format!("The directory {address}: {error}")),
                }
            }
        }
    }
    if settings.ways.tickets.is_some() {
        ok("The key for the sign-in by Windows is there.");
    }
}

/// What the practice's API says to this certificate.
async fn ask(api: &Api, said: &mut Said) {
    if !health::api_is_up(api).await {
        said.no(&match api.read_as_itself::<Value>("/health").await {
            Err(Failure::Refused(problem)) => refused(problem.status, &problem.code),
            Err(failure) => format!("The API doesn't answer: {failure:?}"),
            Ok(_) => "The API answers, and lacks what it needs (its database).".into(),
        });
        return;
    }
    ok("The API answers.");
    match api.read_as_itself::<Value>("/auth/directory").await {
        Ok(directory) if directory["IsUsable"] == true => ok("The API lets this server sign people in, and the practice has domain sign-in on."),
        Ok(directory) => said.no(&format!("Open PMS has no domain sign-in yet ({}).", directory["Unusable"].as_str().unwrap_or("no reason given"))),
        Err(Failure::Refused(problem)) => said.no(&refused(problem.status, &problem.code)),
        Err(failure) => said.no(&format!("The API: {failure:?}")),
    }
    match devices::may_ask(api).await {
        Ok(()) => ok("The API knows that this server serves browsers."),
        Err(Failure::Refused(_)) => said.no("The API doesn't know this client as one that serves browsers (ServesBrowsers), or is older than 1.1.0."),
        Err(failure) => said.no(&format!("The API: {failure:?}")),
    }
}

fn refused(status: u16, code: &str) -> String {
    match code {
        "client_unregistered" => "The API doesn't know this server's certificate: register it as a client.".into(),
        "client_not_trusted_for_users" => "The client is registered, but not as one that signs its users in (AuthenticatesUsers).".into(),
        _ => format!("The API refuses this server: {status} {code}"),
    }
}
