// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  changesOf,
  comingUp,
  draftOf,
  faultOf,
  isOwn,
  lastEdit,
  levelChoices,
  newBody,
  type Popup,
  type Row,
  Silences,
  silenceFault,
  stateOf,
  usualMinutes,
  versionsOf,
} from "./rules";

const popup = (PopupNum: number, more: Popup = {}): Popup => ({
  PopupNum,
  PatNum: 7,
  Description: "Asks for the early hours",
  PopupLevel: "Patient",
  UserNum: 2,
  DateTimeEntry: "2026-06-14T09:00:00-07:00",
  IsArchived: false,
  PopupNumArchive: null,
  DateTimeDisabled: null,
  ...more,
});
const row = (PopupNum: number, more: Partial<Row> = {}): Row => ({
  ...popup(PopupNum),
  ETag: '"1"',
  LName: "Demo",
  FName: "Ines",
  MiddleI: "",
  Preferred: "",
  IsOver: false,
  IsForPatient: true,
  ...more,
});

test("which come up, and for how long they stay away after that", () => {
  const silences = new Silences();
  const items = [
    row(5),
    row(3),
    row(4, { IsOver: true }),
    row(6, { IsForPatient: false }),
    row(8, { IsArchived: true }),
  ];
  const numbers = (now: number) => comingUp(items, silences, now).map(({ PopupNum }) => PopupNum);
  expect(numbers(0)).toEqual([3, 5]);
  silences.add(3, 10, 0);
  expect(numbers(9 * 60_000)).toEqual([5]);
  expect(numbers(10 * 60_000)).toEqual([3, 5]);
  expect([null, 0, 1441, 1.5].map(silenceFault)).not.toContain(null);
  expect([1, 1440].map(silenceFault)).toEqual([null, null]);
});

test("what is saved", () => {
  const before = popup(5, { Description: "One\r\nTwo", DateTimeDisabled: "2027-02-01T08:00:00-08:00" });
  const draft = draftOf(before);
  expect(draft.text).toBe("One\nTwo");
  // Neither the line ends nor another way to write the time is a change.
  expect(changesOf({ ...draft, end: "2027-02-01T16:00:00Z" }, before)).toEqual({});
  expect(changesOf({ text: "Three", level: "Family", end: null }, before)).toEqual({
    Description: "Three",
    PopupLevel: "Family",
    DateTimeDisabled: null,
  });
  expect(newBody(7, draft)).toEqual({
    PatNum: 7,
    Description: "One\nTwo",
    PopupLevel: "Patient",
    DateTimeDisabled: "2027-02-01T08:00:00-08:00",
  });
  expect(faultOf({ ...draft, text: "\n" }, false)).toBe("Please enter text first.");
  expect(faultOf(draft, true)).toBe("Date Time Disabled is invalid.");
  expect(faultOf(draft, false)).toBeNull();
  expect([isOwn(before, 2), isOwn(before, 1)]).toEqual([true, false]);
});

test("a super family only where there is one", () => {
  expect(levelChoices(false)).toEqual(["Patient", "Family"]);
  expect(levelChoices(true)).toHaveLength(3);
  expect(levelChoices(false, "SuperFamily")).toHaveLength(3);
});

test.each([
  ["", null],
  ["00:00:00", null],
  ["7", 7 * 1440],
  ["02:30:00", 150],
  ["1.12:00", 2160],
  ["soon", null],
])("the usual time %s", (preference, minutes) => expect(usualMinutes(preference)).toBe(minutes));

test("the mark in the list", () => {
  const today = "2027-01-12";
  const end = (DateTimeDisabled: string, more: Partial<Row> = {}) =>
    stateOf(row(1, { DateTimeDisabled, ...more }), today);
  expect(stateOf(row(1), today)).toBe("");
  expect(end("2027-01-12T18:00:00-08:00")).toBe("Until today");
  expect(end("2027-02-01T18:00:00-08:00")).toBe("Until 02/01/2027");
  expect(end("2027-01-11T18:00:00-08:00", { IsOver: true })).toBe("Disabled");
  expect(stateOf(row(1, { IsArchived: true }), today)).toBe("Deleted");
});

test("the audit trail", () => {
  const archived = [
    popup(12, { Description: "Second", UserNum: 1, DateTimeEntry: "2026-11-03T10:00:00-08:00" }),
    popup(11, { Description: "First", DateTimeEntry: "2026-08-01T10:00:00-07:00" }),
  ];
  const versions = versionsOf(popup(5, { Description: "Third" }), archived);
  expect(versions.map(({ text, time }) => [text, time])).toEqual([
    ["First", "2026-06-14T09:00:00-07:00"],
    ["Second", "2026-08-01T10:00:00-07:00"],
    ["Third", "2026-11-03T10:00:00-08:00"],
  ]);
  expect(lastEdit(archived)).toBe("2026-11-03T10:00:00-08:00");
  expect(lastEdit([])).toBeNull();
});
