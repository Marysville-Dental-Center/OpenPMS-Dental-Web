// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { closedFor, closedText, type Period, periodFor } from "./periods";

const period = (PayPeriodNum: number, DateStart: string, DateStop: string): Period => ({
  PayPeriodNum,
  DateStart,
  DateStop,
  DatePaycheck: null,
});
const all = [period(3, "2027-01-17", "2027-01-30"), period(1, "2026-12-20", "2027-01-02")];

test("the period of a day, else the last before it, else the first after it", () => {
  expect(periodFor(all, "2027-01-20")?.PayPeriodNum).toBe(3);
  expect(periodFor(all, "2027-01-10")?.PayPeriodNum).toBe(1);
  expect(periodFor(all, "2026-01-10")?.PayPeriodNum).toBe(1);
  expect(periodFor([], "2027-01-10")).toBeUndefined();
});

const closed = (on: string[], { isOwn = true, isCurrent = true } = {}) =>
  closedFor({
    isOwn,
    isCurrent,
    Prefs: on.map((PrefName) => ({ PrefName, ValueString: "1" })) as never,
    missing: (needs) => ({ needs }),
  });

test("who may change a time card", () => {
  const [security, own, past] = [
    "TimecardSecurityEnabled",
    "TimecardUsersDontEditOwnCard",
    "TimecardUsersCantEditPastPayPeriods",
  ];
  expect(closed([], { isOwn: false })).toEqual({ needs: "TimecardsEditAll" });
  // The other two count only with the first.
  expect(closed([own, past], { isCurrent: false })).toEqual({});
  expect(closed([security, own]).why).toContain("modify your time card");
  expect(closed([security, past])).toEqual({});
  expect(closed([security, past], { isCurrent: false }).why).toContain("past pay periods");
});

test("the line about it names the period that is open", () => {
  const why = "You do not have permission to modify your past pay periods.";
  expect(closedText({ why }, all[0], "2027-01-20")).toBe(
    "You can only modify your time card for the pay period starting on 01/17/2027.",
  );
  expect(closedText({}, all[0], "2027-01-20")).toBeNull();
});
