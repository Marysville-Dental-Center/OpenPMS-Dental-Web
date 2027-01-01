// SPDX-License-Identifier: AGPL-3.0-or-later
// The fee of a code as the program finds it (Fees.GetFee, FeeIndex), and what becomes of one that is typed over it (FormProcCodes2.cs).
import type { Operations, Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";
import type { Day } from "../../../ui/dates";
import { type Cents, readMoney, showMoney, toCents, toDollars } from "../../../ui/money";

export type Fee = Schemas["Fee"];
export type FeeSched = ListRows["FeeScheds"];
export type FeeSave = Operations["saveFees"]["Body"]["Fees"][number];

/** Written for a fee that isn't there, although one for more clinics or providers is. */
export const noFee = -1;

/** One column of fees. 0 is the default clinic, and no provider. */
export interface Place {
  sched: number;
  clinic: number;
  provider: number;
}

const keyOf = (code: number, { sched, clinic, provider }: Place) => `${code} ${sched} ${clinic} ${provider}`;
/** A day before all others, as the database has it for "always". */
const dayOf = (fee: Fee): Day => fee.DateEffective ?? "0001-01-01";

export type FeeIndex = ReadonlyMap<string, Fee>;

/** The newest of each schedule, code, clinic and provider that is in effect on the day. */
export function indexOf(fees: readonly Fee[], day: Day): FeeIndex {
  const index = new Map<string, Fee>();
  for (const fee of fees) {
    if (dayOf(fee) > day) continue;
    const place = { sched: fee.FeeSched ?? 0, clinic: fee.ClinicNum ?? 0, provider: fee.ProvNum ?? 0 };
    const key = keyOf(fee.CodeNum ?? 0, place);
    const other = index.get(key);
    if (!other || dayOf(other) < dayOf(fee)) index.set(key, fee);
  }
  return index;
}

/** How many of these codes have no fee in effect on the day, for no clinic and no provider. */
export function countWithoutFee(codes: readonly number[], fees: readonly Fee[], day: Day): number {
  const some = [...indexOf(fees, day).values()].filter(({ Amount }) => (Amount ?? noFee) >= 0);
  const known = new Set(some.map(({ CodeNum }) => CodeNum));
  return codes.filter((one) => !known.has(one)).length;
}

/** How many stand at exactly these clinics and this provider, whenever they take effect. */
export const countAt = (fees: readonly Fee[], clinics: readonly number[], provider: number): number =>
  fees.filter(({ ClinicNum, ProvNum }) => clinics.includes(ClinicNum ?? 0) && (ProvNum ?? 0) === provider).length;

/** That of the clinic and provider; else of the provider, of the clinic, of everybody. A global schedule has only the last. */
export function feeOf(index: FeeIndex, code: number, place: Place, isGlobal: boolean): Fee | undefined {
  const { sched, clinic, provider } = place;
  const at = (one: Place) => index.get(keyOf(code, one));
  const all = { sched, clinic: 0, provider: 0 };
  if (isGlobal) return at(all);
  return at(place) ?? at({ ...all, provider }) ?? at({ ...all, clinic }) ?? at(all);
}

export const feeText = (fee: Fee | undefined): string =>
  fee?.Amount === undefined || fee.Amount === noFee ? "" : showMoney(toCents(fee.Amount));

/** The four of the definitions "Fee Colors", by their names there. */
export type Whose = "Default" | "Provider" | "Clinic" | "Provider and Clinic";
export const whose = (fee: Fee): Whose =>
  fee.ClinicNum ? (fee.ProvNum ? "Provider and Clinic" : "Clinic") : fee.ProvNum ? "Provider" : "Default";

/**
 * What is saved when something is typed: nothing, when it says the same. `day` is that of "Fees as of" when it isn't today: then a fee begins on
 * that day, and the one before stays as it was for the days before.
 */
export function savingOf(
  typed: Cents | null,
  fee: Fee | undefined,
  { code, place, isGlobal, day }: { code: number; place: Place; isGlobal: boolean; day: Day | null },
): FeeSave | null {
  const Amount = typed === null ? null : toDollars(typed);
  if (!fee && Amount === null) return null;
  if (fee && (Amount === null ? fee.Amount === noFee : toCents(fee.Amount ?? 0) === typed)) return null;
  const { clinic, provider } = isGlobal ? { clinic: 0, provider: 0 } : place;
  const isOwn =
    fee !== undefined &&
    (fee.ClinicNum ?? 0) === clinic &&
    (fee.ProvNum ?? 0) === provider &&
    (day === null || dayOf(fee) === day);
  if (isOwn) return { FeeNum: fee.FeeNum ?? null, SecDateTEdit: fee.SecDateTEdit ?? null, Amount };
  return {
    // The fee of others, or of earlier days, isn't deleted: here there is none from now on.
    Amount: Amount ?? noFee,
    FeeSched: place.sched,
    CodeNum: code,
    ClinicNum: clinic,
    ProvNum: provider,
    DateEffective: day,
  };
}

/** What takes a save back. `now`: the row as it is after the save. */
export function undoOf(before: Fee | undefined, saved: FeeSave, now: Fee | undefined): FeeSave | null {
  const isRow = Boolean(saved.FeeNum);
  if (isRow && saved.Amount === null)
    return before
      ? {
          Amount: before.Amount ?? noFee,
          FeeSched: before.FeeSched ?? 0,
          CodeNum: before.CodeNum ?? 0,
          ClinicNum: before.ClinicNum ?? 0,
          ProvNum: before.ProvNum ?? 0,
          DateEffective: before.DateEffective ?? null,
        }
      : null;
  if (!now) return null;
  const row = { FeeNum: now.FeeNum ?? null, SecDateTEdit: now.SecDateTEdit ?? null };
  return { ...row, Amount: isRow ? (before?.Amount ?? null) : null };
}

/** An amount as one types it: nothing is none. */
export const readFee = (text: string): { value: Cents | null; isWrong: boolean } => {
  const { value, fault } = readMoney(text);
  return { value, isWrong: fault !== null };
};

export interface Group {
  key: number;
  name: string;
  sched: number;
  clinics: readonly number[];
}

/** Clinics that share the fees of a schedule. */
export const groupsIn = (rows: readonly Schemas["FeeSchedGroup"][]): readonly Group[] =>
  rows.map(({ FeeSchedGroupNum = 0, Description = "", FeeSchedNum, ClinicNums = "" }) => ({
    key: FeeSchedGroupNum,
    name: Description,
    sched: FeeSchedNum ?? 0,
    clinics: ClinicNums.split(",").map(Number).filter(Boolean),
  }));

/** The schedules in their order, without the hidden ones; what isn't an ordinary one says its kind. */
export const schedsShown = (scheds: readonly FeeSched[]): readonly FeeSched[] =>
  scheds.filter(({ IsHidden }) => !IsHidden).sort((one, other) => one.ItemOrder - other.ItemOrder);
export const schedName = ({ Description, FeeSchedType }: FeeSched): string =>
  FeeSchedType === "Normal" ? Description : `${Description} (${FeeSchedType})`;
