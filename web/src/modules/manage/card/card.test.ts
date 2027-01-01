// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type Card, type EventRow, momentText, rowsOf, totalsOf } from "./card";
import { secondsOf } from "./hours";

const at = (day: string, time: string) => `2027-01-${day}T${time}-08:00`;
const event = (ClockEventNum: number, day: string, from: string, to: string | null, more: Partial<EventRow> = {}) =>
  ({
    ClockEventNum,
    TimeDisplayed1: at(day, from),
    TimeEntered1: at(day, from),
    TimeDisplayed2: to && at(day, to),
    TimeEntered2: to && at(day, to),
    ClockStatus: "Home",
    OTimeHours: "-01:00:00",
    OTimeAuto: "00:00:00",
    Adjust: "00:00:00",
    AdjustAuto: "00:00:00",
    AdjustIsOverridden: false,
    Rate2Hours: "-01:00:00",
    Rate2Auto: "00:00:00",
    Rate3Hours: "-01:00:00",
    Rate3Auto: "00:00:00",
    ...more,
  }) as EventRow;
const sums = (Day: string | null, Regular: string, more = {}) => ({
  Date: Day && `2027-01-${Day}`,
  Worked: Regular,
  Breaks: "00:00:00",
  Regular,
  Overtime: "00:00:00",
  Rate2: "00:00:00",
  Rate3: "00:00:00",
  Pto: "00:00:00",
  Adjust: "00:00:00",
  ProtectedLeave: "00:00:00",
  ...more,
});
const card = (more: Partial<Card>): Card => ({
  EmployeeNum: 1,
  // A Wednesday: its week began before the period.
  DateStart: "2027-01-06",
  DateEnd: "2027-01-19",
  ClockEvents: [],
  TimeAdjusts: [],
  Days: [],
  Totals: sums(null, "00:00:00"),
  WeekBefore: "10:00:00",
  ...more,
});
const shown = (of: Card, how = { isBreaks: false, firstDay: 0 }) =>
  rowsOf(of, how).map((row) => [row.key, row.isFirst, row.dayHours, row.weekHours]);
const hour = 3600;

test("the day stands in the last row of a day, the week in the last of a week, with what came before the period", () => {
  const days = card({
    ClockEvents: [
      event(3, "11", "08:00:00", "12:00:00"),
      event(2, "06", "13:00:00", "17:00:00"),
      event(1, "06", "08:00:00", "12:00:00"),
    ],
    Days: [sums("06", "08:00:00"), sums("11", "04:00:00")],
  });
  expect(shown(days)).toEqual([
    ["event 1", true, null, null],
    ["event 2", false, 8 * hour, 18 * hour],
    ["event 3", true, 4 * hour, 4 * hour],
  ]);
});

test("when nothing was clocked in the first week, what came before it isn't added to a later one", () => {
  const days = card({ ClockEvents: [event(3, "11", "08:00:00", "12:00:00")], Days: [sums("11", "04:00:00")] });
  expect(shown(days)[0]?.[3]).toBe(4 * hour);
});

test("the practice says on which day a week begins", () => {
  const days = card({
    WeekBefore: "00:00:00",
    ClockEvents: [event(1, "08", "08:00:00", "12:00:00"), event(2, "09", "08:00:00", "12:00:00")],
    Days: [sums("08", "04:00:00"), sums("09", "04:00:00")],
  });
  // January 9 is a Saturday.
  expect(shown(days).map((row) => row[3])).toEqual([null, 8 * hour]);
  expect(shown(days, { isBreaks: false, firstDay: 6 }).map((row) => row[3])).toEqual([4 * hour, 4 * hour]);
});

test("hours by hand go before those that were worked out", () => {
  const [row] = rowsOf(
    card({
      ClockEvents: [
        event(1, "06", "08:00:00", "12:00:00", {
          OTimeAuto: "01:00:00",
          OTimeHours: "00:00:00",
          Rate2Auto: "02:00:00",
          Adjust: "-00:15:00",
          AdjustIsOverridden: true,
        }),
      ],
    }),
    { isBreaks: false, firstDay: 0 },
  );
  expect(row).toMatchObject({
    overtime: { seconds: 0, isByHand: true },
    rate2: { seconds: 2 * hour, isByHand: false },
    adjustment: { seconds: -900, isByHand: true },
  });
});

test("the kinds of adjustments, each in its column", () => {
  const adjust = (TimeAdjustNum: number, more: object) => ({
    TimeAdjustNum,
    TimeEntry: at("07", `1${TimeAdjustNum}:00:00`),
    RegHours: "00:00:00",
    OTimeHours: "00:00:00",
    PtoHours: "00:00:00",
    ...more,
  });
  const rows = rowsOf(
    card({
      TimeAdjusts: [
        adjust(1, { RegHours: "-02:00:00", OTimeHours: "02:00:00" }),
        adjust(2, { PtoDefNum: 8801, PtoHours: "08:00:00" }),
        adjust(3, { RegHours: "04:00:00", IsUnpaidProtectedLeave: true }),
      ],
    }),
    { isBreaks: false, firstDay: 0 },
  );
  expect(rows.map((row) => [row.adjustment?.seconds, row.overtime?.seconds, row.pto, row.leave])).toEqual([
    [-2 * hour, 2 * hour, 0, null],
    [undefined, 0, 8 * hour, null],
    [undefined, 0, 0, 4 * hour],
  ]);
});

test("breaks stand by themselves, without adjustments and weeks", () => {
  const of = card({
    ClockEvents: [
      event(1, "06", "08:00:00", "12:00:00"),
      event(2, "06", "10:00:00", "10:40:00", { ClockStatus: "Break", AdjustAuto: "-00:10:00" }),
    ],
    Totals: sums(null, "04:00:00", { Breaks: "00:40:00" }),
  });
  const rows = rowsOf(of, { isBreaks: true, firstDay: 0 });
  expect(rows.map((row) => [row.key, row.dayHours, row.weekHours])).toEqual([["event 2", 1800, null]]);
  expect(totalsOf(of, rows, true)).toMatchObject({ total: 2400, adjustment: -600, day: 1800 });
});

test("the totals of the period are the API's", () => {
  const Totals = sums(null, "68:00:00", { Worked: "70:30:00", Overtime: "02:30:00", Pto: "08:00:00" });
  expect(totalsOf(card({ Totals }), [], false)).toMatchObject({
    total: secondsOf("70:30:00"),
    overtime: secondsOf("02:30:00"),
    pto: 8 * hour,
    day: 68 * hour,
  });
});

test("a second time on a later day has its date", () => {
  expect(momentText(at("07", "01:05:09"), false, at("06", "22:00:00"))).toBe("1:05 AM 01/07/2027");
  expect(momentText(at("06", "17:05:09"), true, at("06", "08:00:00"))).toBe("5:05:09 PM");
});
