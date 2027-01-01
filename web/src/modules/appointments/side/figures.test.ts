// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Appointment, BookLists } from "../book/answers";
import { grouped } from "../book/DayList";
import type { View } from "../book/view";
import { countsOf, hoursOf, isLong, labOut, productionOf, waitingOf } from "./figures";

const lists = (prefs: Record<string, string> = {}, WaitingRmName = "LastFirst") =>
  ({
    Prefs: Object.entries(prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
    ApptViews: [{ ApptViewNum: 1, WaitingRmName }],
  }) as unknown as BookLists;
const view = (more: Partial<View> = {}) =>
  ({
    number: 1,
    operatories: [{ OperatoryNum: 1 }, { OperatoryNum: 2 }],
    providers: [{ ProvNum: 10 }, { ProvNum: 20 }],
    facts: [{ name: "Production" }],
    ...more,
  }) as View;
const appointment = (more: Partial<Appointment>) =>
  ({
    AptNum: 1,
    Op: 1,
    AptStatus: "Scheduled",
    ProvNum: 10,
    ProvHyg: null,
    IsHygiene: false,
    Production: 100.1,
    NetProduction: 100.1,
    AptDateTime: "2027-01-12T09:00:00-08:00",
    DateTimeArrived: null,
    DateTimeSeated: null,
    DateTimeDismissed: null,
    ...more,
  }) as Appointment;
const waiting = (AptNum: number, arrived: string, more = {}) => ({
  AptNum,
  PatNum: AptNum,
  LName: "Demo",
  FName: "Ines",
  Preferred: "",
  Op: 1,
  AptDateTime: "2027-01-12T09:00:00-08:00",
  DateTimeArrived: `2027-01-12T${arrived}:00-08:00`,
  ...more,
});

test("the waiting room: the longest first, with the name as the view has it", () => {
  const rows = [waiting(1, "08:55"), waiting(2, "08:40", { Op: 9 })];
  expect(waitingOf(rows, view(), lists()).map(({ AptNum, name }) => [AptNum, name])).toEqual([
    [2, "Demo, Ines"],
    [1, "Demo, Ines"],
  ]);
  // Only those of the view's operatories, where the practice wants that.
  expect(waitingOf(rows, view(), lists({ WaitingRoomFilterByView: "1" })).map((one) => one.AptNum)).toEqual([1]);
  const nameAs = (how: string) => waitingOf(rows, view(), lists({}, how))[0]?.name;
  expect([nameAs("First"), nameAs("FirstLastI")]).toEqual(["Ines", "Ines, D"]);
  // Somebody may have no last name.
  expect(waitingOf([waiting(1, "08:55", { LName: "" })], view(), lists({}, "FirstLastI"))[0]?.name).toBe("Ines, ");
  expect(waitingOf([waiting(1, "08:55", { Preferred: "Inni" })], view({ number: 0 }), lists())[0]?.name).toBe(
    "Demo, 'Inni' Ines",
  );
});

test("after so many minutes it is long; 0 is never", () => {
  expect([14, 15].map((minutes) => isLong(minutes, lists({ WaitingRoomAlertTime: "15" })))).toEqual([false, true]);
  expect(isLong(500, lists({ WaitingRoomAlertTime: "0" }))).toBe(false);
});

test("the production counts what is real, by the view's providers or by its operatories", () => {
  const all = [
    appointment({}),
    appointment({ ProvNum: 20, NetProduction: 80.05 }),
    // A hygiene appointment is its hygienist's.
    appointment({ ProvNum: 10, ProvHyg: 30, IsHygiene: true }),
    appointment({ ProvNum: 10, IsHygiene: true }),
    ...(["Broken", "Planned", "UnschedList", "PtNote", "PtNoteCompleted"] as const).map((AptStatus) =>
      appointment({ AptStatus }),
    ),
    appointment({ ProvNum: 99 }),
    appointment({ Op: 9 }),
  ];
  expect(productionOf(all, view(), lists())).toEqual({ gross: 400.4, net: 380.35 });
  expect(productionOf(all, view(), lists({ ApptModuleProductionUsesOps: "1" }))).toEqual({ gross: 500.5, net: 480.45 });
  expect(productionOf(all, view({ facts: [] }), lists())).toBeNull();
});

test("booked, unconfirmed, and the laboratory, for the operatories of the view", () => {
  const all = [appointment({ Confirmed: 5 }), appointment({ Confirmed: 6 }), appointment({ Op: 9, Confirmed: 5 })];
  expect(countsOf([...all, appointment({ AptStatus: "PtNote", Confirmed: 5 })], view(), 5)).toEqual({
    booked: 2,
    unconfirmed: 1,
  });
  expect(
    labOut(
      [
        { OperatoryNum: 1, NotReceived: 2 },
        { OperatoryNum: 2, NotReceived: 1 },
        { OperatoryNum: 9, NotReceived: 5 },
        { OperatoryNum: null, NotReceived: 5 },
      ],
      view(),
    ),
  ).toBe(3);
});

test("who works: the same hours stand together, two stretches after each other", () => {
  const row = (ProvNum: number, StartTime: string, StopTime: string, Note = "") => ({
    ScheduleNum: 1,
    SchedDate: "2027-01-12",
    ProvNum,
    EmployeeNum: null,
    StartTime,
    StopTime,
    Note,
  });
  const names: Record<number, string> = { 1: "Dr. Example", 2: "Dr. Sample", 3: "R. Muster" };
  const hours = hoursOf(
    [
      row(1, "13:00:00", "17:00:00"),
      row(1, "08:00:00", "12:00:00"),
      row(2, "08:00:00", "12:00:00"),
      row(2, "13:00:00", "17:00:00"),
      row(3, "08:30:00", "16:00:00", "Leaves early"),
      row(4, "08:00:00", "12:00:00"),
    ],
    ({ ProvNum }) => names[ProvNum ?? 0] ?? "",
  );
  expect(hours.map(({ names, time, note }) => [names.join(", "), time, note])).toEqual([
    ["Dr. Example, Dr. Sample", "8 – 12, 1 – 5", ""],
    ["R. Muster", "8:30 – 4", "Leaves early"],
  ]);
});

test("the list: who waits, who is seated, who comes, who is done", () => {
  const time = "2027-01-12T08:50:00-08:00";
  const rows = grouped(
    [
      appointment({ AptNum: 1 }),
      appointment({ AptNum: 2, DateTimeArrived: time }),
      appointment({ AptNum: 3, DateTimeArrived: time, DateTimeSeated: time }),
      appointment({ AptNum: 4, DateTimeArrived: time, DateTimeSeated: time, DateTimeDismissed: time }),
      appointment({ AptNum: 5, AptStatus: "Broken" }),
      appointment({ AptNum: 6, AptDateTime: time, Op: 2 }),
      appointment({ AptNum: 7, Op: 9 }),
    ],
    view(),
  );
  expect(rows.map((row) => ("AptNum" in row ? row.AptNum : row.heading))).toEqual([
    "Waiting · 1",
    2,
    "Seated · 1",
    3,
    "To come · 2",
    6,
    1,
    "Done · 2",
    4,
    5,
  ]);
});
