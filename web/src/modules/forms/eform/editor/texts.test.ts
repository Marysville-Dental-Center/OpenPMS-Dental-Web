// SPDX-License-Identifier: AGPL-3.0-or-later
// Texts in another language: each kind as the program stores it, and what a patient then reads.
import { expect, test } from "vitest";
import { nameOf } from "../rules";
import type { FieldDef } from "./draft";
import { fieldOf } from "./layout";
import { countIn, filledUp, languagesOfPractice, textsOf, withTexts } from "./texts";

const field = (FieldType: string, ValueLabel: string, more: object = {}) =>
  ({ FieldType, ValueLabel, Translations: [], ...more }) as unknown as FieldDef;
const radio = field("RadioButtons", "Which?", { PickListVis: "A|B" });
const list = field("MedicationList", '{"Title":"Medications","HeaderCol1":"Name"}');
const shown = (one: FieldDef) => fieldOf({ key: "k", field: one }, "spa");
const stored = (one: FieldDef) => one.Translations.find(({ Language }) => Language === "spa")?.Translation;

test("the texts of each kind, and that a patient reads them", () => {
  const box = withTexts(field("CheckBox", "One | two"), "spa", ["Uno | dos"]);
  // A single text isn't divided.
  expect([stored(box), textsOf(box, "spa")[0]?.text, shown(box).ValueLabel]).toEqual(Array(3).fill("Uno | dos"));
  const choices = withTexts(radio, "spa", ["¿Cuál|?", "U|no", "Dos"]);
  expect(stored(choices)).toBe("¿Cuál?|Uno|Dos");
  expect(shown(choices)).toMatchObject({ ValueLabel: "¿Cuál?", PickListVis: "Uno|Dos" });
  const names = textsOf(list, "spa").map(({ name, usual }) => [name, usual]);
  expect(names).toEqual([
    ["Title", "Medications"],
    ["Header Col 1", "Name"],
    ["Header Col 2", "Strength/Freq"],
    ["Delete", "Delete"],
    ["Add", "Add"],
    ["None", "None"],
  ]);
  expect(nameOf(shown(withTexts(list, "spa", ["Medicinas", "a", "b", "c", "d", "e"])))).toBe("Medicinas");
  const plan = withTexts(field("InsPick", "Insurance", { PickListVis: "" }), "spa", ["Seguro", "No", "Nuevo", "Otro"]);
  expect(stored(plan)).toBe("Seguro|No|Nuevo|Otro");
  expect(nameOf(shown(withTexts(field("PatientList", '{"Label":"Who"}'), "spa", ["Quién"])))).toBe("Quién");
});

test("what is taken away goes whole, other languages stay, and one that isn't whole counts as none", () => {
  const both = {
    ...radio,
    Translations: [
      { Language: "fra", Translation: "x|y|z" },
      { Language: "spa", Translation: "a|b|c" },
    ],
  };
  expect(withTexts(both, "spa", ["", "", ""]).Translations).toEqual([{ Language: "fra", Translation: "x|y|z" }]);
  expect(withTexts(both, "fra", ["1", "2", "3"]).Translations.map(({ Translation }) => Translation)).toEqual([
    "1|2|3",
    "a|b|c",
  ]);
  const short = { ...radio, Translations: [{ Language: "spa", Translation: "a|b" }] };
  expect(textsOf(short, "spa").map(({ text }) => text)).toEqual(["", "", ""]);
  expect(shown(short).ValueLabel).toBe("Which?");
});

test("an empty text beside others takes the usual words, as a patient would read nothing there", () => {
  const begun = withTexts(radio, "spa", ["¿Cuál?", "", ""]);
  expect(stored(filledUp(begun, "spa"))).toBe("¿Cuál?|A|B");
  expect(filledUp(radio, "spa")).toBe(radio);
  const whole = withTexts(radio, "spa", ["¿Cuál?", "Uno", "Dos"]);
  expect(filledUp(whole, "spa")).toBe(whole);
});

test("what lacks and what stands there as usual are counted; what has no words isn't", () => {
  const items = [
    field("TextField", "Name"),
    withTexts(field("TextField", "Day"), "spa", ["Día"]),
    withTexts(radio, "spa", ["¿Cuál?", "A", "Dos"]),
    field("Label", "<FlowDocument/>"),
    field("TextField", ""),
    field("PageBreak", ""),
  ].map((one, at) => ({ key: String(at), field: one }));
  expect(countIn(items, "spa")).toEqual({ all: 4, missing: ["0", "3"], same: ["2"] });
  expect(languagesOfPractice("Declined to Specify,spa, Tahitian,")).toEqual(["spa", "Tahitian"]);
});
