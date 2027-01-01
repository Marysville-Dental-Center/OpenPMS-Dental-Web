// SPDX-License-Identifier: AGPL-3.0-or-later
//! What can go wrong, in words a page can show.

use std::fmt;

/// An answer, or why there is none.
pub type Result<T> = std::result::Result<T, Error>;

/// Why a scanner gave no answer or no page.
///
/// It carries nothing of what the scanner sent, so it can be logged. The texts don't name the scanner; whoever shows them knows which one was asked.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[non_exhaustive]
pub enum Error {
    /// Someone else is scanning, or the scanner still says "not yet" after all tries.
    Busy,
    /// Paper is stuck in the feeder.
    PaperJam,
    /// The feeder's cover is open.
    CoverOpen,
    /// There is no paper in the feeder.
    FeederEmpty,
    /// The scanner wants a name and password, or refuses the ones from Setup. Not verified: some also
    /// say so when scanning over the network is switched off.
    AsksForSignIn,
    /// The scanner showed another certificate than the one marked in Setup.
    CertificateChanged,
    /// The address is HTTPS and Setup has no mark of its certificate yet.
    CertificateNotMarked,
    /// A locked connection didn't come about for another reason: only methods that are too old, or a certificate whose key the scanner doesn't have.
    NoSecureConnection,
    /// Nothing answers at the address.
    NotReachable,
    /// The address leads out of the private networks, or to this computer itself. Nothing was sent.
    NotPrivate,
    /// The connection ended in the middle of an answer.
    ConnectionLost,
    /// The answer isn't what a scanner should say.
    NotUnderstood,
    /// The scanner answered with a redirect, which was not followed.
    OtherAddress,
    /// An answer, a page or the whole scan is larger than the limits allow, or has more pages.
    TooLarge,
    /// An answer or the whole scan took longer than the limits allow.
    TookTooLong,
    /// The scan was cancelled, here or at the scanner.
    Cancelled,
    /// The scanner doesn't offer what was asked for.
    NotOffered,
    /// Setup has a name and password beside an address without HTTPS. They would be readable for everybody in the network, so nothing is sent.
    SignInWithoutHttps,
    /// The address, or the name for signing in, can't be used as it stands in Setup.
    BadEntry,
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::Busy => "The scanner is busy. Try again in a moment.",
            Self::PaperJam => "Paper is jammed in the scanner.",
            Self::CoverOpen => "The scanner's cover is open.",
            Self::FeederEmpty => "There is no paper in the feeder.",
            Self::AsksForSignIn => "The scanner asks for a name and password, or doesn't accept the ones in Setup.",
            Self::CertificateChanged => "The scanner's certificate is not the one that was accepted in Setup.",
            Self::CertificateNotMarked => "The scanner's certificate has not been accepted in Setup yet.",
            Self::NoSecureConnection => "A secure connection to the scanner could not be made.",
            Self::NotReachable => "The scanner can't be reached. Is it switched on?",
            Self::NotPrivate => "The address doesn't lead to a device in the office's network, so nothing was sent.",
            Self::ConnectionLost => "The connection to the scanner was lost.",
            Self::NotUnderstood => "The scanner's answer was not understood.",
            Self::OtherAddress => "The scanner pointed to another address, which was not asked.",
            Self::TooLarge => "The scan is larger than allowed.",
            Self::TookTooLong => "The scanner took too long.",
            Self::Cancelled => "The scan was cancelled.",
            Self::NotOffered => "The scanner doesn't offer these settings.",
            Self::SignInWithoutHttps => {
                "A name and password are sent only over HTTPS. In Setup, use an address that begins with https, or take the name and password out."
            }
            Self::BadEntry => "The scanner's address or sign-in in Setup can't be used.",
        })
    }
}

impl std::error::Error for Error {}
