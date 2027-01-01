// SPDX-License-Identifier: AGPL-3.0-or-later
// The eForms of a practice as layouts: a new one, a copy, a new name, when they are due, and the settings that count for all of them. After
// FrmEFormDefs, FrmEFormPicker and FrmEFormSetup of the Windows app.
import type { Operations, Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";
import { shortDate } from "../../../ui/dates";

export type Def = ListRows["EFormDefs"];
export type Whole = Schemas["EFormDefWhole"];
type Save = Operations["saveEFormDef"]["Body"];
export type FormType = Schemas["EnumEFormType"];

export const types: Readonly<Record<FormType, string>> = {
  PatientForm: "Patient Form",
  MedicalHistory: "Medical History",
  Consent: "Consent",
};
export const typeName = (type: FormType | undefined): string => (type ? (types[type] ?? type) : "");

/** Older ones can be without a name. */
export const nameOf = ({ Description }: { Description?: string }): string => Description?.trim() || "(no description)";

export const addressOf = (EFormDefNum: number): string => `/setup/forms/eforms/${EFormDefNum}`;

const collate = new Intl.Collator("en-US", { sensitivity: "base", numeric: true }).compare;
export const inOrder = (defs: readonly Def[]): readonly Def[] =>
  defs.toSorted((one, other) => collate(one.Description, other.Description) || one.EFormDefNum - other.EFormDefNum);

/** How many pages its questions have. */
export const pagesOf = ({ Fields }: Whole): number =>
  1 + Fields.filter(({ FieldType }) => FieldType === "PageBreak").length;

/** The languages in which it has texts beside the usual one, as they are stored. */
export const languagesOf = ({ Fields }: Whole): readonly string[] =>
  [...new Set(Fields.flatMap(({ Translations }) => Translations.map(({ Language }) => Language)))].sort(collate);

// ---- New, copy, rename -----------------------------------------------------------------------------------------------------------------

const longest = 255;
/** As the Windows app begins a blank one. Below zero is the practice's own space. */
export const blank = (Description: string, FormType: FormType): Save => ({
  EFormDef: {
    Description,
    FormType,
    MaxWidth: 450,
    ShowLabelsBold: true,
    SpaceBelowEachField: -1,
    SpaceToRightEachField: -1,
  },
  Fields: [],
});

/** The same name with " Copy" behind it. */
export const copyName = (name: string): string => {
  const end = " Copy";
  return `${name.slice(0, longest - end.length)}${end}`;
};

/** A new one with every field of this one and its texts in each language, also of a kind that nobody knows here. */
export function copyOf({ EFormDef, Fields }: Whole): Save {
  const { EFormDefNum: _, DateTCreated: __, RevID: ___, Description = "", ...rest } = EFormDef;
  return {
    EFormDef: { ...rest, Description: copyName(Description) },
    Fields: Fields.map(({ EFormFieldDefNum: _a, EFormDefNum: _b, ...field }) => field),
  };
}

/** Only the name changes. Each field is there with its number, as one that is left out would be deleted. */
export function renamed({ EFormDef, Fields }: Whole, Description: string): Save {
  return {
    EFormDefNum: EFormDef.EFormDefNum ?? null,
    EFormDef: { Description },
    Fields: Fields.map(({ EFormFieldDefNum = null }) => ({ EFormFieldDefNum })),
  };
}

export const nameFault = (name: string): string | null => (name.trim() ? null : "A description is needed.");

// ---- When it is due --------------------------------------------------------------------------------------------------------------------

export type Rule = Schemas["FormsRule"];

const few = 3;
const joined = (names: readonly string[]): string =>
  names.length > few ? `${names.slice(0, few).join(", ")} and ${names.length - few} more` : names.join(", ");

function triggerText(rule: Rule, visitName: (number: number) => string): string {
  const { Trigger, AppointmentTypeNums, CodeRanges = [], DiscountPlanNums, JoinedSince } = rule;
  if (Trigger === "Patient") return "Every patient";
  if (Trigger === "Appointment")
    return AppointmentTypeNums
      ? `Before visits of ${joined(AppointmentTypeNums.map(visitName))}`
      : "Before every visit";
  if (Trigger === "Treatment")
    return `Planned treatment ${joined(CodeRanges.map(({ From, To }) => (From === To ? From : `${From} to ${To}`)))}`;
  if (Trigger === "DiscountPlan") {
    const count = DiscountPlanNums?.length;
    const which =
      count === undefined
        ? "any discount plan"
        : count === 1
          ? "a certain discount plan"
          : `one of ${count} discount plans`;
    return `Joining ${which}${JoinedSince ? ` on or after ${shortDate(JoinedSince)}` : ""}`;
  }
  return Trigger;
}

function frequencyText({ Frequency, IntervalDays }: Rule): string {
  if (Frequency === "EachVisit") return "each visit";
  if (Frequency === "Interval" && IntervalDays) return IntervalDays === 1 ? "every day" : `every ${IntervalDays} days`;
  return Frequency === "Once" || Frequency === "Interval" ? "once" : Frequency;
}

function agesText({ MinAge, MaxAge }: Rule): string {
  const [from, to] = [MinAge ?? null, MaxAge ?? null];
  if (from === null) return to === null ? "" : `, ages up to ${to}`;
  if (to === null) return `, ages ${from} and older`;
  return from === to ? `, age ${from}` : `, ages ${from} to ${to}`;
}

/** "Every patient, once, ages 18 and older", for each rule of this form, in their order. */
export const dueTexts = (
  rules: readonly Rule[],
  number: number,
  visitName: (number: number) => string,
): readonly string[] =>
  rules
    .filter(({ EFormDefNum }) => EFormDefNum === number)
    .toSorted(
      (one, other) => (one.ItemOrder ?? Infinity) - (other.ItemOrder ?? Infinity) || one.RuleNum - other.RuleNum,
    )
    .map((rule) => `${triggerText(rule, visitName)}, ${frequencyText(rule)}${agesText(rule)}`);

const holders: Readonly<Record<string, string>> = {
  FormRule: "a rule that makes it due",
  SharedDevice: "the forms that patients are asked to fill on a shared device",
};
/** What the API's refusal names, also what the page can't know beforehand. */
export const holdingText = (UsedBy: readonly string[]): string =>
  `It can't be deleted, as it is used by ${UsedBy.map((one) => holders[one] ?? one).join(", ")}. Change that first.`;

// ---- The settings for all --------------------------------------------------------------------------------------------------------------

export interface Settings {
  below: string;
  right: string;
  allergies: boolean;
  problems: boolean;
}

const names = {
  below: "EformsSpaceBelowEachField",
  right: "EformsSpaceToRightEachField",
  allergies: "EFormImportAllergiesAsOther",
  problems: "EFormImportProblemsAsOther",
} as const;

type Prefs = readonly Pick<ListRows["Prefs"], "PrefName" | "ValueString">[];
const stored = (prefs: Prefs, name: string): string | null =>
  prefs.find(({ PrefName }) => PrefName === name)?.ValueString ?? null;

/** The two of the import are on where nobody has said otherwise, and the two spaces are the program's own. */
export const settingsOf = (prefs: Prefs): Settings => ({
  below: stored(prefs, names.below) ?? "20",
  right: stored(prefs, names.right) ?? "10",
  allergies: stored(prefs, names.allergies) !== "0",
  problems: stored(prefs, names.problems) !== "0",
});

export const spaceFault = (space: string): string | null =>
  /^\d+$/.test(space.trim()) && Number(space) <= 100 ? null : "A whole number from 0 to 100.";

/** Only what was changed, each with the value that one saw. */
export function changesOf(seen: Prefs, draft: Settings) {
  const before = settingsOf(seen);
  const text = (value: string | boolean) => (typeof value === "string" ? String(Number(value)) : value ? "1" : "0");
  return (Object.keys(names) as (keyof Settings)[])
    .filter((key) => text(draft[key]) !== text(before[key]))
    .map((key) => ({ PrefName: names[key], ValueString: text(draft[key]), ValueOld: stored(seen, names[key]) }));
}
