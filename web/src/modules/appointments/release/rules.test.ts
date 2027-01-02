// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  createdBy,
  type Draft,
  draftOf,
  faultsOf,
  newOption,
  previewText,
  type Release,
  shownOf,
  stateText,
  updatedBy,
  urgencyAfter,
} from "./rules";

const today = "2027-01-04";
const release = (more: Partial<Release> = {}): Release =>
  ({
    ReleaseNum: 1,
    PatNum: 9,
    PlannedAptNum: 5,
    Mode: "SelfSchedule",
    State: "Open",
    WaitingFor: [],
    OperatoryNums: [2],
    Windows: [{ DateFrom: "2027-01-05", DateTo: "2027-01-25", Days: ["Tuesday"], Start: "08:00", End: "24:00" }],
    AnyTime: false,
    DateEarliest: "2027-01-05",
    DateLatest: "2027-01-30",
    DateTimeCreated: "2027-01-01T08:00:00-08:00",
    ...more,
  }) as Release;
const draft = (more: Partial<Draft> = {}): Draft => ({ ...draftOf(undefined, false), ...more });

test("an open release counts, else the newest that was booked or has expired; a withdrawn one never", () => {
  const all = [
    release({ ReleaseNum: 1, State: "Booked" }),
    release({ ReleaseNum: 2, State: "Expired", DateTimeCreated: "2027-01-02T08:00:00-08:00" }),
    release({ ReleaseNum: 3, State: "Withdrawn", DateTimeCreated: "2027-01-03T08:00:00-08:00" }),
  ];
  expect(shownOf(all)?.ReleaseNum).toBe(2);
  expect(
    shownOf([...all, release({ ReleaseNum: 4, State: "Waiting", DateTimeCreated: "2026-12-01" })])?.ReleaseNum,
  ).toBe(4);
  expect(shownOf([release({ State: "Withdrawn" })])).toBeUndefined();
});

test("ASAP is one thing with the urgency: what fits already stays", () => {
  expect(urgencyAfter(true)).toBe("Asap");
  expect(urgencyAfter(true, "Soon")).toBe("Soon");
  expect(urgencyAfter(false, "Soon")).toBe("Routine");
  expect(urgencyAfter(false, "ByDate")).toBe("ByDate");
});

test("what is left empty isn't sent, so that the provider's own counts", () => {
  expect(createdBy(draft({ choice: "Patient" }), 5)).toEqual({ PlannedAptNum: 5, Mode: "SelfSchedule", Notify: true });
  const filled = draft({
    choice: "Patient",
    options: [newOption(today)],
    operatories: [3],
    after: 8,
    least: "2",
    noteStaff: "Call first",
  });
  expect(createdBy(filled, 5)).toMatchObject({
    Windows: [{ DateFrom: "2027-01-05", DateTo: "2027-01-25", Start: "08:00", End: "17:00" }],
    OperatoryNums: [3],
    After: { AptNum: 8, MinDays: 2, MaxDays: null },
    NoteStaff: "Call first",
  });
  // At any time there are no options, whatever stood there before.
  const any = createdBy({ ...filled, choice: "AnyTime" }, 5);
  expect(any.AnyTime).toBe(true);
  expect(any).not.toHaveProperty("Windows");
  expect(any).not.toHaveProperty("OperatoryNums");
  expect(createdBy(draft({ choice: "Staff", urgency: "Soon", parts: ["Morning"] }), 5)).toEqual({
    PlannedAptNum: 5,
    Mode: "StaffSchedule",
    Notify: true,
    Preferences: { Urgency: "Soon", PartsOfDay: ["Morning"], NeedsAssistant: false, WithNextRecall: false },
  });
});

test("only what was changed goes out", () => {
  const before = draftOf(release(), false);
  expect(before.options[0]).toEqual({
    from: "2027-01-05",
    to: "2027-01-25",
    days: ["Tuesday"],
    start: 480,
    stop: 1440,
  });
  expect(updatedBy(before, before)).toBeNull();
  expect(updatedBy({ ...before, latest: "2027-02-10" }, before)).toEqual({ DateLatest: "2027-02-10", Notify: false });
  expect(updatedBy({ ...before, operatories: [] }, before)).toBeNull();
  expect(updatedBy({ ...before, choice: "AnyTime" }, before)).toEqual({ AnyTime: true, Notify: false });
  const noted = { ...before, notePatient: "Please eat before" };
  expect(updatedBy(before, noted)).toEqual({ NotePatient: null, Notify: false });
});

test("what can't be sent is said at its field", () => {
  const option = { ...newOption(today), to: "2027-01-01" };
  expect(faultsOf(draft({ choice: "Patient", options: [newOption(today), option] }), today).options).toBe(
    "Option 2: The last day is before the first.",
  );
  expect(faultsOf(draft({ choice: "Staff", options: [option] }), today).options).toBeUndefined();
  expect(faultsOf(draft({ choice: "Staff", latest: "2027-01-03" }), today).latest).toBe("The latest date has passed.");
  const after = draft({ choice: "AnyTime", after: 8, least: "5", most: "2" });
  expect(faultsOf(after, today).most).toContain("fewer than the least");
  expect(faultsOf({ ...after, choice: "None" }, today)).toEqual({});
});

test("how it stands, in words", () => {
  expect(stateText(undefined)).toBe("");
  expect(stateText(release())).toBe("Online until 01/30/2027");
  expect(stateText(release({ State: "Waiting", WaitingFor: ["PriorVisit", "SavedPlan"] }))).toBe(
    "Waiting for a saved plan and prior visit",
  );
  expect(stateText(release({ Mode: "StaffSchedule", Preferences: { Urgency: "Asap" } }))).toBe("Staff - ASAP");
  expect(stateText(release({ State: "Booked" }), "2027-01-12")).toBe("Booked 01/12/2027");
  expect(stateText(release({ RuleName: "Fillings" }))).toBe("Auto: Fillings, online until 01/30/2027");
  expect(previewText({ Count: 1, WaitingFor: [] })).toBe("1 open time in the next 3 weeks.");
  expect(previewText({ Count: 0, WaitingFor: ["Signature"] })).toContain("once the treatment plan is signed");
});

test("of a release that is there no day is left empty, nor the operatories, as the old ones would stay", () => {
  const before = draftOf(release(), false);
  const empty = { ...before, earliest: null, latest: null, operatories: [] };
  expect(faultsOf(empty, today, before)).toMatchObject({
    earliest: "Enter a date.",
    latest: "Enter a date.",
    operatories: "Choose an operatory.",
  });
  expect(Object.values(faultsOf(before, today, before)).filter(Boolean)).toEqual([]);
  // At any time it is in no operatory of its own, and staff have no first day.
  expect(faultsOf({ ...empty, choice: "AnyTime" }, today, before).operatories).toBeUndefined();
  const ofStaff = faultsOf({ ...empty, choice: "Staff" }, today, before);
  expect([ofStaff.earliest, ofStaff.operatories, ofStaff.latest]).toEqual([undefined, undefined, "Enter a date."]);
  // For a new one the server finds its own.
  expect(Object.values(faultsOf(empty, today)).filter(Boolean)).toEqual([]);
  // One that had none from the beginning may stay so.
  const none = { ...before, operatories: [] };
  expect(faultsOf(none, today, none).operatories).toBeNull();
});
