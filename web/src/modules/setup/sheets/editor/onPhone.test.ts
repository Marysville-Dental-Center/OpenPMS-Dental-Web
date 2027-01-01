// SPDX-License-Identifier: AGPL-3.0-or-later
// A layout in several languages, and as a list on a phone.
import { expect, test } from "vitest";
import type { Draft, FieldDef } from "./draft";
import {
  alsoOrdered,
  asOnPaper,
  entriesOf,
  lacksPlaces,
  withBoxAt,
  withOrder,
  withPlaces,
  withTextOnPhone,
} from "./onPhone";
import { withMatches } from "./places";
import { alsoAdded, compared, counterparts, fieldsIn, withLanguage } from "./translated";

const def: Draft["def"] = { SheetType: "PatientForm", FontName: "Arial", FontSize: 9, Width: 850, Height: 1100 };
const field = (
  FieldType: NonNullable<FieldDef["FieldType"]>,
  FieldName = "",
  more: Partial<FieldDef> = {},
): FieldDef => ({
  FieldType,
  FieldName,
  FieldValue: "",
  XPos: 50,
  YPos: 50,
  Width: 100,
  Height: 17,
  Language: "",
  ...more,
});
/** Keys a, b, c. */
const draftOf = (fields: readonly FieldDef[]): Draft => ({
  def,
  items: fields.map((one, at) => ({ key: String.fromCharCode(97 + at), field: one })),
});
const box = (FieldName: string, RadioButtonValue: string, more: Partial<FieldDef> = {}) =>
  field("CheckBox", FieldName, { RadioButtonValue, ...more });
const keys = (draft: Draft, language = "") =>
  entriesOf(draft, language).map(({ items }) => items.map(({ key }) => key).join(""));

test("the list: new headers first, then those with a place, then by the Tab key; boxes of a group are one entry", () => {
  const draft = draftOf([
    field("InputField", "LName", { TabOrderMobile: 2 }),
    field("InputField", "New", { TabOrder: 5 }),
    box("Gender", "Male", { TabOrderMobile: 3, UiLabelMobile: "Gender" }),
    field("InputField", "FName", { TabOrderMobile: 1 }),
    box("Gender", "Female", { TabOrderMobile: 4, UiLabelMobile: "Gender" }),
    field("MobileHeader", "", { UiLabelMobile: "About you" }),
    field("StaticText", "", { FieldValue: "Only on paper" }),
    field("Line"),
    field("InputField", "Newer", { TabOrder: 2 }),
    field("InputField", "inputMed1", { TabOrderMobile: 9 }),
    box("checkMed1", "N"),
  ]);
  expect(keys(draft)).toEqual(["f", "d", "a", "ce", "j", "i", "b"]);
  expect(entriesOf(draft, "")[3]).toMatchObject({ kind: "one", caption: "Gender", isLacking: false });
  expect(entriesOf(draft, "")[1]).toMatchObject({ kind: "field", isLacking: true });
});

test("boxes without a group are one entry when they have one caption: several can be checked", () => {
  const some = (UiLabelMobileRadioButton: string) =>
    field("CheckBox", "misc", { UiLabelMobile: "I have", UiLabelMobileRadioButton });
  const [entry] = entriesOf(draftOf([some("Pain"), some("")]), "");
  expect(entry).toMatchObject({ kind: "some", caption: "I have", isLacking: true });
  expect(keys(draftOf([field("CheckBox", "misc"), field("CheckBox", "misc")]))).toEqual(["a", "b"]);
});

test("moving gives every field a place of its own; a box goes up within its entry", () => {
  const draft = draftOf([field("InputField", "A"), box("Gender", "Male"), box("Gender", "Female"), field("SigBox")]);
  const next = withOrder(draft, "", ["d", "b", "a"]);
  expect(next.items.map(({ field: { TabOrderMobile } }) => TabOrderMobile)).toEqual([4, 2, 3, 1]);
  expect(keys(withBoxAt(next, "", "c", -1))).toEqual(["d", "cb", "a"]);
  // Nobody has ever set an order there: it stays so.
  expect(lacksPlaces(draft, "")).toBe(false);
  const more = { ...next, items: [...next.items, { key: "x", field: field("InputField", "New") }] };
  expect(lacksPlaces(more, "")).toBe(true);
  expect(lacksPlaces(withPlaces(more, ""), "")).toBe(false);
  expect(keys(withPlaces(more, "")).at(-1)).toBe("x");
});

