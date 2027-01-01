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

export type Elsewhere = { refusal: string } | { rows: readonly ClaimProc[] };

/** Why a payment isn't entered on this claim, or not on these rows. Nothing for all other claims. `taken`: the rows that By Procedure would take. */
export function paidOnBanding(mode: Mode, data: Data, lists: Lists, taken: readonly number[]): Elsewhere | null {
  if (mode === "InPlace" || data.Claim.ClaimType === "PreAuth") return null;
  const auto = autoRows(data, lists);
  if (auto.length === 0) return null;
  if (mode === "ByProcedure") {
    const rows = auto.filter(({ ClaimProcNum = 0 }) => taken.includes(ClaimProcNum));
    return rows.length > 0 ? { rows } : null;
  }
  if (auto.length < data.ClaimProcs.length) return null;
  return {
    refusal: `You may not attach ${mode === "Supplemental" ? "supplemental payments" : "payments"} to this claim. Please attach this payment to the claim with the original banding procedure.`,
  };
}

export const goToBanding = {
  title: "Go to the claim with the banding?",
  text: "You have selected an ortho auto procedure with consolidated insurance payments turned on. Payments for this procedure must be made to the claim with the original banding procedure. Here it is then received with 0.00.",
  yes: "Go to that claim",
};
export const noBanding =
  "The claim with the original banding procedure was not marked as received or could not be found. Please manually add the payment to that claim.";
