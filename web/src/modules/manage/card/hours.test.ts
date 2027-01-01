// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { hoursText, readHours, secondsOf, toHms, twoPlaces, typedOr } from "./hours";

const colon = { isDecimal: false, withSeconds: false };
const decimal = { isDecimal: true, withSeconds: false };

test("hours as the API writes them, and back", () => {
  for (const text of ["00:00:00", "-01:30:00", "70:30:15", "123:00:01"]) expect(toHms(secondsOf(text))).toBe(text);
  expect(secondsOf(null)).toBe(0);
});

test("hours as the Windows app shows them: cut and not rounded, and nothing for zero but in a total", () => {
  expect(hoursText(5459, colon)).toBe("1:30");
  expect(hoursText(5459, { ...colon, withSeconds: true })).toBe("1:30:59");
  expect(hoursText(-1800, colon)).toBe("-0:30");
  expect(hoursText(252_000, colon)).toBe("70:00");
  expect(hoursText(0, colon)).toBe("");
  expect(hoursText(0, colon, true)).toBe("0:00");
  expect(hoursText(5400, decimal)).toBe("1.50");
  expect(hoursText(0, decimal, true)).toBe("0.00");
  expect(hoursText(-5, decimal)).toBe("0.00");
});

test.each([
  ["1:30", 5400],
  ["1:30:15", 5415],
  ["25:00", 90_000],
  ["1.5", 5400],
  [".5", 1800],
  ["-2", -7200],
  ["-0:30", -1800],
  ["0", 0],
  ["", null],
  ["1:", undefined],
  ["1:75", undefined],
  ["soon", undefined],
  ["-", undefined],
  [".", undefined],
])("typed %s", (typed, seconds) => {
  expect(readHours(typed)).toBe(seconds);
});

test("hours that nobody has changed keep their seconds", () => {
  expect(typedOr("1:30", 5459, colon)).toBe(5459);
  expect(typedOr("1:31", 5459, colon)).toBe(5460);
});

test("two decimals, half of one upward", () => {
  expect([1.005, 8, 0.004, -0.001, -1.255, 70.49999999999].map(twoPlaces)).toEqual([
    "1.01",
    "8.00",
    "0.00",
    "0.00",
    "-1.26",
    "70.50",
  ]);
});
