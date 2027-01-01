// SPDX-License-Identifier: AGPL-3.0-or-later
//! The store on a made-up disk that loses power at every step, fills up, and changes what it holds.
use super::*;
use aes_gcm::{Aes256Gcm, aead::AeadInOut, aead::KeyInit};
use helper_protocol::{
    File, Role, Samples, What,
    pipe::{Black, ByteOrder, ImageKind},
};
use std::{cell::RefCell, collections::BTreeMap, rc::Rc};
use zeroize::Zeroizing;

/// Stands for the computer's key.
struct Computer(u8);

impl Keeper for Computer {
    fn lock(&self, key: &[u8; 32]) -> io::Result<Vec<u8>> {
        let mut number = [0; 12];
        getrandom::fill(&mut number).map_err(|_| io::ErrorKind::Other)?;
        let mut locked = key.to_vec();
        Aes256Gcm::new(&[self.0; 32].into()).encrypt_in_place(&number.into(), b"", &mut locked).map_err(|_| io::ErrorKind::Other)?;
        Ok([&number[..], &locked].concat())
    }

    fn unlock(&self, locked: &[u8]) -> io::Result<Zeroizing<[u8; 32]>> {
        let (number, mut key) = (<[u8; 12]>::try_from(&locked[..12]).expect("12 bytes"), locked[12..].to_vec());
        Aes256Gcm::new(&[self.0; 32].into()).decrypt_in_place(&number.into(), b"", &mut key).map_err(|_| io::ErrorKind::PermissionDenied)?;
        Ok(Zeroizing::new(key.try_into().expect("32 bytes")))
    }
}

/// When a file's bytes and names are safe.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Kind {
    /// Bytes with the file, names only with the folder.
    Strict,
    /// Names made so far with the next file that is pushed through, and nothing with the folder: Windows.
    Journal,
}

/// What a power cut leaves of bytes that weren't pushed through.
#[derive(Clone, Copy, Debug)]
enum Left {
    Nothing,
    Half,
    Zeros,
    HalfZeros,
    All,
}

#[derive(Clone, Debug)]
enum Renamed {
    Made(String, usize),
    Moved(String, String),
    Gone(String),
}

fn apply(names: &mut BTreeMap<String, usize>, change: &Renamed) {
    match change {
        Renamed::Made(name, file) => drop(names.insert(name.clone(), *file)),
        Renamed::Moved(from, to) => {
            if let Some(file) = names.remove(from) {
                names.insert(to.clone(), file);
            }
        }
        Renamed::Gone(name) => drop(names.remove(name)),
    }
}

#[derive(Clone, Debug)]
struct State {
    kind: Kind,
    /// The bytes of each file, and how many of them are safe.
    files: Vec<(Vec<u8>, usize)>,
    /// The names that are safe, and the changes since.
    safe: BTreeMap<String, usize>,
    changes: Vec<Renamed>,
    /// Counts what is done to it. At this number the power goes off, or only this one thing fails.
    step: usize,
    cut_at: usize,
    fail_at: usize,
    /// How many bytes it holds.
    room: usize,
}

/// The disk. A copy of the handle is the same disk.
#[derive(Clone, Debug)]
struct Made(Rc<RefCell<State>>);

impl Made {
    fn new(kind: Kind) -> Self {
        let (step, cut_at, fail_at) = (0, usize::MAX, usize::MAX);
        let state = State { kind, files: vec![], safe: BTreeMap::new(), changes: vec![], step, cut_at, fail_at, room: usize::MAX };
        Self(Rc::new(RefCell::new(state)))
    }

    /// Another disk with the same on it.
    fn twin(&self) -> Self {
        Self(Rc::new(RefCell::new(self.0.borrow().clone())))
    }

    fn all_names(&self) -> BTreeMap<String, usize> {
        let state = self.0.borrow();
        let mut names = state.safe.clone();
        state.changes.iter().for_each(|c| apply(&mut names, c));
        names
    }

