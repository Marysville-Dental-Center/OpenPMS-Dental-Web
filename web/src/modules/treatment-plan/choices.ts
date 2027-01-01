// SPDX-License-Identifier: AGPL-3.0-or-later
// Which amounts and facts of a procedure stand in columns, and which are offered under "Columns". Three layers, the later one wins: three
// columns show first; the practice's Display Fields say what there is, in which order and by which name; a person shows, hides and moves.
import type { Payer } from "./estimate";
import { chosenFields } from "./fields";
import type { Field } from "./lists";
import type { ProcedureRow } from "./rows";

/** These stand in the row itself, in their old order: the name with what belongs to it. They are no columns any more. */
const ofTheRow = ["Done", "Priority", "Tth", "Surf", "Code", "Sub", "Description", "Appt"] as const;
export type RowPart = (typeof ofTheRow)[number];

/** Pri Ins, Sec Ins and DPlan in one. */
export const insurance = "Insurance";
const first = new Set(["Fee", insurance, "Pat"]);
/** What shows in the Windows app while the practice has chosen nothing. Anything else is there because the practice wants to see it. */
const usual = new Set(["Fee", "Allowed", "Pri Ins", "Sec Ins", "DPlan", "Discount", "Pat"]);

export interface ColumnChoice {
  /** The name of the display field, or `insurance`. */
  id: string;
  title: string;
  /** The old name, where the title is another one. */
  hint?: string;
  isShown: boolean;
}

/** What a person chose, by id. */
export interface PersonsColumns {
  shown?: Readonly<Record<string, boolean>>;
  /** From left to right. Columns that it doesn't name stay behind the one before them. */
  order?: readonly string[];
}

/** What the practice shows of a procedure besides its name and amounts. A practice that has no codes in its list sees none here. */
export const partsOfRow = (fields: readonly Field[]): ReadonlySet<RowPart> => {
  const there = new Set(chosenFields(fields).map(({ name }) => name));
  return new Set(ofTheRow.filter((part) => there.has(part)));
};

/** A small mark at the name: the letters that the column had, and what they mean. */
export interface Mark {
  text: string;
  hint: string;
}

const ofAppointment = {
  X: "On an appointment",
  U: "On the unscheduled list",
  P: "On a planned appointment",
} as const;

/** The marks of a row, in the old order of their columns. Only those whose column the practice has. */
export function marksOf(
  row: Pick<ProcedureRow, "isDone" | "isSubstituted" | "appointment">,
  parts: ReadonlySet<RowPart>,
): readonly Mark[] {
  const marks: Mark[] = [];
  if (row.isDone && parts.has("Done")) marks.push({ text: "Done", hint: "The procedure is complete" });
  if (row.isSubstituted && parts.has("Sub"))
    marks.push({ text: "Sub", hint: "One of the patient's plans pays another code for this one" });
  if (row.appointment && parts.has("Appt")) marks.push({ text: row.appointment, hint: ofAppointment[row.appointment] });
  return marks;
}

/** The card Estimate has the sums of the first three. Any other column gets its total in a last row of the list. */
export const hasTotalRow = (columns: readonly ColumnChoice[]): boolean =>
  columns.some(({ id, isShown }) => isShown && !first.has(id));

export function columnChoices(
  fields: readonly Field[],
  payer: Payer,
  { shown, order }: PersonsColumns = {},
): readonly ColumnChoice[] {
  const isPractices = fields.length > 0;
  const columns: ColumnChoice[] = [];
  const add = (id: string, title: string, hint?: string) =>
    columns.push({
      id,
      title,
      ...(hint && hint !== title && { hint }),
      isShown: shown?.[id] ?? (first.has(id) || (isPractices && !usual.has(id))),
    });
  const addInsurance = (title: string, hint: string) => {
    if (!columns.some((column) => column.id === insurance)) add(insurance, title, hint);
  };
  for (const { name, title } of chosenFields(fields)) {
    if ((ofTheRow as readonly string[]).includes(name)) continue;
    if (name === "DPlan") {
      if (payer === "discountPlan") addInsurance(title, "Discount plan");
    } else if (name === "Allowed") {
      if (payer === "insurance") add(name, title);
    } else if (name === "Pri Ins" || name === "Sec Ins") {
      if (payer !== "insurance") continue;
      addInsurance(insurance, "Pri Ins and Sec Ins");
      add(name, title);
    } else if (name === "Pat") add(name, title === name ? "Patient" : title, name);
    else add(name, title);
  }
  return inOrder(columns, order);
}

function inOrder(columns: readonly ColumnChoice[], order: readonly string[] | undefined): readonly ColumnChoice[] {
  if (!order) return columns;
  const result = order.flatMap((id) => columns.filter((column) => column.id === id));
  columns.forEach((column, at) => {
    if (result.includes(column)) return;
    const before = columns.slice(0, at).findLast((one) => result.includes(one));
    result.splice(before ? result.indexOf(before) + 1 : 0, 0, column);
  });
  return result;
}
