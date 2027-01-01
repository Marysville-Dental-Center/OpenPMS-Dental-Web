// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { momentOf, momentShort, momentText } from "./moments";

test("a time is read as it is written, in the practice's zone", () => {
  const moment = momentOf("2027-01-04T00:05:00-08:00");
  expect(momentShort(moment, "2027-01-04")).toBe("12:05 AM");
  expect(momentShort(moment, "2027-01-05")).toBe(momentText(moment));
  expect(momentText(momentOf(null))).toBe("");
  const zoned = () => ({ day: "2027-01-03", minutes: 600 });
  expect(momentShort(momentOf("2027-01-04T08:00:00Z", zoned), "2027-01-03")).toBe("10:00 AM");
});
