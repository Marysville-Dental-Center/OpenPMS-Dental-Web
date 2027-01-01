// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { planAnswer, plannedAnswer, savedAnswer } from "./invented";
import { appointmentsOf, scheduleOf } from "./scheduled";

const today = "2026-12-31";
const plan = planAnswer(2, "Active", "Now", {
  Rows: [
    plannedAnswer(1, { AptNum: 70, AptStatus: "Scheduled" }),
    plannedAnswer(2, { AptNum: 70, AptStatus: "Scheduled", PlannedAptNum: 80 }),
    plannedAnswer(3, { AptNum: 71, AptStatus: "Scheduled" }),
    plannedAnswer(4),
    plannedAnswer(5),
    plannedAnswer(6, { AptNum: 72, AptStatus: "UnschedList" }),
    plannedAnswer(7, { PlannedAptNum: 81 }),
    plannedAnswer(8, { AptNum: 73, AptStatus: "Broken" }),
  ],
});
const appointments = [
  { AptNum: 70, AptDateTime: "2027-01-14T10:00:00-08:00" },
  { AptNum: 71, AptDateTime: "2026-12-31T12:05:00-08:00" },
];
const of = (numbers: number[], read: typeof appointments | undefined = appointments) =>
  scheduleOf(
    912,
    numbers.map((ProcNum) => ({ ProcNum, isDone: false })),
    appointmentsOf(plan),
    read,
    today,
  );

test("a group on one appointment shows its day and has nothing to schedule", () => {
  expect(of([1, 2])).toEqual({ visits: [{ AptNum: 70, text: "01/14/2027, 10:00 AM" }], toSchedule: null });
  expect(of([1, 3]).visits.map((visit) => visit.text)).toEqual([
    "1 of 2 today, 12:05 PM",
    "1 of 2 on 01/14/2027, 10:00 AM",
  ]);
  // Before the appointments are read, or when they can't be.
  expect(scheduleOf(912, [{ ProcNum: 1, isDone: false }], appointmentsOf(plan), undefined, today).visits).toEqual([
    { AptNum: 70, text: "Scheduled" },
  ]);
});

test("as long as one has no day, the visit says how many are on it, and Schedule is for the rest", () => {
  expect(of([1, 4], []).visits).toEqual([{ AptNum: 70, text: "1 of 2 scheduled" }]);
  expect(of([1, 4, 5])).toEqual({
    visits: [{ AptNum: 70, text: "1 of 3 on 01/14/2027, 10:00 AM" }],
    toSchedule: { PatNum: 912, ProcNums: [4, 5] },
  });
});

test("an appointment without a day gets one, and no second is made beside it", () => {
  expect(of([6]).toSchedule).toEqual({ AptNum: 72 });
  expect(of([7]).toSchedule).toEqual({ AptNum: 81 });
  expect(of([8])).toEqual({ visits: [], toSchedule: { PatNum: 912, ProcNums: [8] } });
  expect(of([6, 7]).toSchedule).toEqual({ PatNum: 912, ProcNums: [6, 7] });
});

test("what is done, or known by no procedure any more, is nothing to schedule", () => {
  const saved = planAnswer(4, "Saved", "Shown", {
    SavedRows: [
      savedAnswer(50, { ProcNumOrig: 1, AptNum: 70, AptStatus: "Scheduled" }),
      savedAnswer(51, { ProcNumOrig: null }),
    ],
  });
  const rows = [
    { ProcNum: 1, isDone: true },
    { ProcNum: null, isDone: false },
  ];
  expect(scheduleOf(912, rows, appointmentsOf(saved), appointments, today)).toEqual({ visits: [], toSchedule: null });
});
