// SPDX-License-Identifier: AGPL-3.0-or-later
// Periodic orthodontic claims that are due: what the list shows, and what becomes of each marked one.
import { ApiError } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { addDays, addMonths, type Day, parts } from "../../../ui/dates";

export type Due = Schemas["OrthoAutoClaim"];

export const nameOf = ({ LName, FName, MiddleI, Preferred }: Due): string =>
  `${LName}, ${Preferred ? `'${Preferred}' ` : ""}${FName}${MiddleI ? ` ${MiddleI}` : ""}`;

/** Whole months and days between two days, whichever comes first. */
export function span(one: Day, other: Day): { months: number; days: number } {
  const [from, to] = one <= other ? [one, other] : [other, one];
  const [start, end] = [parts(from), parts(to)];
  let months = (end.year - start.year) * 12 + end.month - start.month;
  if (addMonths(from, months) > to) months -= 1;
  const at = addMonths(from, months);
  let days = 0;
  while (addDays(at, days) < to) days += 1;
  return { months, days };
}
/** "15 months, 12 days" until the treatment is planned to end. Empty without a banding. */
export function remainingText({ DateBanding, MonthsTreat }: Due, today: Day): string {
  if (!DateBanding) return "";
  const { months, days } = span(addMonths(DateBanding, MonthsTreat), today);
  return `${months} months, ${days} days`;
}

/** Sent again after a lost answer, it is answered with the claim that it made, and makes no second one. */
export const claimKey = (ProcNum: number, PatPlanNum: number): string => `opms-orthoauto${ProcNum}-${PatPlanNum}`;

export const procedureBody = (due: Due): Operations["createProcedures"]["Body"] => ({
  PatNum: due.PatNum,
  Source: "OrthoAuto",
  Entries: [
    {
      CodeNum: due.CodeNum ?? 0,
      ProcStatus: "C",
      ProcDate: due.OrthoAutoNextClaimDate,
      ProvNum: due.ProvNum,
      ClinicNum: due.ClinicNum,
    },
  ],
});
export const claimBody = (due: Due, ProcNum: number): Operations["createClaimsFromProcedures"]["Body"] => ({
  PatNum: due.PatNum,
  ProcNums: [ProcNum],
  ClaimType: due.Ordinal === 2 ? "S" : "P",
  Source: "OrthoAuto",
  PatPlanNum: due.PatPlanNum,
  PlanNum: due.PlanNum,
  InsSubNum: due.InsSubNum,
  OrthoDateBanding: due.DateBanding,
  OrthoMonthsTreat: Math.max(0, Math.min(255, due.MonthsTreat)),
});

/** The server refused it, so there is surely no claim. Not after a lost answer or a fault of the server. */
export const isSurelyNotMade = (error: unknown): boolean =>
  error instanceof ApiError &&
  error.status >= 400 &&
  error.status < 500 &&
  error.status !== 408 &&
  !["save_in_doubt", "record_busy"].includes(error.code) &&
  !error.code.startsWith("idempotency_");

/** What becomes of one row. */
export type Outcome =
  | { is: "made" }
  /** `why` there is none. */
  | { is: "refused"; why: string }
  /** Nobody knows. The next try goes on with the same procedure. */
  | { is: "unknown"; why: string }
  /** No provider: the procedures of the banding were deleted. */
  | { is: "deleted" }
  | { is: "hidden"; code: string };
export interface Result {
  due: Due;
  outcome: Outcome;
}

const most = 10;
const listed = (head: string, lines: readonly string[]): string[] =>
  lines.length === 0
    ? []
    : [head, ...lines.slice(0, most), ...(lines.length > most ? [`and ${lines.length - most} more`] : [])];

/** What is said at the end. */
export function resultLines(results: readonly Result[]): string[] {
  const made = results.filter(({ outcome }) => outcome.is === "made").length;
  const named = (is: "refused" | "unknown") =>
    results.flatMap(({ due, outcome }) => (outcome.is === is ? [`${nameOf(due)}: ${outcome.why}`] : []));
  const codes = [...new Set(results.flatMap(({ outcome }) => (outcome.is === "hidden" ? [outcome.code] : [])))];
  const deleted = results.filter(({ outcome }) => outcome.is === "deleted").map(({ due }) => nameOf(due));
  return [
    `${made} ${made === 1 ? "claim" : "claims"} generated, ${results.length - made} not.`,
    ...(codes.length > 0 ? [`These procedures are in a hidden category: ${codes.join(", ")}.`] : []),
    ...(deleted.length > 0
      ? [`Claims could not be made for these patients because of deleted ortho procedures: ${deleted.join("; ")}.`]
      : []),
    ...listed("No claim was made for:", named("refused")),
    ...listed(
      "The claim may have been made all the same. If the patient is still listed, generate the claim again: nothing is made twice.",
      named("unknown"),
    ),
  ];
}
