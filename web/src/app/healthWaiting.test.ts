// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type Answer, countWords, type HealthWaiting, waitsOf, waitsText } from "./healthWaiting";

const waiting = (...Allergies: Answer[]): HealthWaiting => ({
  Allergies: Allergies.length,
  Problems: 0,
  Medications: 0,
  Forms: [{ EFormNum: 1, Description: "Made-up form", DateTimeShown: null, Allergies, Problems: [], Medications: [] }],
});
const has =
  (...numbers: number[]) =>
  (one: Answer) =>
    numbers.includes(one.AllergyNum ?? 0);
const said = (of: HealthWaiting, ...numbers: number[]) => waitsText(waitsOf(of, "Allergies", has(...numbers)));

test("what the chart lacks, by name, each once", () => {
  const names = waiting(
    { Reason: "by_hand", Name: "Latex" },
    { Reason: "not_yet", Name: "Kiwi" },
    { Reason: "not_in_list", Name: " Latex " },
  );
  expect(said(names)).toEqual(["From a form, not in the chart yet: Latex, Kiwi"]);
  // A reason that came later than this page is never left out.
  expect(said(waiting({ Reason: "made_up_later", Name: "Latex" }))).toEqual([
    "From a form, not in the chart yet: Latex",
  ]);
});

test("what stands in the chart is only to be looked at; what was made inactive is not in it", () => {
  const other = waiting({ Reason: "not_in_list", Name: "Kiwi", AllergyNum: 7 });
  expect(said(other, 7)).toEqual(["From a form, to be looked at: Kiwi"]);
  expect(said(other)).toEqual(["From a form, not in the chart yet: Kiwi"]);
  const against = waiting(
    { Reason: "would_make_inactive", Name: "Codeine", AllergyNum: 8 },
    { Reason: "none_and_named" },
  );
  expect(said(against, 8)).toEqual([
    'From a form, to be looked at: Codeine (the form says no, the chart has it), "None", and others as well',
  ]);
});

test("an answer without a name is counted, and so is what comes without forms", () => {
  expect(said(waiting({ Reason: "other" }, { Reason: "by_hand", Name: "Latex" }))).toEqual([
    "From a form, not in the chart yet: Latex, 1 allergy without a name",
  ]);
  expect(said({ Allergies: 2, Problems: 0, Medications: 0 })).toEqual(["From a form, to be looked at: 2 allergies"]);
  expect(countWords({ Allergies: 1, Problems: 2, Medications: 0 })).toBe(
    "From a form, to be looked at: 1 allergy, 2 problems",
  );
  expect([countWords(null), countWords(undefined), countWords({ Allergies: 0, Problems: 0, Medications: 0 })]).toEqual([
    "",
    "",
    "",
  ]);
  expect(waitsOf(null, "Allergies", has())).toEqual({ missing: [], other: [] });
});
