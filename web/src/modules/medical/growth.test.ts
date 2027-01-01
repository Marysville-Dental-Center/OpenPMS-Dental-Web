// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ageAt } from "./growth";

test("an age has its birthday as a whole year, also for who was born on a leap day", () => {
  expect(ageAt("2015-03-14", "2020-03-14")).toBe(5);
  expect(ageAt("2015-03-14", "2020-03-13")).toBeCloseTo(4.997, 2);
  expect(ageAt("2016-02-29", "2017-03-01")).toBe(1);
  expect(ageAt("2016-02-29", "2017-02-28")).toBeLessThan(1);
});
