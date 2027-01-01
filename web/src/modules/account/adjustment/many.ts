// SPDX-License-Identifier: AGPL-3.0-or-later
// Add Multiple Adjustments: one form for several procedures. Each adjustment stands in the list until all are saved together.
import type { Schemas } from "../../../api/types";
import { type ListRows, prefOf } from "../../../app/lists";
import type { Day } from "../../../ui/dates";
import { type Cents, toCents, toDollars } from "../../../ui/money";
import { percentOf, readPercent, signOf } from "./rules";

type Def = ListRows["Defs"];
export type Charge = Schemas["AccountCharge"];
export type Credits = "Allocated" | "All" | "None";
export type Way = "fixed" | "remaining" | "fee";

/** One that will be added. */
export interface Item {
  key: number;
  ProcNum: number | null;
  /** With its sign. */
  amount: Cents;
  type: number;
  day: Day;
  ProvNum: number | null;
  ClinicNum: number | null;
  procDay: Day | null;
  note: string;
}

export interface Entry {
  type: Def | undefined;
  way: Way;
  amount: Cents | null;
  percent: string;
  day: Day | null;
  /** 0: the procedure's own, or else the patient's. */
  ProvNum: number;
  ClinicNum: number;
  note: string;
}

/** What is left before the adjustments of this panel. Leaving out the credits changes only which procedures show. */
export const leftBefore = (charge: Charge, credits: Credits): Cents =>
  toCents(credits === "All" ? (charge.Left ?? charge.LeftAttached) : charge.LeftAttached);

const sumOf = (items: readonly Item[], ProcNum: number | undefined): Cents =>
  items.reduce((sum, one) => sum + (one.ProcNum === ProcNum ? one.amount : 0), 0);

export interface ProcedureRow {
  charge: Charge;
  ProcNum: number;
  before: Cents;
  after: Cents;
  items: readonly Item[];
}

/** Completed work of the patient with something left, what was selected in the account, and what has an adjustment here. */
export function procedureRows(
  charges: readonly Charge[],
  {
    PatNum,
    credits,
    items,
    always,
  }: { PatNum: number; credits: Credits; items: readonly Item[]; always: readonly number[] },
): readonly ProcedureRow[] {
  return charges.flatMap((charge) => {
    const { Type, ProcNum = 0, Procedure } = charge;
    if (Type !== "Procedure" || charge.PatNum !== PatNum || Procedure?.ProcStatus !== "C") return [];
    const own = items.filter((one) => one.ProcNum === ProcNum);
    const before = leftBefore(charge, credits);
    const isShown = credits === "None" || before !== 0 || own.length > 0 || always.includes(ProcNum);
    return isShown ? [{ charge, ProcNum, before, after: before + sumOf(items, ProcNum), items: own }] : [];
  });
}

/** At a half to the even cent, as the Windows app does for what is left. */
function toEven(exact: number): Cents {
  const below = Math.floor(exact);
  if (exact - below !== 0.5) return Math.round(exact) || 0;
  return below % 2 === 0 ? below : below + 1;
}

type At = { today: Day; prefs: readonly ListRows["Prefs"][] };

/** What is missing or wrong in the form itself. */
export function formFault(entry: Entry, { today, prefs }: At): string | undefined {
  if (!entry.type) return "Please pick an adjustment type.";
  if (!entry.day) return "Please enter a valid date.";
  if (entry.day > today && prefOf(prefs, "FutureTransDatesAllowed") !== "1")
    return "Adjustments cannot be made for future dates.";
  const isRead = entry.way === "fixed" ? entry.amount !== null : readPercent(entry.percent) !== null;
  return isRead ? undefined : entry.way === "fixed" ? "Please enter a valid amount." : "Please enter a valid percent.";
}

/** What is wrong before anything is added. */
export function entryFault(entry: Entry, chosen: readonly ProcedureRow[], at: At): string | undefined {
  const needsProcedure = prefOf(at.prefs, "RigorousAdjustments") === "0" || entry.way !== "fixed";
  if (chosen.length === 0 && needsProcedure) return "You must select a procedure to add the adjustment to.";
  const fault = formFault(entry, at);
  if (fault) return fault;
  return chosen.some((one) => one.charge.Procedure?.IsOrthoLinked)
    ? "One or more of the selected procedures cannot be adjusted because it is attached to an ortho case. Please deselect these items and try again."
    : undefined;
}

interface Own {
  ProvNum: number | null;
  ClinicNum: number | null;
}

