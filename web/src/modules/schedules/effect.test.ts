// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Row } from "./blocks";
import { targetsOf } from "./days";
import { effectOfClear, effectOfCopy, type Scope } from "./effect";

const row = (SchedDate: string, more: Partial<Row>): Row => ({
  SchedDate,
  SchedType: "Provider",
  Status: "Open",
  ProvNum: 1,
  EmployeeNum: null,
  ClinicNum: null,
  StartTime: "08:00:00",
  StopTime: "17:00:00",
  Note: "",
  ...more,
});
const note = (day: string, more: Partial<Row> = {}): Row =>
  row(day, { SchedType: "Practice", ProvNum: null, StartTime: "00:00:00", StopTime: "00:00:00", Note: "x", ...more });
const scope: Scope = { ProvNums: [1, 2], EmployeeNums: [], withPractice: true, withClinic: true, ClinicNum: 0 };
const pairs = targetsOf("week", "2027-01-04", "2027-02-01", 1, "WorkWeek");
const rows = [
  row("2027-01-04", {}),
  row("2027-01-05", {}),
  note("2027-01-05"),
  // There already: the same provider, another one who isn't copied, somebody who isn't ticked, and a holiday.
  row("2027-02-01", {}),
  row("2027-02-01", { ProvNum: 2 }),
  row("2027-02-03", { ProvNum: 2 }),
  row("2027-02-03", { ProvNum: 9 }),
  note("2027-02-02", { Status: "Holiday" }),
  row("2027-02-02", {}),
];

test("replacing: what goes, who only loses, and the holiday with its day stays", () => {
  const { losing, idle, ...numbers } = effectOfCopy(pairs, rows, scope, true);
  expect(numbers).toEqual({ days: 1, made: 1, removed: 3, kept: 0, holidays: 1, ignored: 0 });
  expect([...losing]).toEqual([["p2", 2]]);
  expect(idle).toBe(0);
});

test("without the notes the holiday isn't seen: its day gets hours, and that is said", () => {
  const { losing, idle, ...numbers } = effectOfCopy(pairs, rows, { ...scope, withPractice: false }, true);
  expect(numbers).toEqual({ days: 2, made: 2, removed: 4, kept: 0, holidays: 0, ignored: 1 });
  expect([losing.size, idle]).toEqual([1, 0]);
});

test("a day that only loses entries isn't counted among those that get some", () => {
  const some = [row("2027-01-04", {}), row("2027-02-03", {}), row("2027-02-04", {})];
  expect(effectOfCopy(pairs, some, scope, true)).toMatchObject({ days: 1, made: 1, removed: 2 });
  expect(effectOfCopy(pairs, some.slice(1), scope, true)).toMatchObject({ days: 0, made: 0, removed: 2 });
});

test("not replacing: nothing goes", () => {
  const { losing, idle, ...numbers } = effectOfCopy(pairs, rows, scope, false);
  expect(numbers).toEqual({ days: 1, made: 1, removed: 0, kept: 3, holidays: 1, ignored: 0 });
  expect([losing.size, idle]).toEqual([0, 1]);
});

test("clearing leaves holidays, other people and the days that the view hasn't", () => {
  const some = [...rows, row("2027-02-06", {})];
  const range = some.filter((one) => one.SchedDate >= "2027-02-01");
  expect(effectOfClear(range, "WorkWeek", scope)).toEqual({ removed: 4, days: 3, holidays: 1 });
});
