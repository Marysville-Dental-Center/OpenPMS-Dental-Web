// SPDX-License-Identifier: AGPL-3.0-or-later
//! Says what the directory answers to a name and a password, for the test with a made-up domain (`tools/test-domain/run.sh`). The password comes by the input.
//!
//! `check-password <ldaps address> <domain> <authority.pem> <account>`

use rustls::{
    ClientConfig, RootCertStore,
    crypto::CryptoProvider,
    pki_types::{CertificateDer, pem::PemObject},
};
use std::{env, error::Error, io, sync::Arc};
use windows_sign_in::Directory;

#[expect(deprecated, reason = "ring, as in the whole app (docs/decisions.md, \"Building blocks\")")]
fn provider() -> Arc<CryptoProvider> {
    Arc::new(rustls::crypto::ring::default_provider())
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    let arguments: Vec<String> = env::args().skip(1).collect();
    let [server, domain, authority, account] = <[String; 4]>::try_from(arguments).map_err(|_| "four arguments are needed")?;
    let mut password = String::new();
    io::stdin().read_line(&mut password)?;
    let mut roots = RootCertStore::empty();
    for certificate in CertificateDer::pem_file_iter(authority)? {
        roots.add(certificate?)?;
    }
    let tls =
        ClientConfig::builder_with_provider(provider()).with_safe_default_protocol_versions()?.with_root_certificates(roots).with_no_client_auth();
    let directory = Directory::new(&[&server], &domain, Arc::new(tls))?;
    println!("{:?}", directory.check(&account, password.trim_end()).await);
    Ok(())
}
