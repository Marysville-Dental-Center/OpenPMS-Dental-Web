// SPDX-License-Identifier: AGPL-3.0-or-later
// What Print TP and Email TP take: the copy that was kept when the patient signed, or the plan on the practice's layout.
import { isSaved, type Plan } from "./answers";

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
