// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type Block, blockOf, faultOf, forPeople, holidayFault, itemOf, noBlock, spanText } from "./blocks";

const timed = (start: number | null, stop: number | null): Block => ({ ...noBlock, times: { start, stop } });

test("times as short as they can be read", () => {
  expect(spanText(480, 1020)).toBe("8 – 5");
  expect(spanText(510, 720)).toBe("8:30 – 12");
});

test("what a block lacks, in the words of the window", () => {
  expect(faultOf(timed(480, 480))).toBe("Stop time must be later than start time.");
  expect(faultOf(timed(480, null))).toBe("Enter both times.");
  expect(faultOf({ ...noBlock, Note: " " })).toBe("Please enter a note first.");
  expect(faultOf({ ...noBlock, isHoliday: true })).toBeNull();
});

test("one holiday a day: for the practice or for a clinic, never both", () => {
  const off = (ClinicNum: number | null): Block => ({ ...noBlock, isHoliday: true, ClinicNum });
  expect(holidayFault({ a: off(3) }, 4)).toBeNull();
  expect(holidayFault({ a: off(3) }, 3)).toMatch(/already a Holiday/);
  expect(holidayFault({ a: off(3) }, null)).toMatch(/already/);
  expect(holidayFault({ a: off(null) }, 3)).toMatch(/already/);
  expect(holidayFault({ a: off(null) }, null, "a")).toBeNull();
  expect(holidayFault({ a: null }, null)).toBeNull();
});

test("a block comes back as it was read, and a new one has no number", () => {
  const stored = {
    ScheduleNum: 7,
    SchedType: "Provider" as const,
    ProvNum: 1,
    StartTime: "08:30:00",
    StopTime: "17:00:00",
    Status: "Open" as const,
    Note: "x",
    OperatoryNums: [2],
  };
  expect(itemOf(blockOf(stored))).toEqual({ ...stored, EmployeeNum: null, ClinicNum: null });
  const [one, other] = forPeople(timed(480, 1020), [1], [11]);
  expect(one && itemOf(one)).not.toHaveProperty("ScheduleNum");
  expect(other).toMatchObject({ SchedType: "Employee", EmployeeNum: 11, ProvNum: null });
});
