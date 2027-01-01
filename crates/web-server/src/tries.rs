// SPDX-License-Identifier: AGPL-3.0-or-later
//! How many wrong passwords may come from one computer, and from all together. The directory and the API count for each account; this is for one that tries many accounts.

use std::{
    collections::HashMap,
    net::IpAddr,
    sync::{Mutex, PoisonError},
    time::{Duration, Instant},
};

const WITHIN: Duration = Duration::from_secs(5 * 60);
/// A remote desktop's people are one computer.
const FROM_ONE: usize = 20;
const FROM_ALL: usize = 100;

/// Kept in memory; a restart begins anew.
#[derive(Default)]
pub struct Tries(Mutex<HashMap<IpAddr, Vec<Instant>>>);

impl Tries {
    /// Takes a place before the password is looked at, so that many at one moment gain nothing. Otherwise: how long until there is one.
    pub fn take(&self, from: IpAddr, now: Instant) -> Result<(), Duration> {
        let mut all = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        all.retain(|_, times| {
            times.retain(|time| now.duration_since(*time) < WITHIN);
            !times.is_empty()
        });
        let own = all.get(&from).map_or(&[][..], Vec::as_slice);
        let oldest = if own.len() >= FROM_ONE {
            own.iter().min()
        } else if all.values().map(Vec::len).sum::<usize>() >= FROM_ALL {
            all.values().flatten().min()
        } else {
            None
        };
        if let Some(oldest) = oldest {
            return Err(WITHIN.saturating_sub(now.duration_since(*oldest)));
        }
        all.entry(from).or_default().push(now);
        Ok(())
    }

    /// It was no wrong password.
    pub fn give_back(&self, from: IpAddr, taken: Instant) {
        let mut all = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(times) = all.get_mut(&from)
            && let Some(place) = times.iter().position(|time| *time == taken)
        {
            times.swap_remove(place);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_computer_is_stopped_and_the_others_are_not() {
        let (tries, now) = (Tries::default(), Instant::now());
        let (one, other) = (IpAddr::from([192, 0, 2, 7]), IpAddr::from([192, 0, 2, 8]));
        for _ in 0..FROM_ONE {
            assert_eq!(tries.take(one, now), Ok(()));
        }
        assert_eq!(tries.take(one, now + Duration::from_secs(60)), Err(Duration::from_secs(240)));
        assert_eq!(tries.take(other, now), Ok(()));
        assert_eq!(tries.take(one, now + WITHIN), Ok(()), "after a pause");
    }

    #[test]
    fn a_right_password_takes_no_place() {
        let (tries, now, one) = (Tries::default(), Instant::now(), IpAddr::from([192, 0, 2, 7]));
        for _ in 0..FROM_ONE * 2 {
            assert_eq!(tries.take(one, now), Ok(()));
            tries.give_back(one, now);
        }
    }

    #[test]
    fn many_computers_together_are_stopped_too() {
        let (tries, now) = (Tries::default(), Instant::now());
        for number in 0..FROM_ALL {
            assert_eq!(tries.take(IpAddr::from([192, 0, 2, u8::try_from(number).expect("below 256")]), now), Ok(()));
        }
        assert_eq!(tries.take(IpAddr::from([198, 51, 100, 1]), now), Err(WITHIN));
    }
}
