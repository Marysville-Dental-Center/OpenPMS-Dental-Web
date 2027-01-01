// SPDX-License-Identifier: AGPL-3.0-or-later
// A discount plan as somebody edits it, and as the API has it: -1 stands for no limit (FormDiscountPlanEdit).
import type { Operations, Schemas } from "../../api/types";
import { defsOf, type Lists } from "../../app/lists";

export type Plan = Schemas["DiscountPlan"];
export type Body = Operations["createDiscountPlan"]["Body"];

export const limits = [
  ["ExamFreqLimit", "Exam"],
  ["XrayFreqLimit", "X-Ray"],
  ["ProphyFreqLimit", "Prophylaxis"],
  ["FluorideFreqLimit", "Fluoride"],
  ["PerioFreqLimit", "Perio Maintenance"],
  ["LimitedExamFreqLimit", "Limited Exam"],
  ["PAFreqLimit", "Periapical X-Ray"],
] as const;
type Limit = (typeof limits)[number][0];

export type Draft = {
  Description: string;
  FeeSchedNum: number | null;
  DefNum: number | null;
  IsHidden: boolean;
  PlanNote: string;
  /** In cents. Null: no maximum. */
  AnnualMax: number | null;
} & Record<Limit, string>;

export function draftOf(plan: Plan): Draft {
  const text = (limit: Limit) => {
    const count = plan[limit] ?? -1;
    return count < 0 ? "" : String(count);
  };
  const max = plan.AnnualMax ?? -1;
  return {
    Description: plan.Description ?? "",
    FeeSchedNum: plan.FeeSchedNum || null,
    DefNum: plan.DefNum || null,
    IsHidden: plan.IsHidden ?? false,
    PlanNote: plan.PlanNote ?? "",
    AnnualMax: max < 0 ? null : Math.round(max * 100),
    ExamFreqLimit: text("ExamFreqLimit"),
    XrayFreqLimit: text("XrayFreqLimit"),
    ProphyFreqLimit: text("ProphyFreqLimit"),
    FluorideFreqLimit: text("FluorideFreqLimit"),
    PerioFreqLimit: text("PerioFreqLimit"),
    LimitedExamFreqLimit: text("LimitedExamFreqLimit"),
    PAFreqLimit: text("PAFreqLimit"),
  };
}
export const blank: Draft = draftOf({});

/** Only what is in the draft: a change sends what was changed, a new plan everything. */
export function bodyOf(draft: Partial<Draft>): Partial<Body> {
  const body: Partial<Body> = {};
  for (const [limit] of limits) {
    const text = draft[limit];
    if (text !== undefined) body[limit] = text.trim() === "" ? -1 : Number(text);
  }
  const { AnnualMax, Description, FeeSchedNum, DefNum, IsHidden, PlanNote } = draft;
  return {
    ...(Description !== undefined && { Description }),
    ...(FeeSchedNum !== undefined && { FeeSchedNum }),
    ...(DefNum !== undefined && { DefNum }),
    ...(IsHidden !== undefined && { IsHidden }),
    ...(PlanNote !== undefined && { PlanNote }),
    ...body,
    ...(AnnualMax !== undefined && { AnnualMax: AnnualMax === null ? -1 : AnnualMax / 100 }),
  };
}

/** The most that a field of the API takes. */
const most = 2_147_483_647;
export function faultsOf(draft: Draft): Partial<Record<keyof Draft, string>> {
  const faults: Partial<Record<keyof Draft, string>> = {};
  if (!draft.Description.trim()) faults.Description = "Please enter a description.";
  if (!draft.FeeSchedNum) faults.FeeSchedNum = "Please select a fee schedule.";
  if (!draft.DefNum) faults.DefNum = "Please select an adjustment type.";
  for (const [limit] of limits) {
    const text = draft[limit].trim();
    if (text && !(/^\d{1,10}$/.test(text) && Number(text) <= most)) faults[limit] = "A whole number, or nothing.";
  }
  return faults;
}

/** The adjustment types for discount plans, and the one that the plan has. */
export const adjustmentTypes = (defs: Lists<"Defs">["Defs"], own: number | null) =>
  defsOf(defs, "AdjTypes", { withHidden: true })
    .filter((one) => (one.ItemValue === "dp" && !one.IsHidden) || one.DefNum === own)
    .map((one) => ({ value: one.DefNum, text: one.ItemName, isHidden: one.IsHidden }));

/** Hidden ones last, then by description. */
export const inOrder = (plans: readonly Plan[]): readonly Plan[] =>
  [...plans].sort(
    (one, other) =>
      Number(one.IsHidden ?? false) - Number(other.IsHidden ?? false) ||
      (one.Description ?? "").localeCompare(other.Description ?? "", "en-US"),
  );
