// SPDX-License-Identifier: AGPL-3.0-or-later
// What becomes of a plan when a line of a payer's answer is taken over. The Windows app only adds, so the old line stays beside the new one, and
// two lines for one thing make estimates wrong. Here the one line of the same thing takes the new value.
import type { ListRows } from "../../../app/lists";
import { type BenefitLists, categoryNum, subjectOf } from "../plan/benefits";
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

const sideOf = ({ BenefitType, Percent, ToothRange, CovCatNum, CodeNum, CodeGroupNum }: Benefit) =>
  BenefitType === "Exclusions" && !ToothRange?.trim() && (CovCatNum || CodeNum || CodeGroupNum)
    ? "excluded"
    : BenefitType === "CoInsurance" && typeof Percent === "number"
      ? "percentage"
      : null;

/**
 * A percentage and "Excluded" for the same work are two kinds of benefit, so both can stand in a plan. An estimate goes by Excluded then, whatever
 * the percentage, the period or the persons (`Benefits.IsExcluded`). Here is what stands on the other side of this one. An exclusion for single
 * teeth leaves the percentage in force for the others, and one without any kind of work is looked at by no estimate, so these aren't meant.
 */
export function againstIt(one: Benefit, benefits: readonly Benefit[], lists: BenefitLists): Benefit[] {
  const workOf = ({ CovCatNum, CodeNum, CodeGroupNum }: Benefit) =>
    thingOf({ BenefitType: "Exclusions", CovCatNum, CodeNum, CodeGroupNum } as Benefit, lists);
  const side = sideOf(one);
  if (!side) return [];
  return benefits.filter((other) => ![null, side].includes(sideOf(other)) && workOf(other) === workOf(one));
}

export interface CodeLists extends BenefitLists {
  CovSpans: readonly ListRows["CovSpans"][];
  ProcedureCodes: readonly ListRows["ProcedureCodes"][];
}

/** The codes of a group: "EX001,EX003-EX009", both ends with the same letters and as many digits. Null: something in it is neither a range nor a code. */
function codesOfGroup(ProcCodes: string, all: readonly string[]): string[] | null {
  const entries = ProcCodes.toUpperCase()
    .split(",")
    .map((one) => one.trim())
    .filter(Boolean);
  const found: string[] = [];
  for (const entry of entries) {
    const [, letters = "", from = "", lettersTo, to = ""] = /^([A-Z]*)(\d+)-([A-Z]*)(\d+)$/.exec(entry) ?? [];
    if (from && letters === lettersTo && from.length === to.length) {
      const hasShape = (code: string) =>
        code.length === letters.length + from.length && /^\d+$/.test(code.slice(letters.length));
      found.push(...all.filter((code) => hasShape(code) && letters + from <= code && code <= letters + to));
    } else if (all.includes(entry)) found.push(entry);
    else return null;
  }
  return found;
}

/** Which of the practice's codes it is about. Null where that can't be told. */
function codesOf(one: Benefit, { CovSpans, CodeGroups, ProcedureCodes }: CodeLists): readonly string[] | null {
  const all = ProcedureCodes.map((row) => row.ProcCode.toUpperCase());
  let codes: readonly string[] | null;
  if (one.CodeNum)
    codes = ProcedureCodes.filter((row) => row.CodeNum === one.CodeNum).map((row) => row.ProcCode.toUpperCase());
  else if (one.CodeGroupNum)
    codes = codesOfGroup(CodeGroups.find((row) => row.CodeGroupNum === one.CodeGroupNum)?.ProcCodes ?? "", all);
  else {
    const spans = CovSpans.filter((row) => row.CovCatNum === one.CovCatNum);
    if (spans.some(({ FromCode, ToCode }) => !FromCode || !ToCode || FromCode > ToCode)) return null;
    codes = all.filter((code) => spans.some(({ FromCode, ToCode }) => FromCode <= code && code <= ToCode));
  }
  return codes?.length ? codes : null;
}

/**
 * An exclusion wins over a percentage for a part of its work too: over one for a single code or a smaller category, which would go before the wider
 * one among percentages. What stands so on the other side of this one. A percentage for more than what is excluded keeps its worth for the
 * rest, so that isn't meant, and neither is what can't be told from the codes.
 */
