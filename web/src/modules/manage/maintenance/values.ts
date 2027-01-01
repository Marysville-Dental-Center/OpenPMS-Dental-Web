// SPDX-License-Identifier: AGPL-3.0-or-later
// The checklist and the results of one completion: what may be entered, what is flagged, and how it reads (MaintValues.cs, MaintCorrections.cs).
// A value is kept as the API has it: "1" and "0", a number with a point, 2027-01-12, a text, or the name of a file.
import type { Schemas } from "../../../api/types";
import { type Day, readDate, shortDate } from "../../../ui/dates";

export type Field = Schemas["MaintField"];
export type Step = Schemas["MaintStep"];
export type Value = Schemas["MaintRecordValue"];
type Create = Schemas["MaintRecordValueCreate"];
type Type = NonNullable<Value["FieldType"]>;

export const fieldTypes: readonly { value: Type; text: string }[] = [
  { value: "PassFail", text: "Pass/Fail" },
  { value: "YesNo", text: "Yes/No" },
  { value: "Number", text: "Number" },
  { value: "Text", text: "Text" },
  { value: "Date", text: "Date" },
  { value: "Attachment", text: "Attachment" },
];
export const typeText = (type: Type | undefined): string => fieldTypes.find(({ value }) => value === type)?.text ?? "";

/** As it is typed; `undefined`: it is no number. */
export function readNumber(text: string): number | undefined {
  const typed = text.trim();
  const number = Number(typed);
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(typed) && Number.isFinite(number) ? number : undefined;
}
export const numberText = (value: number | undefined): string => String(Math.round((value ?? 0) * 1e6) / 1e6);

const withUnit = (text: string, Unit: string | undefined): string => (Unit?.trim() ? `${text} ${Unit.trim()}` : text);

/** "2 to 8 °C", "at least 2", "at most 8"; for a question which answer fails. */
export function limitsText({ FieldType, HasMin, ValueMin, HasMax, ValueMax, Unit, FailingAnswer }: Field): string {
  if (FieldType === "YesNo") {
    if (FailingAnswer === "None") return "records only";
    return FailingAnswer === "Yes" ? "fails on Yes" : "fails on No";
  }
  if (FieldType !== "Number" || !(HasMin || HasMax)) return "";
  if (HasMin && HasMax) return withUnit(`${numberText(ValueMin)} to ${numberText(ValueMax)}`, Unit);
  return withUnit(HasMin ? `at least ${numberText(ValueMin)}` : `at most ${numberText(ValueMax)}`, Unit);
}

export function shownValue({ FieldType, ValueText, Unit }: Pick<Value, "FieldType" | "ValueText" | "Unit">): string {
  if (!ValueText) return "";
  const isTrue = ValueText === "1";
  if (FieldType === "ChecklistStep") return isTrue ? "Done" : "Not done";
  if (FieldType === "PassFail") return isTrue ? "Pass" : "Fail";
  if (FieldType === "YesNo") return isTrue ? "Yes" : "No";
  if (FieldType === "Number") {
    const number = readNumber(ValueText);
    return number === undefined ? ValueText : withUnit(numberText(number), Unit);
  }
  return FieldType === "Date" && /^\d{4}-\d\d-\d\d$/.test(ValueText) ? shortDate(ValueText) : ValueText;
}

/** A Fail, the answer that fails, or a number outside of the limits, which themselves are good. */
export function isFlagged(field: Field, ValueText: string): boolean {
  if (!ValueText) return false;
  if (field.FieldType === "PassFail") return ValueText === "0";
  if (field.FieldType === "YesNo")
    return field.FailingAnswer !== "None" && ValueText === (field.FailingAnswer === "Yes" ? "1" : "0");
  const number = field.FieldType === "Number" ? readNumber(ValueText) : undefined;
  if (number === undefined) return false;
  return (
    (field.HasMin === true && number < (field.ValueMin ?? 0)) ||
    (field.HasMax === true && number > (field.ValueMax ?? 0))
  );
}
export const flagText = ({ FieldType }: Pick<Field, "FieldType">): string => {
  if (FieldType === "PassFail") return "Fail";
  return FieldType === "YesNo" ? "Failing answer" : "Out of range";
};

/** What is typed into a field as the API keeps it, or what is wrong with it. */
export function stored(type: Type | undefined, typed: string, today: Day): { value: string } | { fault: string } {
  const text = typed.trim();
  if (!text) return { value: "" };
  if (type === "Number") {
    const number = readNumber(text);
    return number === undefined ? { fault: "Please enter a number." } : { value: String(number) };
  }
  if (type === "Date") {
    const read = readDate(text, today);
    return read.fault === null ? { value: read.value ?? "" } : { fault: read.fault };
  }
  return { value: typed };
}

// ---- A completion while it is entered ------------------------------------------------------------------------------------------------------

/** One line: a step that is ticked, or a result. `was`: as it is recorded, when a completion is corrected. */
export interface Line {
  key: string;
  label: string;
  /** The item's field, or what is left of it where it was deleted since. */
  field: Field | null;
  step: Step | null;
  was: Value | null;
  value: string;
}
export const isStep = (line: Line): boolean => line.step !== null;

