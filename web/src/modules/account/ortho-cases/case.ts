// SPDX-License-Identifier: AGPL-3.0-or-later
// An ortho case: one fee, who pays which part of it, and how it is spread over banding, visits and debond. What one field does to the others is
// as in the Windows app. The API checks all of it again.
import type { Operations, Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import { type Cents, toDollars } from "../../../ui/money";
import { cents, date } from "../words";

export type Window = Schemas["OrthoCaseEditWindow"];
type Done = Window["Procedures"][number];
/** Nothing is entered, or something above it was changed. */
type Amount = Cents | null;

export interface CaseFields {
  fee: Amount;
  primary: Amount;
  secondary: Amount;
  patient: Amount;
  banding: Amount;
  visits: Amount;
  debond: Amount;
  /** One visit. */
  visit: Amount;
  /** How many visits are planned. */
  count: number | null;
  BandingDate: Day | null;
  DebondDate: Day | null;
  isTransfer: boolean;
  BandingProcNum: number | null;
  /** Procedures that are taken off the case. */
  detached: readonly number[];
  PayPlanNum: number | null;
}

const empty: CaseFields = {
  fee: null,
  primary: null,
  secondary: null,
  patient: null,
  banding: null,
  visits: null,
  debond: null,
  visit: null,
  count: null,
  BandingDate: null,
  DebondDate: null,
  isTransfer: false,
  BandingProcNum: null,
  detached: [],
  PayPlanNum: null,
};
/** Without a second insurance nobody asks for its part. */
export const newCase = (hasSecondary: boolean): CaseFields => ({ ...empty, ...(!hasSecondary && { secondary: 0 }) });

const isDone = ({ ProcStatus }: Done) => ProcStatus === "C";
export interface Procedures {
  banding: Done | undefined;
  visits: readonly Done[];
  debond: Done | undefined;
}
/** Of the case as it stands on the page: without those that were detached. Visits in the order of their days. */
export const proceduresOf = (
  { Procedures: all }: Pick<Window, "Procedures">,
  detached: readonly number[],
): Procedures => {
  const left = all.filter(({ ProcNum }) => !detached.includes(ProcNum));
  const byDay = (one: Done, other: Done) =>
    (one.ProcDate ?? "").localeCompare(other.ProcDate ?? "") || one.ProcNum - other.ProcNum;
  return {
    banding: left.find((one) => one.ProcLinkType === "Banding"),
    visits: left.filter((one) => one.ProcLinkType === "Visit").toSorted(byDay),
    debond: left.find((one) => one.ProcLinkType === "Debond"),
  };
};
/** From the first completed procedure on, fees, amounts and the banding stay as they are. */
export const hasBegun = ({ banding, visits, debond }: Procedures): boolean =>
  visits.length > 0 || Boolean(banding && isDone(banding)) || Boolean(debond && isDone(debond));
/** Where a payment plan for this case is made: it begins with what is completed, and leads back here. */
export function newPlanFor(PatNum: number, OrthoCaseNum: number, { banding, visits, debond }: Procedures): string {
  const some = [banding, ...visits, debond].filter((one) => one !== undefined).filter(isDone);
  const procs = some.map(({ ProcNum }) => ProcNum).join(",");
  return `/payment-plans/new?patient=${PatNum}&ortho=${OrthoCaseNum}${procs && `&procs=${procs}`}`;
}
export const isDebonded = ({ debond }: Procedures): boolean => debond !== undefined && isDone(debond);

/** How many visits an amount for all of them makes. The last one may be less. */
export function visitsFor(all: Cents, visit: Cents): number {
  if (visit === 0) return 0;
  const count = Math.round(all / visit);
  return count * visit < all ? count + 1 : count;
}

export function caseFields({ OrthoCase, Schedule, Procedures, PayPlanNum }: Window): CaseFields {
  const fee = cents(OrthoCase.Fee);
  const banding = cents(Schedule?.BandingAmount);
  const debond = cents(Schedule?.DebondAmount);
  const visit = cents(Schedule?.VisitAmount);
  const done = Procedures.find((one) => one.ProcLinkType === "Debond" && isDone(one));
  return {
    fee,
    primary: cents(OrthoCase.FeeInsPrimary),
    secondary: cents(OrthoCase.FeeInsSecondary),
    patient: cents(OrthoCase.FeePat),
    banding,
    visits: fee - banding - debond,
    debond,
    visit,
    count: visitsFor(fee - banding - debond, visit),
    BandingDate: OrthoCase.BandingDate ?? null,
    DebondDate: (done ? OrthoCase.DebondDate : OrthoCase.DebondDateExpected) ?? null,
    isTransfer: OrthoCase.IsTransfer ?? false,
    BandingProcNum: Procedures.find((one) => one.ProcLinkType === "Banding")?.ProcNum ?? null,
    detached: [],
    PayPlanNum,
  };
}

// ---- One field and the others ----------------------------------------------------------------------------------------------------------------

const noVisit = { visit: null, count: null } as const;
/** Another fee: all its parts are entered anew. */
export const withFee = (now: CaseFields, fee: Amount, hasSecondary: boolean): CaseFields => ({
  ...now,
  ...noVisit,
  fee,
  primary: null,
  secondary: hasSecondary ? null : 0,
  patient: null,
  banding: null,
  visits: null,
  debond: null,
});
/** With one insurance the rest of the fee goes into the other field. */
export function withPortion(
  now: CaseFields,
  name: "primary" | "secondary" | "patient",
  amount: Amount,
  hasSecondary: boolean,
): CaseFields {
  const next = { ...now, [name]: amount };
  if (hasSecondary || name === "secondary" || amount === null || now.fee === null) return next;
  const rest = amount >= 0 && amount <= now.fee ? now.fee - amount : null;
  return name === "primary" ? { ...next, patient: rest } : { ...next, primary: rest };
}
export const withPart = (now: CaseFields, name: "banding" | "visits" | "debond", amount: Amount): CaseFields => ({
  ...now,
  ...noVisit,
  [name]: amount,
});
export function withCount(now: CaseFields, count: number | null): CaseFields {
  const all = now.visits ?? 0;
  const visit = count === null ? null : count === 0 ? 0 : Math.round(all / count);
  return { ...now, count, visit: visit === 0 && count !== 0 ? null : visit };
}
export function withVisit(now: CaseFields, visit: Amount): CaseFields {
  const all = now.visits ?? 0;
  const fits = visit !== null && visit >= 0 && visit <= all;
  return { ...now, visit, count: fits ? visitsFor(all, visit) : null };
}
/** A transfer was banded elsewhere, so it has no banding procedure and no amount for it. */
export const withTransfer = (now: CaseFields, isTransfer: boolean): CaseFields => ({
  ...now,
  isTransfer,
  ...(isTransfer ? { BandingProcNum: null, banding: 0 } : { banding: null }),
});

export const percentOf = (amount: Amount, fee: Amount): string =>
  amount === null || !fee ? "" : ((amount / fee) * 100).toFixed(2);
/** What is typed as a part of a hundred, as an amount; `undefined`: it is none. */
export function amountOf(percent: string, fee: Amount): Cents | undefined {
  const typed = Number(percent.replace("%", "").trim());
  return percent.trim() === "" || Number.isNaN(typed) || typed < 0 || typed > 100 || fee === null
    ? undefined
    : Math.round((fee * typed) / 100);
}

// ---- What is done and what is to come --------------------------------------------------------------------------------------------------------

export interface Portion {
  name: string;
  total: Amount;
  done: Cents;
  left: Cents;
}
/** What was completed is shared out like the fee; the patient has what is over. */
export function portionsOf(
  now: CaseFields,
  { banding, visits, debond }: Procedures,
  hasSecondary: boolean,
): readonly Portion[] {
  const fee = now.fee ?? 0;
  const some = [...visits, ...[banding, debond].filter((one) => one !== undefined).filter(isDone)];
  const done = some.reduce((sum, { Fee }) => sum + cents(Fee), 0);
  const share = (part: Amount) => (fee === 0 ? 0 : Math.round((done * (part ?? 0)) / fee));
  const row = (name: string, total: Amount, of: Cents): Portion => ({ name, total, done: of, left: (total ?? 0) - of });
  const primary = share(now.primary);
  const secondary = share(now.secondary);
  return [
    row("Fee", now.fee, done),
    row("Patient Portion", now.patient, done - primary - secondary),
    row("Primary Insurance", now.primary, primary),
    ...(hasSecondary ? [row("Secondary Insurance", now.secondary, secondary)] : []),
  ];
}

export interface Step {
  key: string;
  name: string;
  amount: Cents;
  /** Its procedure, once it is completed. */
  done?: Done;
}
export function stepsOf(now: CaseFields, { banding, visits, debond }: Procedures): readonly Step[] {
  const { count, visit, visits: all } = now;
  if (now.fee === null || all === null || now.debond === null || count === null || visit === null) return [];
  const step = (key: string, name: string, amount: Cents, one: Done | undefined): Step => ({
    key,
    name,
    amount,
    ...(one && isDone(one) && { done: one }),
  });
  return [
    ...(now.isTransfer ? [] : [step("banding", "Banding", now.banding ?? 0, banding)]),
    ...Array.from({ length: Math.max(count, visits.length) }, (_, at) => {
      // More visits than planned cost nothing more; the last planned one has what is over.
      const amount = at + 1 < count ? visit : at + 1 === count ? all - at * visit : 0;
      return step(`visit ${at + 1}`, "Visit", amount, visits[at]);
    }),
    step("debond", "Debond", now.debond, debond),
  ];
}
/** A procedure is detached with all that came after it. */
export const fromHere = (steps: readonly Step[], key: string): readonly number[] =>
  steps.slice(steps.findIndex((one) => one.key === key)).flatMap(({ done }) => (done ? [done.ProcNum] : []));
/** Without these. When the debond is among them, its day is a day to come again: the one that was expected. */
export function withoutProcedures(now: CaseFields, numbers: readonly number[], stored: Window | undefined): CaseFields {
  const detached = [...now.detached, ...numbers];
  if (!stored || !isDebonded(proceduresOf(stored, now.detached)) || isDebonded(proceduresOf(stored, detached)))
    return { ...now, detached };
  return { ...now, detached, DebondDate: stored.OrthoCase.DebondDateExpected ?? null };
}
export const treatmentDays = ({ BandingDate, DebondDate }: CaseFields): number | null =>
  BandingDate && DebondDate && BandingDate <= DebondDate
    ? (Date.parse(DebondDate) - Date.parse(BandingDate)) / 86_400_000
    : null;
export const stepDate = ({ done }: Step): string => (done ? date(done.ProcDate) : "Not Complete");

// ---- Saving ----------------------------------------------------------------------------------------------------------------------------------

/** By how much the entered parts differ from the fee. Null as long as one of them is missing, or nothing differs. */
const offBy = (fee: Amount, parts: readonly Amount[]): Cents | null => {
  if (fee === null || parts.includes(null)) return null;
  const sum = parts.reduce<Cents>((all, one) => all + (one ?? 0), 0);
  return sum === fee ? null : sum - fee;
};
export const portionsOff = ({ fee, patient, primary, secondary }: CaseFields): Cents | null =>
  offBy(fee, [patient, primary, secondary]);
export const amountsOff = ({ fee, banding, visits, debond, isTransfer }: CaseFields): Cents | null =>
  offBy(fee, [isTransfer ? 0 : banding, visits, debond]);

/** In the words of the Windows app. */
export function caseFault(now: CaseFields): string | undefined {
  const { fee, primary, secondary, patient, banding, visits, debond, visit, count, BandingDate, DebondDate } = now;
  if (BandingDate && DebondDate && BandingDate > DebondDate)
    return "Expected Debond Date cannot be earlier than Banding Date.";
  const all = [fee, primary, secondary, patient, visits, debond, visit, count, ...(now.isTransfer ? [] : [banding])];
  if (all.includes(null) || !BandingDate || !DebondDate) return "All fields must be completed.";
  if ((primary ?? 0) + (secondary ?? 0) + (patient ?? 0) !== fee)
    return "Sum of Patient Portion and insurance fees must equal Total Fee.";
  if ((banding ?? 0) + (visits ?? 0) + (debond ?? 0) !== fee)
    return "Sum of Banding, Debond, and All Visits amounts must equal the Total Fee.";
  if ((visit ?? 0) > (visits ?? 0))
    return "Percent or amount per visit cannot exceed percent or amount for all visits.";
  if ((count ?? 0) < 1 && visits !== 0)
    return "Number of Visits cannot be zero if an amount is entered for All Visits.";
  if (!now.isTransfer && !now.BandingProcNum) return "Choose a banding procedure, or check Is Transfer.";
  return undefined;
}

export function caseBody(
  PatNum: number,
  stored: Window | undefined,
  now: CaseFields,
  { isClosed = false } = {},
): Operations["saveOrthoCase"]["Body"] {
  const money = (amount: Amount) => toDollars(amount ?? 0);
  const isLinked = stored?.PayPlanNum !== null && stored?.PayPlanNum !== undefined;
  return {
    PatNum,
    ...(stored && { OrthoCaseNum: stored.OrthoCase.OrthoCaseNum ?? null }),
    Fee: money(now.fee),
    FeeInsPrimary: money(now.primary),
    FeeInsSecondary: money(now.secondary),
    FeePat: money(now.patient),
    BandingDate: now.BandingDate ?? "",
    // With a completed debond the expected day stays as it was.
    DebondDateExpected:
      (stored && isDebonded(proceduresOf(stored, now.detached)) && stored.OrthoCase.DebondDateExpected) ||
      (now.DebondDate ?? ""),
    IsTransfer: now.isTransfer,
    BandingAmount: money(now.banding),
    AllVisitsAmount: money(now.visits),
    VisitAmount: money(now.visit),
    DebondAmount: money(now.debond),
    BandingProcNum: now.isTransfer ? null : now.BandingProcNum,
    ...(now.detached.length > 0 && { DetachedProcNums: [...now.detached] }),
    ...(!isLinked && now.PayPlanNum && { PayPlanNum: now.PayPlanNum }),
    ...(isClosed && { IsClosed: true }),
  };
}
