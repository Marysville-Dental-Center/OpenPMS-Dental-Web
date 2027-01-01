// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { hintFor, isAlmostSame } from "./alike";

test.each([
  ["Samplicillin", "Samplicilin", true],
  ["Samplicillin", "Samplicillin V Example", true],
  ["Smaplicillin", "Samplicillin", true],
  ["Sample-drops", "Sample drops", true],
  ["Mádeup", "Madeup", true],
  ["latex", "Latex", false],
  ["Vitamin D", "Vitamin E", false],
  ["B6", "B12", false],
  ["Nuts", "Nets", false],
  ["Sample drops", "Made-up pills", false],
  ["Other", "Other thing", false],
])("%s and %s", (one, other, is) => {
  expect(isAlmostSame(one, other, false)).toBe(is);
  expect(isAlmostSame(other, one, false)).toBe(is);
});

test("the strength is no part of a medication's name, and a number is part of a problem's", () => {
  expect(isAlmostSame("Samplium 200", "Samplium 400 mg", true)).toBe(true);
  expect(isAlmostSame("Type 1 example", "Type 2 example", false)).toBe(false);
});

test("what is said of a name that is added", () => {
  const names = { active: ["Samplicillin"], stopped: ["Latex"], listed: ["Made-up pills"], isMedication: false };
  expect(hintFor("Samplicilin", names)).toBe('Looks almost like "Samplicillin", which the patient has.');
  expect(hintFor("latex", names)).toBe("The patient has it as inactive.");
  expect(hintFor("Madeup pill", names)).toBe('Looks almost like "Made-up pills" in the list.');
  expect(hintFor("Dust", names)).toBe("");
});
