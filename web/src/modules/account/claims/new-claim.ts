// SPDX-License-Identifier: AGPL-3.0-or-later
// New Claim and its kinds (docs/pages/account.md, 2.3): for which procedures, and what is asked of the API. Which claims come of it, their
// amounts and whether they can be made is the API's.
import type { Operations, Schemas } from "../../../api/types";
import { type Entry, procedureName } from "../entry-words";
import type { Lists } from "../lists";
import { cents } from "../words";

/** New Claim makes the first claim and then those of the other plans; the entries of its menu make one. */
export type ClaimKind = "New" | "Primary" | "Secondary" | "Medical" | "Other";
type Body = Operations["createClaimsFromProcedures"]["Body"];
type Coverage = NonNullable<Schemas["AccountModule"]["Insurance"]>[number]["Items"][number];

export interface Coverages {
  /** The dental plans: the primary, the secondary, the tertiary. */
  dental: readonly Coverage[];
  medical: Coverage | undefined;
}

export function coveragesOf(answer: Pick<Schemas["AccountModule"], "Insurance" | "PatNum">): Coverages {
  const items = answer.Insurance?.find((one) => one.PatNum === answer.PatNum)?.Items ?? [];
  const all = items.toSorted((one, other) => (one.PatPlan.Ordinal ?? 0) - (other.PatPlan.Ordinal ?? 0));
  return {
    dental: all.filter(({ InsPlan }) => !InsPlan.IsMedical),
    medical: all.find(({ InsPlan }) => InsPlan.IsMedical),
  };
}

/** What insurance says about the procedures: the rows of `listClaimProcs` for the patient. */
export type Estimate = Pick<
  Schemas["ClaimProc"],
  "ProcNum" | "InsSubNum" | "Status" | "NoBillIns" | "ClaimNum" | "IsOverpay"
>;

/** A plan still waits for a claim with this procedure. */
const isNeeded = (ProcNum: number, InsSubNum: number | null | undefined, estimates: readonly Estimate[]): boolean =>
  estimates.some(
    (one) => one.ProcNum === ProcNum && one.InsSubNum === InsSubNum && one.Status === "Estimate" && !one.NoBillIns,
  );

export interface Wanted {
  kind: ClaimKind;
  PatNum: number;
  /** "Ines Demo", for the refusal. */
  name: string;
  /** What is selected in the account, and all entries of the patient that show. */
  selected: readonly Entry[];
  shown: readonly Entry[];
  coverages: Coverages;
  estimates: readonly Estimate[];
  lists: Lists;
}

/** In Canada a claim has room for so many. */
const mostInCanada = 7;
const none = "Please select procedures first.";

/** `note`: what is said while it goes on. */
export type Chosen = { ProcNums: readonly number[]; note?: string } | { refusal: string };

/** Nobody chose a procedure: those that insurance still waits for. Only New Claim and Medical look for them. */
function found({ kind, PatNum, shown, coverages, estimates, lists }: Wanted): readonly Entry[] {
  const [primary, secondary] = coverages.dental;
  const plans = kind === "Medical" ? [coverages.medical] : [primary ?? coverages.medical, secondary];
  return shown.filter(({ Procedure, PatNum: of, Charge }) => {
    if (!Procedure || of !== PatNum || cents(Charge) === 0) return false;
    if (kind === "Medical" ? !Procedure.IsMedical : lists.code(Procedure.CodeNum)?.IsCanadianLab) return false;
    return plans.some((one) => one && isNeeded(Procedure.ProcNum, one.InsSub.InsSubNum, estimates));
  });
}

/** Procedures with two rows of the same plan: the program makes no claim of them until one is deleted. */
function doubled(chosen: readonly Entry[], estimates: readonly Estimate[]): readonly Entry[] {
  return chosen.filter(({ Procedure }) => {
    const plans = estimates
      .filter((one) => one.ProcNum === Procedure?.ProcNum && !one.IsOverpay)
      .filter((one) => one.Status !== "Preauth" && one.Status !== "Supplemental")
      .map((one) => one.InsSubNum);
    return new Set(plans).size < plans.length;
  });
}

