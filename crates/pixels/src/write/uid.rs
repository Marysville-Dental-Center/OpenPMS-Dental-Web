// SPDX-License-Identifier: AGPL-3.0-or-later
//! DICOM's names (UIDs) of the form 2.25.<a UUID as a decimal number> (PS3.5 B.2). Translated from `DicomUid`.

/// What names the program that wrote a file. The Windows app has its own.
pub(super) const WRITER: [u8; 16] = 0xd06a0f90_6cf8_4642_ac33_23391653f036_u128.to_be_bytes();

pub(super) fn of_key(key: [u8; 16]) -> String {
    format!("2.25.{}", u128::from_be_bytes(key))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_key_is_one_decimal_number() {
        for (key, uid) in [
            (0xf81d4fae_7dec_11d0_a765_00a0c91e6bf6, "2.25.329800735698586629295641978511506172918"),
            (0, "2.25.0"),
            (1, "2.25.1"),
            (1 << 32, "2.25.4294967296"),
            (u128::MAX, "2.25.340282366920938463463374607431768211455"),
        ] {
            assert_eq!(of_key(key.to_be_bytes()), uid);
        }
        assert_eq!(of_key(WRITER), "2.25.277030122268991176581253979152336547894");
    }
}
