// SPDX-License-Identifier: AGPL-3.0-or-later
//! Scanning from a stand-in scanner that behaves well and badly. Nothing but 127.0.0.1 is asked.

mod stand_in;

use rcgen::{CertificateParams, KeyPair, date_time_ymd};
use scanning::{
    Capabilities, CertificateMark, ColorMode, Entry, Error, FeederState, Format, Limits, PageSize, Result, ScanJob, ScanSettings, Scanner, SignIn,
    Source, State, certificate_mark,
};
use stand_in::{JOB, Reply, StandIn, limits, page, page_reply, state, status, xml};
use std::{sync::Arc, time::Duration};
use tokio::{net::TcpSocket, sync::Notify};
use tokio_rustls::rustls::{
    ServerConfig, SupportedProtocolVersion, crypto,
    pki_types::{CertificateDer, PrivateKeyDer, PrivatePkcs8KeyDer},
    sign::{CertifiedKey, SingleCertAndKey},
    version::{TLS12, TLS13},
};

const FEEDER: ScanSettings =
    ScanSettings { source: Source::Feeder, resolution: 300, color: ColorMode::Gray, format: Format::Jpeg, size: PageSize::LETTER };

async fn start(scanner: &Scanner, settings: ScanSettings) -> Result<ScanJob> {
    let capabilities: Capabilities = scanner.capabilities().await?;
    scanner.start(&capabilities, &settings).await
}

/// All pages of a scan from the feeder, and how it ended.
async fn scan(scanner: &Scanner) -> (Vec<Vec<u8>>, Result<()>) {
    let mut pages = Vec::new();
    let mut job = match start(scanner, FEEDER).await {
        Ok(job) => job,
        Err(error) => return (pages, Err(error)),
    };
    loop {
        match job.next_page().await {
            Ok(Some(page)) => pages.push(page.content.to_vec()),
            Ok(None) => return (pages, Ok(())),
            Err(error) => {
                // Once over, it stays over.
                assert_eq!(job.next_page().await, Err(error));
                return (pages, Err(error));
            }
        }
    }
}

fn pages(count: usize) -> Vec<Vec<u8>> {
    (1..=count).map(page).collect()
}

#[tokio::test]
async fn ten_sheets_both_sides_come_in_order() {
    let stand_in = StandIn::with(20, |asked| {
        if asked.line.starts_with("POST") {
            for part in ["<scan:Duplex>true<", "<pwg:InputSource>Feeder<", "<scan:XResolution>300<", ">Grayscale8<", "DocumentFormatExt>image/jpeg<"]
            {
                assert!(asked.content.contains(part), "{part} is missing in {}", asked.content);
            }
        }
        None
    })
    .await;
    let scanner = stand_in.scanner();
    let status = scanner.status().await.expect("a status");
    assert_eq!((status.state, status.feeder), (State::Idle, Some(FeederState::Loaded)));
    let mut job = start(&scanner, ScanSettings { source: Source::FeederBothSides, ..FEEDER }).await.expect("a job");
    let mut got = Vec::new();
    while let Some(page) = job.next_page().await.expect("a page or the end") {
        assert_eq!(page.format, Format::Jpeg);
        assert!(!format!("{page:?}").contains("invented"));
        got.push(page.content.to_vec());
    }
    assert_eq!(got, pages(20));
    assert_eq!(job.next_page().await, Ok(None));
    job.end().await.expect("the end");
    assert_eq!(stand_in.seen().last().map(String::as_str), Some(format!("DELETE {JOB}").as_str()));
}

#[tokio::test]
async fn the_glass_gives_one_page_and_is_not_asked_for_a_second() {
    let stand_in = StandIn::new(9).await;
    let mut job = start(&stand_in.scanner(), ScanSettings { source: Source::Flatbed, ..FEEDER }).await.expect("a job");
    assert_eq!(job.next_page().await.expect("a page").expect("a page").content, page(1));
    assert_eq!(job.next_page().await, Ok(None));
    job.end().await.expect("the end");
    assert_eq!(stand_in.seen().iter().filter(|line| line.ends_with("/NextDocument")).count(), 1);
}

