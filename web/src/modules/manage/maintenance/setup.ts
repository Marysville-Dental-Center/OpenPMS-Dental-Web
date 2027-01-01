// SPDX-License-Identifier: AGPL-3.0-or-later
// One item while it is set up: its schedule, its checklist and its result fields (FormMaintItemEdit, FormMaintFieldEdit, MaintSetup.cs).
import type { Schemas } from "../../../api/types";
import type { Faults } from "../../../app/form";
import type { Day } from "../../../ui/dates";
import { type Assignee, assigneeOf, type Item } from "./schedule";
import { type Field, numberText, readNumber, type Step } from "./values";

type Request = Schemas["MaintItemSetupRequest"];
export type ScheduleType = NonNullable<Item["ScheduleType"]>;
export type Unit = NonNullable<Item["IntervalUnit"]>;

export interface StepDraft {
  key: string;
  MaintStepNum: number | null;
  text: string;
  /** The name of its picture; empty without one. */
  picture: string;
}
export interface FieldDraft {
  key: string;
  MaintFieldNum: number | null;
  name: string;
  type: NonNullable<Field["FieldType"]>;
  unit: string;
  /** As typed. Empty: no limit. */
  min: string;
  max: string;
  isRequired: boolean;
  failing: NonNullable<Field["FailingAnswer"]>;
}
export interface Draft {
  name: string;
  description: string;
  equipment: number;
  schedule: ScheduleType;
  count: string;
  unit: Unit;
  weekdays: number;
  anchor: Day | null;
  lead: string;
  assigned: Assignee;
  isHidden: boolean;
  steps: readonly StepDraft[];
  fields: readonly FieldDraft[];
}

export const newDraft = (today: Day): Draft => ({
  name: "",
  description: "",
  equipment: 0,
  schedule: "Interval",
  count: "1",
  unit: "Months",
  weekdays: 0,
  anchor: today,
  lead: "7",
  assigned: "none",
  isHidden: false,
  steps: [],
  fields: [],
});

const stepDraft = (step: Step): StepDraft => ({
  key: `step ${step.MaintStepNum}`,
  MaintStepNum: step.MaintStepNum ?? null,
  text: step.Description ?? "",
  picture: step.ImageFileName ?? "",
});
const fieldDraft = (field: Field): FieldDraft => ({
  key: `field ${field.MaintFieldNum}`,
  MaintFieldNum: field.MaintFieldNum ?? null,
  name: field.FieldName ?? "",
  type: field.FieldType ?? "PassFail",
  unit: field.Unit ?? "",
  min: field.HasMin ? numberText(field.ValueMin) : "",
  max: field.HasMax ? numberText(field.ValueMax) : "",
  isRequired: field.IsRequired ?? false,
  failing: field.FailingAnswer ?? "No",
});
export const newField = (key: string): FieldDraft => ({ ...fieldDraft({}), key, MaintFieldNum: null });
export const newStep = (key: string): StepDraft => ({ key, MaintStepNum: null, text: "", picture: "" });

export const draftOf = (item: Item, steps: readonly Step[], fields: readonly Field[]): Draft => ({
  name: item.ItemName ?? "",
  description: item.Description ?? "",
  equipment: item.EquipmentNum ?? 0,
  schedule: item.ScheduleType ?? "Interval",
  count: String(Math.max(1, item.IntervalCount ?? 1)),
  unit: item.IntervalUnit ?? "Months",
  weekdays: item.Weekdays ?? 0,
  anchor: item.DateAnchor ?? null,
  lead: String(item.LeadDays ?? 0),
  assigned: assigneeOf(item),
  isHidden: item.IsHidden ?? false,
  steps: steps.map(stepDraft),
  fields: fields.map(fieldDraft),
});

/** `undefined`: no whole number from the least to the most. */
function wholeIn(text: string, least: number, most: number): number | undefined {
  const number = /^\d{1,6}$/.test(text.trim()) ? Number(text) : Number.NaN;
  return number >= least && number <= most ? number : undefined;
}

