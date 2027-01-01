// SPDX-License-Identifier: AGPL-3.0-or-later
// What somebody has changed in Edit Procedure, and what is sent of it.
import type { Operations, Schemas } from "../../../api/types";
import { type Day, shortDate } from "../../../ui/dates";
import { dayOf } from "../rows";

export type Values = Schemas["ProcedureUpdate"];
type Name = keyof Values;

/** Null, 0 and nothing are the same for a number that leads somewhere. */
const same = (one: unknown, other: unknown): boolean => (one || null) === (other || null);

/** Only what is another than it is stored. */
export function changesOf(stored: Values, edited: Values): Values {
  const changed = (Object.keys(edited) as Name[]).filter((name) => !same(stored[name], edited[name]));
  return Object.fromEntries(changed.map((name) => [name, edited[name]])) as Values;
}

const fieldNames: Readonly<Partial<Record<Name, string>>> = {
  CodeNum: "Procedure Code",
  ToothNum: "Tooth",
  Surf: "Surfaces",
  ToothRange: "Teeth",
  ProcStatus: "Procedure Status",
  ProcDate: "Date",
  DateTP: "Date TP",
  ProcFee: "Amount",
  ProvNum: "Provider",
  ClinicNum: "Clinic",
  Dx: "Diagnosis",
};
/**
 * What both have changed, another way: somebody else since one began, and one here. By the names of the fields; "BillingNote" is "Billing Note".
 */
export function clashesOf(begun: Values, now: Values, changes: Values): readonly string[] {
  return (Object.keys(changes) as Name[])
    .filter((name) => !same(begun[name], now[name]) && !same(now[name], changes[name]))
    .map((name) => fieldNames[name] ?? name.replace(/(?<=[a-z])(?=[A-Z])/g, " "));
}

/** What the amounts of the insurance go by. Only for these they are worked out anew while one types. */
const forAmounts: readonly Name[] = [
  "CodeNum",
  "ProcFee",
  "ProvNum",
  "ClinicNum",
  "ProcDate",
  "ToothNum",
  "Surf",
  "ToothRange",
  "UnitQty",
  "MedicalCode",
  "ProcStatus",
  "Discount",
];
export const forEstimate = (changes: Values): Values =>
  Object.fromEntries(forAmounts.flatMap((name) => (name in changes ? [[name, changes[name]]] : []))) as Values;

/** On which day it is complete: on its appointment's, else today. Words instead, where that can't be. */
export function dayToComplete(
  { AptNum, AptDateTime, IsAptGone }: { AptNum: number; AptDateTime?: string | null; IsAptGone?: boolean },
  today: Day,
): { day: Day; isAptGone: boolean } | { why: string } {
  const day = AptNum && !IsAptGone ? dayOf(AptDateTime) : null;
  if (day && day > today)
    return { why: `Not allowed because the procedure is on a future appointment, ${shortDate(day)}.` };
  return { day: day ?? today, isAptGone: AptNum > 0 && Boolean(IsAptGone) };
}

export interface Edit {
  changes: Values;
  /** Somebody has typed the fee: another code or provider didn't change it. */
  isFeeTyped: boolean;
  /** Do Not Bill to Ins, as it was clicked; null: it wasn't. */
  noBill: boolean | null;
  /** Canada: the two lab fees, in dollars, once one of them was changed. */
  labFees?: readonly number[] | null;
}

export type SaveBody = Operations["saveProcedure"]["Body"];

/** Null: nothing is changed, and nothing is sent. */
export function bodyOf(
  { changes, isFeeTyped, noBill, labFees = null }: Edit,
  estimates: readonly Pick<Schemas["ClaimProc"], "ClaimNum">[],
  isLocked = false,
): SaveBody | null {
  const isChanged = Object.keys(changes).length > 0;
  if (!isChanged && noBill === null && labFees === null && !isLocked) return null;
  return {
    ...(isChanged && { Procedure: changes }),
    ...(isFeeTyped && "ProcFee" in changes && { IsFeeTyped: true }),
    ...(noBill !== null && { NoBillIns: noBill }),
    ...(labFees && { LabFees: [...labFees] }),
    ...(isLocked && { IsLocked: true }),
    ClaimNumsSeen: [...new Set(estimates.flatMap(({ ClaimNum }) => ClaimNum || []))],
  };
}