#[tokio::test]
async fn busy_and_then_free() {
    // It warms up when asked what it can do and when a job is made, and it isn't ready before each page.
    let stand_in = StandIn::with(6, |asked| match asked.line.as_str() {
        "GET /eSCL/ScannerCapabilities" | "POST /eSCL/ScanJobs" if asked.times_before() < 2 => Some(status(503)),
        _ if asked.for_page() && asked.pages_before().is_multiple_of(2) => Some(status(if asked.pages_before() == 0 { 409 } else { 503 })),
        _ if asked.for_page() && asked.pages_before() < 6 => Some(page_reply(asked.pages_before().div_ceil(2))),
        _ => None,
    })
    .await;
    assert_eq!(scan(&stand_in.scanner()).await, (pages(3), Ok(())));
}

#[tokio::test]
async fn always_busy_is_said() {
    let stand_in = StandIn::with(1, |asked| match asked.line.as_str() {
        "POST /eSCL/ScanJobs" => Some(status(503)),
        "GET /eSCL/ScannerStatus" => Some(state("Processing", "ScannerAdfProcessing")),
        _ => None,
    })
    .await;
    assert_eq!(scan(&stand_in.scanner()).await, (Vec::new(), Err(Error::Busy)));
    // Each try was one, and then it was enough.
    assert_eq!(stand_in.seen().iter().filter(|line| line.starts_with("POST")).count(), 4);
}

#[tokio::test]
async fn what_a_person_must_see_to_is_said() {
    for (adf, error) in [
        ("ScannerAdfJam", Error::PaperJam),
        ("ScannerAdfDoorOpen", Error::CoverOpen),
        ("ScannerAdfEmpty", Error::FeederEmpty),
        ("ScannerAdfLoaded", Error::Busy),
    ] {
        let stand_in = StandIn::with(1, move |asked| match asked.line.as_str() {
            "POST /eSCL/ScanJobs" => Some(status(409)),
            // Before the scan all seems well.
            "GET /eSCL/ScannerStatus" if asked.times_before() > 0 => Some(state("Idle", adf)),
            _ => None,
        })
        .await;
        assert_eq!(scan(&stand_in.scanner()).await, (Vec::new(), Err(error)), "{adf}");
    }
}

#[tokio::test]
async fn paper_jams_in_the_middle() {
    for refusal in [404, 500, 503] {
        let stand_in = StandIn::with(9, move |asked| match asked.line.as_str() {
            "GET /eSCL/ScannerStatus" if asked.pages_before() > 3 => Some(state("Stopped", "ScannerAdfJam")),
            _ if asked.for_page() && asked.pages_before() >= 3 => Some(status(refusal)),
            _ => None,
        })
        .await;
        assert_eq!(scan(&stand_in.scanner()).await, (pages(3), Err(Error::PaperJam)), "{refusal}");
        stand_in.sees_the_end().await;
    }
}

#[tokio::test]
async fn an_empty_feeder_is_not_a_scan_without_pages() {
    let stand_in = StandIn::new(0).await;
    assert_eq!(scan(&stand_in.scanner()).await, (Vec::new(), Err(Error::FeederEmpty)));
    stand_in.sees_the_end().await;
    // One that calls it a jam.
    let stand_in = StandIn::with(0, |asked| match asked.line.as_str() {
        "GET /eSCL/ScannerStatus" if asked.pages_before() > 0 => Some(state("Idle", "ScannerAdfJam")),
        _ => None,
    })
    .await;
    assert_eq!(scan(&stand_in.scanner()).await, (Vec::new(), Err(Error::FeederEmpty)));
}

#[tokio::test]
async fn an_end_that_is_said_too_early_loses_no_page() {
    // Said once by mistake, right after the second page.
    let stand_in = StandIn::with(0, |asked| {
        asked.for_page().then(|| match asked.pages_before() {
            before @ 0..=1 => page_reply(before + 1),
            3 => page_reply(3),
            _ => status(404),
        })
    })
    .await;
    assert_eq!(scan(&stand_in.scanner()).await, (pages(3), Ok(())));
    // Said three times, but the list of jobs knows better.
    let stand_in = StandIn::with(0, |asked| match asked.pages_before() {
        before if asked.for_page() => Some(if before == 3 { page_reply(1) } else { status(404) }),
        before if asked.line.ends_with("/ScannerStatus") => Some(xml(format!(
            "<ScannerStatus><State>Processing</State><Jobs><JobInfo><JobUri>{JOB}</JobUri><JobState>Processing</JobState>\
             <ImagesToTransfer>{}</ImagesToTransfer></JobInfo></Jobs></ScannerStatus>",
            u8::from(before < 4)
        ))),
        _ => None,
    })
    .await;
    assert_eq!(scan(&stand_in.scanner()).await, (pages(1), Ok(())));
}

