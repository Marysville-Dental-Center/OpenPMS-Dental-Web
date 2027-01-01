// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { FieldDef, Item } from "./draft";
import {
  listFaults,
  medicationsOf,
  strengthWay,
  withInsurance,
  withInsuranceWord,
  withMedications,
  withPersonLabel,
  withStrengthWay,
} from "./lists";
import { followersOfChoice } from "./question";

const field = (
  FieldType: NonNullable<FieldDef["FieldType"]>,
  ValueLabel: string,
  more: Partial<FieldDef> = {},
): FieldDef => ({
  Translations: [],
  FieldType,
  ValueLabel,
  ...more,
});
const stored = ({ ValueLabel = "" }: FieldDef) => JSON.parse(ValueLabel);

test("a medication list: what isn't said is as usual, text alone is the title, and what nobody knows stays", () => {
  expect(medicationsOf(field("MedicationList", ""))).toMatchObject({ Title: "Medication List", IsCol2Visible: true });
  expect(medicationsOf(field("MedicationList", "Your pills"))).toMatchObject({ Title: "Your pills", ImportCol1: true });
  // A number where a text belongs is no text.
  expect(medicationsOf(field("MedicationList", '{"Title":5}')).Title).toBe("Medication List");
  const next = withMedications(field("MedicationList", '{"Title":"Pills","Later":1}'), { HeaderCol1: "Name" });
  expect(stored(next)).toMatchObject({ Title: "Pills", HeaderCol1: "Name", Later: 1, StrNone: "None", WidthCol1: 0 });
});

test("the second column goes with its notes, and strengths go into the chart in one way or in none", () => {
  const hidden = withMedications(field("MedicationList", ""), { IsCol2Visible: false });
  expect(stored(hidden)).toMatchObject({ IsCol2Visible: false, PrefillCol2: false });
  expect(stored(withMedications(hidden, { IsCol2Visible: true })).PrefillCol2).toBe(true);
  const appended = withStrengthWay(field("MedicationList", '{"ImportCol2Overwrite":true}'), "ImportCol2AppendDate");
  expect(stored(appended)).toMatchObject({ ImportCol2Overwrite: false, ImportCol2AppendDate: true });
  expect(strengthWay(medicationsOf(appended))).toBe("ImportCol2AppendDate");
  expect(strengthWay(medicationsOf(withStrengthWay(appended, "none")))).toBe("none");
});

const pick: Item = {
  key: "pick",
  field: field("InsPick", "Insurance", { PickListVis: "None|New|Existing", DbLink: "ins1PlanFromList" }),
};
const carrier: Item = {
  key: "carrier",
  field: field("TextField", "Carrier", { ConditionalParent: "Insurance", ConditionalValue: "New" }),
};

test("another word for New takes along what shows by it; without a place it isn't imported by itself", () => {
  const items = [pick, carrier];
  const next = withInsuranceWord(items, "pick", 1, "A new one", followersOfChoice(items, pick, 1)).items;
  expect(next[0]?.field).toMatchObject({ PickListVis: "None|A new one|Existing", PickListDb: "" });
  expect(next[1]?.field.ConditionalValue).toBe("A new one");
  // One that isn't whole counts as the usual words.
  const broken: Item = { key: "pick", field: { ...pick.field, PickListVis: "New" } };
  const mended = withInsuranceWord([broken], "pick", 2, "Ours", { keys: new Set(), word: "Existing" }).items;
  expect(mended[0]?.field.PickListVis).toBe("None|New|Ours");
  const placed = { ...pick.field, AutoImport: true, IsRequired: true };
  expect(withInsurance(placed, "")).toMatchObject({ DbLink: "", AutoImport: false, IsRequired: false });
  expect(withInsurance(placed, "ins2PlanFromList")).toMatchObject({ AutoImport: true, IsRequired: false });
});

test("what such a field lacks is said", () => {
  const faults = (one: Partial<FieldDef>, others: readonly Item[] = []) => {
    const item = { key: "x", field: { ...pick.field, ...one } };
    return listFaults(item, [item, ...others], "Insurance");
  };
  expect(faults({})).toEqual([]);
  expect(faults({ ValueLabel: " " })).toHaveLength(1);
  expect(faults({ PickListVis: "None||Existing" })).toEqual(["Each of the three choices of “Insurance” needs a word."]);
  expect(faults({}, [pick])).toEqual(["Another field asks about the insurance of “Insurance” already."]);
  const person = withPersonLabel(field("PatientList", '{"Label":"Subscriber"}'), " ");
  expect(listFaults({ key: "p", field: person }, [], "")).toEqual(["The list of persons needs a label."]);
});
