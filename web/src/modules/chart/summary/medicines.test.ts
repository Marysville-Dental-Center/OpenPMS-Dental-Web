// SPDX-License-Identifier: AGPL-3.0-or-later
// The same cases as the tests of the Windows app (DocumentDraftTests.cs).
import { expect, test } from "vitest";
import { Medicines } from "./medicines";
import { sentencesIn } from "./sentences";

const check = new Medicines();
const found = (text: string) => check.all(text).map((one) => one.text);

test.each([
  [
    "Rinse with 0.12% chlorhexidine, 15 ml. Take one to two pills of 500mg.",
    "0.12%|chlorhexidine|15 ml|one to two pills|500mg",
  ],
  [
    "Take eight hundred milligrams of ibuprofen three times a day.",
    "eight hundred milligrams|ibuprofen|three times a day",
  ],
  ["Take one (1) tablet q6h for 3 days, or ibuprofen 800.", "one (1) tablet|q6h|3 days|ibuprofen|800"],
  ["Take half a tablet twice a day. Every 8 hours at most.", "half a tablet|twice a day|Every 8 hours"],
  ["Take the antibiotic until it is gone. Use .5 mg at bedtime.", "antibiotic|until it is gone|.5 mg|at bedtime"],
  ["Amoxicillin 500 mg t.i.d. \u00D7 7 days.", "Amoxicillin|500 mg|t.i.d|7 days"],
  [
    "Bite on gauze for 30 to 45 minutes. Rinse 3 times a day with warm salt water, brush for 2 minutes, wear the guard at night. Call 555-0142. Tooth 14, grade 2. Medicine your physician gave you: go on as before.",
    "",
  ],
  [
    "Take it easy for 2 days. It can take 2 weeks to heal. The stitches are taken out in 7 days. Take small bites for a week.",
    "",
  ],
  ["Zorvolex is for later, or two tablets of moxicillin.", "two tablets|moxicillin"],
])("%s", (text, expected) => {
  expect(found(text).join("|")).toBe(expected);
});

test("the practice's own names count, but not their plain words", () => {
  expect(
    new Medicines(["Zorvolex 35mg capsules"]).all("Zorvolex helps. Your capsules are ready.").map((one) => one.text),
  ).toEqual(["Zorvolex"]);
});

test("in the summary only what isn't said so in the notes", () => {
  const notes = "Ibuprofen 400 mg every 6 hours as needed.\nAllergies:\nPenicillin\n\nPlan: rest.";
  const unsaid = (text: string) => check.unsaid(text, notes).map((one) => one.text);
  expect(unsaid("Take ibuprofen, four hundred milligrams, every six hours.")).toEqual([]);
  expect(unsaid("Take ibuprofen 800 mg.")).toEqual(["ibuprofen", "800 mg"]);
  expect(unsaid("Do not take ibuprofen.")).toEqual(["ibuprofen"]);
  // What is listed as an allergy is no medicine to take.
  expect(unsaid("Your penicillin is at the pharmacy.")).toEqual(["penicillin"]);
});

test("a text of nothing but numbers is read in a moment", () => {
  for (const word of ["1 ", "one ", "a ", "take ", "ibuprofen ", "1 to ", "every ", "(1) ", "until x ", "1-"]) {
    const text = word.repeat(Math.floor(20_000 / word.length));
    const began = performance.now();
    check.unsaid(text, text);
    expect(performance.now() - began, word).toBeLessThan(5000);
  }
}, 60_000);

test("sentences", () => {
  const split = (text: string) => sentencesIn(text).map(({ start, length }) => text.slice(start, start + length));
  expect(split("Dr. Example saw you at 9 a.m. today. Rest!  Call us.\nOne more")).toEqual([
    "Dr. Example saw you at 9 a.m. today.",
    "Rest!",
    "Call us.",
    "One more",
  ]);
  expect(split("Tooth 3.5 mm. and so on")).toEqual(["Tooth 3.5 mm. and so on"]);
});