#[tokio::test]
async fn a_first_page_that_is_not_ready_is_waited_for() {
    // The scanner says that there is no page while it is at work on the first one.
    for not_there in [404, 410] {
        let stand_in = StandIn::with(0, move |asked| match asked.pages_before() {
            before if asked.for_page() => Some(if before == 3 { page_reply(1) } else { status(not_there) }),
            1..=3 if asked.line.ends_with("/ScannerStatus") => Some(state("Processing", "ScannerAdfProcessing")),
            _ => None,
        })
        .await;
        assert_eq!(scan(&stand_in.scanner()).await, (pages(1), Ok(())), "{not_there}");
    }
}

#[tokio::test]
async fn cancelled_at_the_scanner() {
    let stand_in = StandIn::with(2, |asked| {
        (asked.line.ends_with("/ScannerStatus") && asked.pages_before() > 2).then(|| {
            xml(format!("<ScannerStatus><State>Idle</State><Jobs><JobInfo><JobUri>{JOB}</JobUri><JobState>Canceled</JobState></JobInfo></Jobs></ScannerStatus>"))
        })
    })
    .await;
    assert_eq!(scan(&stand_in.scanner()).await, (pages(2), Err(Error::Cancelled)));
}

#[tokio::test]
async fn a_scanner_without_a_status_scans_all_the_same() {
    let answers: [fn() -> Reply; 3] = [|| status(404), || xml("<html>"), || status(503)];
    for answer in answers {
        let stand_in = StandIn::with(2, move |asked| asked.line.ends_with("/ScannerStatus").then(answer)).await;
        assert_eq!(scan(&stand_in.scanner()).await, (pages(2), Ok(())));
    }
}

#[tokio::test]
async fn broken_answers_are_not_understood() {
    let bomb = "<!DOCTYPE a [<!ENTITY a \"aaaaaaaaaa\"><!ENTITY b \"&a;&a;&a;&a;&a;&a;&a;&a;\"><!ENTITY c \"&b;&b;&b;&b;&b;&b;&b;&b;\">]>\
        <ScannerCapabilities><MakeAndModel>&c;</MakeAndModel></ScannerCapabilities>";
    for content in ["", "<ScannerCapabilities>", "<ScannerCapabilities/>", "<html><body>Sign in</body></html>", "{}", bomb] {
        let stand_in = StandIn::with(1, move |_| Some(xml(content))).await;
        assert_eq!(stand_in.scanner().capabilities().await.err(), Some(Error::NotUnderstood), "{content}");
    }
    let deep = "<a>".repeat(5000);
    let stand_in = StandIn::with(1, move |_| Some(xml(deep.clone()))).await;
    assert_eq!(stand_in.scanner().capabilities().await.err(), Some(Error::TooLarge));
    let stand_in = StandIn::with(1, |_| Some(Reply::Raw(b"220 this is another kind of server\r\n".to_vec()))).await;
    assert_eq!(stand_in.scanner().capabilities().await.err(), Some(Error::NotUnderstood));
}

#[tokio::test]
async fn a_page_that_is_none_ends_the_scan() {
    for content in [&b""[..], b"<html>Sorry</html>", b"GIF89a"] {
        let stand_in =
            StandIn::with(1, move |asked| asked.for_page().then(|| Reply::Full(200, vec![("Content-Type", "image/jpeg".into())], content.to_vec())))
                .await;
        assert_eq!(scan(&stand_in.scanner()).await, (Vec::new(), Err(Error::NotUnderstood)));
        stand_in.sees_the_end().await;
    }
}

