// SPDX-License-Identifier: AGPL-3.0-or-later
// The rows of a plan as they are shown: amounts chosen from the API's answer, the description put together, the order, and the sums
// (TreatmentPlanModules.MakeCurrentRows and GetArchivedTpRows of the Windows app). Nothing of it is saved or printed.
import { shortDate } from "../../ui/dates";
import type { Key } from "../../ui/grid/select";
import { type Cents, showMoney, toCents } from "../../ui/money";
import {
  type Coverage,
  type Decided,
  isSaved,
  type Plan,
  type PlannedRow,
  type SavedRow,
  type Screen,
} from "./answers";
import type { Lists } from "./lists";
import { areaShown, placeOfTooth, rangeShown, toothShown } from "./teeth";

export interface Amounts {
  fee: Cents;
  /** null: it isn't billed to insurance, and then it is in no sum. */
  allowed: Cents | null;
  /** What the first insurance pays; what the discount plan takes off where there is no insurance. */
  first: Cents;
  second: Cents;
  discount: Cents;
  patient: Cents;
  tax: Cents;
  /** The fee without insurance. */
  standard: Cents;
  /** As much of the discount as lies above the fee (`hasBothFees`). It is in no patient's part, so no sum may count on it. */
  aboveFee: Cents;
}

export interface ProcedureRow extends Amounts {
  isSum: false;
  /** The procedure's number; of a saved plan, that of the row. */
  key: number;
  ProcNum: number | null;
  /** Of a Canadian lab procedure: the one it belongs to. */
  ownerNum: number | null;
  Priority: number | null;
  isDone: boolean;
  tooth: string;
  area: string;
  code: string;
  isSubstituted: boolean;
  description: string;
  /** What the description is put together from: the procedure's name, what is to be known of its estimate, and why it is limited. */
  name: string;
  facts: readonly string[];
  limit: string;
  /** The whole sentence of each insurance that pays nothing because of a frequency limit. */
  why: string;
  /** A preauthorization is wanted, and there is none; or the provider has asked for one that isn't sent yet. */
  preAuth: "needed" | "onItsWay" | null;
  abbreviation: string;
  prognosis: string;
  diagnosis: string;
  provider: string;
  clinic: string;
  date: string | null;
  appointment: "" | "X" | "U" | "P";
}

/** Below each group of one priority. */
export interface SumRow extends Amounts {
  isSum: true;
  key: Key;
  Priority: number | null;
}

export type ShownRow = ProcedureRow | SumRow;

const nothing: Amounts = {
  fee: 0,
  allowed: 0,
  first: 0,
  second: 0,
  discount: 0,
  patient: 0,
  tax: 0,
  standard: 0,
  aboveFee: 0,
};

export function sumOf(rows: readonly Amounts[]): Amounts {
  const sum = { ...nothing };
  for (const row of rows) {
    for (const name of ["fee", "first", "second", "discount", "patient", "tax", "standard", "aboveFee"] as const)
      sum[name] += row[name];
    sum.allowed = (sum.allowed ?? 0) + (row.allowed ?? 0);
  }
  return sum;
}

/** X on an appointment, U on the unscheduled list, P on a planned appointment only. */
function appointmentOf({
  AptNum,
  AptStatus,
  PlannedAptNum,
}: Pick<PlannedRow, "AptNum" | "AptStatus" | "PlannedAptNum">) {
  if (AptNum) return AptStatus === "UnschedList" ? "U" : "X";
  return PlannedAptNum ? "P" : "";
}

const limited = "Frequency Limitation";

/** "Frequency limit 2 per 3 years" of "Frequency limit 2 per 3 years, last 3/4/2025, per the payer". */
function shortReason(note: string): string {
  if (note.includes(limited)) return limited;
  const from = Math.max(0, note.indexOf("Frequency limit "));
  return (note.slice(from).split(",", 1)[0] ?? "").trim();
}

