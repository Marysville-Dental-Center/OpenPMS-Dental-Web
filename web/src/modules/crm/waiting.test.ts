// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Schemas } from "../../api/types";
import { around, contact, item, now, row } from "./invented";
import { actionsFor, closedOf, howClosed, liveOf, waitingOf, waitOf } from "./waiting";

const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();

test("a row says who it is, where they stand, and what they wait for", () => {
  const nils = contact(83, {
    FName: "Nils",
    LName: "Sample",
    DisplayName: "Nils Sample",
    Contacted: { State: "Tried", DateTime: "2026-12-31T00:20:00Z" },
  });
  const open = [item(1, { Reason: "Voicemail" }), item(2), item(3, { Reason: "InboundText", IsOpen: false })];
  const waiting = waitingOf(row(nils, open, { LatestInboundSummary: "Good\r\nmorning" }), around);
  expect(waiting).toMatchObject({
    name: "Nils Sample",
    number: "(503) 555-0183",
    status: { text: "Lead" },
    // By the practice's clock it was still the 30th.
    reached: "Called Dec 30, no answer",
    booked: "Not booked",
    why: "Voicemail, Missed call",
    latest: "Good morning",
    open: [1, 2],
  });
});

test("without a name the number stands there, and the name that the phone company gives in its own column", () => {
  const unknown = contact(58, { Stage: "New", DisplayName: "(503) 555-0158" });
  const name = (more: object) => waitingOf(row(unknown, [item(1)], more), around);
  expect(name({})).toMatchObject({ name: "(503) 555-0158", number: "" });
  expect(name({ CallerName: "SAMPLE N" })).toMatchObject({ name: "(503) 555-0158", callerId: "SAMPLE N" });
  // That of the row's own call comes before the contact's.
  const known = contact(58, { FName: "Olga", DisplayName: "Olga Placeholder", CallerName: "PLACEHOLDER O" });
  expect(waitingOf(row(known, [item(1)]), around)).toMatchObject({
    name: "Olga Placeholder",
    callerId: "PLACEHOLDER O",
  });
  expect(waitingOf(row(known, [item(1)], { CallerName: "EXAMPLE CO" }), around).callerId).toBe("EXAMPLE CO");
  expect(waitingOf(row(contact(0, { Phone: null, IsNoCallerId: true }), [item(1)]), around).name).toBe(
    "(no caller ID)",
  );
});

test("a call that only needs its note says who answered it", () => {
  const note = [item(1, { Reason: "CallNote" })];
  const of = (more: object) => waitingOf(row(contact(64), note, more), around).latest;
  expect(of({ LatestInboundAnsweredByUserNum: 2 })).toBe("Answered by Lena");
  expect(of({})).toBe("Answered");
  expect(actionsFor(row(contact(64), note)).handle).toBe("Add note");
  expect(actionsFor(row(contact(64), [...note, item(2)])).handle).toBe("Mark handled");
});

test("the waiting time is colored by the practice's two limits, and overdue has its word", () => {
  const wait = (minutes: number, limits = { amber: 15, red: 60 }) => waitOf(ago(minutes), now, limits);
  expect(wait(0.5)).toEqual({ text: "just now", urgency: "none" });
  expect(wait(14)).toEqual({ text: "14 min", urgency: "none" });
  expect(wait(15)).toEqual({ text: "15 min", urgency: "amber" });
  expect(wait(72)).toEqual({ text: "1 h 12 min, Overdue", urgency: "red" });
  expect(wait(120).text).toBe("2 h, Overdue");
  expect(wait(60 * 49).text).toBe("2 days, Overdue");
  expect(waitOf(ago(500), now, {})).toEqual({ text: "8 h 20 min", urgency: "none" });
});

test("who hides the number can be no lead, no patient and no bad fit", () => {
  const hidden = actionsFor(row(contact(0, { Phone: null, IsNoCallerId: true, Stage: "New" }), [item(1)]));
  expect(hidden).toMatchObject({ statuses: ["Spam", "Business"], canBeNoFit: false });
  expect(actionsFor(row(contact(1, { Stage: "ExistingPatient" }), []))).toMatchObject({
    now: "Patient",
    handle: undefined,
  });
});

test("how an item closed, by itself or by somebody", () => {
  const how = (more: object, stage = {}) => howClosed(item(1, { IsOpen: false, ...more }), contact(1, stage), around);
  const by = { ResolvedByUserNum: 1 };
  const at = { DateTimeResolved: "2026-12-31T17:05:00Z" };
  expect(how({ Resolution: "Booked" })).toBe("Closed automatically: booked");
  expect(how({ Resolution: "Booked", ...by })).toBe("Sorted as patient (new patient)");
  expect(how({ Resolution: "NotALead" })).toBe("Closed automatically: found to be a patient");
  expect(how({ Resolution: "NotALead", ...by }, { Stage: "Lost", LostReason: "Cost" })).toBe("Not going ahead: Cost");
  expect(how({ Resolution: "Handled", Reason: "NewNumber", ...by })).toBe("Sorted as lead");
  expect(how({ Resolution: "Handled", Reason: "NewNumber", ResolutionNote: "left VM", ...by })).toBe("Marked handled");
  expect(how({ Resolution: "Responded", ClosedByResource: "/comm/texts/8", ...at })).toBe(
    "Closed automatically: staff texted them at 9:05 AM",
  );
  expect(how({ Resolution: "Responded", ClosedByResource: "/comm/calls/42", ...at })).toBe(
    "Closed automatically: staff called back at 9:05 AM",
  );
});

test("closed items stand one by one, the newest first", () => {
  const closed = (number: number, DateTimeResolved: string) =>
    item(number, { IsOpen: false, DateTimeResolved, Resolution: "Noted", ResolvedByUserNum: 1 });
  const rows = [
    row(contact(1), [closed(4, "2026-12-31T16:00:00Z"), item(5)]),
    row(contact(2), [closed(6, "2026-12-30T20:00:00Z"), closed(7, "2026-12-31T17:00:00Z")]),
  ];
  const all = closedOf(rows, around);
  expect(all.map(({ key }) => key)).toEqual([7, 4, 6]);
  expect(all.map(({ closed: text }) => text)).toEqual(["9:00 AM", "8:00 AM", "Dec 30 12:00 PM"]);
  expect(all[0]).toMatchObject({ by: "Fran", how: "Note written" });
});

test("calls that go on now", () => {
  const call = (CallNum: number, more: object) => ({
    CallNum,
    State: "Answered" as const,
    Phone: "+15035550163",
    DateTimeStart: "2026-12-31T17:09:19Z",
    ...more,
  });
  const list = (Items: Schemas["CommLiveCall"][], more = {}) => ({
    Items,
    IsStale: false,
    ServerDateTime: "2026-12-31T17:12:00Z",
    ...more,
  });
  const live = liveOf(
    list([
      call(2, { AnsweredByUserNum: 1 }),
      call(1, {
        State: "Ringing",
        ContactNum: 9,
        ContactName: "Ada Mockup",
        CallerName: "MOCKUP A",
        DateTimeStart: "2026-12-31T16:00:00Z",
      }),
    ]),
    now,
    around,
  );
  expect(live).toMatchObject([
    { key: 1, who: "Ada Mockup", callerId: "MOCKUP A", state: "Ringing", time: "1:12:00", contact: 9 },
    { key: 2, who: "(503) 555-0163", state: "Answered by Fran", time: "2:41", contact: undefined },
  ]);
  expect(liveOf(list([], { IsStale: true }), now, around)).toBe("stale");
  expect(liveOf(list([call(1, {})], { IsEnabled: false }), now, around)).toEqual([]);
});