    fn used(&self) -> usize {
        let names = self.all_names();
        names.values().map(|f| self.0.borrow().files[*f].0.len()).sum()
    }

    /// What is on it when the power is back, if so many of the last changes of names were written, and that of the bytes.
    fn after_cut(&self, changes: usize, left: Left) -> Self {
        let mut state = self.0.borrow().clone();
        let changes: Vec<_> = state.changes.drain(..).take(changes).collect();
        changes.iter().for_each(|c| apply(&mut state.safe, c));
        for (bytes, safe) in &mut state.files {
            let (all, half) = (bytes.len(), usize::midpoint(*safe, bytes.len()));
            match left {
                Left::Nothing => bytes.truncate(*safe),
                Left::Half => bytes.truncate(half),
                Left::Zeros => bytes[*safe..].fill(0),
                Left::HalfZeros => bytes[half..].fill(0),
                Left::All => {}
            }
            *safe = bytes.len().min(all);
        }
        (state.step, state.cut_at) = (0, usize::MAX);
        Self(Rc::new(RefCell::new(state)))
    }

    /// Whether this step is done.
    fn step(&self) -> io::Result<()> {
        let mut state = self.0.borrow_mut();
        state.step += 1;
        if state.step > state.cut_at || state.step == state.fail_at { Err(io::ErrorKind::Other.into()) } else { Ok(()) }
    }

    fn change(&self, change: Renamed) {
        self.0.borrow_mut().changes.push(change);
    }

    /// Changes the bytes of a file behind the store's back.
    fn spoil(&self, name: &str, how: impl FnOnce(&mut Vec<u8>)) {
        let file = self.all_names()[name];
        how(&mut self.0.borrow_mut().files[file].0);
    }

    fn bytes(&self, name: &str) -> Vec<u8> {
        self.read(name, usize::MAX).expect("the file")
    }
}

impl Disk for Made {
    fn names(&self) -> io::Result<Vec<String>> {
        Ok(self.all_names().into_keys().collect())
    }
    fn create(&mut self, name: &str) -> io::Result<()> {
        self.step()?;
        let file = self.0.borrow().files.len();
        self.0.borrow_mut().files.push((vec![], 0));
        self.change(Renamed::Made(name.into(), file));
        Ok(())
    }
    fn append(&mut self, name: &str, bytes: &[u8]) -> io::Result<()> {
        let result = self.step();
        let file = self.all_names()[name];
        let room = self.0.borrow().room.saturating_sub(self.used());
        // A writing that fails may have written something.
        let n = room.min(if result.is_ok() { bytes.len() } else { bytes.len() / 3 });
        self.0.borrow_mut().files[file].0.extend_from_slice(&bytes[..n]);
        if n < bytes.len() { Err(io::ErrorKind::StorageFull.into()) } else { result }
    }
    fn sync(&mut self, name: &str) -> io::Result<()> {
        self.step()?;
        let file = self.all_names()[name];
        let names = self.all_names();
        let mut state = self.0.borrow_mut();
        state.files[file].1 = state.files[file].0.len();
        if state.kind == Kind::Journal {
            (state.safe, state.changes) = (names, vec![]);
        }
        Ok(())
    }
    fn rename(&mut self, from: &str, to: &str) -> io::Result<()> {
        self.step()?;
        assert!(self.all_names().contains_key(from), "{from}");
        self.change(Renamed::Moved(from.into(), to.into()));
        Ok(())
    }
    fn sync_folder(&mut self) -> io::Result<()> {
        self.step()?;
        let names = self.all_names();
        let mut state = self.0.borrow_mut();
        if state.kind == Kind::Strict {
            (state.safe, state.changes) = (names, vec![]);
        }
        Ok(())
    }
    fn remove(&mut self, name: &str) -> io::Result<()> {
        if !self.all_names().contains_key(name) {
            return Err(io::ErrorKind::NotFound.into());
        }
        self.step()?;
        self.change(Renamed::Gone(name.into()));
        Ok(())
    }
    fn length(&self, name: &str) -> io::Result<u64> {
        Ok(self.bytes(name).len() as u64)
    }
    fn read(&self, name: &str, most: usize) -> io::Result<Vec<u8>> {
        let file = *self.all_names().get(name).ok_or(io::ErrorKind::NotFound)?;
        let state = self.0.borrow();
        Ok(state.files[file].0.iter().take(most).copied().collect())
    }
}

