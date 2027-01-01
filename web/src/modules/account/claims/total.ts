// SPDX-License-Identifier: AGPL-3.0-or-later
// A total payment that was entered on a claim: the row without a procedure. What of it can be changed, and what is sent.
import type { Operations } from "../../../api/types";
import type { Rights } from "../../../app/rights";
import type { Blocked } from "../../../ui/Button";
import type { Day } from "../../../ui/dates";
import { type Cents, dollars, toDollars } from "../../../ui/money";
import { cents, date } from "../words";
import type { ClaimProc, Data } from "./claim-rows";

type Body = Operations["saveClaimProc"]["Body"];

export interface TotalFields {
  insPay: Cents;
  deduct: Cents;
  writeOff: Cents;
  DateCP: Day | null;
  ProvNum: number | null;
  PayPlanNum: number | null;
  ClaimPaymentTracking: number | null;
  Remarks: string;
}

export const isTotal = (one: ClaimProc): boolean =>
  !one.ProcNum && !one.IsTransfer && (one.Status === "Received" || one.Status === "Supplemental");
export const totalPayments = ({ ClaimProcs }: Data): readonly ClaimProc[] => ClaimProcs.filter(isTotal);

export const totalFields = (of: ClaimProc): TotalFields => ({
  insPay: cents(of.InsPayAmt),
  deduct: cents(of.DedApplied),
  writeOff: cents(of.WriteOff),
  DateCP: of.DateCP ?? null,
  ProvNum: of.ProvNum || null,
  PayPlanNum: of.PayPlanNum || null,
  ClaimPaymentTracking: of.ClaimPaymentTracking || null,
  Remarks: of.Remarks ?? "",
});

const isOff = ({ needs, why }: Blocked): boolean => Boolean(needs || why);

/** `edit`: why nothing on the claim can be changed. */
export function totalBlock(of: ClaimProc, { missing }: Pick<Rights, "missing">, edit: Blocked): Blocked {
  const received = missing("ClaimProcReceivedEdit", { day: of.DateEntry ?? undefined });
  const all = [edit, received, missing("InsPayEdit", { day: of.DateCP ?? undefined })];
  return all.find(isOff) ?? {};
}

/** What keeps some of its fields as they are. On a check its amount and day are those of the check. */
export function totalHolds(of: ClaimProc, { missing }: Pick<Rights, "missing">) {
  const isOnCheck = Boolean(of.ClaimPaymentNum);
  const entered = of.SecDateEntry?.slice(0, 10);
  const writeOff = missing("InsWriteOffEdit", entered ? { day: entered } : {});
  const onCheck = { why: "It is on an insurance check. Take it off the check first, under Insurance Payments." };
  return {
    isOnCheck,
    writeOff: isOff(writeOff),
    provider: of.Status === "Received" && isOff(missing("ClaimProcClaimAttachedProvEdit")),
    /** A write-off that can't be changed can't be deleted either. */
    delete: isOnCheck ? onCheck : writeOff,
  };
}

/** The other rules are the API's, which says them in the same words. */
export function totalFaults(mine: TotalFields, of: ClaimProc): { [Field in keyof TotalFields]?: string } {
  const isBelow = mine.writeOff < 0 && of.Status !== "Supplemental";
  return {
    ...(!mine.DateCP && of.DateCP && { DateCP: "Please enter a date." }),
    ...(isBelow && { writeOff: "Only supplemental payments may have a negative write-off amount." }),
  };
}

/** Only what was changed: the others stay as they are stored. */
export function totalBody({ insPay, deduct, writeOff, ...rest }: Partial<TotalFields>): Body {
  return {
    ...rest,
    ...(insPay !== undefined && { InsPayAmt: toDollars(insPay) }),
    ...(deduct !== undefined && { DedApplied: toDollars(deduct) }),
    ...(writeOff !== undefined && { WriteOff: toDollars(writeOff) }),
  };
}

/** To tell several apart. */
export const totalName = (of: ClaimProc): string =>
  [date(of.DateCP), dollars(of.InsPayAmt ?? 0)].filter(Boolean).join(", ");
