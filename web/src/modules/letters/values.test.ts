// SPDX-License-Identifier: AGPL-3.0-or-later
// The facts of the API as the words of a letter, and a label on which nothing is cut off.
import { expect, test } from "vitest";
import type { Filled } from "../../app/sheets/drawing";
import { fitted } from "./fit";
import { ageText, nameInTemplate, wordsOf } from "./values";

const lists = {
  Defs: [
    { DefNum: 5, Category: "BillingTypes", ItemName: "Standard" },
    { DefNum: 5, Category: "ImageCats", ItemName: "Another list" },
  ],
  Providers: [{ ProvNum: 1, Abbr: "EXAM" }],
  FeeScheds: [{ FeeSchedNum: 3, Description: "Sample fees" }],
} as never;
const clock = { today: "2026-12-31", inPractice: () => ({ day: "2027-01-12", minutes: 540 }) };
const word = (FieldName: string, Value: string | number | boolean | null) =>
  wordsOf({ FieldName, Value }, lists, clock);

test.each([
  ["LName", "Demo", "Demo"],
  ["Salutation", null, ""],
  ["Birthdate", "1984-04-03", "4/3/1984"],
  ["Birthdate", "0001-01-01", ""],
  ["DateRecallDue", "2027-02-01", "2/1/2027"],
  ["NextSchedAppt", "2027-01-12T17:00:00Z", "9:00 AM   1/12/2027"],
  ["Age", "1984-04-03", "42"],
  ["EstBalance", 12.5, "12.5"],
  ["BalTotal", 12.5, "12.50"],
  ["BillingType", 5, "Standard"],
  ["PriProv", 1, "EXAM"],
  ["SecProv", 0, ""],
  ["FeeSched", 3, "Sample fees"],
  ["referral.NotPerson", false, "False"],
  ["referral.LName", "Pattern", "Pattern"],
] as const)("%s %s is written %s", (name, value, text) => expect(word(name, value)).toBe(text));

test("the age of a child has its months", () => {
  expect(ageText("2020-10-31", "2026-12-31")).toBe("6y 2m");
  expect(ageText("2020-01-31", "2026-12-30")).toBe("6y 10m");
  expect(ageText("2008-12-31", "2026-12-31")).toBe("18");
  expect(ageText("2027-01-01", "2026-12-31")).toBe("");
});
test("a field of the referral has its own name in a template", () => {
  expect(nameInTemplate("referral.LName")).toBe("RefLName");
  expect(nameInTemplate("LName")).toBe("LName");
});

const label = (FieldValue: string): Filled =>
  ({
    Sheet: { FontSize: 12 },
    Fields: [{ FieldType: "OutputText", FieldValue, FontSize: 12, Width: 300, Height: 19, GrowthBehavior: "None" }],
  }) as unknown as Filled;
test("a name that is too long for its label is written smaller, and then on another line", () => {
  const short = label("Ines Demo");
  expect(fitted(short).Fields[0]).toBe(short.Fields[0]);
  const long = fitted(label("Maximiliana-Theodora Featherstone of Sampletown")).Fields[0];
  expect(long?.GrowthBehavior).toBe("None");
  expect(long?.FontSize).toBeLessThan(12);
  expect(long?.FontSize).toBeGreaterThan(7);
  const longest = fitted(label("Maximiliana-Theodora Featherstone of Sampletown ".repeat(3))).Fields[0];
  expect(longest).toMatchObject({ FontSize: 7, GrowthBehavior: "DownLocal" });
});
