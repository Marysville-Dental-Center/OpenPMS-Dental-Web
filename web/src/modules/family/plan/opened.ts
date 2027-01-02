// SPDX-License-Identifier: AGPL-3.0-or-later
// Where a plan is opened, and which coverages were made a moment ago and have to be finished or taken back.
import type { Draft, Opened } from "./draft";

/** What stands beside the plan: the coverage or the subscription it is opened from. */
export interface Beside {
  PatPlanNum: number | null;
  InsSubNum: number | null;
  /**
   * It was opened from Insurance Verification, and not from the patient. Where the other program has the families that way stays open, as the
   * Windows app opens the plan from there too.
   */
  isVerifying?: boolean;
  /** It was opened from an answer of the payer that says the plan has ended. */
  hasEnded?: boolean;
}
const verifying = "from=verification";
const ended = "ended=1";

/** A coverage, and the way it was opened, for the page of its plan and for that of its benefits. */
export const coverageIn = (PatPlanNum: number, isVerifying = false): string =>
  `?patplan=${PatPlanNum}${isVerifying ? `&${verifying}` : ""}`;

/** Only numbers stand in an address, and where one came from. A new plan has its own (fresh.ts). */
export function planAddress(PlanNum: number, from: Partial<Beside> = {}): string {
  const beside = from.PatPlanNum
    ? `${coverageIn(from.PatPlanNum, from.isVerifying)}${from.hasEnded ? `&${ended}` : ""}`
    : from.InsSubNum
      ? `?sub=${from.InsSubNum}`
      : "";
  return `/insurance/plans/${PlanNum}${beside}`;
}

/** What stands beside it. Anything else there is nothing. */
export function besideIn(search: string): Beside {
  const query = new URLSearchParams(search);
  const number = (name: string) => {
    const value = Number(query.get(name));
    return Number.isInteger(value) && value > 0 ? value : null;
  };
  const isVerifying = query.get("from") === "verification";
  const hasEnded = query.get("ended") === "1";
  return {
    PatPlanNum: number("patplan"),
    InsSubNum: number("sub"),
    ...(isVerifying && { isVerifying }),
    ...(hasEnded && { hasEnded }),
  };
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