/** What the form comes to for a procedure, without the sign of the type. `left`: what is left on it before this one. */
const typedOf = (entry: Entry, charge: Charge, left: Cents): Cents => {
  if (entry.way === "fixed") return entry.amount ?? 0;
  const percent = readPercent(entry.percent) ?? 0;
  return entry.way === "fee" ? percentOf(toCents(charge.AmountOriginal), percent) : toEven((percent / 10_000) * left);
};

const itemOf = (
  entry: Entry & { type: Def; day: Day },
  { key, charge, typed, patient }: { key: number; charge: Charge | undefined; typed: Cents; patient: Own },
): Item => ({
  key,
  ProcNum: charge?.ProcNum ?? null,
  amount: typed === 0 ? 0 : typed * signOf(entry.type),
  type: entry.type.DefNum,
  day: entry.day,
  ProvNum: entry.ProvNum || (charge ?? patient).ProvNum,
  ClinicNum: entry.ClinicNum || (charge ?? patient).ClinicNum,
  procDay: charge?.Date ?? null,
  note: entry.note,
});

/**
 * One for each chosen procedure, or one that is on none. `over`: they would take off more than is left, and somebody has to say whether they
 * are added all the same. `nothingLeft`: none was made, as nothing is left anywhere.
 */
export function itemsFor(
  entry: Entry,
  chosen: readonly ProcedureRow[],
  {
    items,
    patient,
    asksOver,
  }: {
    items: readonly Item[];
    patient: Own;
    asksOver: boolean;
  },
): { added: readonly Item[]; over: readonly Item[]; nothingLeft: boolean } {
  const { type, day } = entry;
  if (!type || !day) return { added: [], over: [], nothingLeft: false };
  let key = Math.max(0, ...items.map((one) => one.key));
  const isLess = signOf(type) < 0;
  const make = (charge: Charge | undefined, typed: Cents) =>
    itemOf({ ...entry, type, day }, { key: ++key, charge, typed, patient });
  if (chosen.length === 0) return { added: [make(undefined, entry.amount ?? 0)], over: [], nothingLeft: false };
  const added: Item[] = [];
  const over: Item[] = [];
  let nothing = 0;
  for (const row of chosen) {
    const item = make(row.charge, typedOf(entry, row.charge, row.after));
    const wasTyped = entry.way === "fixed" ? (entry.amount ?? 0) > 0 : (readPercent(entry.percent) ?? 0) > 0;
    // A percent of less than nothing would add to what is owed.
    if (row.before <= 0 && item.amount > 0 && isLess && wasTyped) nothing += 1;
    else if (asksOver && item.amount < 0 && row.after + item.amount < 0) over.push(item);
    else added.push(item);
  }
  return { added, over, nothingLeft: nothing === chosen.length };
}

/**
 * Update: the chosen adjustments of the list take what stands in the form, each on the procedure that it has. A percent goes by what the ones
 * before it have left, and has no meaning for one that is on none: that one stays. `isHeld`: some stay as they are, as the person may only
 * enter ones of 0 for that day.
 */
export function updated(
  entry: Entry,
  keys: ReadonlySet<number>,
  {
    items,
    table,
    patient,
    onlyZero,
  }: { items: readonly Item[]; table: readonly ProcedureRow[]; patient: Own; onlyZero: boolean },
): { items: readonly Item[]; isHeld: boolean } {
  const { type, day } = entry;
  if (!type || !day) return { items, isHeld: false };
  const next: Item[] = [];
  let isHeld = false;
  for (const item of items) {
    const row = table.find((one) => one.ProcNum === item.ProcNum);
    if (!keys.has(item.key) || (!row && entry.way !== "fixed")) next.push(item);
    else if (onlyZero && item.amount !== 0) {
      isHeld = true;
      next.push(item);
    } else {
      const typed = row ? typedOf(entry, row.charge, row.before + sumOf(next, row.ProcNum)) : (entry.amount ?? 0);
      next.push(itemOf({ ...entry, type, day }, { key: item.key, charge: row?.charge, typed, patient }));
    }
  }
  return { items: next, isHeld };
}

export const manyBody = (PatNum: number, items: readonly Item[], credits: Credits) => ({
  PatNum,
  Items: items.map((one) => ({
    PatNum,
    AdjDate: one.day,
    AdjAmt: toDollars(one.amount),
    AdjType: one.type,
    ProvNum: one.ProvNum,
    ClinicNum: one.ClinicNum,
    AdjNote: one.note,
    ProcNum: one.ProcNum,
    ...(one.procDay && { ProcDate: one.procDay }),
  })),
  CountCredits: credits === "All" ? ("All" as const) : ("Allocated" as const),
});
