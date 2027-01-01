// SPDX-License-Identifier: AGPL-3.0-or-later
//! Which versions of the protocol there are, and how a helper proves who it is.

/// The versions this build speaks. Without a common one no series is started; giving over images goes on, as its messages never change.
pub const SPOKEN: &[u16] = &[1];

/// The highest version that both speak.
pub fn common(ours: &[u16], theirs: &[u16]) -> Option<u16> {
    ours.iter().filter(|v| theirs.contains(v)).max().copied()
}

/// What the helper signs with its key, and the server checks. It holds for this one connection (`random`, made by the server for it), this helper,
/// and the server whose certificate has this SHA-256. So an answer that was recorded is useless, and so is one that was given to another server.
pub fn proof(random: &[u8; 32], helper: u64, certificate: &[u8; 32]) -> Vec<u8> {
    // The words first: nothing else that this key signs begins with them. Everything after has a fixed length, so no two cases give the same bytes.
    [b"OpenPMS-Dental-Web helper, connection 1\0".as_slice(), random, &helper.to_be_bytes(), certificate].concat()
}

/// What a helper signs that isn't paired yet, with the key it has made (65 bytes): so nobody can have a key of somebody else paired.
pub fn proof_of_key(random: &[u8; 32], certificate: &[u8; 32], key: &[u8]) -> Vec<u8> {
    // The only part without a fixed length stands at the end.
    [b"OpenPMS-Dental-Web helper, pairing 1\0".as_slice(), random, certificate, key].concat()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_highest_common_version_is_spoken() {
        assert_eq!(common(&[1, 2, 3], &[2, 3, 4]), Some(3));
        assert_eq!(common(&[1, 2], &[2, 1]), Some(2));
        assert_eq!(common(&[2, 3], &[1]), None);
        assert_eq!(common(&[], &[1]), None);
    }

    #[test]
    fn a_proof_is_for_one_connection_one_helper_and_one_server() {
        let one = proof(&[1; 32], 7, &[2; 32]);
        assert_ne!(one, proof(&[3; 32], 7, &[2; 32]));
        assert_ne!(one, proof(&[1; 32], 8, &[2; 32]));
        assert_ne!(one, proof(&[1; 32], 7, &[3; 32]));
        // A signature for a connection is none for a pairing, whatever the key is.
        assert!(!proof_of_key(&[1; 32], &[2; 32], &[4; 65]).starts_with(&one[..38]));
    }
}
