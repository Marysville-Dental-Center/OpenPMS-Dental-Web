// SPDX-License-Identifier: AGPL-3.0-or-later
//! The sensor part as a program. The helper starts it, for 64 or for 32 bit, with the name of a pipe and its own process number, and ends it.
//! Without a console of its own; it says nothing on the standard output, as a driver may print there.
#![windows_subsystem = "windows"]

fn main() {
    #[cfg(windows)]
    {
        let args: Vec<String> = std::env::args().skip(1).collect();
        std::process::exit(helper_sensor::win::run(&args));
    }
    #[cfg(not(windows))]
    {
        eprintln!("TWAIN sources exist only on Windows.");
        std::process::exit(1);
    }
}
