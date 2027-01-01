// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { dayAndTime, readTime, shortTime, timeAt } from "./times";

test("times stand as the practice wrote them", () => {
  const time = "2027-01-12T00:05:00-08:00";
  expect(dayAndTime(time)).toBe("1/12/2027 12:05 AM");
  expect(shortTime(time, "2027-01-12")).toBe("12:05 AM");
  expect(shortTime(time, "2027-01-13")).toBe("Yesterday");
  expect(shortTime(time, "2027-01-20")).toBe("Jan 12");
  expect(shortTime(time, "2028-01-20")).toBe("Jan 12, 2027");
  expect(shortTime(null, "2027-01-13")).toBe("");
});

test("what is sent has the practice's offset on that day", () => {
  const zone = "America/Los_Angeles";
  expect(timeAt("2027-01-12", 65, zone)).toBe("2027-01-12T01:05:00-08:00");
  expect(timeAt("2027-07-12", 20 * 60, zone)).toBe("2027-07-12T20:00:00-07:00");
  // The day on which the clocks change, before and after.
  expect(timeAt("2027-03-14", 60, zone)).toBe("2027-03-14T01:00:00-08:00");
  expect(timeAt("2027-03-14", 9 * 60, zone)).toBe("2027-03-14T09:00:00-07:00");
  expect(timeAt("2027-01-12", 0, "Asia/Kolkata")).toBe("2027-01-12T00:00:00+05:30");
});

test.each([
  ["8:55 AM", 535],
  ["855a", 535],
  ["12 am", 0],
  ["12:30 pm", 750],
  ["14:30", 870],
  ["1:00:00 PM", 780],
  ["13 pm", null],
  ["24:00", null],
  ["8:61", null],
  ["soon", null],
  ["", null],
])("%s", (text, minutes) => expect(readTime(text)).toBe(minutes));
