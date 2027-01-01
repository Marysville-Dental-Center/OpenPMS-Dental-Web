// SPDX-License-Identifier: AGPL-3.0-or-later
//! A stand-in scanner: a small server on 127.0.0.1 that does what a test tells it, good and bad. Its pages are invented.
//!
//! What it says is made after what sane-airscan reads. Not verified: 409 as "not yet", and the list of jobs that some tests let it send.

use scanning::{CertificateMark, Entry, Limits, Scanner};
use std::{net::SocketAddr, sync::Arc, time::Duration};
use tokio::{
    io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt},
    net::TcpListener,
    sync::{Notify, watch},
    time::timeout,
};
use tokio_rustls::{TlsAcceptor, rustls::ServerConfig};

/// Nothing in a test takes this long unless it has failed.
const LONG: Duration = Duration::from_secs(20);

/// The path of the only job it makes.
pub const JOB: &str = "/eSCL/ScanJobs/1";

/// One request that has come.
pub struct Asked {
    /// Method and path.
    pub line: String,
    /// All lines before the content.
    pub head: String,
    /// The content.
    pub content: String,
    /// The lines of all requests before this one.
    pub before: Vec<String>,
}

impl Asked {
    /// Whether this is a request for a page.
    pub fn for_page(&self) -> bool {
        self.line.ends_with("/NextDocument")
    }

    /// How often this was asked before.
    pub fn times_before(&self) -> usize {
        self.before.iter().filter(|line| **line == self.line).count()
    }

    /// How often a page was asked for before.
    pub fn pages_before(&self) -> usize {
        self.before.iter().filter(|line| line.ends_with("/NextDocument")).count()
    }
}

/// What it answers.
pub enum Reply {
    /// Status, more lines, content.
    Full(u16, Vec<(&'static str, String)>, Vec<u8>),
    /// These bytes as they are, and the connection ends.
    Raw(Vec<u8>),
    /// The first bytes, then the second ones again and again until nobody listens.
    Endless(Vec<u8>, Vec<u8>),
    /// Nothing at all until the other side leaves.
    Silence,
    /// The answer comes only after somebody says so.
    After(Arc<Notify>, Box<Reply>),
}

/// An answer with only a status.
pub fn status(status: u16) -> Reply {
    Reply::Full(status, Vec::new(), Vec::new())
}

/// An answer with XML.
pub fn xml(content: impl Into<String>) -> Reply {
    Reply::Full(200, vec![("Content-Type", "text/xml".into())], content.into().into_bytes())
}

/// An invented page: the beginning of a picture, and its number.
pub fn page(number: usize) -> Vec<u8> {
    [&b"\xff\xd8\xff\xe0"[..], format!("invented page {number}").as_bytes()].concat()
}

/// An answer with that page.
pub fn page_reply(number: usize) -> Reply {
    Reply::Full(200, vec![("Content-Type", "image/jpeg".into())], page(number))
}

/// A status with these states of scanner and feeder.
pub fn state(scanner: &str, feeder: &str) -> Reply {
    xml(format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?><scan:ScannerStatus xmlns:scan=\"http://schemas.hp.com/imaging/escl/2011/05/03\" \
         xmlns:pwg=\"http://www.pwg.org/schemas/2010/12/sm\"><pwg:Version>2.0</pwg:Version><pwg:State>{scanner}</pwg:State>\
         <scan:AdfState>{feeder}</scan:AdfState></scan:ScannerStatus>"
    ))
}

/// What it can do: glass and feeder, both sides, three color modes, JPEG and PDF, 200, 300 and 600 dpi.
pub fn capabilities() -> Reply {
    let source = |name: &str| {
        let resolutions: String = [200, 300, 600]
            .map(|dpi| {
                format!(
                    "<scan:DiscreteResolution><scan:XResolution>{dpi}</scan:XResolution><scan:YResolution>{dpi}</scan:YResolution></scan:DiscreteResolution>"
                )
            })
            .concat();
        format!(
            "<scan:{name}><scan:MinWidth>16</scan:MinWidth><scan:MaxWidth>2550</scan:MaxWidth><scan:MinHeight>16</scan:MinHeight>\
             <scan:MaxHeight>4200</scan:MaxHeight><scan:SettingProfiles><scan:SettingProfile><scan:ColorModes>\
             <scan:ColorMode>BlackAndWhite1</scan:ColorMode><scan:ColorMode>Grayscale8</scan:ColorMode><scan:ColorMode>RGB24</scan:ColorMode>\
             </scan:ColorModes><scan:DocumentFormats><pwg:DocumentFormat>image/jpeg</pwg:DocumentFormat>\
             <pwg:DocumentFormat>application/pdf</pwg:DocumentFormat><scan:DocumentFormatExt>image/jpeg</scan:DocumentFormatExt>\
             <scan:DocumentFormatExt>application/pdf</scan:DocumentFormatExt></scan:DocumentFormats><scan:SupportedResolutions>\
             <scan:DiscreteResolutions>{resolutions}</scan:DiscreteResolutions></scan:SupportedResolutions></scan:SettingProfile></scan:SettingProfiles>\
             </scan:{name}>"
        )
    };
    xml(format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<scan:ScannerCapabilities xmlns:scan=\"http://schemas.hp.com/imaging/escl/2011/05/03\" \
         xmlns:pwg=\"http://www.pwg.org/schemas/2010/12/sm\">\n<pwg:Version>2.63</pwg:Version>\n<pwg:MakeAndModel>Example Scanner 1</pwg:MakeAndModel>\n\
         <scan:Platen>{}</scan:Platen>\n<scan:Adf>{}{}</scan:Adf>\n</scan:ScannerCapabilities>\n",
        source("PlatenInputCaps"),
        source("AdfSimplexInputCaps"),
        source("AdfDuplexInputCaps"),
    ))
}