#[tokio::test]
async fn an_answer_that_never_ends_is_left() {
    let head = |more: &str| format!("HTTP/1.1 200 OK\r\n{more}").into_bytes();
    let chunked = move || Reply::Endless(head("Transfer-Encoding: chunked\r\n\r\n"), [&b"400\r\n"[..], &[b' '; 1024][..], &b"\r\n"[..]].concat());
    let until_closed = move || Reply::Endless([&head("\r\n")[..], &page(1)[..]].concat(), vec![b'x'; 1024]);
    let announced = move || Reply::Raw(head("Content-Length: 99999999999\r\n\r\n"));
    let lines = move || Reply::Endless(head(""), b"X-More: and more\r\n".to_vec());
    let stand_in = StandIn::with(1, move |asked| asked.line.ends_with("Capabilities").then(chunked)).await;
    assert_eq!(stand_in.scanner().capabilities().await.err(), Some(Error::TooLarge));
    let stand_in = StandIn::with(1, move |asked| asked.line.ends_with("Capabilities").then(lines)).await;
    assert_eq!(stand_in.scanner().capabilities().await.err(), Some(Error::NotUnderstood));
    let stand_in = StandIn::with(1, move |asked| asked.for_page().then(until_closed)).await;
    assert_eq!(scan(&stand_in.scanner()).await, (Vec::new(), Err(Error::TooLarge)));
    stand_in.sees_the_end().await;
    let stand_in = StandIn::with(1, move |asked| asked.for_page().then(announced)).await;
    assert_eq!(scan(&stand_in.scanner()).await, (Vec::new(), Err(Error::TooLarge)));
}

#[tokio::test]
async fn an_answer_that_stops_halfway_is_no_page() {
    let half = || Reply::Raw([&b"HTTP/1.1 200 OK\r\nContent-Length: 5000\r\n\r\n"[..], &page(1)[..]].concat());
    let stand_in = StandIn::with(1, move |asked| asked.for_page().then(half)).await;
    assert_eq!(scan(&stand_in.scanner()).await, (Vec::new(), Err(Error::ConnectionLost)));
    stand_in.sees_the_end().await;
}

#[tokio::test]
async fn pages_without_end_are_left() {
    let without_end = || StandIn::with(0, |asked| asked.for_page().then(|| page_reply(asked.pages_before() + 1)));
    let stand_in = without_end().await;
    let scanner = Scanner::new(&stand_in.entry(None), Limits { pages: 5, ..limits() }).expect("a good entry");
    assert_eq!(scan(&scanner).await, (pages(5), Err(Error::TooLarge)));
    stand_in.sees_the_end().await;
    // The same by their bytes: room for two.
    let stand_in = without_end().await;
    let scanner = Scanner::new(&stand_in.entry(None), Limits { job_size: 2 * page(1).len(), ..limits() }).expect("a good entry");
    assert_eq!(scan(&scanner).await, (pages(2), Err(Error::TooLarge)));
}

#[tokio::test]
async fn silence_is_left_after_the_time_for_it() {
    let short = Duration::from_millis(50);
    let stand_in = StandIn::with(1, |_| Some(Reply::Silence)).await;
    let scanner = Scanner::new(&stand_in.entry(None), Limits { answer: short, ..limits() }).expect("a good entry");
    assert_eq!(scanner.capabilities().await.err(), Some(Error::TookTooLong));
    // The time for the job begins before it is made, so there is more of it: the page must have been asked for when it is over.
    for limits in [Limits { page: short, ..limits() }, Limits { job: 10 * short, ..limits() }] {
        let stand_in = StandIn::with(1, |asked| asked.for_page().then_some(Reply::Silence)).await;
        let scanner = Scanner::new(&stand_in.entry(None), limits).expect("a good entry");
        assert_eq!(scan(&scanner).await, (Vec::new(), Err(Error::TookTooLong)));
        stand_in.sees_the_end().await;
    }
}

#[tokio::test]
async fn nobody_there_is_not_reachable() {
    // Bound and not listening, so that it refuses, and no other test can take the port.
    let taken = TcpSocket::new_v4().expect("a socket");
    taken.bind("127.0.0.1:0".parse().expect("an address")).expect("a free port");
    let address = format!("http://{}", taken.local_addr().expect("its address"));
    let entry = Entry { name: "Front desk".into(), address, sign_in: None, certificate: None };
    let scanner = Scanner::new(&entry, limits()).expect("a good entry");
    assert_eq!(scanner.capabilities().await.err(), Some(Error::NotReachable));
}

