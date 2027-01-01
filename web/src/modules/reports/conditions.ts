// SPDX-License-Identifier: AGPL-3.0-or-later
// The conditions that somebody sets for a list of their own: Patients - Raw, Referrals - Raw and the Patient List. What is typed for each is
// kept as it is typed, and becomes what the API asks for once it is right.
import type { Schemas } from "../../api/types";
import type { Permission } from "../../app/rights";
import { type Day, readDate, shortDate } from "../../ui/dates";
import type { Named, Names } from "./names";
import { inWords, valueName } from "./words";

export type ConditionField = Schemas["ReportConditionField"];
export type Compare = "Contains" | "Equals" | "NotEquals" | "After" | "Before" | "From" | "To";
/** `ReportCondition` of the specification. The options of a run have no shape of their own there, so it stands here. */
export interface Condition {
  Field: string;
  Compare: Compare;
  Values: readonly (string | number | boolean)[];
  DateFrom?: Day;
  DateTo?: Day;
  ValueKind?: string;
  Value?: string | number;
}

export interface Draft {
  /** For the page alone: a row has no name of its own. */
  key: number;
  field: string;
  compare: Compare;
  /** A text, a number, or a day as it was typed. */
  text: string;
  /** What was ticked: texts, or numbers of records, or yes and no. */
  chosen: readonly (string | number | boolean)[];
  from: Day | null;
  to: Day | null;
  /** Of a lab result. */
  valueKind: string;
  value: string;
}
/** As many as the API takes. */
export const most = 20;

const all: readonly Compare[] = ["Contains", "Equals", "NotEquals", "After", "From", "Before", "To"];
const ordered = all.filter((one) => one !== "Contains");
const compareWords: Readonly<Record<Compare, string>> = {
  Contains: "contains",
  Equals: "is",
  NotEquals: "is not",
  After: "is more than",
  From: "is at least",
  Before: "is less than",
  To: "is at most",
};
const dayWords: Partial<Record<Compare, string>> = {
  After: "is after",
  From: "is on or after",
  Before: "is before",
  To: "is on or before",
};
/** The API takes only one for these. */
const only: Readonly<Record<string, Compare>> = { Problem: "Equals", Allergy: "Equals", Medication: "Contains" };
/** Of these kinds of lab results the value isn't compared: whatever it is, it is shown. */
const withoutValue = new Set(["SN", "FT", "ST", "TX"]);
export const hasValue = (valueKind: string): boolean => !withoutValue.has(valueKind);
const isCoded = (valueKind: string): boolean => valueKind === "CE" || valueKind === "CWE";

/** Those of its kind that the value can be compared by. */
export function comparesFor({ Field, Kind }: ConditionField, valueKind = ""): readonly Compare[] {
  const one = only[Field];
  if (one) return [one];
  if (Field === "LabResult") return isCoded(valueKind) || !hasValue(valueKind) ? ["Equals"] : ordered;
  if (Kind === "Text") return Field === "Birthday" ? ordered : all;
  return Kind === "Number" || Kind === "Date" ? ordered : ["Equals", "NotEquals"];
}

/** Where what is compared are days, "more" is "after". */
export function compareText({ Field, Kind }: ConditionField, compare: Compare, valueKind = ""): string {
  const isOfDays = Kind === "Date" || Field === "Birthday" || ["DT", "TS", "TM"].includes(valueKind);
  return (isOfDays && dayWords[compare]) || compareWords[compare];
}

const needs: Readonly<Record<string, readonly Permission[]>> = {
  PatientBirthdate: ["PatientDOBView"],
  Birthday: ["PatientDOBView"],
  BirthMonth: ["PatientDOBView"],
  SSN: ["PatientSSNView"],
  ReferralSSN: ["PatientSSNView"],
};
const known = new Set<string>(["Text", "Number", "Date", "YesNo", "Choice", "Definition", "Provider", "FeeSchedule"]);
/** As in the Windows app, what somebody may not see is no column of theirs and no condition. */
export const isOffered = (report: string, field: string, may: (one: Permission) => boolean): boolean =>
  (needs[field] ?? []).every(may) && (report !== "ReferralsRaw" || field !== "SSN" || may("ReferralEdit"));
/** One of a kind that came later is left out. */
export const isKnown = ({ Kind }: ConditionField): boolean => known.has(Kind);

