// SPDX-License-Identifier: AGPL-3.0-or-later
//! Asks the practice's directory whether a name and a password belong together, over LDAPS.

use rustls::{ClientConfig, pki_types::ServerName};
use std::{io, sync::Arc, time::Duration};
use tokio::{
    io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt},
    net::TcpStream,
    time::timeout,
};
use tokio_rustls::{TlsConnector, client::TlsStream};
use zeroize::Zeroizing;

/// For a connection to one of the directory's servers, with its TLS.
const CONNECT: Duration = Duration::from_secs(4);
/// For the answer.
const ANSWER: Duration = Duration::from_secs(10);
/// "The name or the password is wrong" (RFC 4511, `invalidCredentials`). Windows says in the text what it is.
const INVALID: u8 = 49;
/// No answer to this question is as long.
const LONGEST: usize = 64 << 10;
/// No password of a Windows account is as long.
const LONGEST_PASSWORD: usize = 1024;

/// What the directory says of a name and a password.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Answer {
    /// They belong together.
    Right,
    /// The name or the password is wrong. The only one that counts as a wrong attempt.
    Wrong,
    /// The account is switched off or has expired, or its owner may not sign in here or now.
    AccountOff,
    /// The password has expired or must be changed first.
    PasswordExpired,
    /// The account is locked in Windows.
    LockedOut,
    /// Nobody knows. Why, for the log; it names no person.
    NoAnswer(String),
}

/// One of the directory's servers.
#[derive(Clone, Debug)]
struct Server {
    name: ServerName<'static>,
    /// `name:port`
    address: String,
}

impl Server {
    /// Reads `ldaps://dc.example.test` or `ldaps://dc.example.test:636`.
    fn read(address: &str) -> Option<Self> {
        let place = address.strip_prefix("ldaps://")?.trim_end_matches('/');
        let (name, port) = place.rsplit_once(':').unwrap_or((place, "636"));
        let port: u16 = port.parse().ok()?;
        Some(Self { name: ServerName::try_from(name.to_owned()).ok()?, address: format!("{name}:{port}") })
    }
}

/// The practice's directory.
#[derive(Clone)]
pub struct Directory {
    servers: Vec<Server>,
    domain: String,
    tls: TlsConnector,
}

impl Directory {
    /// `servers` are addresses like `ldaps://dc.example.test`, asked in this order until one is there. `domain` is the short name, as before the `\` in `EXAMPLE\anna`. `tls` says
    /// whose certificates are good.
    ///
    /// # Errors
    /// When an address isn't `ldaps://`: a password never crosses the network unlocked.
    pub fn new(servers: &[&str], domain: &str, tls: Arc<ClientConfig>) -> Result<Self, String> {
        let read = |address: &&str| {
            Server::read(address).ok_or_else(|| format!("The directory's address must be like ldaps://dc.example.com, and {address} isn't."))
        };
        let servers = servers.iter().map(read).collect::<Result<Vec<_>, _>>()?;
        if servers.is_empty() {
            return Err("The directory has no address.".into());
        }
        if domain.is_empty() || domain.contains(['\\', '@', '.', '/']) {
            return Err("The short name of the domain is needed, as before the \\ in EXAMPLE\\anna.".into());
        }
        Ok(Self { servers, domain: domain.into(), tls: tls.into() })
    }

    /// One question, which counts toward the directory's own lock. `account` is the name alone, without a domain.
    pub async fn check(&self, account: &str, password: &str) -> Answer {
        // A directory takes an empty password for "anybody" and says yes (RFC 4513, 5.1.2).
        let asks = !account.trim().is_empty() && !password.is_empty() && password.len() <= LONGEST_PASSWORD;
        if !asks || account.len() > 256 || account.contains(['\\', '@', '/']) || account.chars().any(char::is_control) {
            return Answer::Wrong;
        }
        let mut why = String::new();
        for server in &self.servers {
            match timeout(CONNECT, self.connect(server)).await {
                // Once it was asked, no second server is: that would count as a second attempt.
                Ok(Ok(mut connection)) => {
                    return match timeout(ANSWER, ask(&mut connection, &format!("{}\\{account}", self.domain), password)).await {
                        Ok(Ok(answer)) => answer,
                        Ok(Err(error)) => Answer::NoAnswer(format!("{}: {error}", server.address)),
                        Err(_) => Answer::NoAnswer(format!("{}: no answer in time", server.address)),
                    };
                }
                Ok(Err(error)) => why = format!("{}: {error}", server.address),
                Err(_) => why = format!("{}: no connection in time", server.address),
            }
        }
        Answer::NoAnswer(why)
    }

    async fn connect(&self, server: &Server) -> io::Result<TlsStream<TcpStream>> {
        let stream = TcpStream::connect(&server.address).await?;
        self.tls.connect(server.name.clone(), stream).await
    }
}

