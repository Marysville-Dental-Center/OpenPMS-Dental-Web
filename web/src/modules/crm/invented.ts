// SPDX-License-Identifier: AGPL-3.0-or-later
// Invented contacts and what waits for them, for the tests.

import type { InboxItem, InboxRow } from "./waiting";
import type { Around, Contact } from "./words";

/** December 31, 2026, 9:12 AM in the practice, which is eight hours behind UTC. */
export const now = Date.parse("2026-12-31T17:12:00Z");

export const around: Around = {
  now,
  inPractice: (at) => {
    const moment = new Date((typeof at === "string" ? Date.parse(at) : at) - 8 * 3_600_000);
    return { day: moment.toISOString().slice(0, 10), minutes: moment.getUTCHours() * 60 + moment.getUTCMinutes() };
  },
  user: (number) => ({ 1: "Fran", 2: "Lena" })[number] ?? "",
};

export const contact = (ContactNum: number, more: Partial<Contact> = {}): Contact => ({
  ContactNum,
  Phone: `+150355501${String(ContactNum).padStart(2, "0")}`,
  Category: "Prospect",
  Stage: "Lead",
  IsNoCallerId: false,
  DateTimeCreated: "2026-12-29T22:11:00Z",
  Contacted: { State: "NotYet", DateTime: null },
  Booking: { State: "None", AptNum: null, AptDateTime: null },
  ...more,
});

export const item = (InboxItemNum: number, more: Partial<InboxItem> = {}): InboxItem => ({
  InboxItemNum,
  ContactNum: 1,
  Reason: "MissedCall",
  IsOpen: true,
  DateTimeOpened: "2026-12-31T16:51:00Z",
  DateTimeLastEvent: "2026-12-31T16:51:00Z",
  ...more,
});

export const row = (Contact: Contact, Items: InboxItem[], more: Partial<InboxRow> = {}): InboxRow => ({
  Contact,
  Items,
  DateTimeWaitingSince: "2026-12-31T16:51:00Z",
  ...more,
});