/** What an insurance estimates for a procedure, if it does. */
function coverageOf(screen: Screen, row: PlannedRow, at: 0 | 1): Coverage | undefined {
  const own = screen.PatPlans[at];
  return (
    own &&
    row.Coverages.find((one) => one.HasEstimate && one.PlanNum === own.PlanNum && one.InsSubNum === own.InsSubNum)
  );
}

/** Without a decision it is needed as before. One the provider declined, or that went out, isn't needed any more. */
function preAuthOf(row: PlannedRow, decided: How["decided"]): ProcedureRow["preAuth"] {
  if (row.PreAuthNeed === null) return null;
  const state = decided?.get(row.ProcNum);
  if (state === undefined) return "needed";
  return state === "Waiting" ? "onItsWay" : null;
}

export interface How {
  /** The box "Use Ins Max and Deduct". */
  isLimited: boolean;
  /** Whether the practice has a column for the tax. Otherwise the description says it. */
  hasTaxColumn: boolean;
  /** Where the predetermination of a procedure is, if it has one. Left out while nobody knows. */
  decided?: ReadonlyMap<number, Decided> | undefined;
  /** Whether the practice shows both the fee and the fee without insurance. Then what lies between them counts as discount. */
  hasBothFees: boolean;
}

function wordsOf(
  screen: Screen,
  row: PlannedRow,
  lists: Lists,
  { isLimited, hasTaxColumn }: How,
  coverages: readonly (Coverage | undefined)[],
): Pick<ProcedureRow, "name" | "facts" | "limit" | "description"> {
  const code = lists.code(row.CodeNum);
  const short = code?.LaymanTerm || code?.Descript || "";
  const range = row.ToothRange ? ` #${rangeShown(row.ToothRange, lists.numbering)}` : "";
  const name = `${row.ProcNumLab ? "^ ^ " : ""}${short}${range}`;
  const estimate: string[] = [];
  if (isLimited) {
    if (row.EstimateNotes) estimate.push(row.EstimateNotes);
    if (row.IsByAppointment && row.EstimateDate !== screen.AsOf)
      estimate.push(`Estimated as of ${shortDate(row.EstimateDate)}`);
    coverages.forEach((coverage, at) => {
      if (coverage && coverage.DeductibleApplied > 0 && !coverage.IsZeroForFrequency)
        estimate.push(`${at === 0 ? "Pri" : "Sec"} Deduct Applied: $${showMoney(toCents(coverage.DeductibleApplied))}`);
    });
  }
  const limit = limitOf(row, coverages);
  const tax = !hasTaxColumn && row.TaxAmt !== 0 ? [`Tax Est: ${showMoney(toCents(row.TaxAmt))}`] : [];
  return {
    name,
    facts: [...estimate, ...tax],
    limit,
    description: [[name, ...estimate].join("\n") + (limit && ` - ${limit}`), ...tax].join("\n"),
  };
}

function limitOf(row: PlannedRow, coverages: readonly (Coverage | undefined)[]): string {
  if (row.DiscountPlanAmt !== null) return row.IsOverFrequency ? limited : row.IsOverAnnualMax ? "Over Annual Max" : "";
  const reason = coverages.find((coverage) => coverage?.IsZeroForFrequency);
  return reason ? shortReason(reason.FrequencyNote) : "";
}

