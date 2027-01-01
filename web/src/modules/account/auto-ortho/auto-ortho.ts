// SPDX-License-Identifier: AGPL-3.0-or-later
// What is set for Auto Ortho: when the treatment began and how long it takes, and for a plan that pays in installments the fee and the next claim.
import type { Operations, Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import { type Cents, toDollars } from "../../../ui/money";
import type { Lists } from "../lists";
import { cents } from "../words";

export interface TreatmentFields {
  /** `null`: the day of the first ortho procedure counts. */
  DateOrthoPlacementOverride: Day | null;
  /** As it is typed. Empty: nobody has set it, and the practice's number counts. */
  months: string;
}
export const treatmentFields = (note: Schemas["PatientNote"]): TreatmentFields => ({
  DateOrthoPlacementOverride: note.DateOrthoPlacementOverride || null,
  months: (note.OrthoMonthsTreatOverride ?? -1) < 0 ? "" : String(note.OrthoMonthsTreatOverride),
});

const mostMonths = 255;
export const monthsFault = (text: string): string | undefined =>
  /^\d+$/.test(text.trim()) && Number(text) <= mostMonths
    ? undefined
    : `Please enter a number between 0 and ${mostMonths}.`;

/** What nobody has set stays so; once it is set, it can't be emptied. */
export const treatmentFaults = (mine: TreatmentFields, before: TreatmentFields): { months?: string } => {
  const fault = mine.months === before.months ? undefined : monthsFault(mine.months);
  return fault ? { months: fault } : {};
};

export const treatmentBody = ({
  months,
  ...rest
}: Partial<TreatmentFields>): Operations["updatePatientNote"]["Body"] => ({
  ...rest,
  ...(months !== undefined && { OrthoMonthsTreatOverride: Number(months) }),
});

/** The practice's number as it is today: a later change of the setting no longer touches this patient. */
export const defaultMonths = (lists: Lists): number => Number(lists.text("OrthoDefaultMonthsTreat")) || 0;

export interface PlanFields {
  /** `null`: the fee of the insurance plan. */
  fee: Cents | null;
  OrthoAutoNextClaimDate: Day | null;
}
const noFee = -1;
export const planFields = (of: Schemas["PatPlan"]): PlanFields => ({
  fee: (of.OrthoAutoFeeBilledOverride ?? noFee) === noFee ? null : cents(of.OrthoAutoFeeBilledOverride),
  OrthoAutoNextClaimDate: of.OrthoAutoNextClaimDate || null,
});
/** Claims go out on the first of a month. */
export const firstOfMonth = (day: Day | null): Day | null => day && `${day.slice(0, 8)}01`;
export const planBody = ({
  fee,
  OrthoAutoNextClaimDate: next,
}: Partial<PlanFields>): Operations["updatePatPlan"]["Body"] => ({
  ...(next !== undefined && { OrthoAutoNextClaimDate: firstOfMonth(next) }),
  ...(fee !== undefined && { OrthoAutoFeeBilledOverride: fee === null ? noFee : toDollars(fee) }),
});

/** The codes of Ortho Placement Procedures, or all that begin with D8. */
export function placementCodes(lists: Lists): ReadonlySet<number> {
  const chosen = lists.text("OrthoPlacementProcsList");
  if (chosen) return new Set(chosen.split(",").map(Number));
  const ofOrtho = lists.all("ProcedureCodes").filter(({ ProcCode }) => ProcCode?.toUpperCase().startsWith("D8"));
  return new Set(ofOrtho.map(({ CodeNum }) => CodeNum));
}
export const noPlacement =
  "Cannot enter Next Claim Date until at least one Ortho Proc in Ortho Placement Procedures is complete. See Ortho Setup.";
