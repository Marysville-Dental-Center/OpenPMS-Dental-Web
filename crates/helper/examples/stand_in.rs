// SPDX-License-Identifier: AGPL-3.0-or-later
//! The running helper on any computer, with the made-up sensor of `helper::stand_in`, to try the way of an X-ray from the page to the API without a
//! sensor and without Windows. Nothing of it is for a practice: its store isn't locked, and its key lies in a file.
//!
//! `cargo run -p helper --example stand_in --features stand-in -- <folder> <server's name> <port> <authority.pem> <computer's name>`
//!
//! The folder needs `key.pem`, a key for P-256 (`openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256`). It gets the store, and the helper's number
//! once it is paired. Each line of the input is an order, and what happens is written to the output, one line for each change:
//!
//! - `pair`: the window for pairing is opened, and its code is shown. `no-pair` closes it.
//! - `take <way> ...`: how the next exposures go, as the names of `helper::stand_in::Taking`, `Lost:TransferFailed` with a reason. After them all go well.
//! - `open <way> ...`: how the sensor's software starts the next times, the same way.
//! - `press end | same | goon | endpart | giveup`: a button in the helper's window.
//! - `exposures`: every exposure there was, and what the sensor was told about it.
//! - `cut`: as if the power went off. `quit`: it ends as soon as nothing is only in memory.
//!
//! `STAND_IN_EXPOSURE` and `STAND_IN_STALL` are how many milliseconds pass until the button is pressed, and while an image stands still.

#[cfg(not(feature = "stand-in"))]
fn main() {
    eprintln!("This needs --features stand-in.");
    std::process::exit(1);
}

#[cfg(feature = "stand-in")]
fn main() -> std::io::Result<()> {
    trial::main()
}

#[cfg(feature = "stand-in")]
mod trial {
    use helper::{
        link::{Limits, Signer},
        net::Server,
        run::{self, Buttons, Computer, Setup, Started, View},
        series::Person,
        stand_in::{NoLock, Opening, Pace, StandIn, Taking},
        store::Folder,
    };
    use helper_protocol::{Again, Device, pipe::Times};
    use rustls::{
        ClientConfig, RootCertStore, SignatureScheme,
        crypto::ring,
        pki_types::{CertificateDer, PrivateKeyDer, pem::PemObject},
        sign::SigningKey,
    };
    use std::{
        collections::VecDeque,
        env, fs,
        io::{self, BufRead},
        path::PathBuf,
        sync::{Arc, Mutex, PoisonError},
        thread,
        time::Duration,
    };

    /// The key pair, from a file.
    struct Pair {
        key: Arc<dyn SigningKey>,
        public: Vec<u8>,
    }

    impl Pair {
        fn read(file: PathBuf) -> io::Result<Self> {
            let key = ring::sign::any_ecdsa_type(&PrivateKeyDer::from_pem_file(file).map_err(io::Error::other)?).map_err(io::Error::other)?;
            let info = key.public_key().ok_or_else(|| io::Error::other("no public key"))?;
            // The point is the last thing in it: 4, and two numbers of 32 bytes.
            let at = info.len().checked_sub(65).ok_or_else(|| io::Error::other("not a key for P-256"))?;
            let public = info[at..].to_vec();
            Ok(Self { key, public })
        }
    }

    /// The two numbers of a signature as the helper sends them, out of the form that TLS has for them.
    fn plain(signature: &[u8]) -> Option<Vec<u8>> {
        let mut rest = signature.strip_prefix(&[0x30])?.get(1..)?;
        let mut all = vec![];
        for _ in 0..2 {
            let length = usize::from(*rest.strip_prefix(&[2])?.first()?);
            let number = rest.get(2..2 + length)?;
            rest = &rest[2 + length..];
            let number = &number[number.iter().take_while(|byte| **byte == 0).count()..];
            all.resize(all.len() + 32usize.checked_sub(number.len())?, 0);
            all.extend(number);
        }
        Some(all)
    }

    impl Signer for Pair {
        fn key(&self) -> &[u8] {
            &self.public
        }
        fn sign(&self, bytes: &[u8]) -> io::Result<Vec<u8>> {
            let signer = self.key.choose_scheme(&[SignatureScheme::ECDSA_NISTP256_SHA256]).ok_or_else(|| io::Error::other("not a key for P-256"))?;
            plain(&signer.sign(bytes).map_err(io::Error::other)?).ok_or_else(|| io::Error::other("no signature"))
        }
    }

    struct Desk {
        sensor: StandIn,
        number: PathBuf,
    }

    impl Computer for Desk {
        fn start(&mut self, device: &Device) -> io::Result<Started> {
            self.sensor.start(device)
        }
        fn free(&self) -> u64 {
            1 << 40
        }
        fn show(&mut self, view: &View<'_>) {
            let (state, code) = (view.state, view.code.unwrap_or("-"));
            let slot = state.slot.as_ref().map_or(0, |slot| slot.number);
            let (take, is, line, waiting) = (state.take, state.is, view.line, view.waiting);
            println!("window: {is:?} take={take} slot={slot} waiting={waiting} line={line:?} code={code}");
        }
        fn keep(&mut self, helper: Option<u64>) {
            let kept = match helper {
                Some(number) => fs::write(&self.number, number.to_string()),
                None => fs::remove_file(&self.number),
            };
            println!("number: {helper:?} {kept:?}");
        }
        fn log(&mut self, line: &str) {
            println!("log: {line}");
        }
    }

