// SPDX-License-Identifier: AGPL-3.0-or-later
// What Print TP and Email TP take: the copy that was kept when the patient signed, or the plan on the practice's layout.
import { isSaved, type Plan, type Screen } from "./answers";

export type Paper =
  /** Nothing is drawn: it is what was signed. */
  { is: "kept"; DocNum: number } | { is: "drawn" };

/** `keepsCopy`: the practice keeps signed plans as PDFs. */
export const paperOf = (
  plan: Pick<Plan, "TPStatus" | "IsSignedByPatient" | "DocNum" | "IsFileThere">,
  keepsCopy: boolean,
): Paper =>
  keepsCopy && isSaved(plan) && plan.IsSignedByPatient && plan.DocNum && plan.IsFileThere
    ? { is: "kept", DocNum: plan.DocNum }
    : { is: "drawn" };

/** How the page shows a plan that isn't saved. A saved one is as it was saved. */
export interface Shown {
  isLimited: boolean;
  byTooth: boolean;
  today: string;
}

/** What `fillSheet` takes for the paper of a plan: with the amounts and the order that one sees. */
export function paperBody(
  { PatNum, AsOf, Patient }: Pick<Screen, "PatNum" | "AsOf"> & { Patient: Pick<Screen["Patient"], "ClinicNum"> },
  plan: Pick<Plan, "TreatPlanNum" | "TPStatus">,
  { isLimited, byTooth, today }: Shown,
) {
  return {
    PatNum,
    TreatPlanNum: plan.TreatPlanNum,
    // The layout is that of the patient's clinic, where it has one.
    ClinicNum: Patient.ClinicNum ?? 0,
    TreatPlanShow: {
      // The web server can't draw it yet.
      ShowToothChart: false,
      ...(!isSaved(plan) && {
        SortByTooth: byTooth,
        ...(!isLimited && { WithoutMax: true }),
        ...(AsOf !== today && { AsOf }),
      }),
    },
  };
}
