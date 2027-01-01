// SPDX-License-Identifier: AGPL-3.0-or-later
// The procedures of a claim with their amounts, and below them the sums: on the claim's page, while a payment is entered, and where a claim
// is opened within the account.
import type { Schemas } from "../../../api/types";
import { toothShown } from "../../../app/teeth";
import type { Cents } from "../../../ui/money";
import type { Lists } from "../lists";
import { cents, date } from "../words";

export type Data = Schemas["ClaimEditData"];
export type ClaimProc = Schemas["ClaimProc"];
type Procedure = Schemas["Procedure"];

export interface Amounts {
  /** Billed to Ins. */
  billed: Cents;
  deduct: Cents;
  /** `null`: nobody typed one. */
  allowed: Cents | null;
  insEst: Cents;
  insPay: Cents;
  writeOff: Cents;
}

export interface ClaimRow extends Amounts {
  key: string;
  of: ClaimProc;
  procedure: Procedure | undefined;
  number: string;
  date: string;
  provider: string;
  code: string;
  tooth: string;
  description: string;
  fee: Cents;
  /** Pat Resp: the fee less what insurance paid and wrote off. */
  patient: Cents;
  status: string;
  /** It is on an insurance payment. */
  isPaid: boolean;
  tracking: string;
  remarks: string;
}

/** As in the account: times units, at least one. */
export const feeOf = (procedure: Procedure | undefined): Cents =>
  cents(procedure?.ProcFee) * Math.max(1, (procedure?.BaseUnits ?? 0) + (procedure?.UnitQty ?? 0));

type HasStatus = { Status?: ClaimProc["Status"] | undefined };

/** A supplemental payment belongs to a fee that counts already. */
export const patientPart = (
  { Status }: HasStatus,
  fee: Cents,
  { insPay, writeOff }: Pick<Amounts, "insPay" | "writeOff">,
): Cents => (Status === "Supplemental" ? 0 : fee) - insPay - writeOff;

export const amountsOf = (of: ClaimProc): Amounts => ({
  billed: cents(of.FeeBilled),
  deduct: cents(of.DedApplied),
  allowed: (of.AllowedOverride ?? -1) < 0 ? null : cents(of.AllowedOverride),
  insEst: cents(of.InsPayEst),
  insPay: cents(of.InsPayAmt),
  writeOff: cents(of.WriteOff),
});

export function statusText({ Status, IsOverpay, IsTransfer }: ClaimProc): string {
  switch (Status) {
    case "Received":
      return "Recd";
    case "NotReceived":
      return IsOverpay ? "PndSup" : "NotRec";
    case "Preauth":
      return "PreA";
    case "Supplemental":
      return IsTransfer ? "Txfr" : "Supp";
    case "CapClaim":
      return "Cap";
    default:
      return "";
  }
}

/** Money that came and is on no insurance payment yet says so in place of its day. */
export const isNotFinal = ({ InsPayAmt, ClaimPaymentNum }: ClaimProc): boolean =>
  cents(InsPayAmt) > 0 && !ClaimPaymentNum;

/** A name for the code that was sent; with the practice's setting for the one of the chart, unless the plan got another code. */
function descriptionOf(of: ClaimProc, procedure: Procedure | undefined, data: Data, lists: Lists): string {
  if (!of.ProcNum) return of.Status === "NotReceived" ? "Estimate" : "Total Payment";
  const own = lists.code(procedure?.CodeNum);
  const sent = lists.find("ProcedureCodes", "ProcCode", of.CodeSent);
  const plan = data.InsPlans.find((one) => one.PlanNum === of.PlanNum);
  const isOther = (own?.AlternateCode1 && plan?.UseAltCode) || (own?.MedicalCode && plan?.IsMedical);
  const code = lists.isOn("ClaimPrintProcChartedDesc") && !isOther ? own : sent;
  return `${sent?.IsCanadianLab ? "^ ^ " : ""}${code?.Descript ?? ""}`;
}

export function rowOf(of: ClaimProc, data: Data, lists: Lists, key = String(of.ClaimProcNum)): ClaimRow {
  const procedure = data.Procedures.find((one) => of.ProcNum && one.ProcNum === of.ProcNum);
  const amounts = amountsOf(of);
  const fee = feeOf(procedure);
  return {
    key,
    of,
    procedure,
    number: of.LineNumber ? String(of.LineNumber) : "",
    date: isNotFinal(of) ? "Not Final" : date(of.ProcNum ? of.ProcDate : of.DateCP),
    provider: lists.provider(of.ProvNum),
    code: of.ProcNum ? (of.CodeSent ?? "") : "",
    tooth: toothShown(procedure?.ToothNum ?? "", lists.numbering),
    description: descriptionOf(of, procedure, data, lists),
    fee,
    ...amounts,
    patient: patientPart(of, fee, amounts),
    status: statusText(of),
    isPaid: Boolean(of.ClaimPaymentNum),
    tracking: lists.defName(of.ClaimPaymentTracking),
    remarks: of.Remarks ?? "",
  };
}

/** In the order of the API, which is the window's. */
export const claimRows = (data: Data, lists: Lists): readonly ClaimRow[] =>
  data.ClaimProcs.map((of) => rowOf(of, data, lists));

export type Totals = Pick<ClaimRow, "fee" | "billed" | "deduct" | "insEst" | "insPay" | "writeOff" | "patient"> & {
  allowed: Cents;
};

const sum = (values: readonly (Cents | null)[]): Cents => values.reduce<Cents>((all, one) => all + (one ?? 0), 0);

/** Sums of what shows. */
export function totalsOf(rows: readonly (Amounts & { fee: Cents; of: HasStatus })[]): Totals {
  const of = (name: keyof Amounts) => sum(rows.map((row) => row[name]));
  return {
    fee: sum(rows.map((row) => (row.of.Status === "Supplemental" ? 0 : row.fee))),
    billed: of("billed"),
    deduct: of("deduct"),
    allowed: of("allowed"),
    insEst: of("insEst"),
    insPay: of("insPay"),
    writeOff: of("writeOff"),
    patient: sum(rows.map((row) => patientPart(row.of, row.fee, row))),
  };
}

/** The sums of the stored rows, as the API has them. */
export const storedTotals = ({ Totals: of }: Data, rows: readonly ClaimRow[]): Totals => ({
  fee: totalsOf(rows).fee,
  billed: cents(of.FeeBilled),
  deduct: cents(of.DedApplied),
  allowed: cents(of.AllowedOverride),
  insEst: cents(of.InsPayEst),
  insPay: cents(of.InsPayAmt),
  writeOff: cents(of.WriteOff),
  patient: cents(of.PatPortion),
});
