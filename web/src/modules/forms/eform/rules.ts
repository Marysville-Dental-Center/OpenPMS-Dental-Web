// SPDX-License-Identifier: AGPL-3.0-or-later
// What an eForm shows and asks for: its pages, what depends on an answer, and what is missing. After EFormFields.SetIsHiddenConditFlags,
// EForms.ValidateRequired and Validate, EFormMinorRules and EFormInsPick of the Windows app.
import type { Schemas } from "../../../api/types";
import { type Day, parts, readDate } from "../../../ui/dates";
import { textOfLabel } from "./rich";

/** `key`: its number, or its place in a form that has none yet. */
export type Field = Required<Schemas["EFormField"]> & { key: string };
/** By key. */
export type Answers = ReadonlyMap<string, string>;

/** Shown only for a patient who is a minor: a condition of its own, and no field's label. */
const minor = "{PatientIsMinor}";
const split = (list: string): string[] => list.split("|");
/** Conditions are written in English, whatever language the form is in. */
const englishLabel = ({ ValueLabelEnglish, ValueLabel }: Field): string => ValueLabelEnglish || ValueLabel;
function englishItems({ PickListVis, PickListVisEnglish }: Field): readonly string[] {
  const shown = split(PickListVis);
  const english = split(PickListVisEnglish);
  return PickListVisEnglish && english.length === shown.length ? english : shown;
}

/** What a patient reads, and what is stored for it: with a link the practice's own word, without one what they read. */
export function choicesOf({ DbLink, PickListVis, PickListDb }: Field): readonly { text: string; stored: string }[] {
  const stored = split(PickListDb);
  return split(PickListVis).map((text, at) => ({ text, stored: DbLink ? (stored[at] ?? "") : text }));
}

/** The choice in English, as a condition names it. */
function chosenIn(field: Field, answer: string): string {
  const english = englishItems(field);
  if (field.DbLink) {
    const at = split(field.PickListDb).indexOf(answer);
    return at < 0 ? "" : english[at] || answer;
  }
  const at = split(field.PickListVis).indexOf(answer);
  return english[at < 0 ? english.indexOf(answer) : at] ?? "";
}

// ---- An insurance: none, a new one, or one that the family has ----------------------------------------------------------------------------

export const insuranceItems = (list: string): readonly string[] => {
  const items = split(list);
  return items.length === 3 ? items : ["None", "New", "Existing"];
};
/** 0 None, 1 New, 2 Existing. */
export const insuranceChoice = (answer: string): 0 | 1 | 2 =>
  answer === "New" ? 1 : /^Ins(?:Sub|Pending)Num: *[1-9]\d*$/.test(answer) ? 2 : 0;

// ---- What shows --------------------------------------------------------------------------------------------------------------------------

/** A date as somebody has typed it. */
export function dayIn(text: string, today: Day): Day | null {
  const [iso] = /^\d{4}-\d\d-\d\d/.exec(text.trim()) ?? [];
  return iso ?? (text.trim() ? readDate(text, today).value : null);
}
function ageOn(birth: Day, day: Day): number {
  const [from, to] = [parts(birth), parts(day)];
  if (from.year < 1880) return 0;
  return to.year - from.year - (to.month < from.month || (to.month === from.month && to.day < from.day) ? 1 : 0);
}

const mayLead: readonly Field["FieldType"][] = ["CheckBox", "RadioButtons", "DateField", "InsPick"];

function isMet(parent: Field, answer: string, condition: string, on: Day): boolean {
  const wanted = split(condition);
  if (parent.FieldType === "RadioButtons") return wanted.includes(chosenIn(parent, answer));
  if (parent.FieldType === "InsPick") {
    const items = insuranceItems(parent.PickListVisEnglish || parent.PickListVis);
    return wanted.includes(items[insuranceChoice(answer)] ?? "");
  }
  if (parent.FieldType === "CheckBox") return answer === condition;
  // An age, "<18". Where it can't be told, the field shows.
  const [, sign, years] = /^([<>])\s*(\d+)\s*$/.exec(condition) ?? [];
  const birth = dayIn(answer, on);
  if (!birth || !years) return true;
  const age = ageOn(birth, on);
  return sign === "<" ? age < Number(years) : age > Number(years);
}