type Tried = Store<Made, Computer>;

fn open(disk: &Made) -> (Tried, Found) {
    Store::open(disk.clone(), Computer(1)).expect("the store")
}

/// An image with files of these lengths.
fn image(n: u8, lengths: &[usize]) -> (Image, Vec<Vec<u8>>) {
    let files: Vec<Vec<u8>> = lengths.iter().enumerate().map(|(i, l)| (0..*l).map(|b| (b * 7 + b / 251 + i) as u8 ^ n).collect()).collect();
    let samples = Samples {
        width: 10,
        height: Some(10),
        rows: 10,
        gaps: vec![],
        bits_per_sample: 16,
        bits_per_point: 16,
        black: Black::Lowest,
        byte_order: ByteOrder::Little,
        per_meter: None,
        display: None,
    };
    let described = files.iter().map(|f| File { role: Role::Picture, bytes: f.len() as u64, sha256: Sha256::digest(f).into() });
    let image = Image {
        image: Key::from_random([n; 16]),
        series: Some(Key::from_random([50; 16])),
        take: n.into(),
        came: ImageKind::Asked,
        patient: Some(987_654_321),
        mount: None,
        slot: None,
        is_unassigned: false,
        user: Some(3),
        provider: None,
        device: Some(4),
        taken_at: n.into(),
        is_time_sure: true,
        samples,
        files: described.collect(),
    };
    (image, files)
}

fn note(what: What) -> Note {
    Note {
        note: Key::from_random([90; 16]),
        what,
        code: None,
        at: 1,
        is_time_sure: true,
        series: Key::from_random([50; 16]),
        take: 1,
        patient: Some(987_654_321),
        mount: None,
        slot: None,
        user: 3,
        device: 4,
    }
}

fn put(store: &mut Tried, (image, files): &(Image, Vec<Vec<u8>>)) -> Result<(), Fault> {
    store.put_image(image, &files.iter().map(Vec::as_slice).collect::<Vec<_>>())
}

#[test]
fn what_is_put_in_comes_out() {
    let p = seal::PIECE;
    for (n, lengths) in [&[][..], &[0], &[1], &[200, 0, 5], &[p - 1], &[p], &[p, 1], &[p - 1, 2, p], &[2 * p + 1], &[2 * p, 300]].iter().enumerate() {
        let disk = Made::new(Kind::Strict);
        let (mut store, one) = (open(&disk).0, image(n as u8 + 1, lengths));
        put(&mut store, &one).expect("stored");
        let (store, found) = open(&disk);
        assert_eq!(found.images, std::slice::from_ref(&one.0), "{lengths:?}");
        assert!(found.unreadable.is_empty() && found.set_aside.is_empty());
        assert_eq!(store.image(one.0.image).expect("the image"), one, "{lengths:?}");
    }
}

#[test]
fn files_that_are_not_as_described_are_refused() {
    let disk = Made::new(Kind::Strict);
    let (mut store, (image, _)) = (open(&disk).0, image(1, &[5]));
    for files in [&[][..], &[&[1, 2, 3, 4][..]], &[&[1, 2, 3, 4, 5], &[6]]] {
        assert!(matches!(store.put_image(&image, files), Err(Fault::Misfit)));
    }
    assert!(disk.all_names().is_empty());
    // As long as it should be, but not the same: found when it is read.
    store.put_image(&image, &[&[1, 2, 3, 4, 5]]).expect("stored");
    assert!(matches!(store.image(image.image), Err(Fault::Damaged)));
}