/// Signs in to the directory (a "simple bind", RFC 4511, 4.2), reads whether it worked, and leaves. Nothing else is ever asked, so this small part of LDAP stands here, and no library
/// for the whole of it.
async fn ask(connection: &mut (impl AsyncRead + AsyncWrite + Unpin), name: &str, password: &str) -> io::Result<Answer> {
    let unreadable = || io::Error::new(io::ErrorKind::InvalidData, "the answer can't be read");
    connection.write_all(&question(name, password)).await?;
    connection.flush().await?;

    let (kind, first) = (connection.read_u8().await?, connection.read_u8().await?);
    let length = if first < 0x80 {
        usize::from(first)
    } else {
        // The length follows in so many bytes. Windows always writes four.
        let mut length = 0;
        for _ in 0..first & 0x7f {
            length = length << 8 | usize::from(connection.read_u8().await?);
            if length > LONGEST {
                return Err(unreadable());
            }
        }
        length
    };
    let mut message = vec![0; length];
    connection.read_exact(&mut message).await?;
    // "I leave": the directory needn't wait. Whether it hears it doesn't matter.
    let _ = connection.write_all(&[0x30, 5, 2, 1, 2, 0x42, 0]).await;
    let _ = connection.shutdown().await;

    let (code, text) = (kind == 0x30).then(|| answer(&message)).flatten().ok_or_else(unreadable)?;
    Ok(read(code, &text))
}

/// The question as it goes over the wire: message 1, a sign-in by LDAP version 3, name, password.
fn question(name: &str, password: &str) -> Zeroizing<Vec<u8>> {
    let mut content = Zeroizing::new(vec![2, 1, 3]);
    content.extend(part(0x04, name.as_bytes()).iter());
    content.extend(part(0x80, password.as_bytes()).iter());
    let mut message = Zeroizing::new(vec![2, 1, 1]);
    message.extend(part(0x60, &content).iter());
    part(0x30, &message)
}

/// Kind, length, content (BER).
fn part(kind: u8, content: &[u8]) -> Zeroizing<Vec<u8>> {
    let mut all = Zeroizing::new(Vec::with_capacity(content.len() + 6));
    all.push(kind);
    let length = u32::try_from(content.len()).expect("name and password have a limit").to_be_bytes();
    match content.len() {
        0..0x80 => all.push(length[3]),
        _ => all.extend([0x84, length[0], length[1], length[2], length[3]]),
    }
    all.extend(content);
    all
}

/// Takes the next part off, if it is of this kind.
fn take<'a>(rest: &mut &'a [u8], kind: u8) -> Option<&'a [u8]> {
    let (&[found, first], mut after) = rest.split_first_chunk()?;
    let mut length = usize::from(first);
    if first >= 0x80 {
        let bytes;
        (bytes, after) = after.split_at_checked(usize::from(first & 0x7f))?;
        length = bytes.iter().try_fold(0, |length: usize, byte| (length <= LONGEST).then_some(length << 8 | usize::from(*byte)))?;
    }
    let content;
    (content, *rest) = after.split_at_checked(length)?;
    (found == kind).then_some(content)
}

/// Code and text of the answer to message 1.
fn answer(mut message: &[u8]) -> Option<(u8, String)> {
    let number = take(&mut message, 0x02)?;
    let mut answer = take(&mut message, 0x61)?;
    let &[code] = take(&mut answer, 0x0a)? else { return None };
    let _name = take(&mut answer, 0x04)?;
    let text = take(&mut answer, 0x04)?;
    (number == [1]).then(|| (code, String::from_utf8_lossy(text).into_owned()))
}