test("as on the paper: by the Tab key, and what has no place in it comes first and is named", () => {
  const draft = draftOf([
    field("InputField", "B", { TabOrder: 2, TabOrderMobile: 1 }),
    field("InputField", "A", { TabOrder: 1, TabOrderMobile: 2 }),
    field("SigBox", "", { TabOrderMobile: 3 }),
  ]);
  const { draft: next, unplaced } = asOnPaper(draft, "");
  expect(keys(next)).toEqual(["c", "b", "a"]);
  expect(unplaced).toEqual(["c"]);
});

test("a fixed text comes to the top of the phone, and goes again", () => {
  const draft = draftOf([
    field("InputField", "A", { TabOrderMobile: 1 }),
    field("StaticText", "", { FieldValue: "Welcome" }),
  ]);
  const there = withTextOnPhone(draft, "b", true);
  expect(keys(there)).toEqual(["b", "a"]);
  expect(keys(withTextOnPhone(there, "b", false))).toEqual(["a"]);
  expect(withTextOnPhone(there, "b", true)).toBe(there);
});

const two = () => {
  const usual = draftOf([
    field("StaticText", "", { FieldValue: "Welcome", TabOrderMobile: 1 }),
    field("InputField", "FName", { YPos: 90, UiLabelMobile: "First name", TabOrderMobile: 2 }),
    field("SigBox", "", { YPos: 200, TabOrderMobile: 3 }),
  ]);
  return withLanguage(usual, "spa");
};

test("a further language begins as a copy of all usual fields, without their numbers", () => {
  const stored = draftOf([
    field("InputField", "FName", { SheetFieldDefNum: 7, SheetDefNum: 3 }),
    ...[1, 2, 3].map(() => field("ScreenChart", "ChartSealantTreatment")),
  ]);
  const draft = withLanguage(stored, "spa");
  const spanish = fieldsIn(draft, "spa");
  // Two charts at most in each language.
  expect(spanish.map(({ field: { FieldType } }) => FieldType)).toEqual(["InputField", "ScreenChart", "ScreenChart"]);
  expect(spanish[0]?.field).not.toHaveProperty("SheetFieldDefNum");
  expect(fieldsIn(draft, "")).toHaveLength(4);
});

test("what is still to be translated, and what a language lacks", () => {
  const draft = two();
  expect(compared(draft, "spa")).toMatchObject({ untranslated: [{}], missing: [] });
  const [text, name] = fieldsIn(draft, "spa");
  const changed: Draft = {
    ...draft,
    items: draft.items
      .filter(({ key }) => key !== name?.key)
      .map((one) => (one.key === text?.key ? { ...one, field: { ...one.field, FieldValue: "Bienvenidos" } } : one)),
  };
  const now = compared(changed, "spa");
  expect(now.untranslated).toEqual([]);
  expect(now.missing.map(({ key }) => key)).toEqual(["b"]);
  // Translated, and moved: it is the same field all the same.
  expect(counterparts(changed, "spa").get(text?.key ?? "")).toBe("a");
  const moved = draft.items.map((one) =>
    one.key === name?.key ? { ...one, field: { ...one.field, YPos: 400 } } : one,
  );
  expect(compared({ ...draft, items: moved }, "spa").missing).toEqual([]);
});

test("a field that is new in the usual language comes to the others too; headers never count as the same", () => {
  const draft = { ...two() };
  const more = { ...draft, items: [...draft.items, { key: "x", field: field("SigBox", "second") }] };
  const all = alsoAdded(more, new Set(["x"]), ["spa", "fra"]);
  expect(all.items.slice(-2).map(({ field: { Language, FieldName } }) => [Language, FieldName])).toEqual([
    ["spa", "second"],
    ["fra", "second"],
  ]);
  const heads = draftOf([
    field("MobileHeader", "", { UiLabelMobile: "You" }),
    field("MobileHeader", "", { UiLabelMobile: "Usted", Language: "spa" }),
  ]);
  expect([...withMatches(heads, new Set(["a"]))]).toEqual(["a"]);
});

test("the order on a phone goes along into the other languages, by the fields that stand for each other", () => {
  const draft = two();
  const next = alsoOrdered(withOrder(draft, "", ["c", "b", "a"]), ["spa"]);
  const names = (language: string) =>
    entriesOf(next, language).map(({ items }) => items[0]?.field.FieldName || items[0]?.field.FieldType);
  expect(names("")).toEqual(["SigBox", "FName", "StaticText"]);
  expect(names("spa")).toEqual(names(""));
});