/** What one knows of the patient for it. */
export interface Patient {
  /** On the day of the form, as the API says it. `null`: of nobody whose age is known. `undefined`: a server that doesn't say. */
  isMinor: boolean | null | undefined;
  /** By which ages count: today while somebody fills it, and the form's own day once it is signed, so that it shows what was signed. */
  day: Day;
}
export const isForMinors = ({ ConditionalParent }: Field): boolean => ConditionalParent === minor;

/** The fields that don't show with these answers, by key. What hangs on a hidden one is hidden too. Their answers stay as they are. */
export function hiddenIn(fields: readonly Field[], answers: Answers, { isMinor, day }: Patient): ReadonlySet<string> {
  const hidden = new Set<string>();
  const isNoMinor = isMinor === false || isMinor === null;
  const leads = new Map<string, Field[]>();
  for (const field of fields) {
    if (isNoMinor && isForMinors(field)) hidden.add(field.key);
    const label = englishLabel(field).slice(0, 255);
    if (!label || !mayLead.includes(field.FieldType) || label.trim().toLowerCase() === minor.toLowerCase()) continue;
    leads.set(label, [...(leads.get(label) ?? []), field]);
  }
  const isShown = ({ key, ConditionalParent, ConditionalValue }: Field): boolean =>
    (leads.get(ConditionalParent) ?? []).every(
      (parent) =>
        parent.key === key ||
        (!hidden.has(parent.key) && isMet(parent, answers.get(parent.key) ?? "", ConditionalValue, day)),
    );
  for (let before = -1; before !== hidden.size; ) {
    before = hidden.size;
    for (const field of fields)
      if (field.ConditionalParent && !hidden.has(field.key) && !isShown(field)) hidden.add(field.key);
  }
  return hidden;
}

// ---- Pages and rows ----------------------------------------------------------------------------------------------------------------------

const alone: readonly Field["FieldType"][] = ["SigBox", "PageBreak", "MedicationList"];
export interface Page {
  /** From 1, as the form has them: one of which nothing shows keeps its number. */
  number: number;
  /** What stands side by side where there is room. */
  rows: readonly (readonly Field[])[];
}
/** The pages of which something shows. */
export function pagesOf(fields: readonly Field[], hidden: ReadonlySet<string>): readonly Page[] {
  let now: { number: number; rows: Field[][] } = { number: 1, rows: [] };
  const pages = [now];
  for (const field of fields) {
    if (field.FieldType === "PageBreak") {
      now = { number: now.number + 1, rows: [] };
      pages.push(now);
      continue;
    }
    if (hidden.has(field.key)) continue;
    const row = now.rows.at(-1);
    const isBeside =
      field.IsHorizStacking &&
      !alone.includes(field.FieldType) &&
      row !== undefined &&
      !row.some((one) => alone.includes(one.FieldType));
    if (isBeside) row.push(field);
    else now.rows.push([field]);
  }
  return pages.filter(({ rows }) => rows.length > 0);
}

// ---- Lists of medications -----------------------------------------------------------------------------------------------------------------

export interface Medication {
  MedName: string;
  StrengthFreq: string;
}
const objectIn = (text: string): Record<string, unknown> | null => {
  try {
    const read: unknown = JSON.parse(text);
    return typeof read === "object" && read !== null ? (read as Record<string, unknown>) : {};
  } catch {
    return null;
  }
};
/** A text that is no list is one entry, as if somebody had typed it there. */
export function medicationsIn(answer: string): readonly Medication[] {
  if (!answer.trim()) return [];
  const read = objectIn(answer);
  if (Array.isArray(read))
    return read
      .filter((one) => typeof one === "object" && one !== null)
      .map((one) => ({ MedName: String(one.MedName ?? ""), StrengthFreq: String(one.StrengthFreq ?? "") }));
  if (answer.trim() === "null") return [];
  const lines = answer.split(/[\r\n]+/).map((line) => line.trim());
  return [{ MedName: lines.filter(Boolean).join(", "), StrengthFreq: "" }];
}
/** A line without a name is none. */
export const medicationsText = (all: readonly Medication[]): string =>
  JSON.stringify(all.filter(({ MedName }) => MedName).map(({ MedName, StrengthFreq }) => ({ MedName, StrengthFreq })));