/// What was said to be done before the power went off, of the things that [`work`] does one after the other.
#[derive(Default, Debug)]
struct Done(Vec<&'static str>);

fn work(disk: &Made, done: &mut Done) -> Result<(), Fault> {
    let (mut store, _) = Store::open(disk.clone(), Computer(1))?;
    put(&mut store, &image(1, &[200, 30]))?;
    done.0.push("first");
    store.put_note(&note(What::Enabled))?;
    done.0.push("note");
    store.put_note(&note(What::NoImage))?;
    done.0.push("note again");
    put(&mut store, &image(2, &[100]))?;
    done.0.push("second");
    store.delete_image(image(1, &[]).0.image)?;
    done.0.push("first gone");
    store.delete_note(note(What::NoImage).note)?;
    done.0.push("note gone");
    Ok(())
}

/// Looks whether everything is there that should be.
fn check(disk: &Made, done: &Done, how: &str) {
    let is = |what| done.0.contains(&what);
    let (store, found) = open(disk);
    assert!(found.unreadable.is_empty(), "{how}: {found:?}");
    let has = |n: u8| found.images.iter().any(|i| *i == image(n, [&[][..], &[200, 30], &[100]][usize::from(n)]).0);
    assert!(has(1) || !is("first") || is("second"), "{how}: the first image is lost");
    assert!(!(has(1) && is("first gone") && disk.0.borrow().kind == Kind::Strict), "{how}: it was deleted");
    assert!(has(2) || !is("second"), "{how}: the second image is lost");
    for image in &found.images {
        store.image(image.image).unwrap_or_else(|e| panic!("{how}: {e}"));
    }
    match found.notes.iter().map(|n| n.what).collect::<Vec<_>>()[..] {
        [] => assert!(!is("note") || is("first gone"), "{how}: the note is lost"),
        [What::Enabled] => assert!(!is("note again"), "{how}: the note's older form came back"),
        [What::NoImage] => {}
        _ => panic!("{how}: {found:?}"),
    }
    assert!(disk.all_names().keys().all(|n| !n.ends_with(NEW)), "{how}");
}

#[test]
fn the_power_goes_off_at_any_step() {
    let mut tried = 0;
    for kind in [Kind::Strict, Kind::Journal] {
        for step in 0.. {
            let (disk, mut done) = (Made::new(kind), Done::default());
            disk.0.borrow_mut().cut_at = step;
            let is_through = work(&disk, &mut done).is_ok();
            for changes in 0..=disk.0.borrow().changes.len() {
                for left in [Left::Nothing, Left::Half, Left::Zeros, Left::HalfZeros, Left::All] {
                    let how = format!("{kind:?}, step {step}, {changes} names, {left:?}, {done:?}");
                    let after = disk.after_cut(changes, left);
                    check(&after.twin(), &done, &how);
                    // And once more, while the store is being opened.
                    for again in 0..6 {
                        let (second, mut nothing) = (after.twin(), Done::default());
                        second.0.borrow_mut().cut_at = again;
                        drop(Store::open(second.clone(), Computer(1)));
                        nothing.0.clone_from(&done.0);
                        for changes in 0..=second.0.borrow().changes.len() {
                            check(&second.after_cut(changes, left), &nothing, &format!("{how}, again at {again}"));
                            tried += 1;
                        }
                    }
                }
            }
            if is_through {
                break;
            }
        }
    }
    assert!(tried > 1000, "{tried}");
}

#[test]
fn any_step_fails_and_the_next_try_works() {
    // Made, two pieces, pushed through, renamed, and the folder.
    let steps = 6;
    for step in 1..=steps {
        let disk = Made::new(Kind::Strict);
        let (mut store, first, second) = (open(&disk).0, image(1, &[200, 30]), image(2, &[100]));
        put(&mut store, &first).expect("stored");
        let before = disk.0.borrow().step;
        disk.0.borrow_mut().fail_at = before + step;
        assert!(put(&mut store, &second).is_err(), "step {step}");
        let before = disk.0.borrow().step;
        put(&mut store, &second).expect("stored now");
        assert_eq!(disk.0.borrow().step, before + steps);
        let (store, found) = open(&disk);
        assert_eq!(found.images.len(), 2);
        assert!(store.image(first.0.image).is_ok() && store.image(second.0.image).is_ok());
    }
}

#[test]
fn a_full_disk_takes_nothing_and_loses_nothing() {
    let disk = Made::new(Kind::Strict);
    let (mut store, first, second) = (open(&disk).0, image(1, &[200]), image(2, &[200]));
    put(&mut store, &first).expect("stored");
    let used = disk.used();
    for room in [0, 1, 100, used - 1] {
        disk.0.borrow_mut().room = used + room;
        assert!(matches!(put(&mut store, &second), Err(Fault::Disk(_))));
        assert_eq!(disk.used(), used, "what is left of it takes no room");
    }
    store.delete_image(first.0.image).expect("deleted");
    put(&mut store, &second).expect("stored now");
}

#[test]
fn another_computers_key_opens_nothing_and_harms_nothing() {
    let disk = Made::new(Kind::Strict);
    let (mut store, one) = (open(&disk).0, image(1, &[200]));
    put(&mut store, &one).expect("stored");
    store.put_note(&note(What::NoImage)).expect("stored");
    // One that was written and not renamed: it isn't taken for a cut-off one.
    let name = format!("{}{IMAGE}", one.0.image);
    store.disk.rename(&name, &format!("{name}{NEW}")).expect("renamed");
    let (_, found) = Store::open(disk.clone(), Computer(2)).expect("the store");
    assert!(found.images.is_empty() && found.notes.is_empty() && found.set_aside.is_empty());
    assert!(found.unreadable.len() == 2 && found.unreadable.iter().all(|(_, f)| matches!(f, Fault::Locked(_))), "{found:?}");
    let (store, found) = open(&disk);
    assert_eq!((found.images.len(), found.notes.len()), (1, 1));
    assert!(store.image(one.0.image).is_ok());
}

#[test]
fn a_changed_file_is_never_taken_for_an_image() {
    let disk = Made::new(Kind::Strict);
    let (mut store, one, other) = (open(&disk).0, image(1, &[60]), image(2, &[60]));
    put(&mut store, &one).expect("stored");
    put(&mut store, &other).expect("stored");
    let (name, others) = (format!("{}{IMAGE}", one.0.image), format!("{}{IMAGE}", other.0.image));
    let (whole, foreign) = (disk.bytes(&name), disk.bytes(&others));
    let is_damaged = |how: &dyn Fn(&mut Vec<u8>)| {
        disk.spoil(&name, |b| how(b));
        let read = matches!(store.image(one.0.image), Err(Fault::Damaged));
        disk.spoil(&name, |b| b.clone_from(&whole));
        read
    };
    for at in 0..whole.len() {
        assert!(is_damaged(&|b| b[at] ^= 1), "byte {at}");
        assert!(is_damaged(&|b| b.truncate(at)), "{at} bytes");
    }
    assert!(is_damaged(&|b| b.push(0)));
    assert!(is_damaged(&|b| b.clone_from(&foreign)), "another image's file under this name");
    // It is left where it is, and said.
    disk.spoil(&name, |b| b.truncate(whole.len() - 1));
    let (_, found) = open(&disk);
    assert_eq!(found.images, [other.0]);
    assert!(matches!(&found.unreadable[..], [(n, Fault::Damaged)] if *n == name));
    assert_eq!(disk.bytes(&name).len(), whole.len() - 1);
}

#[test]
fn pieces_cannot_be_left_out_or_moved() {
    let disk = Made::new(Kind::Strict);
    let (mut store, one) = (open(&disk).0, image(1, &[3 * seal::PIECE]));
    put(&mut store, &one).expect("stored");
    let name = format!("{}{IMAGE}", one.0.image);
    let (whole, piece) = (disk.bytes(&name), seal::PIECE + seal::TAG);
    let start = whole.len() - 3 * piece;
    let moved = [&whole[..start], &whole[start + piece..start + 2 * piece], &whole[start..start + piece], &whole[start + 2 * piece..]].concat();
    for bytes in [moved, whole[..whole.len() - piece].to_vec(), [&whole[..start], &whole[start + piece..]].concat()] {
        disk.spoil(&name, |b| *b = bytes);
        assert!(matches!(store.image(one.0.image), Err(Fault::Damaged)));
    }
}

#[test]
fn nothing_can_be_read_in_the_file() {
    let disk = Made::new(Kind::Strict);
    let (mut store, one) = (open(&disk).0, image(1, &[500]));
    let name = format!("{}{IMAGE}", one.0.image);
    let mut written = || {
        put(&mut store, &one).expect("stored");
        disk.bytes(&name)
    };
    let (first, second) = (written(), written());
    let holds = |part: &[u8]| first.windows(part.len()).any(|w| w == part);
    assert!(!holds(b"987654321") && !holds(b"patient") && !holds(&one.1[0][100..116]));
    // The same image written twice has nothing in common that says so.
    assert!(!first[6..].windows(8).any(|w| second[6..].windows(8).any(|v| v == w)));
}

#[test]
fn a_cut_off_file_is_set_aside_and_others_are_left_alone() {
    let disk = Made::new(Kind::Strict);
    let (mut store, one) = (open(&disk).0, image(1, &[200]));
    put(&mut store, &one).expect("stored");
    let name = format!("{}{IMAGE}", one.0.image);
    store.disk.rename(&name, &format!("{name}{NEW}")).expect("renamed");
    disk.spoil(&format!("{name}{NEW}"), |b| b.truncate(150));
    for other in ["readme.txt", "x.image", "x.note.new", ".new", ""] {
        store.disk.create(other).expect("made");
    }
    let (_, found) = open(&disk);
    assert_eq!(found.set_aside, [format!("{name}{BROKEN}")]);
    assert!(found.images.is_empty() && found.unreadable.is_empty());
    assert_eq!(disk.all_names().len(), 6);
    assert!(open(&disk).1.set_aside.is_empty(), "said once");
}

/// A folder that is gone after the test.
struct Away(std::path::PathBuf);

impl Drop for Away {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
fn on_a_real_disk() {
    let mut random = [0; 16];
    getrandom::fill(&mut random).expect("random numbers");
    let away = Away(std::env::temp_dir().join(format!("helper-store-{}", ImageKey::from_random(random))));
    let folder = || Folder::new(away.0.clone()).expect("the folder");
    let one = image(1, &[seal::PIECE + 5, 30]);
    let files: Vec<&[u8]> = one.1.iter().map(Vec::as_slice).collect();
    let (mut store, found) = Store::open(folder(), Computer(1)).expect("the store");
    assert!(found.images.is_empty() && found.notes.is_empty());
    store.put_image(&one.0, &files).expect("stored");
    store.put_note(&note(What::Enabled)).expect("stored");
    store.put_note(&note(What::NoImage)).expect("stored");
    let (mut store, found) = Store::open(folder(), Computer(1)).expect("the store");
    assert_eq!((&found.images[..], &found.notes[..]), (&[one.0.clone()][..], &[note(What::NoImage)][..]));
    assert_eq!(store.image(one.0.image).expect("the image"), one);
    for _ in 0..2 {
        store.delete_image(one.0.image).expect("deleted");
        store.delete_note(note(What::NoImage).note).expect("deleted");
    }
    assert!(store.disk.names().expect("names").is_empty());
}
