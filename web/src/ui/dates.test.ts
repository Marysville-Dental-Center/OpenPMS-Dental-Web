// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { addDays, addMonths, longDate, readDate, shortDate, weekday } from "./dates";

const today = "2026-12-31";

test.each([
  // as the Windows app's date box takes them
  ["0112", "2026-01-12"],
  ["011227", "2027-01-12"],
  ["01122027", "2027-01-12"],
  ["1/12", "2026-01-12"],
  ["1/12/27", "2027-01-12"],
  ["1/12/2027", "2027-01-12"],
  ["1-12-2027", "2027-01-12"],
  [" 2/29/2028 ", "2028-02-29"],
  ["3/4/49", "2049-03-04"],
  ["3/4/50", "1950-03-04"],
  ["2027-01-12", "2027-01-12"],
  ["Jan 12, 2027", "2027-01-12"],
  ["12 january 2027", "2027-01-12"],
  ["Sep 3", "2026-09-03"],
  ["1/2027", "2027-01-01"],
])("%s is read as %s", (typed, day) => {
  expect(readDate(typed, today)).toEqual({ value: day, fault: null });
});

test("nothing typed is no date and no fault", () => {
  expect(readDate("  ", today)).toEqual({ value: null, fault: null });
});

test.each(["2/30/2027", "13/1/2027", "112", "0", "abc", "1/2/3/4", "1//", "99999999", "1/12/x"])(
  "%s is no date",
  (typed) => {
    expect(readDate(typed, today)).toEqual({ value: null, fault: "Invalid date." });
  },
);

test.each(["1/1/1879", "1/1/2101"])("%s is too far away", (typed) => {
  expect(readDate(typed, today).fault).toBe("Valid dates between 1880 and 2100");
});

test("days and months are counted over the ends of months and years, and over the change of the clocks", () => {
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(addDays("2027-03-14", 1)).toBe("2027-03-15");
  expect(addDays("2027-11-07", -1)).toBe("2027-11-06");
  expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
  expect(addMonths("2027-01-31", -2)).toBe("2026-11-30");
  expect(weekday("2027-01-12")).toBe(2);
});

test("days are written as in the Windows app", () => {
  expect(shortDate("2027-01-02")).toBe("01/02/2027");
  expect(shortDate(null)).toBe("");
  expect(longDate("2027-01-12")).toBe("Tuesday, January 12, 2027");
});
