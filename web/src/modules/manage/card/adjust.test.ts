// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { bodyOf, clashOf, type Fields, faultsOf, fieldsOf, newFields } from "./adjust";

const look = { isDecimal: false, withSeconds: false };
const timeAt = (day: string, minutes: number) => `${day} ${minutes}`;
const fresh = newFields({ day: "2027-01-12", minutes: 552 });
const body = (mine: Partial<Fields>) => bodyOf({ ...fresh, ...mine }, null, { look, timeAt });
const zero = "00:00:00";

test("each kind has its hours in their place", () => {
  expect(body({ hours: "-1:30" })).toMatchObject({
    RegHours: "-01:30:00",
    OTimeHours: zero,
    PtoHours: zero,
    PtoDefNum: null,
  });
  expect(body({ hours: "2", isOvertime: true })).toMatchObject({ RegHours: "-02:00:00", OTimeHours: "02:00:00" });
  expect(body({ hours: "8", pto: 8801 })).toMatchObject({ RegHours: zero, PtoHours: "08:00:00", PtoDefNum: 8801 });
  expect(body({ hours: "4", isLeave: true })).toMatchObject({ RegHours: "04:00:00", IsUnpaidProtectedLeave: true });
});

test("hours and a time that nobody has changed stay as they are stored", () => {
  const row = {
    TimeAdjustNum: 9,
    TimeEntry: "2027-01-12T09:12:44-08:00",
    RegHours: "-01:30:20",
    OTimeHours: "01:30:20",
    PtoHours: zero,
    PtoDefNum: null,
    Note: "",
  };
  const mine = { ...fieldsOf(row, look), note: "Agreed" };
  expect(mine).toMatchObject({ hours: "1:30", isOvertime: true });
  const sent = bodyOf(mine, row, { look, timeAt });
  expect(sent).toMatchObject({ RegHours: "-01:30:20", OTimeHours: "01:30:20", Note: "Agreed" });
  expect(sent).not.toHaveProperty("TimeEntry");
});

test("what can't go together is said", () => {
  expect(faultsOf({ ...fresh, hours: "" }).hours).toBe("Please enter valid Hours and Minutes.");
  expect(faultsOf({ ...fresh, hours: "1", isOvertime: true, pto: 1 }).pto).toContain("PTO Type set to 'None'");
  expect(clashOf({ ...fresh, isLeave: true, isAuto: true })).toContain("automatically entered");
  expect(clashOf({ ...fresh, isLeave: true, isOvertime: true })).toContain("marked as overtime");
  expect(clashOf(fresh)).toBeNull();
});
