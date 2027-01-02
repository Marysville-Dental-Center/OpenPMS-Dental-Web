// SPDX-License-Identifier: AGPL-3.0-or-later
// Where a practice, or a carrier, has all insurance payments of an ortho treatment on one claim, the one with the banding: what is entered there
// instead of on a claim of Auto Ortho (Carriers.DoConsolidateOrthoPayments, InsPlans.GetOrthoAutoProc).
import type { Lists } from "../lists";
import type { Mode } from "./claim-payment";
import type { ClaimProc, Data } from "./claim-rows";

/** The rows of Auto Ortho's own procedure, whose payment belongs to the claim with the banding. */
function autoRows({ Claim, InsPlans, ClaimProcs, Procedures }: Data, lists: Lists): readonly ClaimProc[] {
  const plan = InsPlans.find((one) => one.PlanNum === Claim.PlanNum);
  if (!plan) return [];
  const own = lists.find("Carriers", "CarrierNum", plan.CarrierNum)?.OrthoInsPayConsolidate ?? "Global";
  const isOn = own === "Global" ? lists.isOn("OrthoInsPayConsolidated") : own === "ForceConsolidateOn";
  const code = plan.OrthoAutoProcCodeNumOverride || Number(lists.text("OrthoAutoProcCodeNum"));
  if (!isOn || !code) return [];
  const ofAuto = new Set(Procedures.filter(({ CodeNum }) => CodeNum === code).map(({ ProcNum }) => ProcNum));
  return ClaimProcs.filter(({ ProcNum }) => !!ProcNum && ofAuto.has(ProcNum));
}

/** `rows`: those that are still to be received here with 0.00; none when that was done before. */
export type Elsewhere = { refusal: string } | { rows: readonly ClaimProc[] };

/**
 * Why a payment isn't entered on this claim, or not on these rows. Nothing for all other claims. `taken`: the rows that By Procedure would take;
 * none when it can't take any, as after they were received with nothing.
 */
export function paidOnBanding(mode: Mode, data: Data, lists: Lists, taken: readonly number[]): Elsewhere | null {
  if (mode === "InPlace" || data.Claim.ClaimType === "PreAuth") return null;
  const auto = autoRows(data, lists);
  if (auto.length === 0) return null;
  if (mode === "ByProcedure") {
    const rows = auto.filter(({ ClaimProcNum = 0 }) => taken.includes(ClaimProcNum));
    const isDone = taken.length === 0 && auto.every((one) => one.Status === "Received" && !one.InsPayAmt);
    return rows.length > 0 || isDone ? { rows } : null;
  }
  if (auto.length < data.ClaimProcs.length) return null;
  return {
    refusal: `You may not attach ${mode === "Supplemental" ? "supplemental payments" : "payments"} to this claim. Please attach this payment to the claim with the original banding procedure.`,
  };
}

/** In the form of a payment that is open already: why it can't go on so. */
export const notHere = (found: Elsewhere): string =>
  "refusal" in found
    ? found.refusal
    : "A payment for the ortho auto procedure belongs to the claim with the original banding procedure. Press Cancel, then choose By Procedure: it leads there.";

/**
 * On the claim with the banding: the rows that a further payment goes to. Its banding procedures are those of the practice's list, or else every code
 * that begins with D8 (ProcedureCodes.GetOrthoBandingCodeNums).
 */
export function bandingRows({ ClaimProcs, Procedures }: Data, lists: Lists): readonly ClaimProc[] {
  const listed = lists.text("OrthoPlacementProcsList").split(",").map(Number).filter(Boolean);
  const isBanding = (CodeNum: number | null | undefined) =>
    listed.length > 0
      ? listed.includes(CodeNum ?? 0)
      : (lists.code(CodeNum)?.ProcCode ?? "").toUpperCase().startsWith("D8");
  const wanted = new Set(Procedures.filter(({ CodeNum }) => isBanding(CodeNum)).map(({ ProcNum }) => ProcNum));
  return ClaimProcs.filter((one) => one.Status === "Received" && !!one.ProcNum && wanted.has(one.ProcNum));
}

export const goToBanding = (isDone: boolean) => ({
  title: "Go to the claim with the banding?",
  text: `You have selected an ortho auto procedure with consolidated insurance payments turned on. Payments for this procedure must be made to the claim with the original banding procedure. ${isDone ? "Here it is received with 0.00 already." : "Here it is then received with 0.00."}`,
  yes: "Go to that claim",
});
/** The claims of the patient's next insurance that wait for this one. What follows a payment by itself asks about them; here nobody does. */
export function nextClaims({ Claim, ClaimNum, OtherClaimProcs, PatPlans }: Data): readonly number[] {
  const ordinal = (InsSubNum: number | null | undefined) =>
    PatPlans.find((one) => one.InsSubNum === InsSubNum)?.Ordinal ?? 0;
  const waiting = OtherClaimProcs.filter(
    (one) =>
      one.Status === "NotReceived" &&
      !!one.ClaimNum &&
      one.ClaimNum !== ClaimNum &&
      ordinal(one.InsSubNum) > ordinal(Claim.InsSubNum),
  );
  const next = Math.min(...waiting.map((one) => ordinal(one.InsSubNum)));
  const ofNext = waiting.filter((one) => ordinal(one.InsSubNum) === next);
  return [...new Set(ofNext.flatMap((one) => one.ClaimNum ?? []))];
}
export const noBanding =
  "The claim with the original banding procedure was not marked as received or could not be found. Please manually add the payment to that claim.";
/** The payment there is a further one on its banding procedures. */
export const bandingAddress = (ClaimNum: number): string => `/claims/${ClaimNum}?enter=banding`;

/** One row that wasn't received, and why. `isDoubt`: no answer came, so it may be. */
export interface Left {
  ClaimProcNum: number;
  why: string;
  isDoubt: boolean;
}
/** What became of the rows, when not all went well. */
export function leftText(count: number, left: readonly Left[], nameOf: (ClaimProcNum: number) => string): string {
  const done = count - left.length;
  return [
    ...(done > 0 ? [`${done} of ${count} procedures ${done === 1 ? "is" : "are"} received with 0.00.`] : []),
    ...left.map(({ ClaimProcNum, why, isDoubt }) =>
      isDoubt
        ? `${nameOf(ClaimProcNum)}: no answer came, so it may be received with 0.00. Look at it before you go on.`
        : `${nameOf(ClaimProcNum)} is not received: ${why}`,
    ),
  ].join(" ");
}
