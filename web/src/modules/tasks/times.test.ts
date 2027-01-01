// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { dayAndTime, shortTime } from "./times";

test("times stand as the practice wrote them", () => {
  const time = "2027-01-12T00:05:00-08:00";
  expect(dayAndTime(time)).toBe("01/12/2027 12:05 AM");
  expect(shortTime(time, "2027-01-12")).toBe("12:05 AM");
  expect(shortTime(time, "2027-01-13")).toBe("Yesterday");
  expect(shortTime(time, "2027-01-20")).toBe("Jan 12");
  expect(shortTime(time, "2028-01-20")).toBe("Jan 12, 2027");
  expect(shortTime(null, "2027-01-13")).toBe("");
});
