// SPDX-License-Identifier: AGPL-3.0-or-later
//! The program itself, as the helper starts it: with a pipe's name and the helper's process number.
#![cfg(windows)]
use helper_protocol::pipe::{FromPart, ToPart, VERSION};
use helper_sensor::win::fake::{server, wait_for_client};
use std::process::Command;

/// It says what it found on this computer, and ends when it is told to. It is asked for no list, as that would load the drivers that are installed here.
#[test]
fn it_says_hello_and_ends_when_it_is_told() {
    let (name, mut pipe) = server();
    let mut part = Command::new(env!("CARGO_BIN_EXE_helper-sensor")).args([name, std::process::id().to_string()]).spawn().expect("started");
    wait_for_client(&pipe);
    let FromPart::Hello(hello) = FromPart::read(&mut pipe).expect("a word").1 else { panic!("the first word is its hello") };
    assert_eq!((hello.version, hello.process, u32::from(hello.bits)), (VERSION, part.id(), usize::BITS));
    if let Some(manager) = hello.manager {
        assert!(manager.file.ends_with(".dll") && !manager.version.is_empty(), "{manager:?}");
    }
    ToPart::Close.write(0, &mut pipe).expect("written");
    while FromPart::read(&mut pipe).is_ok() {}
    assert_eq!(part.wait().expect("ended").code(), Some(0));
}

/// By hand: `cargo test -p helper-sensor --test program -- --ignored --no-capture`.
#[test]
#[ignore = "it makes the manager load every driver that is installed on this computer"]
fn it_lists_what_is_installed_here() {
    let (name, mut pipe) = server();
    let mut part = Command::new(env!("CARGO_BIN_EXE_helper-sensor")).args([name, std::process::id().to_string()]).spawn().expect("started");
    wait_for_client(&pipe);
    ToPart::List.write(0, &mut pipe).expect("written");
    while let Ok((_, said)) = FromPart::read(&mut pipe) {
        println!("{said:?}");
        if matches!(said, FromPart::Sources(_)) {
            ToPart::Close.write(0, &mut pipe).expect("written");
        }
    }
    assert_eq!(part.wait().expect("ended").code(), Some(0));
}

#[test]
fn it_ends_when_the_helper_is_gone_and_never_serves_another() {
    let (name, pipe) = server();
    let mut part = Command::new(env!("CARGO_BIN_EXE_helper-sensor")).args([name, std::process::id().to_string()]).spawn().expect("started");
    wait_for_client(&pipe);
    drop(pipe);
    assert_eq!(part.wait().expect("ended").code(), Some(0));
    let (name, _pipe) = server();
    let mut part = Command::new(env!("CARGO_BIN_EXE_helper-sensor")).args([name, part.id().to_string()]).spawn().expect("started");
    assert_eq!(part.wait().expect("ended").code(), Some(4), "another program at the end of the pipe");
    let mut part = Command::new(env!("CARGO_BIN_EXE_helper-sensor")).spawn().expect("started");
    assert_eq!(part.wait().expect("ended").code(), Some(2));
}
