// SPDX-License-Identifier: AGPL-3.0-or-later
// What the API answers, by the names that this page uses.
import type { Operations, Schemas } from "../../api/types";

export type Screen = Schemas["TreatPlanModule"];
export type Plan = Schemas["TreatPlanModulePlan"];
export type PlannedRow = Schemas["TreatPlanModuleRow"];
export type SavedRow = Schemas["TreatPlanModuleSavedRow"];
export type Coverage = Schemas["TreatPlanModuleCoverage"];
export type PreAuth = NonNullable<Screen["PreAuths"]>[number];
export type BenefitsLeft = Schemas["PatPlanBenefitsLeft"];
export type EditWindow = Operations["getTreatPlanEdit"]["Answer"];
export type EditProcedure = EditWindow["Procedures"][number];

export type Predetermination = Schemas["WorkflowPredetermination"];
/** Where a procedure's predetermination is. */
export type Decided = Schemas["WorkflowPredeterminationState"];

/** A plan whose rows are copies, and no longer the patient's planned procedures themselves. */
export const isSaved = (plan: Pick<Plan, "TPStatus">): boolean => plan.TPStatus === "Saved";
