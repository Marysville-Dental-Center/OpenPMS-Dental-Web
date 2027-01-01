// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type Answer, isOverdue, linesOf, recallText, type Shown, unscheduledOf, waitingText, whyNone } from "./rows";

const today = "2027-01-04";
const one = (AptNum: number, AptStatus: Shown["AptStatus"], AptDateTime: string | null, more: Partial<Shown> = {}) =>
  ({
    AptNum,
    AptStatus,
    AptDateTime,
    NextAptNum: null,
    ItemOrderPlanned: 0,
    ProcDescript: "",
    Note: "",
    Procedures: [],
    ...more,
  }) as unknown as Shown;
const shown = (Items: Shown[], Undated: Shown[] = [], hasDone = false) =>
  linesOf({ Items, Undated }, today, hasDone).map(({ one, group, status }) => `${group} ${one.AptNum} ${status}`);

test("coming ones by time, those that wait, and the past with the newest first", () => {
  expect(
    shown(
      [
        one(1, "Complete", "2026-11-02T09:00:00"),
        one(2, "Broken", "2026-12-01T09:00:00"),
        one(3, "UnschedList", "2026-12-03T09:00:00"),
        one(4, "Scheduled", "2027-01-04T15:00:00"),
        one(5, "Scheduled", "2027-03-01T08:00:00"),
        one(6, "Complete", "2027-01-04T08:00:00"),
        one(7, "Scheduled", "2026-10-01T08:00:00"),
      ],
      [one(8, "UnschedList", null)],
    ),
  ).toEqual([
    "coming 4 Scheduled",
    "coming 5 Scheduled",
    "waiting 8 Unscheduled",
    "waiting 3 Unscheduled",
    "past 6 Complete",
    "past 2 Broken",
    "past 1 Complete",
    "past 7 Scheduled",
  ]);
});

test("planned ones are counted as they stand open, and one that is done shows only when it is asked for", () => {
  const done = { Procedures: [{ ProcNum: 1, ProcStatus: "C" }] } as Partial<Shown>;
  const all = [
    one(1, "Planned", null, { ItemOrderPlanned: 1 }),
    one(2, "Planned", null, { ItemOrderPlanned: 2 }),
    one(3, "Planned", null, { ItemOrderPlanned: 3, ...done }),
    one(4, "Planned", null, { ItemOrderPlanned: 4 }),
    // The first is done, and the second has a time.
    one(5, "Complete", "2026-12-01T09:00:00", { NextAptNum: 1 }),
    one(6, "Scheduled", "2027-02-01T09:00:00", { NextAptNum: 2 }),
  ];
  const planned = (hasDone: boolean) => shown(all, [], hasDone).filter((line) => line.includes("Planned"));
  expect(planned(false)).toEqual(["waiting 2 Planned #1 (Scheduled)", "waiting 4 Planned #3"]);
  expect(planned(true)).toContain("past 1 Planned #1 (Complete)");
  expect(planned(true)).toContain("past 3 Planned #2 (Complete)");
});

test("what lies on the pinboard is in somebody's hand and doesn't wait", () => {
  const Items = [one(3, "UnschedList", "2026-12-03T09:00:00", { ProcDescript: "Crown" })];
  const Undated = [one(8, "UnschedList", null, { Note: "Call first\nand so on" })];
  expect(unscheduledOf({ Items, Undated }, [8]).map(({ AptNum }) => AptNum)).toEqual([3]);
  expect([...Items, ...Undated].map((one) => waitingText(one))).toEqual(["Crown, was on 12/03/2026", "Call first"]);
});

test("for whom none is made, in the words of the old window", () => {
  const patient = (PatStatus: string, IsScheduleRestricted = false) =>
    ({ PatStatus, IsScheduleRestricted }) as Answer["Patient"];
  expect(whyNone(patient("Patient"))).toBeNull();
  expect(whyNone(patient("Inactive"))).toBeNull();
  expect(whyNone(patient("Deceased"))).toBe("Appointments cannot be scheduled for deceased patients.");
  expect(whyNone(patient("Patient", true))).toContain("Appointment Scheduling");
});

test("the recall of one of the family, due from that day on", () => {
  const recall = { RecallNum: 1, DateDue: today, DateScheduled: null, IsDisabled: false };
  expect(recallText(recall)).toBe("due 01/04/2027, not scheduled");
  expect(isOverdue(recall, today)).toBe(true);
  expect(isOverdue({ ...recall, DateDue: "2027-01-05" }, today)).toBe(false);
  expect(isOverdue({ ...recall, DateScheduled: "2027-02-01" }, today)).toBe(false);
  expect(recallText({ ...recall, IsDisabled: true })).toBe("recall is disabled");
  expect(recallText(null)).toBe("no recall");
});
