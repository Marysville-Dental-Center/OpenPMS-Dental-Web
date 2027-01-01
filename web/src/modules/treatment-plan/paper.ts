// SPDX-License-Identifier: AGPL-3.0-or-later
// What Print TP takes. A signed plan is only ever the copy that was kept: drawn anew it could differ from what was signed. Any other one is drawn
// on the practice's layout: a saved one with its rows as they were saved, an active or inactive one as it shows today.
import { isSaved, type Plan, type Screen } from "./answers";

export type Paper =
  /** Nothing is drawn: it is what was signed. */
  { is: "kept"; DocNum: number } | { is: "drawn" } | { is: "none"; why: string };

export const notKept = "The signed paper isn't kept as a document. Print it in the Windows app.";

/** Signed by the patient or by the practice. */
export function paperOf(
  plan: Pick<Plan, "TPStatus" | "IsSignedByPatient" | "IsSignedByPractice" | "DocNum" | "IsFileThere">,
): Paper {
  if (!isSaved(plan) || !(plan.IsSignedByPatient || plan.IsSignedByPractice)) return { is: "drawn" };
  return plan.DocNum && plan.IsFileThere ? { is: "kept", DocNum: plan.DocNum } : { is: "none", why: notKept };
}

/** How the page shows a plan that isn't saved. A saved one is as it was saved. */
export interface Shown {
  isLimited: boolean;
  byTooth: boolean;
  today: string;
}

/** The boxes of the tab Show, for the paper: on the screen one chooses columns. Left out: what the API does by itself. */
export const boxNames = {
  ShowFees: "Fees",
  ShowIns: "Insurance Estimates",
  ShowDiscount: "Discount",
  ShowSubtotals: "Subtotals",
  ShowTotals: "Totals",
  ShowCompleted: "Graphical Completed Tx",
} as const;
export type Box = keyof typeof boxNames;
export type Boxes = Partial<Record<Box, boolean>>;

/** How the boxes stand when nobody has touched them: of this patient, this plan and this practice. */
export interface Usual extends Record<Box, boolean> {
  /** The practice hides insurance, or it is a medical one without a tooth chart: then the box isn't there. */
  hidden: ReadonlySet<Box>;
}
export const isBoxOn = (boxes: Boxes, usual: Usual, box: Box): boolean =>
  boxes[box] ?? (usual[box] && (box === "ShowFees" || box === "ShowCompleted" || boxes.ShowFees !== false));

/** Fees takes the others along, as in the Windows app: what goes on with it is only what has something to show. */
export function toggled(boxes: Boxes, usual: Usual, box: Box): Boxes {
  const isOn = !isBoxOn(boxes, usual, box);
  if (box !== "ShowFees") return { ...boxes, [box]: isOn };
  const { ShowCompleted } = boxes;
  return { ...(ShowCompleted !== undefined && { ShowCompleted }), ShowFees: isOn };
}

/** What `fillSheet` takes for the paper of a plan: with the amounts and the order that one sees. */
export function paperBody(
  { PatNum, AsOf, Patient }: Pick<Screen, "PatNum" | "AsOf"> & { Patient: Pick<Screen["Patient"], "ClinicNum"> },
  plan: Pick<Plan, "TreatPlanNum" | "TPStatus">,
  { isLimited, byTooth, today }: Shown,
  boxes: Boxes = {},
) {
  return {
    PatNum,
    TreatPlanNum: plan.TreatPlanNum,
    // The layout is that of the patient's clinic, where it has one.
    ClinicNum: Patient.ClinicNum ?? 0,
    TreatPlanShow: {
      ...boxes,
      ...(!isSaved(plan) && {
        SortByTooth: byTooth,
        ...(!isLimited && { WithoutMax: true }),
        ...(AsOf !== today && { AsOf }),
      }),
    },
  };
}
