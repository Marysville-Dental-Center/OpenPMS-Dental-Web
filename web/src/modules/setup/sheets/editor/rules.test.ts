// SPDX-License-Identifier: AGPL-3.0-or-later
// A layout's own properties: pages as the print has them, what stands too low, captions for phones, and all letters smaller.
import { expect, test } from "vitest";
import { kindsToMake } from "../kinds";
import type { Def, Draft, FieldDef, Whole } from "./draft";
import { lowest, pageEnds, pagesNeeded, roomOf } from "./pages";
import {
  areSmallest,
  faultsOf,
  hiddenByPractice,
  lettersSmaller,
  startOf,
  takenOutText,
  whyNoPageLess,
  whyNoPageMore,
  withoutCaption,
} from "./rules";

const letter: Def = {
  SheetType: "PatientLetter",
  Description: "Letter",
  FontName: "Arial",
  FontSize: 9,
  Width: 850,
  Height: 1100,
  PageCount: 1,
};
const draft = (def: Def, ...fields: FieldDef[]): Draft => ({
  def,
  items: fields.map((field, at) => ({ key: `${at}`, field })),
});
const low = (YPos: number, Height = 20, more: FieldDef = {}): FieldDef => ({
  FieldType: "StaticText",
  YPos,
  Height,
  ...more,
});
const wholeOf = ({ def, items }: Draft): Whole => ({ SheetDef: def, Fields: items.map(({ field }) => field) });

test("room and page ends are those of the print", () => {
  expect(roomOf(letter)).toBe(1100);
  // 40 above and 60 below, as soon as there are several.
  expect(roomOf({ ...letter, PageCount: 2 })).toBe(2040);
  expect(pageEnds({ ...letter, PageCount: 3 })).toEqual([1040, 2040]);
  expect(pagesNeeded(letter, 1100)).toBe(1);
  expect(pagesNeeded(letter, 1101)).toBe(2);
  expect(pageEnds(letter)).toEqual([]);
  // Old layouts have none, and a label never has more than one.
  expect(roomOf({ ...letter, PageCount: 0 })).toBe(1100);
  const label: Def = { SheetType: "LabelPatient", Width: 108, Height: 346, IsLandscape: true, PageCount: 3 };
  expect([roomOf(label), pageEnds(label)]).toEqual([108, []]);
});

test("a page comes and goes only where it may", () => {
  expect(whyNoPageMore(letter)).toBeUndefined();
  expect(whyNoPageMore({ ...letter, PageCount: 10 })).toMatch(/10 pages/);
  expect(whyNoPageMore({ ...letter, SheetType: "Rx" })).toMatch(/always one page/);
  expect(whyNoPageLess(draft(letter))).toMatch(/only one page/);
  const two = { ...letter, PageCount: 2 };
  expect(whyNoPageLess(draft(two, low(1000)))).toBeUndefined();
  // Also of a language that isn't shown.
  expect(whyNoPageLess(draft(two, low(100), low(1090, 20, { Language: "spa" })))).toMatch(/last page/);
});

test("no page is lower than its lowest field, and the fault says how high it has to be", () => {
  const full = draft(letter, low(900, 90));
  expect(faultsOf(full, null)).toEqual({});
  const shorter = draft({ ...letter, Height: 800 }, low(900, 90));
  expect(faultsOf(shorter, wholeOf(full)).Height).toMatch(/At least 990/);
  const across = draft({ ...letter, IsLandscape: true }, low(900, 90));
  expect(faultsOf(across, wholeOf(full)).Width).toMatch(/At least 990/);
  expect(faultsOf(across, wholeOf(full)).Height).toBeUndefined();
  // One that has been so for years can still get another name.
  expect(faultsOf({ ...shorter, def: { ...shorter.def, Description: "New" } }, wholeOf(shorter))).toEqual({});
  expect(lowest([])).toBe(0);
});

test("names, letters and edges", () => {
  const faults = faultsOf(
    draft({ ...letter, Description: " ", FontName: "", FontSize: 1, Width: 5, Height: 20.5 }),
    null,
  );
  expect(Object.keys(faults).sort()).toEqual(["Description", "FontName", "FontSize", "Height", "Width"]);
  const exam = draft({ ...letter, SheetType: "ExamSheet", Description: "a:b" });
  expect(faultsOf(exam, null).Description).toMatch(/: or ;/);
  for (const SheetType of kindsToMake)
    expect(faultsOf(draft({ ...letter, SheetType, ...startOf(SheetType) }), null), SheetType).toEqual({});
});

test("phones: what has no caption is named when somebody turns it on, and not held against an old one", () => {
  const fields: FieldDef[] = [
    { FieldType: "InputField", FieldName: "FName" },
    { FieldType: "InputField", FieldName: "LName", UiLabelMobile: "Last name" },
    { FieldType: "CheckBox", FieldName: "misc", RadioButtonValue: "Yes" },
    { FieldType: "CheckBox", FieldName: "checkMed1" },
    { FieldType: "CheckBox", FieldName: "misc" },
    { FieldType: "StaticText", FieldValue: "" },
    { FieldType: "Line" },
  ];
  expect(withoutCaption(draft(letter, ...fields).items).map(({ FieldName }) => FieldName)).toEqual(["FName", "misc"]);
  const on = draft({ ...letter, SheetType: "Consent", HasMobileLayout: true }, ...fields);
  expect(faultsOf(on, null).HasMobileLayout).toMatch(/2 fields have no caption.*FName, misc/);
  expect(faultsOf(on, wholeOf(on)).HasMobileLayout).toBeUndefined();
});

test("all letters smaller: half a point, every text in every language, and none below 2", () => {
  const before = draft(
    letter,
    low(0, 20, { FontSize: 10 }),
    low(0, 20, { FontSize: 2.3, Language: "spa" }),
    { FieldType: "InputField", FontSize: 8 },
    { FieldType: "SigBox", FontSize: 9 },
    { FieldType: "StaticText" },
  );
  const after = lettersSmaller(before);
  const sizes = after.items.map(({ field }) => field.FontSize);
  expect([after.def.FontSize, ...sizes]).toEqual([8.5, 9.5, 2, 7.5, 9, undefined]);
  let now = before;
  for (let at = 0; at < 30; at++) now = lettersSmaller(now);
  expect(areSmallest(now)).toBe(true);
  expect(areSmallest(before)).toBe(false);
});

test("public health: taken out of a patient form in every language, and only while the practice hides it", () => {
  const names = ["Gender Identity", "Sexual Orientation"];
  const fields: FieldDef[] = [
    { FieldType: "ComboBox", FieldName: "Gender Identity" },
    { FieldType: "ComboBox", FieldName: "Gender Identity", Language: "spa" },
    { FieldType: "ComboBox", FieldName: "" },
  ];
  const form = draft({ ...letter, SheetType: "PatientForm" }, ...fields);
  expect(hiddenByPractice(form, names, true).map(({ key }) => key)).toEqual(["0", "1"]);
  expect(hiddenByPractice(form, names, false)).toEqual([]);
  expect(hiddenByPractice(draft(letter, ...fields), names, true)).toEqual([]);
  expect(takenOutText(hiddenByPractice(form, names, true))).toBe(
    "2 fields of public health are taken out, as that feature is hidden here: Gender Identity.",
  );
});
