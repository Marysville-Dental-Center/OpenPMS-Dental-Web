// SPDX-License-Identifier: AGPL-3.0-or-later
// The boxes of "Show": what each switches, and what the program switches by itself. CheckBoxesByRule, PlanClicked and FinishTP of the
// Windows app, but without its question whether the rule shall stop: a box that somebody switched stays as it is until they sign out.
import type { Amounts } from "./rows";

export interface Boxes {
  /** Use Ins Max and Deduct. The only one that changes amounts and texts. */
  limits: boolean;
  fees: boolean;
  insurance: boolean;
  discount: boolean;
  subtotals: boolean;
  totals: boolean;
  /** Graphical Completed Tx, in the tooth chart on paper. */
  completed: boolean;
}
export type Box = keyof Boxes;

export interface Show {
  boxes: Boxes;
  /** The two that follow a rule, once somebody has switched them. */
  byHand: ReadonlySet<Box>;
}

export const boxNames: readonly (readonly [Box, string])[] = [
  ["limits", "Use Ins Max and Deduct"],
  ["fees", "Fees"],
  ["insurance", "Insurance Estimates"],
  ["discount", "Discount"],
  ["subtotals", "Subtotals"],
  ["totals", "Totals"],
  ["completed", "Graphical Completed Tx (on paper)"],
];

export const firstShow = (showsCompleted: boolean): Show => ({
  boxes: {
    limits: true,
    fees: true,
    insurance: false,
    discount: true,
    subtotals: true,
    totals: true,
    completed: showsCompleted,
  },
  byHand: new Set(),
});

export interface Coverages {
  hasInsurance: boolean;
  hasDiscountPlan: boolean;
  /** The practice works without insurance (EasyHideInsurance). */
  isInsuranceHidden: boolean;
}

/** The boxes that the rule may switch, and no others. */
function byRule({ boxes, byHand }: Show, wanted: Partial<Boxes>): Show {
  const next = { ...boxes };
  for (const box of ["insurance", "discount"] as const)
    if (wanted[box] !== undefined && !byHand.has(box)) next[box] = wanted[box];
  return { boxes: next, byHand };
}

/** A patient is opened. */
export function opened(show: Show, { hasInsurance, hasDiscountPlan, isInsuranceHidden }: Coverages): Show {
  if (!hasInsurance) return byRule(show, { insurance: hasDiscountPlan, discount: true });
  if (isInsuranceHidden) return byRule(show, { insurance: false, discount: true });
  return byRule(show, { discount: true, ...(show.boxes.fees && { insurance: true }) });
}

/** Somebody clicked a plan: what it has amounts for shows. */
export function planClicked(show: Show, sum: Amounts, { hasInsurance, isInsuranceHidden }: Coverages): Show {
  const hasEstimates = sum.first > 0 || sum.second > 0 || (sum.allowed ?? 0) > 0;
  return byRule(show, {
    ...(hasEstimates && !(hasInsurance && isInsuranceHidden) && { insurance: true }),
    ...(sum.discount > 0 && { discount: true }),
  });
}

/** Somebody switched a box. */
export function switched(show: Show, box: Box, isOn: boolean): Show {
  const boxes = { ...show.boxes, [box]: isOn };
  if (box === "insurance" || box === "discount") return { boxes, byHand: new Set([...show.byHand, box]) };
  if (box !== "fees") return { ...show, boxes };
  return byRule(
    { boxes: { ...boxes, subtotals: isOn, totals: isOn }, byHand: show.byHand },
    { insurance: isOn, discount: isOn },
  );
}

/** As it is for the plan that shows: Discount is off when none of its rows has one. */
export function shownFor({ boxes, byHand }: Show, sum: Amounts): Boxes {
  return { ...boxes, discount: boxes.discount && (byHand.has("discount") || sum.discount !== 0) };
}

/** The boxes that are there. */
export function boxesThere({ hasInsurance, isInsuranceHidden }: Coverages, isMedical: boolean) {
  const gone = new Set<Box>();
  if (!hasInsurance || isInsuranceHidden) gone.add("limits");
  if (isInsuranceHidden) gone.add("insurance");
  if (isMedical) gone.add("completed");
  return boxNames.filter(([box]) => !gone.has(box));
}
