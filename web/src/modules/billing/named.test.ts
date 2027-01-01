// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { momentOf, momentShort, momentText } from "./moments";
import { named } from "./named";

const claim = (Num: number, Name?: string) => ({
  Kind: "Claim" as const,
  Num,
  Text: `Claim ${Num}`,
  ...(Name && { Name }),
});

test("a record's name takes the place of its number, and of no longer number", () => {
  expect(named("Claim 12 and Claim 123 wait.", [claim(12, "Ines"), claim(123, "Jon")])).toBe("Ines and Jon wait.");
  expect(named("Claim 1234", [claim(123, "Jon")])).toBe("Claim 1234");
});

test("a name that looks like another number isn't named again", () => {
  expect(named("Claim 1, Claim 2", [claim(1, "Claim 2"), claim(2, "Jon")])).toBe("Claim 2, Jon");
});

test("without a name the number stays", () => {
  expect(named("Claim 1", [claim(1)])).toBe("Claim 1");
  expect(named("Claim 1", undefined)).toBe("Claim 1");
});

test("a time is read as it is written, in the practice's zone", () => {
  const moment = momentOf("2027-01-04T00:05:00-08:00");
  expect(momentShort(moment, "2027-01-04")).toBe("12:05 AM");
  expect(momentShort(moment, "2027-01-05")).toBe(momentText(moment));
  expect(momentText(momentOf(null))).toBe("");
  const zoned = () => ({ day: "2027-01-03", minutes: 600 });
  expect(momentShort(momentOf("2027-01-04T08:00:00Z", zoned), "2027-01-03")).toBe("10:00 AM");
});