/** A procedure of an active or inactive plan. */
export function plannedRow(screen: Screen, row: PlannedRow, lists: Lists, how: How): ProcedureRow {
  const coverages = [coverageOf(screen, row, 0), coverageOf(screen, row, 1)] as const;
  const pays = (coverage: Coverage | undefined): Cents => {
    if (!coverage) return 0;
    if (how.isLimited) return toCents(coverage.InsEst);
    return coverage.IsZeroForFrequency ? 0 : toCents(coverage.BaseEst);
  };
  const hasInsurance = screen.PatPlans.length > 0;
  const fee = toCents(row.FeeAmt);
  const standard = toCents(row.CatPercUCR);
  const isPercentage = screen.PatPlans[0]?.PlanType === "";
  const aboveFee = how.hasBothFees && isPercentage ? Math.max(standard - fee, 0) : 0;
  const code = lists.code(row.CodeNum);
  return {
    isSum: false,
    key: row.ProcNum,
    ProcNum: row.ProcNum,
    ownerNum: row.ProcNumLab,
    Priority: row.Priority,
    isDone: false,
    tooth: toothShown(row.ToothNum, lists.numbering),
    area: areaShown(row, code?.TreatArea, lists),
    code: code?.ProcCode ?? "",
    isSubstituted: row.HasSubstCode,
    ...wordsOf(screen, row, lists, how, coverages),
    why:
      row.DiscountPlanAmt !== null
        ? ""
        : coverages
            .map(
              (one, at) =>
                one?.IsZeroForFrequency && `${at === 0 ? "Primary" : "Secondary"}: ${one.FrequencyNote.trim()}`,
            )
            .filter(Boolean)
            .join("\n"),
    preAuth: preAuthOf(row, how.decided),
    abbreviation: code?.AbbrDesc ?? "",
    prognosis: lists.prognosis(row.Prognosis),
    diagnosis: lists.diagnosis(row.Dx),
    provider: lists.provider(row.ProvNum),
    clinic: lists.clinic(row.ClinicNum),
    date: row.DateTP,
    appointment: appointmentOf(row),
    fee,
    allowed: !hasInsurance ? 0 : row.FeeAllowed === null ? null : toCents(row.FeeAllowed),
    first: hasInsurance ? pays(coverages[0]) : toCents(row.DiscountPlanAmt ?? 0),
    second: pays(coverages[1]),
    discount: toCents(row.WriteOff) + toCents(row.ProcDiscount) + aboveFee,
    patient: toCents(how.isLimited ? row.PatAmt : row.PatAmtWithoutMax),
    tax: toCents(row.TaxAmt),
    standard,
    aboveFee,
  };
}

/** A row of a saved plan: every text and amount as it was stored. */
export function savedRow(row: SavedRow, lists: Lists): ProcedureRow {
  const cents = (amount: number | undefined) => toCents(amount ?? 0);
  const [name = "", ...facts] = (row.Descript ?? "").split(/\r?\n/);
  return {
    isSum: false,
    key: row.ProcTPNum ?? 0,
    ProcNum: row.ProcNumOrig ?? null,
    ownerNum: row.ProcNumLab,
    Priority: row.Priority ?? null,
    isDone: row.IsDone,
    tooth: row.ToothNumTP ?? "",
    area: row.Surf ?? "",
    code: row.ProcCode ?? "",
    isSubstituted: row.HasSubstCode,
    description: row.Descript ?? "",
    name,
    facts,
    // It stands in the stored text.
    limit: "",
    why: "",
    preAuth: null,
    abbreviation: row.ProcAbbr ?? "",
    prognosis: row.Prognosis ?? "",
    diagnosis: row.Dx ?? "",
    provider: lists.provider(row.ProvNum),
    clinic: lists.clinic(row.ClinicNum),
    date: row.DateTP ?? null,
    appointment: appointmentOf(row),
    fee: cents(row.FeeAmt),
    // -1 is how a saved row says that it isn't billed.
    allowed: (row.FeeAllowed ?? 0) > -1 ? cents(row.FeeAllowed) : null,
    first: cents(row.PriInsAmt),
    second: cents(row.SecInsAmt),
    discount: cents(row.Discount),
    patient: cents(row.PatAmt),
    tax: cents(row.TaxAmt),
    standard: cents(row.CatPercUCR),
    aboveFee: 0,
  };
}

interface Sortable {
  ProcNum: number;
  ProcNumLab: number | null;
}

