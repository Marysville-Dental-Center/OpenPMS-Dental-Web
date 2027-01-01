// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { nowIn } from "../../app/clock";
import type { Lists } from "../../app/lists";
import { changeBody, type Draft, draftOf, faultsOf, joined, momentAt, newBody, newDraft, typesOf } from "./draft";

const zone = (at: number | string) => nowIn("America/Los_Angeles", typeof at === "string" ? Date.parse(at) : at);
const def = (DefNum: number, ItemName: string, ItemValue = "", IsHidden = false) => ({
  DefNum,
  Category: "CommLogTypes",
  ItemOrder: DefNum,
  ItemName,
  ItemValue,
  IsHidden,
});
const defs = [def(1, "Insurance"), def(2, "Other", "MISC"), def(3, "Old", "", true), def(4, "HQ", "ODHQ")];
const list = defs as unknown as Lists<"Defs">["Defs"];
const draft: Draft = { day: "2027-01-12", minutes: 545, type: 2, mode: "Phone", way: "Received", note: "Asked" };

test("a new one begins as in the window: now, the practice's type for other things, by phone, received", () => {
  const now = { day: "2027-01-12", minutes: 545 };
  expect(newDraft(now, list, false)).toEqual({ ...draft, note: "" });
  expect(newDraft(now, list.slice(0, 1), false).type).toBe(1);
  expect(newDraft(now, [], false).type).toBeNull();
  const open = newDraft(now, list, true);
  expect([open.type, open.mode, open.way]).toEqual([null, null, null]);
  expect(Object.keys(faultsOf(open, true))).toEqual(["type", "mode", "way"]);
  expect(typesOf(list, "CommLogTypes").map(({ DefNum }) => DefNum)).toEqual([1, 2, 3]);
});

test("what stands in the way of a save", () => {
  expect(faultsOf(draft, true)).toEqual({});
  expect(faultsOf({ ...draft, type: null }, false)).toEqual({});
  expect(Object.keys(faultsOf({ ...draft, day: null, minutes: null }, false))).toEqual(["day", "minutes"]);
  expect(faultsOf({ ...draft, note: "ä".repeat(32_768) }, false).note).toBeTruthy();
  expect(faultsOf({ ...draft, note: "a".repeat(65_535) }, false)).toEqual({});
});

test("a time in the practice is the right moment in winter, in summer and on the days of the change", () => {
  expect(momentAt("2027-01-12", 545, zone)).toBe("2027-01-12T17:05:00.000Z");
  expect(momentAt("2027-07-12", 545, zone)).toBe("2027-07-12T16:05:00.000Z");
  expect(momentAt("2027-03-14", 240, zone)).toBe("2027-03-14T11:00:00.000Z");
  expect(momentAt("2027-03-14", 60, zone)).toBe("2027-03-14T09:00:00.000Z");
  expect(momentAt("2027-11-07", 1439, zone)).toBe("2027-11-08T07:59:00.000Z");
});

test("only what was changed is sent, so seconds that nobody sees stay", () => {
  const stored = { CommDateTime: "2027-01-12T09:05:42-08:00", CommType: 2, Mode_: "Phone", Note: "Asked" } as const;
  const before = draftOf({ ...stored, SentOrReceived: "Received" }, zone);
  expect(before).toEqual(draft);
  expect(changeBody(before, draft, zone)).toEqual({});
  expect(changeBody(before, { ...draft, note: "", minutes: 546, way: "Sent" }, zone)).toEqual({
    CommDateTime: "2027-01-12T17:06:00.000Z",
    SentOrReceived: "Sent",
    Note: "",
  });
  expect(newBody(draft, 912, zone)).toEqual({
    PatNum: 912,
    CommDateTime: "2027-01-12T17:05:00.000Z",
    CommType: 2,
    Mode_: "Phone",
    SentOrReceived: "Received",
    Note: "Asked",
  });
});

test("a colleague's change joins what one has typed, and what both changed is named", () => {
  const mine = { ...draft, note: "Mine", mode: "Text" } as const;
  const theirs = { ...draft, note: "Theirs", way: "Sent" } as const;
  expect(joined(draft, theirs, mine)).toEqual({ draft: { ...mine, way: "Sent" }, both: ["the note"] });
  expect(joined(draft, { ...draft, note: "Mine" }, mine).both).toEqual([]);
});
