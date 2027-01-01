// SPDX-License-Identifier: AGPL-3.0-or-later
// What makes a rule of decision support hold. The database has each kind as one text of words with a space on both sides of each
// (FormCdsTriggerEdit.cs).
import type { Schemas } from "../../../api/types";

export type Trigger = Schemas["EhrTrigger"];

export const kinds = {
  ProblemDefNumList: { category: "Problem", system: "Problem Def" },
  ProblemIcd9List: { category: "Problem", system: "ICD9 CM" },
  ProblemIcd10List: { category: "Problem", system: "ICD10 CM" },
  ProblemSnomedList: { category: "Problem", system: "SNOMED CT" },
  MedicationNumList: { category: "Medication", system: "Medication Def" },
  RxCuiList: { category: "Medication", system: "RxCui" },
  CvxList: { category: "Medication", system: "Cvx" },
  AllergyDefNumList: { category: "Allergy", system: "Allergy Def" },
  DemographicsList: { category: "Demographic", system: "LOINC" },
  LabLoincList: { category: "Lab Result", system: "LOINC" },
  VitalLoincList: { category: "Vital", system: "LOINC" },
} as const;
export type Kind = keyof typeof kinds;
const names = Object.keys(kinds) as Kind[];

export interface Condition {
  kind: Kind;
  /** A code, a number of a list, or "age,>18". */
  word: string;
}

const wordsIn = (text: string | undefined): string[] => (text ?? "").split(/\s+/).filter(Boolean);
export const conditionsOf = (rule: Partial<Trigger>): readonly Condition[] =>
  names.flatMap((kind) => wordsIn(rule[kind]).map((word) => ({ kind, word })));

/** As the Windows app writes them: " 12  15 ". */
export const listsOf = (all: readonly Condition[]): Record<Kind, string> =>
  Object.fromEntries(
    names.map((kind) => [
      kind,
      all
        .filter((one) => one.kind === kind)
        .map(({ word }) => ` ${word} `)
        .join(""),
    ]),
  ) as Record<Kind, string>;

const isSame = (one: Condition, other: Condition) => one.kind === other.kind && one.word === other.word;
/** Each once. Of the genders there is one condition, which names them all. */
export function withAlso(all: readonly Condition[], more: readonly Condition[]): readonly Condition[] {
  const isGender = ({ kind, word }: Condition) => kind === "DemographicsList" && word.startsWith("gender,");
  const kept = more.some(isGender) ? all.filter((one) => !isGender(one)) : all;
  return [...kept, ...more.filter((one) => one.word && !kept.some((other) => isSame(one, other)))];
}

/** A problem counts by its number and by each code it has. */
export const ofProblem = (one: {
  DiseaseDefNum: number;
  ICD9Code: string;
  Icd10Code: string;
  SnomedCode: string;
}): readonly Condition[] =>
  (
    [
      ["ProblemDefNumList", String(one.DiseaseDefNum)],
      ["ProblemIcd9List", one.ICD9Code],
      ["ProblemIcd10List", one.Icd10Code],
      ["ProblemSnomedList", one.SnomedCode],
    ] as const
  )
    .filter(([, word]) => word)
    .map(([kind, word]) => ({ kind, word }));

/** What is measured, and how it is written. */
export const measures = [
  { value: "age", text: "Age", hint: "Whole years: <18, >55, =22, <=35", form: /^(<|<=|>|>=|=)\d+$/ },
  { value: "height", text: "Height", hint: "In inches: >80, <=48.5", form: /^(<|<=|>|>=|=)\d+(\.\d+)?$/ },
  { value: "weight", text: "Weight", hint: "In pounds: <=99.5, >=300", form: /^(<|<=|>|>=|=)\d+(\.\d+)?$/ },
  { value: "BMI", text: "BMI", hint: "<5, >=27.5%", form: /^(<|<=|>|>=|=)\d+(\.\d+)?%?$/ },
] as const;
export type Measure = (typeof measures)[number]["value"];

export function measured(measure: Measure, limit: string): Condition | null {
  const text = limit.replace(/\s/g, "");
  if (!measures.find(({ value }) => value === measure)?.form.test(text)) return null;
  return { kind: measure === "age" ? "DemographicsList" : "VitalLoincList", word: `${measure},${text}` };
}

/** "Age>55", "Gender: male, female", "Height>80 in." */
export function textOf({ kind, word }: Condition): string | null {
  if (kind !== "DemographicsList" && kind !== "VitalLoincList") return null;
  const [what = "", ...rest] = word.split(",");
  const limit = rest.join(", ");
  if (what === "gender") return `Gender: ${limit}`;
  if (what === "height") return `Height${limit} in.`;
  if (what === "weight") return `Weight${limit} lb.`;
  return what === "age" ? `Age${limit}` : `${what}${limit.replace("%", "")}%`;
}

export const categoriesOf = (rule: Partial<Trigger>): string =>
  [...new Set(conditionsOf(rule).map(({ kind }) => kinds[kind].category))].join(", ");

export const cardinalities = [
  { value: "One", text: "One", about: "Only one of the conditions must be met." },
  {
    value: "OneOfEachCategory",
    text: "One of each category",
    about: "At least one condition of each category that the rule has must be met.",
  },
  { value: "TwoOrMore", text: "Two or more", about: "Any two of the conditions must be met." },
  { value: "All", text: "All", about: "All of the conditions must be met." },
] as const;