export function newLines(steps: readonly Step[], fields: readonly Field[]): readonly Line[] {
  return [
    ...steps.map((step) => ({
      key: `step ${step.MaintStepNum}`,
      label: step.Description ?? "",
      step,
      field: null,
      was: null,
      value: "0",
    })),
    ...fields.map((field) => ({
      key: `field ${field.MaintFieldNum}`,
      label: field.FieldName ?? "",
      field,
      step: null,
      was: null,
      value: "",
    })),
  ];
}

const currentField = (value: Value, fields: readonly Field[]): Field | undefined =>
  value.MaintFieldNum
    ? fields.find((one) => one.MaintFieldNum === value.MaintFieldNum && one.FieldType === value.FieldType)
    : undefined;

/** The lines as they were recorded, with the limits of today where the field is still there. A step keeps today's picture. */
export function recordedLines(
  values: readonly Value[],
  steps: readonly Step[],
  fields: readonly Field[],
): readonly Line[] {
  return [...values]
    .sort((one, other) => (one.ItemOrder ?? 0) - (other.ItemOrder ?? 0))
    .map((was) => {
      const common = {
        key: `value ${was.MaintRecordValueNum}`,
        label: was.Label ?? "",
        was,
        value: was.ValueText ?? "",
      };
      if (was.FieldType === "ChecklistStep") {
        const now = was.MaintStepNum ? steps.find((one) => one.MaintStepNum === was.MaintStepNum) : undefined;
        return { ...common, step: { ...now, Description: was.Label ?? "" }, field: null };
      }
      const field: Field = {
        ...currentField(was, fields),
        FieldName: was.Label ?? "",
        ...(was.FieldType && { FieldType: was.FieldType }),
        Unit: was.Unit ?? "",
      };
      return { ...common, step: null, field };
    });
}

/** What was recorded and isn't changed keeps its flag, whatever the limits are today. */
export function isLineFlagged({ field, was, value }: Line): boolean {
  if (!field) return false;
  return was && (was.ValueText ?? "") === value ? Boolean(was.IsFlagged) : isFlagged(field, value);
}
export const isAnyFlagged = (lines: readonly Line[]): boolean => lines.some(isLineFlagged);

const isChanged = ({ was, value }: Line): boolean => !was || (was.ValueText ?? "") !== value;
/** What stands at a line that can't be saved so. One that isn't changed is not checked again. */
export const lineFault = (line: Line): string | null =>
  line.field?.IsRequired && !line.value.trim() && isChanged(line) ? "A value is required." : null;

export const correctiveFault = (lines: readonly Line[], text: string): string | null =>
  isAnyFlagged(lines) && !text.trim() ? "A check failed. Please describe the corrective actions." : null;

export const valuesOf = (lines: readonly Line[]): Create[] =>
  lines.map((line, ItemOrder) => ({
    MaintStepNum: line.was ? (line.was.MaintStepNum ?? null) : (line.step?.MaintStepNum ?? null),
    MaintFieldNum: line.was ? (line.was.MaintFieldNum ?? null) : (line.field?.MaintFieldNum ?? null),
    ItemOrder,
    FieldType: line.field?.FieldType ?? "ChecklistStep",
    Label: line.label,
    Unit: line.field?.FieldType === "Number" ? (line.field.Unit ?? "") : "",
    ValueText: line.value,
    IsFlagged: isLineFlagged(line),
  }));

const orBlank = (text: string): string => text || "(blank)";
const lineText = (line: Line, ValueText: string): string => {
  const FieldType = line.field?.FieldType ?? "ChecklistStep";
  return orBlank(shownValue({ FieldType, ValueText, Unit: line.field?.Unit ?? "" }));
};
/** What a correction changes, as the question before it says it. Nothing: there is nothing to save. */
export function changesOf(
  lines: readonly Line[],
  before: { note: string; corrective: string },
  now: { note: string; corrective: string },
): readonly string[] {
  const changed = lines
    .filter(isChanged)
    .map((line) => `${line.label}: ${lineText(line, line.was?.ValueText ?? "")} → ${lineText(line, line.value)}`);
  const text = (name: string, old: string, mine: string) =>
    old === mine ? [] : [`${name}: ${orBlank(old)} → ${orBlank(mine)}`];
  return [
    ...changed,
    ...text("Note", before.note, now.note),
    ...text("Corrective actions", before.corrective, now.corrective.trim()),
  ];
}

// ---- The history -----------------------------------------------------------------------------------------------------------------------------

const steps = (values: readonly Value[]) => values.filter(({ FieldType }) => FieldType === "ChecklistStep");
export const hasStepNotDone = (values: readonly Value[]): boolean => steps(values).some((one) => one.ValueText !== "1");

/** "5 of 5"; "3 of 5, not done: Drain, Refill" */
export function checklistText(values: readonly Value[]): string {
  const all = steps(values);
  if (all.length === 0) return "";
  const open = all.filter(({ ValueText }) => ValueText !== "1");
  const rest = open.length > 0 ? `, not done: ${open.map(({ Label }) => Label).join(", ")}` : "";
  return `${all.length - open.length} of ${all.length}${rest}`;
}
export const resultsText = (values: readonly Value[], CorrectiveActions: string | undefined): string =>
  [
    ...values
      .filter(({ FieldType, ValueText }) => FieldType !== "ChecklistStep" && ValueText)
      .map((one) => `${one.Label}: ${shownValue(one)}`),
    ...(CorrectiveActions?.trim() ? [`Corrective actions: ${CorrectiveActions.trim()}`] : []),
  ].join("; ");
