// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { dollars, readMoney, showMoney, toCents } from "./money";

test.each([
  ["1240", 124000],
  ["1,240.50", 124050],
  [".5", 50],
  ["20.", 2000],
  ["-86", -8600],
  ["$20", 2000],
  ["-$20.10", -2010],
  ["0", 0],
  ["-0", 0],
])("%s is %i cents", (typed, cents) => {
  expect(readMoney(typed)).toEqual({ value: cents, fault: null });
});

test.each(["a", "1,24", "1.2.3", "--5", "-", ".", "1e5"])("%s is no amount", (typed) => {
  expect(readMoney(typed).fault).toBe("Must be a number. No letters or symbols allowed");
});

test("half cents and endless numbers are refused, not rounded", () => {
  expect(readMoney("1.005").fault).toBe("No more than two digits after the point");
  expect(readMoney("99999999999999999999").fault).toBe("Too large");
});

test("amounts are shown with two digits", () => {
  expect(showMoney(124000)).toBe("1,240.00");
  expect(showMoney(-8600)).toBe("-86.00");
  expect(showMoney(null)).toBe("");
  expect(toCents(1.15)).toBe(115);
  expect(toCents(-0.29)).toBe(-29);
});

test("minus zero is zero", () => {
  expect(Object.is(toCents(-0), 0)).toBe(true);
  expect(Object.is(toCents(-0.001), 0)).toBe(true);
  expect(showMoney(-0)).toBe("0.00");
  expect(dollars(-0)).toBe("$0.00");
  expect(dollars(-0.001)).toBe("$0.00");
  expect(dollars(-86)).toBe("-$86.00");
});
