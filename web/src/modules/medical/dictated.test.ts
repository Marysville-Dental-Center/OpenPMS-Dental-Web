// SPDX-License-Identifier: AGPL-3.0-or-later
// A machine heard it, so each rule here is there to keep something wrong out of the chart.
import { expect, test } from "vitest";
import { type ByKind, contradicted, type InChart, inChart, isLike, type Kind, type Line, likeOnes, linesOf, type Listed, namesIn } from "./dictated";

const list = (...names: string[]): Listed[] => names.map((text, at) => ({ value: at + 1, text }));
const listed: ByKind<Listed> = {
  Allergy: [...list("Penicillin", "Latex", "Sulfa drugs"), { value: 9, text: "Other" }],
  Medication: list("Hydralazine", "Hydroxyzine", "Tylenol", "Tylenol with codeine", "Lisinopril 10 mg"),
  Condition: list("Asthma", "Diabetes", "High blood pressure"),
};
const has = (number: number | null, name: string, isActive = true): InChart => ({ number, name, isActive });
const empty: ByKind<InChart> = { Allergy: [], Medication: [], Condition: [] };
const lines = (Kind: Kind, Text: string, more = {}): readonly Line[] =>
  linesOf({ Flags: [{ Kind, Text, Question: null, Verified: true, ...more }] }, listed);
const line = (...given: Parameters<typeof lines>): Line => lines(...given)[0] as Line;

test("a line has all that was said, and an entry of the list only when its whole name was said", () => {
  const text = "Takes lisinopril 10 mg, one tablet each morning with food";
  expect(line("Medication", text)).toMatchObject({ text, number: 5, said: "is", mark: null });
  // Without its strength it is another name: a person looks for it.
  expect(line("Medication", "Takes lisinopril each morning").number).toBeNull();
  expect(line("Medication", "Takes hydroxyzeen").number).toBeNull();
  // A part of another strength or of another drug is not the one in the list.
  expect(line("Medication", "Lisinopril 10 mg-hydrochlorothiazide").number).toBeNull();
  const ofTwelve = [{ value: 8, text: "Made-up 12" }];
  expect(namesIn("Made-up 12.5 mg", ofTwelve)).toEqual([]);
  expect(namesIn("Made-up 12 mg", ofTwelve)).toEqual(ofTwelve);
  expect(line("Allergy", "Penicillins").number).toBeNull();
  expect(line("Allergy", "Something other").number).toBeNull();
});

test("of two names that begin alike the longer one counts, and two that were said are two lines", () => {
  expect(namesIn("Tylenol with codeine at night", listed.Medication).map(({ text }) => text)).toEqual([
    "Tylenol with codeine",
  ]);
  // Also where the list has only the shorter one.
  const short = list("Tylenol");
  expect(namesIn("Tylenol with codeine at night", short)).toEqual([]);
  expect(namesIn("Tylenol PM", short)).toEqual([]);
  expect(namesIn("Tylenol with food", short)).toEqual(short);
  const text = "Allergic to latex and penicillin, rash both times";
  expect(lines("Allergy", text).map((one) => [one.number, one.text])).toEqual([
    [2, text],
    [1, text],
  ]);
});

test.each([
  "No known drug allergies",
  "Denies any allergy to penicillin",
  "Is not allergic to latex",
  "Stopped penicillin last year",
  "Used to react to latex",
  "Outgrew the penicillin allergy",
  "NKDA",
  "Doesn’t react to latex",
])("said with a no, or as over: %s", (text) => {
  expect(line("Allergy", text)).toMatchObject({ said: "isNot", number: null });
});

test.each(["Cannot take penicillin, it gives her hives", "Takes it without food, penicillin"])(
  "no is not every word that sounds like it: %s",
  (text) => {
    expect(line("Allergy", text)).toMatchObject({ said: "is", number: 1 });
  },
);

test("what the family has is nobody's own", () => {
  expect(line("Condition", "Her mother has diabetes")).toMatchObject({ said: "ofAnother", number: null });
  expect(line("Condition", "Asthma since she was a child").said).toBe("is");
});

test("what wasn't found in what was said, or lost something before it was sent, is marked", () => {
  expect(line("Condition", "Asthma", { Verified: false }).mark).toBe("notFound");
  expect(line("Condition", "Asthma, Dr. [patient]").mark).toBe("takenOut");
});

test("no allergies, said aloud, stands against each active one in the chart, by its name", () => {
  const chart = { ...empty, Allergy: [has(1, "Penicillin"), has(2, "Latex"), has(3, "Sulfa drugs", false)] };
  const names = (text: string) => contradicted(line("Allergy", text), chart).map(({ name }) => name);
  expect(names("No known allergies")).toEqual(["Penicillin", "Latex"]);
  expect(names("NKDA")).toEqual(["Penicillin", "Latex"]);
  // Of one by its name it is that one alone, and of one that the chart doesn't have it is none.
  expect(names("Not allergic to penicillin")).toEqual(["Penicillin"]);
  expect(names("Denies any allergy to penicillin")).toEqual(["Penicillin"]);
  expect(names("Denies any allergies")).toEqual(["Penicillin", "Latex"]);
  expect(names("Not allergic to shellfish")).toEqual([]);
  expect(contradicted(line("Allergy", "Allergic to latex"), chart)).toEqual([]);
  const takes = { ...empty, Medication: [has(5, "Lisinopril 10 mg")] };
  expect(contradicted(line("Medication", "Takes no medications"), takes)).toHaveLength(1);
  expect(contradicted(line("Medication", "Stopped lisinopril 10 mg"), takes)).toHaveLength(1);
});

test("the chart has it by its number or by the same name, the active one before an inactive one", () => {
  const penicillin = { value: 1, text: "Penicillin" };
  expect(inChart(penicillin, [has(1, "Penicillin", false), has(1, "Penicillin")])?.isActive).toBe(true);
  expect(inChart(penicillin, [has(null, "penicillin ")])?.name).toBe("penicillin ");
  expect(inChart(penicillin, [has(4, "Penicillamine")])).toBeUndefined();
});

test("names that one takes for each other are shown whole, and never taken for the same", () => {
  expect(isLike("Hydralazine", "Hydroxyzine")).toBe(true);
  expect(isLike("Lisinopril", "Lisinopril 10 mg")).toBe(true);
  expect(isLike("Penicillin", "penicillin")).toBe(false);
  expect(isLike("Latex", "Asthma")).toBe(false);
  expect(isLike("Made-up sodium", "Another sodium")).toBe(false);
  const heard = line("Medication", "Takes hydralazine twice a day");
  const chosen = listed.Medication[0] as Listed;
  const chart = { ...empty, Medication: [has(2, "Hydroxyzine")] };
  expect(likeOnes(heard, chosen, chart, listed)).toEqual({ inChart: ["Hydroxyzine"], inList: ["Hydroxyzine"] });
  // Before one has chosen, by the words themselves.
  const unclear = line("Medication", "Takes hydroxyzeen");
  expect(likeOnes(unclear, undefined, chart, listed)).toEqual({ inChart: ["Hydroxyzine"], inList: [] });
});