#[tokio::test]
async fn another_address_is_never_asked() {
    let other = StandIn::new(1).await;
    // A redirect, for each kind of request.
    for kind in ["Capabilities", "ScannerStatus", "ScanJobs", "NextDocument"] {
        let to = format!("{}/eSCL/{kind}", other.address());
        let stand_in =
            StandIn::with(1, move |asked| asked.line.ends_with(kind).then(|| Reply::Full(302, vec![("Location", to.clone())], Vec::new()))).await;
        assert_eq!(scan(&stand_in.scanner()).await, (Vec::new(), Err(Error::OtherAddress)), "{kind}");
    }
    // A job that is said to be at another port, host or scheme: its path is asked for at the scanner from Setup, and ended there.
    let port = other.address().rsplit(':').next().expect("a port").to_owned();
    for to in [other.address(), format!("http://scanner.example.com:{port}"), format!("https://127.0.0.1:{port}"), format!("//127.0.0.1:{port}")] {
        let location = format!("{to}{JOB}");
        let stand_in =
            StandIn::with(2, move |asked| asked.line.starts_with("POST").then(|| Reply::Full(201, vec![("Location", location.clone())], Vec::new())))
                .await;
        assert_eq!(scan(&stand_in.scanner()).await, (pages(2), Ok(())), "{to}");
        stand_in.sees_the_end().await;
    }
    assert_eq!(other.seen(), Vec::<String>::new());
    assert_eq!(other.connections(), 0);
}

#[tokio::test]
async fn a_location_without_a_host_is_the_scanners_own() {
    for location in [JOB, "ScanJobs/1", "/eSCL/ScanJobs/1/"] {
        let stand_in =
            StandIn::with(2, move |asked| asked.line.starts_with("POST").then(|| Reply::Full(201, vec![("Location", location.into())], Vec::new())))
                .await;
        assert_eq!(scan(&stand_in.scanner()).await, (pages(2), Ok(())), "{location}");
    }
    let stand_in = StandIn::with(2, |asked| asked.line.starts_with("POST").then(|| status(201))).await;
    assert_eq!(scan(&stand_in.scanner()).await, (Vec::new(), Err(Error::NotUnderstood)));
    // No path that could be used.
    let stand_in =
        StandIn::with(2, |asked| asked.line.starts_with("POST").then(|| Reply::Full(201, vec![("Location", "http://127.0.0.1".into())], Vec::new())))
            .await;
    assert_eq!(scan(&stand_in.scanner()).await, (Vec::new(), Err(Error::NotUnderstood)));
}

#[tokio::test]
async fn a_job_that_is_dropped_is_ended_at_the_scanner() {
    let stand_in = StandIn::new(9).await;
    let mut job = start(&stand_in.scanner(), FEEDER).await.expect("a job");
    assert!(job.next_page().await.is_ok());
    drop(job);
    stand_in.sees_the_end().await;
}

#[tokio::test]
async fn a_page_that_is_left_in_the_middle_ends_the_job() {
    let stand_in = StandIn::with(9, |asked| (asked.for_page() && asked.pages_before() == 1).then_some(Reply::Silence)).await;
    let mut job = start(&stand_in.scanner(), FEEDER).await.expect("a job");
    assert!(job.next_page().await.is_ok());
    let asked_twice = async {
        while stand_in.seen().iter().filter(|line| line.ends_with("/NextDocument")).count() < 2 {
            tokio::task::yield_now().await;
        }
    };
    tokio::select! {
        answer = job.next_page() => panic!("no answer was given, but {answer:?} came"),
        () = asked_twice => {}
    }
    assert_eq!(job.next_page().await, Err(Error::Cancelled));
    stand_in.sees_the_end().await;
}