/** Each lab procedure below its own. One whose own isn't there goes to the end, so that nothing is lost. */
export function withLabsBelow<Row extends Sortable>(
  rows: readonly Row[],
  compare: (one: Row, other: Row) => number,
): Row[] {
  const labs = rows.filter((row) => row.ProcNumLab);
  const own = rows.filter((row) => !row.ProcNumLab).sort(compare);
  const placed = own.flatMap((row) => [row, ...labs.filter((lab) => lab.ProcNumLab === row.ProcNum)]);
  return placed.length === rows.length ? placed : [...placed, ...labs.filter((lab) => !placed.includes(lab))];
}

/** Where a priority stands. None, and one that is no definition any more, come last. */
export const orderOf = (lists: Lists, Priority: number | null): number =>
  lists.priorities.get(Priority ?? 0)?.order ?? Number.POSITIVE_INFINITY;

/** 0 also for two that are both last. */
export const compareNumbers = (one: number, other: number): number => (one === other ? 0 : one < other ? -1 : 1);

/**
 * The rows of an active or inactive plan in the order that somebody chose. It moves rows only: the amounts were worked out in the
 * practice's order, which is that of the answer.
 */
export function inChosenOrder(
  screen: Screen,
  rows: readonly PlannedRow[],
  lists: Lists,
  byTooth: boolean,
): readonly PlannedRow[] {
  if (byTooth === screen.IsSortedByTooth) return rows;
  return withLabsBelow(
    rows,
    (one, other) =>
      compareNumbers(orderOf(lists, one.Priority), orderOf(lists, other.Priority)) ||
      (byTooth ? placeOfTooth(one.ToothNum) - placeOfTooth(other.ToothNum) : 0) ||
      (one.ProcDate ?? "").localeCompare(other.ProcDate ?? "") ||
      one.ProcNum - other.ProcNum,
  );
}

/** Everything on a plan, as it is shown. `byTooth` left out: in the practice's order. A saved plan stays as it was saved. */
export function rowsOf(screen: Screen, plan: Plan, lists: Lists, how: How, byTooth = screen.IsSortedByTooth) {
  if (isSaved(plan)) return (plan.SavedRows ?? []).map((row) => savedRow(row, lists));
  return inChosenOrder(screen, plan.Rows ?? [], lists, byTooth).map((row) => plannedRow(screen, row, lists, how));
}

/** With a subtotal below each group of rows that follow each other with one priority. */
export function withSubtotals(rows: readonly ProcedureRow[]): readonly ShownRow[] {
  const shown: ShownRow[] = [];
  let group: ProcedureRow[] = [];
  rows.forEach((row, at) => {
    shown.push(row);
    group.push(row);
    if (rows[at + 1]?.Priority === row.Priority) return;
    shown.push({ ...sumOf(group), isSum: true, key: `subtotal ${row.key}`, Priority: row.Priority });
    group = [];
  });
  return shown;
}

/**
 * Lab procedures and the one they belong to are selected together, whichever of them is clicked. Taking one out takes all of them out, if
 * others stay selected; if not, it looks the same as a click on the one that stays.
 */
export function together(
  rows: readonly ProcedureRow[],
  before: ReadonlySet<Key>,
  now: ReadonlySet<Key>,
): ReadonlySet<Key> {
  const owners = new Set(rows.map((row) => row.ownerNum).filter((owner) => owner !== null));
  if (owners.size === 0) return now;
  const familyOf = (row: ProcedureRow) => row.ownerNum ?? row.ProcNum;
  const families = new Set(rows.filter((row) => now.has(row.key)).map(familyOf));
  const isOneLess = now.size === before.size - 1 && [...now].every((key) => before.has(key));
  const out = isOneLess && families.size > 1 && rows.find((row) => before.has(row.key) && !now.has(row.key));
  if (out) families.delete(familyOf(out));
  const result = new Set(now);
  for (const row of rows) {
    const family = familyOf(row);
    if (family === null || !owners.has(family)) continue;
    if (families.has(family)) result.add(row.key);
    else result.delete(row.key);
  }
  return result;
}