/// What a test wants done differently. Without an answer from it, the usual one is given.
type Differently = Box<dyn Fn(&Asked) -> Option<Reply> + Send + Sync>;

/// The stand-in scanner. It ends with the test.
pub struct StandIn {
    address: SocketAddr,
    https: bool,
    seen: watch::Receiver<Vec<String>>,
    connections: watch::Receiver<usize>,
}

struct Inside {
    base: String,
    pages: usize,
    differently: Differently,
    seen: watch::Sender<Vec<String>>,
}

impl StandIn {
    /// A scanner with this many pages to give.
    pub async fn new(pages: usize) -> Self {
        Self::with(pages, |_| None).await
    }

    /// One that does some things differently.
    pub async fn with(pages: usize, differently: impl Fn(&Asked) -> Option<Reply> + Send + Sync + 'static) -> Self {
        Self::made(pages, None, differently).await
    }

    /// One that speaks HTTPS.
    pub async fn https(pages: usize, config: ServerConfig, differently: impl Fn(&Asked) -> Option<Reply> + Send + Sync + 'static) -> Self {
        Self::made(pages, Some(config), differently).await
    }

    async fn made(pages: usize, config: Option<ServerConfig>, differently: impl Fn(&Asked) -> Option<Reply> + Send + Sync + 'static) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
        let address = listener.local_addr().expect("its address");
        let https = config.is_some();
        let (seen, seen_by_test) = watch::channel(Vec::new());
        let (connections, connections_by_test) = watch::channel(0);
        let base = format!("{}://{address}", if https { "https" } else { "http" });
        let inside = Arc::new(Inside { base, pages, differently: Box::new(differently), seen });
        let acceptor = config.map(|config| TlsAcceptor::from(Arc::new(config)));
        tokio::spawn(async move {
            while let Ok((stream, _)) = listener.accept().await {
                connections.send_modify(|count| *count += 1);
                let (inside, acceptor) = (Arc::clone(&inside), acceptor.clone());
                tokio::spawn(async move {
                    match acceptor {
                        Some(acceptor) => {
                            if let Ok(stream) = acceptor.accept(stream).await {
                                inside.serve(stream).await;
                            }
                        }
                        None => inside.serve(stream).await,
                    }
                });
            }
        });
        Self { address, https, seen: seen_by_test, connections: connections_by_test }
    }

    /// Its address as it would stand in Setup.
    pub fn address(&self) -> String {
        format!("{}://{}", if self.https { "https" } else { "http" }, self.address)
    }

    /// Its entry in Setup.
    pub fn entry(&self, certificate: Option<CertificateMark>) -> Entry {
        Entry { name: "Front desk".into(), address: self.address(), sign_in: None, certificate }
    }

    /// The scanner as the web server sees it, with limits for tests.
    pub fn scanner(&self) -> Scanner {
        Scanner::new(&self.entry(None), limits()).expect("a good entry")
    }

    /// The lines of all requests so far.
    pub fn seen(&self) -> Vec<String> {
        self.seen.borrow().clone()
    }

    /// How many connections were made to it.
    pub fn connections(&self) -> usize {
        *self.connections.borrow()
    }