#[tokio::test]
async fn a_job_that_is_made_while_nobody_waits_any_more_is_ended() {
    let word = Arc::new(Notify::new());
    let said = Arc::clone(&word);
    let stand_in = StandIn::with(9, move |asked| {
        let made = Reply::Full(201, vec![("Location", JOB.into())], Vec::new());
        asked.line.starts_with("POST").then(|| Reply::After(Arc::clone(&said), Box::new(made)))
    })
    .await;
    let scanner = stand_in.scanner();
    tokio::select! {
        job = start(&scanner, FEEDER) => panic!("no answer was given, but {job:?} came"),
        () = stand_in.sees("POST /eSCL/ScanJobs") => {}
    }
    word.notify_one();
    stand_in.sees_the_end().await;
}

#[tokio::test]
async fn ending_is_tried_again_while_the_scanner_is_busy() {
    let stand_in = StandIn::with(9, |asked| (asked.line.starts_with("DELETE") && asked.times_before() < 2).then(|| status(503))).await;
    let job = start(&stand_in.scanner(), FEEDER).await.expect("a job");
    assert_eq!(job.end().await, Ok(()));
    assert_eq!(stand_in.seen().iter().filter(|line| line.starts_with("DELETE")).count(), 3);
}

/// A scanner that wants the name "Aladdin" and the password "open sesame", the example of RFC 7617, and the mark of its certificate.
async fn asks_for_sign_in() -> (StandIn, CertificateMark) {
    let (certificate, key) = certificate();
    let stand_in =
        StandIn::https(2, https(certificate, key, &TLS13), |asked| (!asked.head.contains("Basic QWxhZGRpbjpvcGVuIHNlc2FtZQ==")).then(|| status(401)))
            .await;
    let mark = certificate_mark(&stand_in.address(), &limits()).await.expect("a mark");
    (stand_in, mark)
}

#[tokio::test]
async fn it_signs_in_with_what_setup_has() {
    let (stand_in, mark) = asks_for_sign_in().await;
    let without = Scanner::new(&stand_in.entry(Some(mark)), limits()).expect("a good entry");
    assert_eq!(scan(&without).await, (Vec::new(), Err(Error::AsksForSignIn)));
    let with = |password| Entry { sign_in: Some(SignIn::new("Aladdin", password)), ..stand_in.entry(Some(mark)) };
    let scanner = Scanner::new(&with("wrong"), limits()).expect("a good entry");
    assert_eq!(scan(&scanner).await, (Vec::new(), Err(Error::AsksForSignIn)));
}

#[tokio::test]
async fn it_scans_when_the_sign_in_is_right() {
    let (stand_in, mark) = asks_for_sign_in().await;
    let entry = Entry { sign_in: Some(SignIn::new("Aladdin", "open sesame")), ..stand_in.entry(Some(mark)) };
    let scanner = Scanner::new(&entry, limits()).expect("a good entry");
    assert_eq!(scan(&scanner).await, (pages(2), Ok(())));
}

#[tokio::test]
async fn neither_this_computer_nor_other_networks_are_reached() {
    let stand_in = StandIn::new(1).await;
    let limits = Limits { this_computer_too: false, ..limits() };
    for address in [stand_in.address(), stand_in.address().replace("127.0.0.1", "localhost"), "http://192.0.2.20".into(), "http://0.0.0.0".into()] {
        let entry = Entry { address: address.clone(), ..stand_in.entry(None) };
        let scanner = Scanner::new(&entry, limits.clone()).expect("a good entry");
        assert_eq!(scanner.capabilities().await.err(), Some(Error::NotPrivate), "{address}");
    }
    assert_eq!(certificate_mark(&stand_in.address().replace("http:", "https:"), &limits).await.err(), Some(Error::NotPrivate));
    assert_eq!(stand_in.connections(), 0);
}

#[tokio::test]
async fn name_and_password_are_refused_without_https() {
    let stand_in = StandIn::new(2).await;
    let entry = Entry { sign_in: Some(SignIn::new("example-name", "example-password")), ..stand_in.entry(None) };
    assert_eq!(Scanner::new(&entry, limits()).err(), Some(Error::SignInWithoutHttps));
    let words = Error::SignInWithoutHttps.to_string();
    assert!(words.contains("https") && words.contains("take the name and password out"), "{words}");
    assert_eq!((stand_in.seen(), stand_in.connections()), (Vec::new(), 0));
}

