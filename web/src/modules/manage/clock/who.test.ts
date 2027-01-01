// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { scheduleOf } from "./who";

test("the schedule of an employee is also that of the provider who their user is", () => {
  const users = [
    { EmployeeNum: 5, ProvNum: 91 },
    { EmployeeNum: 5, ProvNum: 91 },
    { EmployeeNum: 6, ProvNum: null },
    { EmployeeNum: null, ProvNum: 92 },
  ] as unknown as Parameters<typeof scheduleOf>[1];
  expect(scheduleOf([5, 6], users)).toBe("/appointments/schedules?employees=5,6&providers=91");
  // Nobody's hours beside theirs: the page would show all providers if it weren't said.
  expect(scheduleOf([6], users)).toBe("/appointments/schedules?employees=6&providers=");
  expect(scheduleOf([], users)).toBe("/appointments/schedules");
});