    /// Waits until a request with this line has come.
    pub async fn sees(&self, line: &str) {
        let mut seen = self.seen.clone();
        let came = timeout(LONG, seen.wait_for(|seen| seen.iter().any(|one| one == line))).await;
        assert!(matches!(came, Ok(Ok(_))), "{line} never came, only {:?}", self.seen());
    }

    /// Waits until its job was ended.
    pub async fn sees_the_end(&self) {
        self.sees(&format!("DELETE {JOB}")).await;
    }
}

impl Inside {
    async fn serve<S: AsyncRead + AsyncWrite + Unpin>(&self, mut stream: S) {
        let Some(asked) = self.hear(&mut stream).await else { return };
        let mut reply = (self.differently)(&asked).unwrap_or_else(|| self.usual(&asked));
        while let Reply::After(word, then) = reply {
            word.notified().await;
            reply = *then;
        }
        // The other side may leave at any time; that is often what is tested.
        let _ = match reply {
            Reply::Full(status, lines, content) => {
                let lines: String = lines.iter().map(|(name, value)| format!("{name}: {value}\r\n")).collect();
                let head = format!("HTTP/1.1 {status} Said\r\n{lines}Content-Length: {}\r\nConnection: close\r\n\r\n", content.len());
                stream.write_all(&[head.as_bytes(), &content[..]].concat()).await
            }
            Reply::Raw(bytes) => stream.write_all(&bytes).await,
            Reply::Endless(first, again) => {
                let mut sent = stream.write_all(&first).await;
                while sent.is_ok() {
                    sent = stream.write_all(&again).await;
                }
                sent
            }
            Reply::Silence | Reply::After(..) => stream.read(&mut [0]).await.map(|_| ()),
        };
        let _ = stream.shutdown().await;
    }

    async fn hear<S: AsyncRead + Unpin>(&self, stream: &mut S) -> Option<Asked> {
        let mut bytes = Vec::new();
        let (head, length) = loop {
            if stream.read_buf(&mut bytes).await.ok()? == 0 {
                // Something came that isn't a request. A test that expects nothing must see it.
                if !bytes.is_empty() {
                    self.seen.send_modify(|seen| seen.push("something".into()));
                }
                return None;
            }
            if !bytes[0].is_ascii_uppercase() {
                // Not a request, such as the beginning of HTTPS. No more is waited for.
                self.seen.send_modify(|seen| seen.push("something".into()));
                return None;
            }
            if let Some(end) = bytes.windows(4).position(|four| four == b"\r\n\r\n") {
                let head = String::from_utf8(bytes[..end].to_vec()).ok()?;
                let length = head.lines().find_map(|line| line.to_ascii_lowercase().strip_prefix("content-length:")?.trim().parse::<usize>().ok());
                break (head, end + 4 + length.unwrap_or(0));
            }
        };
        while bytes.len() < length {
            if stream.read_buf(&mut bytes).await.ok()? == 0 {
                return None;
            }
        }
        let line = head.lines().next()?.strip_suffix(" HTTP/1.1")?.to_owned();
        let content = String::from_utf8(bytes[head.len() + 4..].to_vec()).ok()?;
        let mut before = Vec::new();
        self.seen.send_modify(|seen| {
            before = seen.clone();
            seen.push(line.clone());
        });
        Some(Asked { line, head, content, before })
    }

    fn usual(&self, asked: &Asked) -> Reply {
        match asked.line.as_str() {
            "GET /eSCL/ScannerCapabilities" => capabilities(),
            "GET /eSCL/ScannerStatus" => state("Idle", if asked.pages_before() < self.pages { "ScannerAdfLoaded" } else { "ScannerAdfEmpty" }),
            "POST /eSCL/ScanJobs" => Reply::Full(201, vec![("Location", format!("{}{JOB}", self.base))], Vec::new()),
            line if line == format!("DELETE {JOB}") => status(200),
            _ if asked.for_page() && asked.pages_before() < self.pages => page_reply(asked.pages_before() + 1),
            _ => status(404),
        }
    }
}

/// Limits for tests: hardly a pause, and small sizes.
pub fn limits() -> Limits {
    Limits {
        connecting: LONG,
        answer: LONG,
        page: LONG,
        job: LONG,
        answer_size: 64 * 1024,
        page_size: 64 * 1024,
        job_size: 1024 * 1024,
        pages: 50,
        pause: Duration::from_millis(1),
        tries_to_start: 4,
        tries_for_page: 4,
        tries_to_end: 3,
        this_computer_too: true,
    }
}