/** Which procedures go on the claim, or why there is none. In the order in which the Windows app checks. */
export function chooseProcedures(wanted: Wanted): Chosen {
  const { kind, PatNum, name, selected, shown, coverages, estimates, lists } = wanted;
  if (selected.some((one) => one.Procedure && one.PatNum !== PatNum))
    return {
      refusal: `These procedures are not all ${name}'s. Choose only theirs, or choose the other patient first.`,
    };
  if (kind !== "Medical" && shown.length === 0) return { refusal: none };
  if (!Number(lists.text("ClearinghouseDefaultDent"))) return { refusal: "No default dental clearinghouse defined." };
  if (lists.isOn("ShowFeatureMedicalInsurance") && !Number(lists.text("ClearinghouseDefaultMed")))
    return { refusal: "No default medical clearinghouse defined." };
  const [primary, secondary] = coverages.dental;
  if (kind === "Medical" && !coverages.medical) return { refusal: "Patient does not have medical insurance." };
  if (!primary && !coverages.medical) return { refusal: "Patient does not have insurance." };

  const isChosen = selected.length > 0;
  let chosen = isChosen ? selected : kind === "New" || kind === "Medical" ? found(wanted) : [];
  if (chosen.length === 0) return { refusal: none };
  if (chosen.some(({ Procedure }) => !Procedure)) return { refusal: "You can only select procedures." };

  let note: string | undefined;
  const count = chosen.filter(({ Procedure }) => !Procedure?.ProcNumLab).length;
  if (lists.isCanada && kind !== "Medical" && count > mostInCanada) {
    let before = 0;
    chosen = chosen.filter(({ Procedure }) =>
      Procedure?.ProcNumLab ? before < mostInCanada : ++before <= mostInCanada,
    );
    const how = isChosen ? "will be selected" : "will be automatically selected";
    note = `Only the first 7 procedures ${how}. You will need to create another claim for the remaining procedures.`;
  }

  const twice = doubled(chosen, estimates);
  if (twice.length > 0) {
    const names = twice.map(({ Procedure }) => {
      const code = lists.code(Procedure?.CodeNum)?.ProcCode;
      return `  ${[code, Procedure && procedureName(Procedure, lists)].filter(Boolean).join(" ")}`;
    });
    const head = `Procedures with multiple claimprocs for the same insurance found: ${twice.length}`;
    const end = "The above procedures need to have the duplicate claimprocs deleted before creating a claim.";
    return { refusal: [head, ...names, end].join("\n") };
  }
  if (kind === "Primary" && !primary) return { refusal: "The patient does not have any dental insurance plans." };
  if (kind === "Secondary" && !secondary) return { refusal: "Patient does not have secondary insurance." };
  const ProcNums = [...new Set(chosen.flatMap(({ Procedure }) => Procedure?.ProcNum ?? []))];
  return note ? { ProcNums, note } : { ProcNums };
}

/** The plan and the relationship, chosen in Create New Claim. */
export interface OtherPlan {
  PlanNum: number;
  InsSubNum: number;
  PatRelat: Schemas["Relat"];
}

/** What is sent for the first claim. Nothing for Other without a plan. */
export function firstBody(
  { kind, PatNum }: { kind: ClaimKind; PatNum: number },
  ProcNums: readonly number[],
  other?: OtherPlan,
): Body | undefined {
  const all = { PatNum, ProcNums: [...ProcNums], Source: "Account" as const };
  switch (kind) {
    case "New":
      return { ...all, ClaimType: "P", Step: "Lead", PickMedicalClaim: true };
    case "Primary":
      return { ...all, ClaimType: "P", Step: "Lead", PickMedicalClaim: false };
    case "Secondary":
      return { ...all, ClaimType: "S" };
    case "Medical":
      return { ...all, ClaimType: "Med" };
    case "Other":
      return other && { ...all, ClaimType: "Other", ...other };
  }
}
