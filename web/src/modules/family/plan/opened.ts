// SPDX-License-Identifier: AGPL-3.0-or-later
// Where a plan is opened, and which coverages were made a moment ago and have to be finished or taken back.
import type { Draft, Opened } from "./draft";

/** Only numbers stand in an address: the plan, and the coverage or the subscription it is opened from. A new one has its own (fresh.ts). */
export function planAddress(
  PlanNum: number,
  from: { PatPlanNum?: number | null; InsSubNum?: number | null } = {},
): string {
  const beside = from.PatPlanNum ? `?patplan=${from.PatPlanNum}` : from.InsSubNum ? `?sub=${from.InsSubNum}` : "";
  return `/insurance/plans/${PlanNum}${beside}`;
}

/** The numbers beside it. Anything else there is nothing. */
export function besideIn(search: string): { PatPlanNum: number | null; InsSubNum: number | null } {
  const query = new URLSearchParams(search);
  const number = (name: string) => {
    const value = Number(query.get(name));
    return Number.isInteger(value) && value > 0 ? value : null;
  };
  return { PatPlanNum: number("patplan"), InsSubNum: number("sub") };
}

export interface Made extends Pick<Opened, "isNewPlan" | "isNewCoverage"> {
  /** What was chosen before the page opened. */
  given?: Partial<Draft["Pat"]>;
  /** A save of it got no answer, or stopped on its way: it may be there, so nobody takes it back by leaving. */
  isInDoubt?: boolean;
}
const made = new Map<number, Made>();
const old: Made = { isNewPlan: false, isNewCoverage: false };

/**
 * It is in memory and not in the address: who opens the address of a coverage later must not take it back by leaving. Of a plan that was
 * never saved the plan itself tells it (`isUnfinished`), also after the page was loaded anew.
 */
export const noteMade = (PatPlanNum: number, about: Omit<Made, "isNewCoverage">): void => {
  made.set(PatPlanNum, { ...about, isNewCoverage: true });
};
export const noteDoubt = (PatPlanNum: number | null): void => {
  const about = PatPlanNum !== null && made.get(PatPlanNum);
  if (about) about.isInDoubt = true;
};
export const madeNow = (PatPlanNum: number | null): Made => (PatPlanNum !== null && made.get(PatPlanNum)) || old;
export const isFinished = (PatPlanNum: number): void => void made.delete(PatPlanNum);