export type Fault = Faults<Draft>;
export function faultsOf(draft: Draft): Fault {
  const isWeekdays = draft.schedule === "Weekdays";
  return {
    name: draft.name.trim() ? null : "Please enter a name.",
    anchor: draft.anchor ? null : "Please enter a valid start date.",
    weekdays: isWeekdays && draft.weekdays === 0 ? "Please check at least one weekday." : null,
    count:
      isWeekdays || wholeIn(draft.count, 1, 1000) !== undefined
        ? null
        : "The number of days, weeks, months or years must be from 1 to 1000.",
    lead: wholeIn(draft.lead, 0, 365) !== undefined ? null : "The reminder lead time must be from 0 to 365 days.",
    steps: draft.steps.every(({ text }) => text.trim()) ? null : "Please enter a text for each step, or delete it.",
    fields: draft.fields.some((one) => Object.values(fieldFaults(one)).some(Boolean))
      ? "Please correct the result fields."
      : null,
  };
}

export function fieldFaults({ name, type, min, max }: FieldDraft): { name?: string; min?: string; max?: string } {
  const isNumber = type === "Number";
  const [least, most] = [readNumber(min), readNumber(max)];
  const isReversed = least !== undefined && most !== undefined && least > most;
  return {
    ...(!name.trim() && { name: "Please enter a field name." }),
    ...(isNumber && min.trim() && least === undefined && { min: "Please enter a number for the minimum." }),
    ...(isNumber && max.trim() && most === undefined && { max: "Please enter a number for the maximum." }),
    ...(isNumber && isReversed && { max: "The minimum must not be greater than the maximum." }),
  };
}

const numberOf = (assigned: Assignee, letter: "U" | "G"): number | null =>
  assigned.startsWith(letter) ? Number(assigned.slice(1)) : null;

/** The whole item, as the API takes it: what is left out there is cleared. */
export function itemOf(draft: Draft): Request["Item"] {
  const isWeekdays = draft.schedule === "Weekdays";
  return {
    ItemName: draft.name.trim(),
    Description: draft.description,
    EquipmentNum: draft.equipment || null,
    ScheduleType: draft.schedule,
    IntervalCount: wholeIn(draft.count, 1, 1000) ?? 1,
    IntervalUnit: draft.unit,
    Weekdays: isWeekdays ? draft.weekdays : 0,
    DateAnchor: draft.anchor,
    LeadDays: wholeIn(draft.lead, 0, 365) ?? 0,
    UserNumAssigned: numberOf(draft.assigned, "U"),
    UserGroupNumAssigned: numberOf(draft.assigned, "G"),
    IsHidden: draft.isHidden,
  };
}

export function bodyOf(draft: Draft): Request {
  return {
    Item: itemOf(draft),
    Steps: draft.steps.map(({ MaintStepNum, text, picture }) => ({
      ...(MaintStepNum && { MaintStepNum }),
      Description: text.trim(),
      ImageFileName: picture,
    })),
    Fields: draft.fields.map(({ MaintFieldNum, name, type, unit, min, max, isRequired, failing }) => {
      const [least, most] = type === "Number" ? [readNumber(min), readNumber(max)] : [];
      return {
        ...(MaintFieldNum && { MaintFieldNum }),
        FieldName: name.trim(),
        FieldType: type,
        // What belongs to another type isn't kept for nothing.
        Unit: type === "Number" ? unit.trim() : "",
        HasMin: least !== undefined,
        ValueMin: least ?? 0,
        HasMax: most !== undefined,
        ValueMax: most ?? 0,
        IsRequired: isRequired,
        FailingAnswer: type === "YesNo" ? failing : "No",
      };
    }),
  };
}

/** One place up or down; at either end it stays. */
export function moved<One>(list: readonly One[], at: number, by: 1 | -1): readonly One[] {
  const one = list[at];
  const other = list[at + by];
  if (one === undefined || other === undefined) return list;
  const next = [...list];
  next[at] = other;
  next[at + by] = one;
  return next;
}
