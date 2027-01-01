// SPDX-License-Identifier: AGPL-3.0-or-later
//! Who may say what when.
use super::{Beat, Ended, FromPart, Image, ImageKind, MAX_IMAGES, Said, State, Times, ToPart, Wait, WhyEnded, said::must};
use sha2::{Digest, Sha256};
use std::{fmt, time::Duration};

/// Something on the pipe that can't be. The pipe is closed; nothing is repaired.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Misfit(pub &'static str);

impl fmt::Display for Misfit {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "what came over the pipe can't be: {}", self.0)
    }
}
impl std::error::Error for Misfit {}

/// The talk between the helper and one sensor part. Each side has one and tells it everything that it says and hears, in that order. It knows no
/// clock and reads no pipe.
#[derive(Debug)]
pub struct Talk {
    /// The helper puts the images together here; the part has them already.
    is_helper: bool,
    phase: Phase,
    is_listing: bool,
    source: Opening,
    last_take: u32,
    take: Option<Running>,
    /// An image of the last take that had no answer when the take ended. The answer may be on its way.
    loose: Option<u32>,
    beat: Option<Beat>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Phase {
    New,
    Up,
    Closing,
    Broken,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Opening {
    No,
    Asked,
    Open,
    Failed,
}

#[derive(Debug)]
struct Running {
    again: bool,
    is_ready: bool,
    is_stopped: bool,
    images: u32,
    coming: Option<Coming>,
    /// The image that is here whole and waits for its answer.
    waits: Option<u32>,
}

#[derive(Debug)]
struct Coming {
    head: Image,
    so_far: u64,
    bytes: Vec<u8>,
}

/// An image that came over the pipe.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Whole {
    /// Its take.
    pub take: u32,
    /// Its head.
    pub image: Image,
    /// The picture, and behind it the one for display.
    pub bytes: Vec<u8>,
}

/// What is left when the pipe is gone while a take runs.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Gone {
    /// The take.
    pub take: u32,
    /// Its end, which nobody else can tell any more.
    pub ended: Ended,
    /// An image of which only a part came, cut to its whole rows, or one whose bytes aren't those that were sent. Better than nothing: it is stored
    /// as incomplete.
    pub rest: Option<Whole>,
}

impl Talk {
    /// The helper's side.
    pub fn of_helper() -> Self {
        Self::new(true)
    }

    /// The sensor part's side.
    pub fn of_part() -> Self {
        Self::new(false)
    }

    fn new(is_helper: bool) -> Self {
        Self { is_helper, phase: Phase::New, is_listing: false, source: Opening::No, last_take: 0, take: None, loose: None, beat: None }
    }

    /// The helper said this, or the part heard it.
    pub fn to_part(&mut self, take: u32, said: &ToPart) -> Result<(), Misfit> {
        let fits = self.fits_to_part(take, said);
        self.broken_if(fits)
    }

    /// The part said this, or the helper heard it. For the helper, an image comes out when its last byte is here. It answers with [`ToPart::Stored`]
    /// when the image is on the disk.
    pub fn from_part(&mut self, take: u32, said: FromPart) -> Result<Option<Whole>, Misfit> {
        let fits = self.fits_from_part(take, said);
        self.broken_if(fits)
    }

    fn broken_if<T>(&mut self, fits: Result<T, Misfit>) -> Result<T, Misfit> {
        if fits.is_err() {
            self.phase = Phase::Broken;
        }
        fits
    }

    /// The pipe is closed or broken, or the part is dead. The helper gets the end of the take that ran, if one did. Every later word is a misfit.
    pub fn gone(&mut self) -> Option<Gone> {
        self.phase = Phase::Broken;
        let Running { images, coming, .. } = self.take.take()?;
        let rest = coming.and_then(|c| c.rest(self.last_take));
        let ended = Ended { why: WhyEnded::SourceGone, said: Said::default(), images, may_hold: true, bits: None, lower: String::new() };
        Some(Gone { take: self.last_take, ended, rest })
    }

