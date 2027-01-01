// SPDX-License-Identifier: AGPL-3.0-or-later
// The lines of the insurance (FillIns of FormProcEdit, and the Get...Display methods of ClaimProcs in the Windows app).
import type { Schemas } from "../../../api/types";
import { showMoney, toCents } from "../../../ui/money";

type ClaimProc = Schemas["ClaimProc"];

const statusWords: Readonly<Record<Schemas["ClaimProcStatus"], string>> = {
  NotReceived: "NotRec",
  Received: "Recd",
  Preauth: "PreA",
  Adjustment: "",
  Supplemental: "Supp",
  CapClaim: "CapClaim",
  Estimate: "Est",
  CapComplete: "CapComp",
  CapEstimate: "CapEst",
  InsHist: "InsHist",
};
export const statusOf = ({ Status, IsOverpay }: ClaimProc): string =>
  Status === "NotReceived" && IsOverpay ? "PndSup" : Status ? statusWords[Status] : "";

/** -1 stands for nothing. What somebody has typed over goes before what was worked out. */
const first = (...amounts: readonly (number | undefined)[]): number | undefined =>
  amounts.find((one) => one !== undefined && one !== -1);
const money = (amount: number | undefined) => (amount === undefined ? "" : showMoney(toCents(amount)));

/** Name and amount, in the order of the Windows app's columns. Without those that have none. */
export function amountsOf(one: ClaimProc): readonly (readonly [name: string, amount: string])[] {
  const isCapitation = one.Status === "CapEstimate" || one.Status === "CapComplete";
  if (one.NoBillIns && !isCapitation) return [];
  const isEstimate = one.Status === "Estimate";
  const isStill = isEstimate || one.Status === "CapEstimate";
  const deductible = isCapitation
    ? undefined
    : isEstimate
      ? first(one.DedEstOverride, one.DedEst)
      : (one.DedApplied ?? 0);
  const percent = isCapitation ? undefined : first(one.PercentOverride, one.Percentage);
  const estimate = isCapitation
    ? undefined
    : isEstimate
      ? first(one.InsEstTotalOverride, one.InsEstTotal ?? 0)
      : (one.InsPayEst ?? 0);
  const all: readonly (readonly [string, string])[] = [
    ["Copay", money(first(one.CopayOverride, one.CopayAmt))],
    ["Deduct", deductible !== undefined && deductible > 0 ? money(deductible) : ""],
    ["Percent", percent === undefined ? "" : String(percent)],
    ["Ins Est", money(estimate)],
    ["Ins Pay", isStill ? "" : money(one.InsPayAmt ?? 0)],
    ["Write-off", isStill ? money(first(one.WriteOffEstOverride, one.WriteOffEst)) : money(one.WriteOff ?? 0)],
  ];
  return all.filter(([, amount]) => amount !== "");
}

/** What the box Do Not Bill to Ins shows. Null: for some of them. */
export function noBillOf(all: readonly ClaimProc[]): boolean | null {
  const not = all.filter((one) => one.NoBillIns).length;
  return not === 0 ? false : not === all.length ? true : null;
}

/** Those that the box reaches. */
const withBox: ReadonlySet<string> = new Set(["Estimate", "CapClaim", "CapEstimate"]);
export const isWithBox = ({ Status }: ClaimProc): boolean => withBox.has(Status ?? "");

/** "Pri", "Sec", "Med"; nothing for a plan that the patient hasn't any more. */
export function rankOf(
  { InsSubNum, PlanNum }: ClaimProc,
  { PatPlans, InsPlans, InsSubs }: Pick<Schemas["ProcedureEditData"], "PatPlans" | "InsPlans" | "InsSubs">,
): string {
  const isMedical = (number: number | null | undefined) =>
    InsPlans.find((plan) => plan.PlanNum === number)?.IsMedical ?? false;
  if (isMedical(PlanNum)) return "Med";
  const dental = PatPlans.filter(
    (one) => !isMedical(InsSubs.find((sub) => sub.InsSubNum === one.InsSubNum)?.PlanNum),
  ).toSorted((one, other) => (one.Ordinal ?? 0) - (other.Ordinal ?? 0));
  return ["Pri", "Sec"][dental.findIndex((one) => one.InsSubNum === InsSubNum)] ?? "";
}
