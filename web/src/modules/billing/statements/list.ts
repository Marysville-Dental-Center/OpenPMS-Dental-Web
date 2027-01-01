// SPDX-License-Identifier: AGPL-3.0-or-later
// The Billing List: the statements that wait, or those that were sent, and which of them go with Send.
import type { Operations, Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import { type Cents, toCents } from "../../../ui/money";

export type Row = Schemas["BillingListRow"];
export type Mode = Schemas["StatementMode"];

export interface Filter {
  isSent: boolean;
  /** Null: from the beginning. */
  from: Day | null;
  /** Null: without an end. */
  to: Day | null;
  order: "BillingType" | "Name";
  /** Null: of all clinics. */
  clinics: readonly number[] | null;
}
export const firstFilter: Filter = { isSent: false, from: null, to: null, order: "BillingType", clinics: null };

/** What was sent is looked for by day, and begins with today. What waits is shown whole. */
export const withView = (filter: Filter, isSent: boolean, today: Day): Filter => ({
  ...filter,
  isSent,
  from: isSent ? today : null,
  to: isSent ? today : null,
});

/** So many in one answer. */
export const Limit = 1000;
export const queryOf = (
  { isSent, from, to, order, clinics }: Filter,
  Offset = 0,
): NonNullable<Operations["getBillingList"]["Query"]> => ({
  IsSent: isSent,
  ...(from && { DateFrom: from }),
  ...(to && { DateTo: to }),
  ...(clinics && { ClinicNums: [...clinics] }),
  Order: order,
  Limit,
  ...(Offset > 0 && { Offset }),
});

export const nameText = ({ LName, FName, MiddleI, Preferred, PatNum }: Row): string =>
  !LName && !FName
    ? // The patient's record is gone, and the statement still there.
      `No patient (${PatNum})`
    : `${LName}, ${Preferred ? `'${Preferred}' ` : ""}${[FName, MiddleI].filter(Boolean).join(" ")}`;

const modes: Record<Mode, string> = {
  Mail: "Mail",
  InPerson: "InPerson",
  Email: "Email",
  Electronic: "Electronic",
  API: "API",
};
export const modeText = (mode: Mode): string => modes[mode] ?? mode;

/** None where the practice doesn't take the insurance's estimate off a balance: no such number is shown then. */
export const dueCents = ({ BalTotal, InsEst }: Row, isInsSubtracted: boolean): Cents | null =>
  isInsSubtracted ? toCents(BalTotal) - toCents(InsEst) : null;

export interface Sums {
  count: number;
  electronic: number;
  mail: number;
  email: number;
  due: Cents;
}
export function sumsOf(rows: readonly Row[], isInsSubtracted: boolean): Sums {
  const count = (...wanted: Mode[]): number => rows.filter(({ Mode_ }) => wanted.includes(Mode_)).length;
  return {
    count: rows.length,
    electronic: count("Electronic"),
    mail: count("Mail", "InPerson"),
    email: count("Email"),
    due: rows.reduce((sum, row) => sum + (dueCents(row, isInsSubtracted) ?? toCents(row.BalTotal)), 0),
  };
}

/** Marked ones, or all that are shown. */
export const chosenOf = (rows: readonly Row[], marked: ReadonlySet<number>): Row[] => {
  const picked = rows.filter(({ StatementNum }) => marked.has(StatementNum));
  return picked.length > 0 ? picked : [...rows];
};

/** A statement about chosen entries only is edited by itself. */
export function manyOf(rows: readonly Row[]): { rows: Row[]; skipped: number } {
  const fit = rows.filter(({ LimitedCustomFamily }) => LimitedCustomFamily === "None");
  return { rows: fit, skipped: rows.length - fit.length };
}
export const onlyAlone = "Limited (Custom) Statements must be edited individually.";

/** Each part is as large as the API takes. */
export const partsOf = (nums: readonly number[], most = 10_000): number[][] => {
  const all = [...new Set(nums)];
  return Array.from({ length: Math.ceil(all.length / most) }, (_, at) => all.slice(at * most, (at + 1) * most));
};

export const wholeHistoryQuestion =
  "Sending statements electronically for all account history could result in many pages. Continue?";
/** Only what goes electronically is asked about, and only when it begins with the account. */
export const beginsWithAccount = (rows: readonly Row[]): boolean =>
  rows.some(({ Mode_, Options }) => Mode_ === "Electronic" && Options !== undefined && !Options.DateRangeFrom);

export type Batch = Schemas["WorkflowStatementMailing"];
/** Of the statements that would be deleted, how many lie in a print batch. */
export function countInBatches(batches: readonly Batch[], nums: readonly number[]): number {
  const wanted = new Set(nums);
  const waiting = batches.filter(({ State }) => State === "Waiting").flatMap(({ StatementNums }) => StatementNums);
  return new Set(waiting.filter((num) => wanted.has(num))).size;
}
/** Null: the batches could not be read. */
export function deleteText(count: number, inBatches: number | null): string {
  const all = `${count} unsent ${count === 1 ? "statement is" : "statements are"} deleted. What was sent stays.`;
  if (inBatches === null)
    return `${all} Some of them may wait in Print Batches to be printed: that could not be read now. They would be deleted too.`;
  return inBatches === 0
    ? all
    : `${all} Waiting in Print Batches to be printed: ${inBatches}. They would be deleted too, and could not be printed any more.`;
}

/** Of a list, a thousand of whose rows come at a time. */
export const withMore = (rows: readonly Row[], more: readonly Row[]): Row[] => {
  const have = new Set(rows.map(({ StatementNum }) => StatementNum));
  return [...rows, ...more.filter(({ StatementNum }) => !have.has(StatementNum))];
};