    /// What the helper waits for now. Nothing while a source waits for its exposure, however long.
    pub fn waits_for(&self) -> Option<Wait> {
        match (self.phase, &self.take) {
            (Phase::New, _) => Some(Wait::Hello),
            (Phase::Broken, _) => None,
            (Phase::Closing, _) => Some(Wait::End),
            (Phase::Up, Some(take)) => match take {
                Running { coming: Some(_), .. } => Some(Wait::Data),
                // The next word is the helper's.
                Running { waits: Some(_), .. } => None,
                Running { is_stopped: true, .. } => Some(Wait::Ended),
                Running { is_ready: false, .. } => Some(Wait::Ready),
                _ => None,
            },
            (Phase::Up, None) if self.is_listing => Some(Wait::Sources),
            (Phase::Up, None) => (self.source == Opening::Asked).then_some(Wait::Opened),
        }
    }

    /// Does the sensor's software not answer? `silent`: since the part's last beat. Then the helper says so, and "Do not expose".
    pub fn hangs(&self, silent: Duration, times: &Times) -> bool {
        // Opening and listing load every driver, and have a limit of their own. While an image waits for `stored`, the source's thread waits with it.
        let is_busy = self.is_listing || self.source == Opening::Asked || self.unanswered().is_some();
        let unanswered = self.beat.as_ref().map_or(0, |b| b.unanswered);
        silent > times.beat || (!is_busy && Duration::from_secs(unanswered.into()) > times.unanswered)
    }

    /// May the helper end the part by itself because it hangs? Never while a take runs, as the source may hold an image: then a person decides.
    pub fn may_be_ended(&self, silent: Duration, times: &Times) -> bool {
        self.take.is_none() && self.hangs(silent, times)
    }

    /// The image that waits for `stored`, with its take. While there is one, the part doesn't end the transfer, also not when the helper dies: then
    /// the source still has it.
    pub fn unanswered(&self) -> Option<(u32, u32)> {
        Some((self.last_take, self.take.as_ref()?.waits?))
    }

    fn fits_to_part(&mut self, number: u32, said: &ToPart) -> Result<(), Misfit> {
        must(matches!(self.phase, Phase::Up), "a word to the part before its hello or after the end")?;
        must(said.is_about_a_take() == (number != 0), "a take's number where none belongs, or none where one does")?;
        let is_past = number <= self.last_take;
        match said {
            ToPart::List => {
                must(matches!(self.source, Opening::No | Opening::Failed) && !self.is_listing, "a list while a source is open or asked for")?;
                self.is_listing = true;
            }
            ToPart::Open(_) => {
                must(self.source == Opening::No && !self.is_listing, "a second open, or one during a list")?;
                self.source = Opening::Asked;
            }
            ToPart::Take(take) => {
                must(self.source == Opening::Open && self.take.is_none() && !is_past, "a take while another runs or none can")?;
                self.last_take = number;
                self.loose = None;
                self.take = Some(Running { again: take.again, is_ready: false, is_stopped: false, images: 0, coming: None, waits: None });
            }
            ToPart::Stored(image) => self.answered(number, *image, true)?,
            ToPart::NotStored(not) => self.answered(number, not.image, not.given_up)?,
            ToPart::Stop(_) => {
                must(is_past, "a stop for a take that never was")?;
                if let Some(take) = self.take.as_mut().filter(|_| number == self.last_take) {
                    take.is_stopped = true;
                }
            }
            ToPart::Close => {
                must(self.take.is_none(), "a close while a take runs")?;
                self.phase = Phase::Closing;
            }
        }
        Ok(())
    }

    /// An answer to an image: the one that waits, or the last one of the take that has just ended.
    fn answered(&mut self, number: u32, image: u32, is_last_word: bool) -> Result<(), Misfit> {
        let slot = match &mut self.take {
            Some(take) => &mut take.waits,
            None => &mut self.loose,
        };
        must(number == self.last_take && *slot == Some(image), "an answer to an image that never was or has one")?;
        if is_last_word {
            *slot = None;
        }
        Ok(())
    }