const fieldNames: Readonly<Record<string, string>> = {
  AddrNote: "Address Note",
  ApptModNote: "Appointment Note",
  BirthMonth: "Month of birth",
  Birthdate: "Age",
  Birthday: "Birthday (month/day)",
  CommPref: "Communication Preference",
  EstBalance: "Estimated Balance",
  FamFinUrgNote: "Family Urgent Financial Note",
  FeeSched: "Fee Schedule",
  FirstCompleteProc: "First Complete Proc",
  FirstVisit: "First Visit Date",
  FName: "First Name",
  HmPhone: "Home Phone",
  LabResult: "Lab Result",
  LastCompleteProc: "Last Complete Proc",
  LastVisit: "Last Visit Date",
  LName: "Last Name",
  MedUrgNote: "Medical Urgent Note",
  MName: "Middle Name",
  MiddleI: "Middle Initial",
  NotPerson: "Not a Person",
  PatNum: "Patient Number",
  PatientBirthdate: "Birthdate",
  PatStatus: "Status",
  Phone2: "Phone 2",
  PriProv: "Primary Provider",
  ReferralNum: "Referral Number",
  ReferredByPatient: "Referred From Patient",
  ReferredByProvider: "Referred From Provider",
  SecProv: "Secondary Provider",
  SSN: "SSN",
  ST: "State",
  UsingTIN: "Uses a TIN",
  WirelessPhone: "Cell Phone",
  WkPhone: "Work Phone",
};
export const fieldName = (field: string): string => fieldNames[field] ?? inWords(field);

const examples: Readonly<Record<string, string>> = {
  Allergy: "Its whole name, as in the practice's list.",
  BirthMonth: "1 to 12.",
  Birthdate: "In years, such as 22.",
  Birthday: "Such as 12/31.",
  LabResult: "The LOINC code, such as 1004-1.",
  Medication: "A part of its name, such as Albuterol.",
  Problem: "The ICD-9 or the SNOMED CT code.",
  ReferredByPatient: "The last name.",
  ReferredByProvider: "The last name.",
  SSN: "Only digits: 123456789.",
};
export const exampleOf = (field: string): string | undefined => examples[field];

export const valueKinds: Readonly<Record<string, string>> = {
  NM: "Numeric",
  CE: "Coded Entry",
  CWE: "Coded with Exceptions",
  DT: "Date",
  FT: "Formatted Text",
  SN: "Structured Numeric",
  ST: "String Data",
  TM: "Time",
  TS: "Time Stamp",
  TX: "Text Data",
};

/** What can be ticked for a field; nothing where it is typed. */
export function choicesFor(
  { Field, Kind, Values, Category }: ConditionField,
  names: Names,
): readonly { value: string | number | boolean; text: string }[] | undefined {
  const records = (from: readonly Named[]) => from.map(({ number, name }) => ({ value: number, text: name }));
  switch (Kind) {
    case "YesNo":
      return [
        { value: true, text: "Yes" },
        { value: false, text: "No" },
      ];
    case "Choice":
      return (Values ?? []).map((value) => ({ value, text: valueName(Field, value) }));
    case "Definition":
      return [...records(names.definitions(Category ?? "")), { value: 0, text: "None" }];
    case "Provider":
      return [...records(names.providers), { value: 0, text: "None" }];
    case "FeeSchedule":
      return [...records(names.feeSchedules), { value: 0, text: "None" }];
    default:
      return undefined;
  }
}

export function newDraft(report: string, field: ConditionField, key: number): Draft {
  const valueKind = field.ValueKinds ? (field.ValueKinds.includes("NM") ? "NM" : (field.ValueKinds[0] ?? "")) : "";
  const compare = comparesFor(field, valueKind)[0] ?? "Equals";
  // In the Patient List it was only a column: all of them leave nobody out.
  const chosen = report === "EhrPatientList" && field.Field === "Gender" ? (field.Values ?? []) : [];
  return { key, field: field.Field, compare, text: "", chosen, from: null, to: null, valueKind, value: "" };
}

type Read = { condition: Condition } | { fault: string };

const two = (text: string) => text.padStart(2, "0");
const hasDay = (month: number, day: number) =>
  month >= 1 && month <= 12 && day >= 1 && day <= new Date(Date.UTC(2028, month, 0)).getUTCDate();

/** One text as the field takes it. */
function readText({ Field, Kind }: ConditionField, text: string, today: Day): string | number | { fault: string } {
  if (Kind === "Number") {
    if (!/^-?\d+(\.\d{1,2})?$/.test(text)) return { fault: "Enter a number." };
    if (Field === "BirthMonth" && !/^([1-9]|1[0-2])$/.test(text)) return { fault: "Enter a month, 1 to 12." };
    return Number(text);
  }
  if (Kind === "Date") return readDate(text, today).value ?? { fault: "Enter a date, such as 12/31/2026." };
  if (Field === "Birthday") {
    const [, month = "", day = ""] = /^(\d{1,2})[/-](\d{1,2})$/.exec(text) ?? [];
    return hasDay(Number(month), Number(day)) ? `${two(month)}-${two(day)}` : { fault: "Enter month and day: 12/31." };
  }
  if (Field === "SSN") {
    const digits = text.replace(/[\s-]/g, "");
    return /^\d+$/.test(digits) ? digits : { fault: "Enter only digits." };
  }
  return text;
}

