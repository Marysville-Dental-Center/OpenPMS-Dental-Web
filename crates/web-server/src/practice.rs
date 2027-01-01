// SPDX-License-Identifier: AGPL-3.0-or-later
//! The practice's clock. The API says the time of its answers in UTC, and days and times of appointments in the practice's time zone, which `getCapabilities` names.

use crate::{App, sessions::Session, utc};
use api_client::Failure;
use jiff::{Timestamp, tz::TimeZone};
use serde::Deserialize;

#[derive(Debug, Clone)]
pub struct Zone(TimeZone);

impl Zone {
    /// By its IANA name, such as `America/Los_Angeles`, from the system's own list (package tzdata).
    pub fn of(name: &str) -> Option<Self> {
        TimeZone::get(name).ok().map(Self)
    }

    /// What the clock there shows at this time, in milliseconds since 1970: "2027-01-01T01:30:00-08:00".
    pub fn clock(&self, ms: i64) -> Option<String> {
        let at = Timestamp::from_millisecond(ms).ok()?.to_zoned_datetime(self.0.clone());
        Some(at.strftime("%Y-%m-%dT%H:%M:%S%:z").to_string())
    }
}

/// Asks the API which zone it is.
pub async fn zone(app: &App, session: &Session) -> Result<Zone, Failure> {
    #[derive(Deserialize)]
    #[serde(rename_all = "PascalCase")]
    struct Said {
        time_zone: String,
    }
    let api = &app.api;
    let said: Said = session.ask(api, |token| async move { api.get_by_itself(&token, "/capabilities").await }).await?;
    Zone::of(&said.time_zone).ok_or(Failure::Unreadable)
}

/// What the practice's clock showed when the API gave an answer. `server_date_time`: as the answer says it.
pub async fn clock(app: &App, session: &Session, server_date_time: &str) -> Result<String, Failure> {
    let zone = zone(app, session).await?;
    utc::read(server_date_time).and_then(|ms| zone.clock(ms)).ok_or(Failure::Unreadable)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_practices_clock_is_its_zones_in_winter_and_in_summer() {
        let zone = Zone::of("America/Los_Angeles").expect("the system's list of time zones");
        assert_eq!(zone.clock(1_798_765_200_000).as_deref(), Some("2026-12-31T17:00:00-08:00"));
        assert_eq!(zone.clock(1_814_400_000_000).as_deref(), Some("2027-06-30T17:00:00-07:00"));
        assert!(Zone::of("Nowhere/At_All").is_none());
    }

    #[test]
    fn in_utc_it_can_be_another_day() {
        for (name, utc, there) in [
            ("America/Los_Angeles", "2027-01-12T00:30:00.120Z", "2027-01-11T16:30:00-08:00"),
            ("America/New_York", "2027-07-13T03:30:00Z", "2027-07-12T23:30:00-04:00"),
            ("Pacific/Auckland", "2027-01-11T10:30:00Z", "2027-01-11T23:30:00+13:00"),
            ("Asia/Kolkata", "2027-01-11T18:31:00Z", "2027-01-12T00:01:00+05:30"),
        ] {
            let at = utc::read(utc).expect("a time");
            assert_eq!(Zone::of(name).and_then(|zone| zone.clock(at)).as_deref(), Some(there), "{name}");
        }
    }

    #[test]
    fn the_clock_is_changed_twice_a_year() {
        let zone = Zone::of("America/Los_Angeles").expect("the system's list of time zones");
        for (utc, there) in [
            ("2027-03-14T09:59:59Z", "2027-03-14T01:59:59-08:00"),
            ("2027-03-14T10:00:00Z", "2027-03-14T03:00:00-07:00"),
            ("2027-11-07T08:30:00Z", "2027-11-07T01:30:00-07:00"),
            ("2027-11-07T09:30:00Z", "2027-11-07T01:30:00-08:00"),
        ] {
            assert_eq!(utc::read(utc).and_then(|at| zone.clock(at)).as_deref(), Some(there));
        }
    }
}