    /// By the name that it has in the code, `Lost:TransferFailed` for `Lost(TransferFailed)`.
    fn named<T: Copy + std::fmt::Debug>(all: &[T], name: &str) -> Option<T> {
        let name = name.to_lowercase();
        all.iter().copied().find(|one| format!("{one:?}").replace('(', ":").replace(')', "").to_lowercase() == name)
    }

    type Ways<T> = Arc<Mutex<VecDeque<T>>>;

    fn add<T: Copy + std::fmt::Debug>(ways: &Ways<T>, all: &[T], names: &[&str]) {
        let found: Option<Vec<T>> = names.iter().map(|name| named(all, name)).collect();
        match found {
            Some(found) => {
                println!("next: {found:?}");
                ways.lock().unwrap_or_else(PoisonError::into_inner).extend(found);
            }
            None => println!("no such way among {all:?}"),
        }
    }

    fn next<T: Copy + std::fmt::Debug>(ways: &Ways<T>, usual: T) -> T {
        let way = ways.lock().unwrap_or_else(PoisonError::into_inner).pop_front().unwrap_or(usual);
        println!("way: {way:?}");
        way
    }

    fn obey(line: &str, buttons: &Buttons, sensor: &StandIn, openings: &Ways<Opening>, takings: &Ways<Taking>) {
        let words: Vec<&str> = line.split_whitespace().collect();
        match words[..] {
            [] => {}
            ["pair"] => buttons.pair(true),
            ["no-pair"] => buttons.pair(false),
            ["take", ..] => add(takings, &Taking::ALL, &words[1..]),
            ["open", ..] => add(openings, &Opening::ALL, &words[1..]),
            ["press", "end"] => buttons.press(Person::End),
            ["press", "same"] => buttons.press(Person::Again(Again::SameImage)),
            ["press", "goon"] => buttons.press(Person::Again(Again::GoOn)),
            ["press", "endpart"] => buttons.press(Person::Again(Again::EndPart)),
            ["press", "giveup"] => buttons.press(Person::GiveUp),
            ["exposures"] => {
                for (number, one) in sensor.exposures().iter().enumerate() {
                    println!("exposure {number}: take={} {:?} got={} given-up={}", one.take, one.taking, one.is_got, one.is_given_up);
                }
                println!("exposures: {}", sensor.exposures().len());
            }
            ["cut"] => buttons.cut(),
            ["quit"] => buttons.end(),
            _ => println!("no such order: {line}"),
        }
    }

    fn milliseconds(name: &str, usual: u64) -> Duration {
        Duration::from_millis(env::var(name).ok().and_then(|text| text.parse().ok()).unwrap_or(usual))
    }

    #[expect(
        deprecated,
        reason = "ring has no key exchange that withstands quantum computers; the trial's two programs speak with each other on one computer"
    )]
    fn provider() -> Arc<rustls::crypto::CryptoProvider> {
        Arc::new(ring::default_provider())
    }

    pub fn main() -> io::Result<()> {
        let given: Vec<String> = env::args().skip(1).collect();
        let [folder, host, port, authority, computer] = &given[..] else {
            return Err(io::Error::other("a folder, the server's name, its port, the file with its authority, and this computer's name"));
        };
        let folder = PathBuf::from(folder);
        let mut roots = RootCertStore::empty();
        for certificate in CertificateDer::pem_file_iter(authority).map_err(io::Error::other)? {
            roots.add(certificate.map_err(io::Error::other)?).map_err(io::Error::other)?;
        }
        let tls = ClientConfig::builder_with_provider(provider())
            .with_safe_default_protocol_versions()
            .map_err(io::Error::other)?
            .with_root_certificates(roots)
            .with_no_client_auth();
        let number = folder.join("number");
        let setup = Setup {
            server: Server { host: host.clone(), port: port.parse().map_err(io::Error::other)?, tls: Arc::new(tls) },
            signer: Pair::read(folder.join("key.pem"))?,
            helper: fs::read_to_string(&number).ok().and_then(|text| text.trim().parse().ok()),
            program: env!("CARGO_PKG_VERSION").into(),
            computer: computer.clone(),
            limits: Limits::default(),
            times: Times::default(),
            unused: Duration::from_secs(30 * 60),
            pulse: Duration::from_secs(1),
        };
        let pace =
            Pace { beat: Duration::from_secs(5), exposure: milliseconds("STAND_IN_EXPOSURE", 3000), stall: milliseconds("STAND_IN_STALL", 8000) };
        let (openings, takings): (Ways<Opening>, Ways<Taking>) = Default::default();
        let (opens, takes) = (Arc::clone(&openings), Arc::clone(&takings));
        let sensor = StandIn::new(pace, move || next(&opens, Opening::Well), move || next(&takes, Taking::Well));
        let desk = Desk { sensor: sensor.clone(), number };
        let (buttons, inbox) = run::buttons();
        thread::spawn(move || {
            for line in io::stdin().lock().lines().map_while(Result::ok) {
                obey(&line, &buttons, &sensor, &openings, &takings);
            }
            // Nobody gives orders any more. It goes on until it is told to end.
            loop {
                thread::park();
            }
        });
        run::run(setup, desk, Folder::new(folder.join("store"))?, NoLock, inbox)
    }
}