function readLab(draft: Draft, today: Day): Pick<Condition, "ValueKind" | "Value"> | { fault: string } {
  const { valueKind: ValueKind } = draft;
  if (!hasValue(ValueKind)) return { ValueKind };
  const text = draft.value.trim();
  if (!text) return { fault: "Enter the lab value." };
  switch (ValueKind) {
    case "NM":
      return /^-?\d+(\.\d+)?$/.test(text)
        ? { ValueKind, Value: Number(text) }
        : { fault: "Enter a number as the lab value." };
    case "DT": {
      const day = readDate(text, today).value;
      return day ? { ValueKind, Value: day } : { fault: "Enter a date as the lab value." };
    }
    case "TS": {
      const day = readDate(text, today).value;
      if (day) return { ValueKind, Value: day.replaceAll("-", "") };
      return /^\d{4,14}$/.test(text) ? { ValueKind, Value: text } : { fault: "Enter a date as the lab value." };
    }
    case "TM":
      return /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(text)
        ? { ValueKind, Value: text }
        : { fault: "Enter a time as the lab value, such as 14:30." };
    default:
      return { ValueKind, Value: text };
  }
}

export function readDraft(draft: Draft, field: ConditionField, today: Day): Read {
  const { compare: Compare, text, chosen, from, to } = draft;
  const shared = { Field: field.Field, Compare };
  if (!["Text", "Number", "Date"].includes(field.Kind))
    return chosen.length > 0 ? { condition: { ...shared, Values: [...chosen] } } : { fault: "Choose at least one." };
  const typed = text.trim();
  if (!typed) return { fault: "Enter a value." };
  const value = readText(field, typed, today);
  if (typeof value === "object") return value;
  if (from && to && to < from) return { fault: "The dates are the wrong way round." };
  const lab = field.ValueKinds ? readLab(draft, today) : {};
  if ("fault" in lab) return lab;
  return {
    condition: {
      ...shared,
      Values: [value],
      ...(field.TakesDates && from && { DateFrom: from }),
      ...(field.TakesDates && to && { DateTo: to }),
      ...lab,
    },
  };
}

/** Typed again what was asked for, so that it can be changed. */
export function draftOf(condition: Condition, field: ConditionField, key: number): Draft {
  const { Compare: compare, Values, DateFrom, DateTo, ValueKind, Value } = condition;
  const isTyped = ["Text", "Number", "Date"].includes(field.Kind);
  const [first] = Values;
  const text = !isTyped
    ? ""
    : field.Kind === "Date"
      ? shortDate(String(first))
      : field.Field === "Birthday"
        ? String(first).replace("-", "/")
        : String(first ?? "");
  return {
    key,
    field: field.Field,
    compare,
    text,
    chosen: isTyped ? [] : Values,
    from: DateFrom ?? null,
    to: DateTo ?? null,
    valueKind: ValueKind ?? "",
    value: Value === undefined ? "" : ValueKind === "DT" ? shortDate(String(Value)) : String(Value),
  };
}

/** "Status is Inactive or Archived", for the line above the list and the paper. */
export function conditionWords(condition: Condition, field: ConditionField | undefined, names: Names): string {
  const { Field, Compare, Values, DateFrom, DateTo, ValueKind = "", Value } = condition;
  if (!field) return fieldName(Field);
  const choices = choicesFor(field, names);
  const isOfLab = Boolean(field.ValueKinds);
  const show = (value: unknown) =>
    choices?.find((one) => one.value === value)?.text ??
    (field.Kind === "Date"
      ? shortDate(String(value))
      : Field === "Birthday"
        ? String(value).replace("-", "/")
        : String(value));
  // All of them: it leaves nobody out, and is only a column.
  if (choices && Compare === "Equals" && choices.length === Values.length) return fieldName(Field);
  return [
    isOfLab ? `${fieldName(Field)} ${Values.join("")}` : fieldName(Field),
    isOfLab && Value === undefined ? "" : compareText(field, Compare, ValueKind),
    isOfLab
      ? Value === undefined
        ? ""
        : ValueKind === "DT"
          ? shortDate(String(Value))
          : String(Value)
      : Values.map(show).join(Compare === "NotEquals" ? " nor " : " or "),
    DateFrom && `from ${shortDate(DateFrom)}`,
    DateTo && `to ${shortDate(DateTo)}`,
  ]
    .filter(Boolean)
    .join(" ");
}