/// The directory's answer. Windows writes the reason into the text: `..., data 52e, v4563`. What isn't known here is no answer, so it never counts as a wrong password.
fn read(code: u8, text: &str) -> Answer {
    if code != INVALID {
        return if code == 0 { Answer::Right } else { Answer::NoAnswer(format!("the directory answered with code {code}")) };
    }
    let reason = text.split_once("data ").map_or("", |(_, rest)| rest.split(|c: char| !c.is_ascii_hexdigit()).next().unwrap_or_default());
    match reason.to_ascii_lowercase().as_str() {
        // Another directory gives no reason.
        "" | "525" | "52e" => Answer::Wrong,
        "52f" | "530" | "531" | "533" | "569" | "701" => Answer::AccountOff,
        "532" | "773" => Answer::PasswordExpired,
        "775" => Answer::LockedOut,
        other => Answer::NoAnswer(format!("the directory gave the reason {other}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rustls::RootCertStore;

    fn directory(servers: &[&str], domain: &str) -> Result<Directory, String> {
        #[expect(deprecated, reason = "only for a test; the web server says which library it uses")]
        let provider = Arc::new(rustls::crypto::ring::default_provider());
        let tls = ClientConfig::builder_with_provider(provider)
            .with_safe_default_protocol_versions()
            .expect("the library's own versions")
            .with_root_certificates(RootCertStore::empty())
            .with_no_client_auth();
        Directory::new(servers, domain, Arc::new(tls))
    }

    #[test]
    fn windows_reasons_are_told_apart() {
        let windows =
            |reason: &str| read(49, &format!("80090308: LdapErr: DSID-0C090447, comment: AcceptSecurityContext error, data {reason}, v4563"));
        assert_eq!(read(0, ""), Answer::Right);
        assert_eq!(windows("52e"), Answer::Wrong);
        assert_eq!(windows("525"), Answer::Wrong);
        assert_eq!(read(49, ""), Answer::Wrong);
        assert_eq!(windows("533"), Answer::AccountOff);
        assert_eq!(windows("701"), Answer::AccountOff);
        assert_eq!(windows("532"), Answer::PasswordExpired);
        assert_eq!(windows("773"), Answer::PasswordExpired);
        assert_eq!(windows("775"), Answer::LockedOut);
    }

    #[test]
    fn what_is_not_known_is_no_wrong_password() {
        assert!(matches!(read(49, "error, data 999, v1"), Answer::NoAnswer(_)));
        assert!(matches!(read(52, "busy"), Answer::NoAnswer(_)));
        assert!(matches!(read(8, "stronger sign-in needed"), Answer::NoAnswer(_)));
    }

    #[test]
    fn the_question_is_as_the_standard_writes_it() {
        let short = question("EX\\anna", "secret");
        assert_eq!(short[..], *b"\x30\x19\x02\x01\x01\x60\x14\x02\x01\x03\x04\x07EX\\anna\x80\x06secret"[..]);
        let long = question("EX\\anna", &"x".repeat(300));
        assert_eq!(long[..8], [0x30, 0x84, 0, 0, 1, 0x47, 2, 1]);
        assert_eq!(long.len(), 6 + 0x147);
    }

    /// The directory's side of one question.
    async fn answered(bytes: &'static [u8]) -> io::Result<Answer> {
        let (mut ours, mut theirs) = tokio::io::duplex(4096);
        let other = tokio::spawn(async move {
            let mut heard = [0; 27];
            theirs.read_exact(&mut heard).await.expect("a question");
            theirs.write_all(bytes).await.expect("it listens");
            theirs.shutdown().await.expect("it listens");
            let mut rest = Vec::new();
            theirs.read_to_end(&mut rest).await.expect("it leaves");
        });
        let answer = ask(&mut ours, "EX\\anna", "secret").await;
        drop(ours);
        other.await.expect("no fault");
        answer
    }

    #[tokio::test]
    async fn the_answer_is_read_from_the_wire() {
        let right = b"\x30\x0c\x02\x01\x01\x61\x07\x0a\x01\x00\x04\x00\x04\x00";
        assert_eq!(answered(right).await.expect("readable"), Answer::Right);
        let windows = b"\x30\x84\x00\x00\x00\x1a\x02\x01\x01\x61\x84\x00\x00\x00\x11\x0a\x01\x31\x04\x00\x04\x0a, data 775";
        assert_eq!(answered(windows).await.expect("readable"), Answer::LockedOut);
    }

    #[tokio::test]
    async fn an_answer_that_is_none_signs_nobody_in() {
        // To another message; of another kind; cut off inside; longer than any; nothing.
        let others: [&[u8]; 5] = [
            b"\x30\x0c\x02\x01\x02\x61\x07\x0a\x01\x00\x04\x00\x04\x00",
            b"\x30\x0c\x02\x01\x01\x78\x07\x0a\x01\x00\x04\x00\x04\x00",
            b"\x30\x05\x02\x01\x01\x61\x07",
            b"\x30\x84\xff\xff\xff\xff",
            b"",
        ];
        for other in others {
            assert!(answered(other).await.is_err(), "{other:?}");
        }
    }

    #[test]
    fn a_password_never_crosses_the_network_unlocked() {
        assert!(directory(&["ldap://dc.example.test"], "EXAMPLE").is_err());
        assert!(directory(&["ldaps://dc.example.test", "ldap://dc2.example.test"], "EXAMPLE").is_err());
        assert!(directory(&["ldaps://dc.example.test"], "example.test").is_err());
        assert!(directory(&["ldaps://dc.example.test"], "EXAMPLE").is_ok());
    }

    #[tokio::test]
    async fn without_a_name_or_a_password_nobody_is_asked() {
        // Nothing listens there: an answer other than "wrong" would mean that somebody was asked.
        let directory = directory(&["ldaps://127.0.0.1:1"], "EXAMPLE").expect("a good address");
        for (account, password) in
            [("anna", ""), ("", "secret"), (" ", "secret"), ("OTHER\\anna", "secret"), ("anna@other.test", "secret"), ("an\0na", "secret")]
        {
            assert_eq!(directory.check(account, password).await, Answer::Wrong, "{account:?}");
        }
        assert!(matches!(directory.check("anna", "secret").await, Answer::NoAnswer(_)));
    }
}