export function medicationWords(label: string) {
  // What isn't JSON is the title itself.
  const all: Record<string, unknown> = objectIn(label) ?? (label.trim() ? { Title: label.trim() } : {});
  const word = (name: string, usual: string): string => (typeof all[name] === "string" ? String(all[name]) : usual);
  return {
    title: word("Title", "Medication List"),
    name: word("HeaderCol1", "Medication"),
    strength: word("HeaderCol2", "Strength/Freq"),
    remove: word("StrDelete", "Delete"),
    add: word("StrAdd", "Add"),
    none: word("StrNone", "None"),
    hasStrength: all.IsCol2Visible !== false,
  };
}
/** The label of a field that asks for a person of the family. */
export function personLabel(label: string): string {
  const given = objectIn(label);
  if (!given) return label.trim() || "Subscriber";
  return typeof given.Label === "string" ? given.Label : "Subscriber";
}

// ---- What is missing ------------------------------------------------------------------------------------------------------------------------

/** What a field is called, for a person. */
export function nameOf({ FieldType, ValueLabel }: Field): string {
  if (FieldType === "MedicationList") return medicationWords(ValueLabel).title;
  if (FieldType === "PatientList") return personLabel(ValueLabel);
  return textOfLabel(ValueLabel) || (FieldType === "SigBox" ? "Signature" : "");
}

export interface Fault {
  key: string;
  /** `Page.number` */
  page: number;
  text: string;
}
const groups = [
  { none: "allergiesNone", other: "allergiesOther", each: "allergy:", one: "an allergy", all: "allergies" },
  { none: "problemsNone", other: "problemsOther", each: "problem:", one: "a problem", all: "problems" },
] as const;
const typed: readonly Field["FieldType"][] = ["TextField", "DateField", "RadioButtons", "PatientList"];

/** Everything that is missing or doesn't go together, in the order of the form. The API checks again. */
export function faultsIn(
  fields: readonly Field[],
  answers: Answers,
  how: { hidden: ReadonlySet<string>; isSigned: (key: string) => boolean; hasNoMedication: boolean },
): readonly Fault[] {
  const { hidden } = how;
  const faults: Fault[] = [];
  const answerOf = ({ key }: Field) => answers.get(key) ?? "";
  const isNone = (link: string) =>
    fields.some((one) => one.DbLink === link && answerOf(one) === "X" && !hidden.has(one.key));
  let page = 1;
  for (const field of fields) {
    const { key, FieldType, DbLink, IsRequired } = field;
    if (FieldType === "PageBreak") page += 1;
    const say = (text: string) => void faults.push({ key, page, text });
    const isAsked = IsRequired && !hidden.has(key);
    const group = groups.find(({ none }) => none === DbLink);
    if (group) {
      // Also one that doesn't show, as the API has it.
      const isNamed = fields.some((one) =>
        one.DbLink.startsWith(group.each) ? answerOf(one) === "X" : one.DbLink === group.other && answerOf(one) !== "",
      );
      if (answerOf(field) === "X" && isNamed)
        say(`You cannot have '${nameOf(field)}' checked and ${group.one} checked or written in.`);
      else if (answerOf(field) !== "X" && isAsked && !isNamed)
        say(`If you do not have any ${group.all}, you must check '${nameOf(field)}'`);
      continue;
    }
    if (!isAsked) continue;
    if (groups.some(({ none, other, each }) => (DbLink === other || DbLink.startsWith(each)) && isNone(none))) continue;
    let isMissing = false;
    if (FieldType === "SigBox") isMissing = !how.isSigned(key);
    else if (FieldType === "MedicationList")
      isMissing = medicationsIn(answerOf(field)).length === 0 && !how.hasNoMedication;
    // A box that isn't checked is an answer, and so is no insurance.
    else if (typed.includes(FieldType)) isMissing = !answerOf(field).trim();
    if (isMissing) say(`${nameOf(field) || "This field"} is a required field`);
  }
  return faults;
}

/** Answers whose questions don't show any more. The form keeps them, and they are never taken over into the chart. */
export const unseenIn = (fields: readonly Field[], answers: Answers, hidden: ReadonlySet<string>): readonly Field[] =>
  fields.filter(({ key, FieldType }) => {
    if (!hidden.has(key) || FieldType === "Label" || FieldType === "SigBox" || FieldType === "PageBreak") return false;
    const answer = answers.get(key) ?? "";
    return FieldType === "MedicationList" ? medicationsIn(answer).length > 0 : answer.trim() !== "";
  });
