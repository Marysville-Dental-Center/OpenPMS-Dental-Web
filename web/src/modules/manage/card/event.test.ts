// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { timeAt as timeIn } from "../../../app/clock";
import type { EventRow } from "./card";
import { changesFor, type Fields, faultsOf, fieldsOf, spansFor } from "./event";

const timeAt = (day: string, minutes: number) => timeIn(day, minutes, "America/Los_Angeles");
const look = { isDecimal: false, withSeconds: false };
const stored: EventRow = {
  ClockEventNum: 1,
  TimeEntered1: "2027-01-12T09:04:11-08:00",
  TimeDisplayed1: "2027-01-12T07:45:30-08:00",
  TimeEntered2: "2027-01-12T12:00:20-08:00",
  TimeDisplayed2: "2027-01-12T12:00:20-08:00",
  ClockStatus: "Lunch",
  Note: "",
  OTimeHours: "-01:00:00",
  OTimeAuto: "00:30:00",
  Adjust: "00:00:00",
  AdjustAuto: "00:00:00",
  AdjustIsOverridden: false,
  Rate2Hours: "-01:00:00",
  Rate2Auto: "00:00:00",
  Rate3Hours: "-01:00:00",
  Rate3Auto: "00:00:00",
  ClinicNum: null,
};
const before = fieldsOf(stored, look);
const changes = (mine: Partial<Fields>, of = stored) =>
  changesFor(of, { ...fieldsOf(of, look), ...mine }, { look, timeAt });
const faults = (mine: Partial<Fields>, isBreak = false) =>
  faultsOf({ ...before, ...mine }, { isBreak, today: "2027-01-12", entered2: stored.TimeEntered2 ?? null });
const none = { day: null, minutes: null };

test("only what is different is sent, and a time that stands as it was keeps its seconds", () => {
  expect(changes({})).toEqual({});
  expect(changes({ note: "Forgot" })).toEqual({ Note: "Forgot" });
  expect(changes({ first: { day: "2027-01-12", minutes: 470 } })).toEqual({
    TimeDisplayed1: "2027-01-12T07:50:00-08:00",
  });
  expect(changes({ second: none, isCleared: true })).toEqual({ TimeDisplayed2: null });
});

test("hours by hand: entered, zero, and taken away again", () => {
  expect(changes({ overtime: "1:15" })).toEqual({ OTimeHours: "01:15:00" });
  expect(changes({ overtime: "0" })).toEqual({ OTimeHours: "00:00:00" });
  // An hour less is no sign for "nothing entered" here.
  expect(changes({ adjust: "-1" })).toEqual({ AdjustIsOverridden: true, Adjust: "-01:00:00" });
  const byHand = { ...stored, AdjustIsOverridden: true, Adjust: "00:10:00", Rate2Hours: "02:00:00" };
  expect(fieldsOf(byHand, look)).toMatchObject({ adjust: "0:10", rate2: "2:00", rate3: "", overtime: "" });
  expect(changes({ adjust: "", rate2: "" }, byHand)).toEqual({
    AdjustIsOverridden: false,
    Adjust: "00:00:00",
    Rate2Hours: "-01:00:00",
  });
});

test("a span that becomes a break loses its hours by hand", () => {
  const byHand = { ...stored, OTimeHours: "01:00:00" };
  expect(changes({ status: "Break" }, byHand)).toEqual({ ClockStatus: "Break", OTimeHours: "-01:00:00" });
});

test("what is plainly wrong is said at its field, in the words of the Windows app", () => {
  expect(faults({})).toEqual({});
  expect(faults({ first: none }).first).toBe("Please enter a valid clock-in date and time.");
  expect(faults({ first: none }, true).first).toBe("Please enter a valid clock-out date and time.");
  expect(faults({ first: { day: "2027-01-13", minutes: 1 } }).first).toBe("Clock-in date cannot be a future date.");
  expect(faults({ second: { day: "2027-01-12", minutes: 400 } }).second).toBe(
    "Clock out time cannot be earlier than clock in time.",
  );
  expect(faults({ second: none }).second).toContain("use the Clear button");
  expect(faults({ second: none, isCleared: true })).toEqual({});
  expect(faults({ second: none, isCleared: true, overtime: "1" }).overtime).toContain("while clocked in");
  expect(faults({ overtime: "-1" }).overtime).toBe("Overtime must be positive.");
  expect(faults({ rate3: "x" }).rate3).toBe("Please enter valid Rate 3 hours.");
});

test("the sums beside the fields follow what is typed", () => {
  expect(spansFor(stored, before, { look, timeAt })).toMatchObject({ clocked: 15_290, total: 15_290, regular: 13_490 });
  const typed = { ...before, adjust: "-0:10", overtime: "0", rate2: "1" };
  expect(spansFor(stored, typed, { look, timeAt })).toMatchObject({ total: 14_690, regular: 14_690, rate1: 11_090 });
  expect(spansFor(stored, { ...before, second: none }, { look, timeAt })).toMatchObject({ clocked: null, total: null });
});
