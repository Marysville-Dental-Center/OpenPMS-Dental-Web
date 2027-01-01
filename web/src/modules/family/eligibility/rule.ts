// SPDX-License-Identifier: AGPL-3.0-or-later
// What becomes of a plan when a line of a payer's answer is taken over. The Windows app only adds, so the old line stays beside the new one, and
// two lines for one thing make estimates wrong. Here the one line of the same thing takes the new value.
import { type BenefitLists, categoryNum } from "../plan/benefits";
import type { Benefit } from "../plan/draft";

/**
 * What a benefit is about, without its value. Two are of the same thing only when all of this is alike: kind, code, code group or category, period,
 * for whom, the plan's or the patient's own, and what is counted. No category and the category General say the same, as in the Windows app.
 */
export function thingOf(one: Benefit, lists: BenefitLists): string {
  const general = categoryNum(lists, "General");
  return JSON.stringify([
    one.BenefitType,
    one.CovCatNum && one.CovCatNum !== general ? one.CovCatNum : 0,
    one.CodeNum || 0,
    one.CodeGroupNum || 0,
    one.TimePeriod ?? "None",
    one.CoverageLevel ?? "None",
    one.QuantityQualifier ?? "None",
    Boolean(one.IsPatientOwn),
    one.TreatArea ?? "None",
    one.ToothRange?.trim() ?? "",
  ]);
}

const amountsIn = ({ Percent, MonetaryAmt, Quantity }: Benefit) => ({
  Percent: Percent ?? null,
  MonetaryAmt: MonetaryAmt ?? null,
  Quantity: Quantity ?? 0,
});
const isSameValue = (one: Benefit, other: Benefit) =>
  JSON.stringify(amountsIn(one)) === JSON.stringify(amountsIn(other));

/** For a look only: alike but for the period, for whom it is, or what is counted. */
const isNear = (one: Benefit, other: Benefit, lists: BenefitLists) => {
  const loose = (row: Benefit): Benefit => ({
    ...row,
    TimePeriod: "None",
    CoverageLevel: row.CoverageLevel === "Family" ? "Family" : "None",
    QuantityQualifier: "None",
  });
  const has = ({ Percent, MonetaryAmt }: Benefit) =>
    [typeof Percent === "number", typeof MonetaryAmt === "number"].join();
  return thingOf(loose(one), lists) === thingOf(loose(other), lists) && has(one) === has(other);
};

export type Effect =
  /** The plan says just this already. */
  | { kind: "same"; now: Benefit }
  /** The plan has one line of the same thing: it takes the new value. */
  | { kind: "changes"; now: Benefit }
  /** The plan has none, or several with other values (`now`); `near`: what it has that is nearly the same. */
  | { kind: "adds"; now: readonly Benefit[]; near: readonly Benefit[] };

/** The one rule. Nothing is ever removed. */
export function effectOf(taken: Benefit, benefits: readonly Benefit[], lists: BenefitLists): Effect {
  const thing = thingOf(taken, lists);
  const alike = benefits.filter((one) => thingOf(one, lists) === thing);
  const same = alike.find((one) => isSameValue(one, taken));
  if (same) return { kind: "same", now: same };
  const [only] = alike;
  if (only && alike.length === 1) return { kind: "changes", now: only };
  const near = alike.length > 0 ? [] : benefits.filter((one) => isNear(one, taken, lists));
  return { kind: "adds", now: alike, near };
}

/** The plan's whole list with these lines taken over. Everything else stays as it was read, in its order. */
export function takenOver(taken: readonly Benefit[], benefits: readonly Benefit[], lists: BenefitLists): Benefit[] {
  const next = [...benefits];
  for (const one of taken) {
    const effect = effectOf(one, benefits, lists);
    if (effect.kind === "adds") next.push(one);
    // The stored line keeps its number and whether it counts toward the yearly maximum.
    else if (effect.kind === "changes") next[benefits.indexOf(effect.now)] = { ...effect.now, ...amountsIn(one) };
  }
  return next;
}

// ---- Whose a line is ----

export interface About {
  /** The answer is about the subscriber, or about somebody who depends on them. */
  isDependent: boolean;
  /** About the patient whose page this is. */
  isForPatient: boolean;
  name: string;
}

/** The subscriber's answer is the plan's, and so is what is the family's in anybody's. The rest of a dependent's is for them alone. */
export function ownedBy(
  one: Benefit,
  { isDependent, isForPatient, name }: About,
): { benefit: Benefit } | { why: string } {
  if (!isDependent || one.CoverageLevel === "Family") return { benefit: one };
  return isForPatient ? { benefit: { ...one, IsPatientOwn: true } } : { why: `It is for ${name} alone.` };
}