export function widerAgainst(one: Benefit, benefits: readonly Benefit[], lists: CodeLists): Benefit[] {
  const side = sideOf(one);
  const others = benefits.filter((other) => ![null, side].includes(sideOf(other)));
  if (!side || others.length === 0) return [];
  const same = againstIt(one, others, lists);
  const mine = codesOf(one, lists);
  if (!mine) return [];
  return others.filter((other) => {
    const its = same.includes(other) ? null : codesOf(other, lists);
    if (!its) return false;
    const [excluded, percentage] = side === "excluded" ? [mine, its] : [its, mine];
    return percentage.every((code) => excluded.includes(code));
  });
}

/** What is said of those. */
export function widerWords(
  one: Benefit,
  inPlan: readonly Benefit[],
  inAnswer: readonly Benefit[],
  lists: CodeLists,
): string | undefined {
  const all = [...inPlan, ...inAnswer];
  if (all.length === 0) return undefined;
  const nameOf = (row: Benefit) => subjectOf(row, lists, lists.ProcedureCodes);
  const wins = "Excluded wins there too, though the percentage is for less work: nothing from the insurance for it.";
  const named = (rows: readonly Benefit[]) =>
    [...new Set(rows.map((row) => (sideOf(row) === "excluded" ? nameOf(row) : `${nameOf(row)} ${row.Percent}%`)))].join(
      ", ",
    );
  const places = [
    inPlan.length > 0 && `in the plan: ${named(inPlan)}`,
    inAnswer.length > 0 && `in the answer: ${named(inAnswer)}`,
  ]
    .filter(Boolean)
    .join("; ");
  return sideOf(one) === "excluded"
    ? `There are percentages for a part of this work, ${places}. ${wins}`
    : `More work is excluded, and this is a part of it, ${places}. ${wins}`;
}

/** What is said of it before one saves. `when`: both are in the plan now, will be after the save, or only the answer has both so far. */
export function bothWords(when: "now" | "saved" | "answer" | null): string | undefined {
  if (!when) return undefined;
  const stand = {
    now: "Both stand in the plan, a percentage and Excluded.",
    saved: "Both stand in the plan then, a percentage and Excluded.",
    answer: "The answer has both, a percentage and Excluded. If you save both, both stand in the plan.",
  }[when];
  return `${stand} Estimates take Excluded, whatever the percentage: nothing from the insurance for this work. Nothing is removed here. Delete the wrong one on the plan's page.`;
}

/** An exclusion that names no certain work: with the category General it holds for all of that category, without any no estimate looks at it. */
export function excludesWhat(one: Benefit, lists: BenefitLists): "general" | "nothing" | null {
  if (one.BenefitType !== "Exclusions" || one.CodeNum || one.CodeGroupNum) return null;
  if (!one.CovCatNum) return "nothing";
  return one.CovCatNum === categoryNum(lists, "General") ? "general" : null;
}

/**
 * Payers send percentages without a period, and plans have "per calendar year" with theirs. No estimate looks at the period of a percentage
 * (`Benefits.GetPercent`), so where the answer names none, it makes no other thing of it.
 */
const hasNoPeriod = ({ BenefitType, Percent, TimePeriod = "None" }: Benefit): boolean =>
  BenefitType === "CoInsurance" && typeof Percent === "number" && TimePeriod === "None";

/** What the plan's line is with the new value. It keeps its number, its period, and whether it counts toward the yearly maximum. */
export const changedTo = (now: Benefit, taken: Benefit): Benefit => ({ ...now, ...amountsIn(taken) });

/** The one rule. Nothing is ever removed. */
export function effectOf(taken: Benefit, benefits: readonly Benefit[], lists: BenefitLists): Effect {
  const thing = thingOf(taken, lists);
  const exact = benefits.filter((one) => thingOf(one, lists) === thing);
  const alike = hasNoPeriod(taken)
    ? benefits.filter(
        (one) => typeof one.Percent === "number" && thingOf({ ...one, TimePeriod: "None" }, lists) === thing,
      )
    : exact;
  // Of several that differ in the period none is picked, also not as the one that says the same.
  const same =
    exact.find((one) => isSameValue(one, taken)) ??
    (alike.every((one) => isSameValue(one, taken)) ? alike[0] : undefined);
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
    else if (effect.kind === "changes") next[benefits.indexOf(effect.now)] = changedTo(effect.now, one);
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