    fn fits_from_part(&mut self, number: u32, said: FromPart) -> Result<Option<Whole>, Misfit> {
        must(said.is_about_a_take() == (number != 0), "a take's number where none belongs, or none where one does")?;
        if let FromPart::Hello(_) = said {
            must(self.phase == Phase::New, "a second hello")?;
            self.phase = Phase::Up;
            return Ok(None);
        }
        must(matches!(self.phase, Phase::Up | Phase::Closing), "a word of the part before its hello or after the end")?;
        if said.is_about_a_take() {
            must(number == self.last_take && self.take.is_some(), "a word about a take that doesn't run")?;
        }
        let Some(take) = self.take.as_mut().filter(|_| said.is_about_a_take()) else {
            self.about_no_take(said)?;
            return Ok(None);
        };
        match said {
            FromPart::State(state) => take.is_ready |= !matches!(state, State::Enabling),
            FromPart::Image(image) => {
                must(take.coming.is_none() && take.waits.is_none(), "an image before the answer to the last one")?;
                must(image.image == take.images + 1 && image.image <= MAX_IMAGES, "the image's number")?;
                let fits = match image.kind {
                    ImageKind::Asked => image.image == 1 && !take.again,
                    ImageKind::Extra => image.image > 1 && !take.again,
                    ImageKind::Late => take.is_stopped && !take.again,
                    ImageKind::Again => take.again,
                };
                must(fits, "what the image came for")?;
                take.images += 1;
                take.coming = Some(Coming { head: image, so_far: 0, bytes: Vec::new() });
            }
            FromPart::Data(data) => {
                let Some(coming) = &mut take.coming else { return Err(Misfit("bytes without an image")) };
                let end = coming.so_far + data.bytes.len() as u64;
                must(data.image == coming.head.image && data.offset == coming.so_far && end <= coming.head.follows(), "the place of the bytes")?;
                coming.so_far = end;
                if self.is_helper {
                    // As they come, so that a head alone takes no memory.
                    coming.bytes.extend_from_slice(&data.bytes);
                }
                if end < coming.head.follows() {
                    return Ok(None);
                }
                must(!self.is_helper || Sha256::digest(&coming.bytes)[..] == coming.head.sha256, "an image whose bytes aren't those that were sent")?;
                take.waits = Some(data.image);
                let whole = take.coming.take().map(|c| Whole { take: number, image: c.head, bytes: c.bytes });
                return Ok(whole.filter(|_| self.is_helper));
            }
            FromPart::Ended(ended) => {
                must(take.coming.is_none(), "the end in the middle of an image")?;
                must(ended.images == take.images, "the number of images")?;
                self.loose = take.waits;
                self.take = None;
            }
            _ => {}
        }
        Ok(None)
    }

    fn about_no_take(&mut self, said: FromPart) -> Result<(), Misfit> {
        match said {
            FromPart::Sources(_) => must(std::mem::take(&mut self.is_listing), "a list nobody asked for"),
            FromPart::Opened(opened) => {
                must(self.source == Opening::Asked, "an open nobody asked for")?;
                self.source = if opened.is_ok() { Opening::Open } else { Opening::Failed };
                Ok(())
            }
            FromPart::Beat(beat) => {
                self.beat = Some(beat);
                Ok(())
            }
            _ => Ok(()),
        }
    }
}

impl Coming {
    /// What came of it, as an image of its own; `None` if not one row did. All of a picture that came is kept, without the one for display.
    fn rest(self, take: u32) -> Option<Whole> {
        let Self { head, mut bytes, .. } = self;
        // It fits: no more than the picture's rows.
        let mut all = ((bytes.len() as u64).min(head.length) / head.row().max(1)) as u32;
        let mut gaps = head.gaps.clone();
        // The last row must be one that came.
        while let Some([first, _]) = gaps.pop_if(|[first, n]| *first + *n >= all) {
            all = all.min(first);
        }
        let rows = all - gaps.iter().map(|[_, n]| n).sum::<u32>();
        let length = u64::from(all) * head.row();
        bytes.truncate(length as usize);
        let sha256 = Sha256::digest(&bytes).into();
        // With every row here, what came still isn't what was sent, or nobody can tell. So no height is given: then it doesn't count as whole.
        let height = head.height.filter(|height| *height != rows);
        (rows > 0).then_some(Whole { take, image: Image { height, rows, gaps, length, display: None, sha256, ..head }, bytes })
    }
}

impl Whole {
    /// The picture.
    pub fn picture(&self) -> &[u8] {
        // It fits: the bytes are in memory.
        &self.bytes[..(self.image.length as usize).min(self.bytes.len())]
    }

    /// The source's own picture for display.
    pub fn display(&self) -> Option<&[u8]> {
        self.image.display.and_then(|_| self.bytes.get(self.image.length as usize..))
    }
}
