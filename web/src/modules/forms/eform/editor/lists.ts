// SPDX-License-Identifier: AGPL-3.0-or-later
// A medication list, a list of persons and the question about insurance, as their fields keep them (EFormMedListLayout, EFormPatListLayout, EFormInsPick).
import { insuranceItems } from "../rules";
import type { FieldDef, Item } from "./draft";
import { objectIn } from "./layout";
import { type Followers, withField, withWords } from "./question";

// ---- Medication list --------------------------------------------------------------------------------------------------------------------

/** With what each is where nothing is said. */
const usual = {
  Title: "Medication List",
  HeaderCol1: "Medication",
  HeaderCol2: "Strength/Freq",
  StrDelete: "Delete",
  StrAdd: "Add",
  StrNone: "None",
  WidthCol1: 0,
  WidthCol2: 0,
  IsCol2Visible: true,
  PrefillCol1: true,
  PrefillCol2: true,
  ImportCol1: true,
  ImportCol2Overwrite: false,
  ImportCol2OverwriteDate: false,
  ImportCol2Append: false,
  ImportCol2AppendDate: false,
};
export type Medications = typeof usual;

/** What is unreadable counts as the title, or as nothing, as in the program. Members that nobody knows stay. */
export function medicationsOf({ ValueLabel = "" }: FieldDef): Medications {
  const text = ValueLabel.trim();
  const isTitle = text !== "" && !/^[{[]/.test(text);
  const given = Object.entries(objectIn(ValueLabel)).filter(
    ([name, value]) => !(name in usual) || typeof value === typeof usual[name as keyof Medications],
  );
  return { ...usual, ...(isTitle && { Title: text }), ...Object.fromEntries(given) };
}
export const withMedications = (field: FieldDef, change: Partial<Medications>): FieldDef => ({
  ...field,
  ValueLabel: JSON.stringify({
    ...medicationsOf(field),
    ...change,
    // A column that isn't there isn't filled either; one that comes is.
    ...(change.IsCol2Visible !== undefined && { PrefillCol2: change.IsCol2Visible }),
  }),
});

/** How the strengths go into the chart: one of them, or none. */
export const strengthWays = {
  none: "Not at all",
  ImportCol2Overwrite: "In place of what is there",
  ImportCol2OverwriteDate: "In place of what is there, with the date",
  ImportCol2Append: "Below what is there",
  ImportCol2AppendDate: "Below what is there, with the date",
} as const;
export type StrengthWay = keyof typeof strengthWays;
const ways = (Object.keys(strengthWays) as StrengthWay[]).filter(
  (one): one is Exclude<StrengthWay, "none"> => one !== "none",
);
export const strengthWay = (list: Medications): StrengthWay => ways.find((one) => list[one]) ?? "none";
export const withStrengthWay = (field: FieldDef, way: StrengthWay): FieldDef =>
  withMedications(field, Object.fromEntries(ways.map((one) => [one, one === way])));

// ---- A person of the family --------------------------------------------------------------------------------------------------------------

export const withPersonLabel = (field: FieldDef, Label: string): FieldDef => ({
  ...field,
  ValueLabel: JSON.stringify({ ...objectIn(field.ValueLabel ?? ""), Label }),
});

// ---- Insurance ---------------------------------------------------------------------------------------------------------------------------

export const insurances = [
  { value: "", text: "None" },
  { value: "ins1PlanFromList", text: "Insurance 1" },
  { value: "ins2PlanFromList", text: "Insurance 2" },
] as const;
/** Only one that names its place goes into the chart by itself. It is never required: None is an answer. */
export const withInsurance = (field: FieldDef, DbLink: string): FieldDef => ({
  ...field,
  DbLink,
  IsRequired: false,
  ...(DbLink === "" && { AutoImport: false }),
});
/** Another word for None, New or Existing. The questions that show by it go along. */
export function withInsuranceWord(
  items: readonly Item[],
  key: string,
  at: number,
  shown: string,
  followers: Followers,
): { items: readonly Item[]; followers: Followers } {
  const field = items.find((one) => one.key === key)?.field;
  const whole = withField(items, key, { PickListVis: insuranceItems(field?.PickListVis ?? "").join("|") });
  const next = withWords(whole, key, at, shown, followers);
  // What is stored doesn't go by the words here.
  return { ...next, items: withField(next.items, key, { PickListDb: "" }) };
}

/** What a field of these kinds lacks. */
export function listFaults({ key, field }: Item, items: readonly Item[], name: string): string[] {
  if (field.FieldType === "PatientList" && !String(objectIn(field.ValueLabel ?? "").Label ?? "x").trim())
    return ["The list of persons needs a label."];
  if (field.FieldType !== "InsPick") return [];
  const isTaken =
    Boolean(field.DbLink) &&
    items.some((one) => one.key !== key && one.field.FieldType === "InsPick" && one.field.DbLink === field.DbLink);
  return [
    ...(field.ValueLabel?.trim() ? [] : ["The question about insurance needs a label: what hangs on it goes by that."]),
    ...(insuranceItems(field.PickListVis ?? "").every((one) => one.trim())
      ? []
      : [`Each of the three choices of “${name}” needs a word.`]),
    ...(isTaken ? [`Another field asks about the insurance of “${name}” already.`] : []),
  ];
}