/// A certificate that nobody has signed, long expired and for another name, with its key.
fn certificate() -> (CertificateDer<'static>, PrivateKeyDer<'static>) {
    let mut params = CertificateParams::new(vec!["scanner.example.com".to_owned()]).expect("a name");
    params.not_before = date_time_ymd(2000, 1, 1);
    params.not_after = date_time_ymd(2001, 1, 1);
    let key = KeyPair::generate().expect("a key");
    let certificate = params.self_signed(&key).expect("a certificate");
    (certificate.der().clone(), PrivatePkcs8KeyDer::from(key.serialize_der()).into())
}

/// HTTPS with this certificate and key, whether they belong together or not.
#[expect(deprecated, reason = "ring, as in the crate itself")]
fn https(certificate: CertificateDer<'static>, key: PrivateKeyDer<'static>, version: &'static SupportedProtocolVersion) -> ServerConfig {
    let provider = crypto::ring::default_provider();
    let key = provider.key_provider.load_private_key(key).expect("a key");
    ServerConfig::builder_with_provider(Arc::new(provider))
        .with_protocol_versions(&[version])
        .expect("a version")
        .with_no_client_auth()
        .with_cert_resolver(Arc::new(SingleCertAndKey::from(CertifiedKey::new(vec![certificate], key))))
}

#[tokio::test]
async fn over_https_with_the_marked_certificate() {
    for version in [&TLS12, &TLS13] {
        let (certificate, key) = certificate();
        let stand_in = StandIn::https(20, https(certificate, key, version), |_| None).await;
        // Without the mark it isn't even tried.
        assert_eq!(Scanner::new(&stand_in.entry(None), limits()).err(), Some(Error::CertificateNotMarked));
        let mark = certificate_mark(&stand_in.address(), &limits()).await.expect("a mark");
        assert_eq!(stand_in.seen(), Vec::<String>::new(), "fetching the mark sends no request");
        let scanner = Scanner::new(&stand_in.entry(Some(mark)), limits()).expect("a good entry");
        assert_eq!(scan(&scanner).await, (pages(20), Ok(())));
        stand_in.sees_the_end().await;
    }
}

#[tokio::test]
async fn another_certificate_gets_nothing() {
    for version in [&TLS12, &TLS13] {
        let (certificate, key) = certificate();
        let stand_in = StandIn::https(1, https(certificate.clone(), key, version), |_| None).await;
        let other: CertificateMark = "00".repeat(32).parse().expect("a mark");
        let with = |mark| Entry { sign_in: Some(SignIn::new("example-name", "example-password")), ..stand_in.entry(Some(mark)) };
        let scanner = Scanner::new(&with(other), limits()).expect("a good entry");
        assert_eq!(scanner.capabilities().await.err(), Some(Error::CertificateChanged));
        assert_eq!(stand_in.seen(), Vec::<String>::new());
        // Somebody shows the right certificate, which everybody can fetch, but doesn't have its key.
        let mark = certificate_mark(&stand_in.address(), &limits()).await.expect("a mark");
        let (_, wrong_key) = self::certificate();
        let impostor = StandIn::https(1, https(certificate, wrong_key, version), |_| None).await;
        let entry = Entry { address: impostor.address(), ..with(mark) };
        let scanner = Scanner::new(&entry, limits()).expect("a good entry");
        assert_eq!(scanner.capabilities().await.err(), Some(Error::NoSecureConnection));
        assert_eq!(impostor.seen(), Vec::<String>::new());
    }
}

#[tokio::test]
async fn https_is_never_given_up() {
    // A scanner that speaks only HTTP where HTTPS was set up.
    let stand_in = StandIn::new(1).await;
    let address = stand_in.address().replace("http:", "https:");
    assert!(certificate_mark(&address, &limits()).await.is_err());
    let entry = Entry { address, ..stand_in.entry(Some("00".repeat(32).parse().expect("a mark"))) };
    assert!(Scanner::new(&entry, limits()).expect("a good entry").capabilities().await.is_err());
    assert!(stand_in.seen().iter().all(|line| line == "something"));
    assert_eq!(certificate_mark("http://127.0.0.1", &limits()).await, Err(Error::BadEntry));
}
