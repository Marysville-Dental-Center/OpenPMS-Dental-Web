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

/** What is wrong before anything is added. */
export function entryFault(
  entry: Entry,
  chosen: readonly ProcedureRow[],
  { today, prefs }: { today: Day; prefs: readonly ListRows["Prefs"][] },
): string | undefined {
  const needsProcedure = prefOf(prefs, "RigorousAdjustments") === "0" || entry.way !== "fixed";
  if (chosen.length === 0 && needsProcedure) return "You must select a procedure to add the adjustment to.";
  if (!entry.type) return "Please pick an adjustment type.";
  if (!entry.day) return "Please enter a valid date.";
  if (entry.day > today && prefOf(prefs, "FutureTransDatesAllowed") !== "1")
    return "Adjustments cannot be made for future dates.";
  const isRead = entry.way === "fixed" ? entry.amount !== null : readPercent(entry.percent) !== null;
  if (!isRead) return entry.way === "fixed" ? "Please enter a valid amount." : "Please enter a valid percent.";
  return chosen.some((one) => one.charge.Procedure?.IsOrthoLinked)
    ? "One or more of the selected procedures cannot be adjusted because it is attached to an ortho case. Please deselect these items and try again."
    : undefined;
}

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
    patient: { ProvNum: number | null; ClinicNum: number | null };
    asksOver: boolean;
  },
): { added: readonly Item[]; over: readonly Item[]; nothingLeft: boolean } {
  const { type, day } = entry;
  if (!type || !day) return { added: [], over: [], nothingLeft: false };
  let key = Math.max(0, ...items.map((one) => one.key));
  const isLess = signOf(type) < 0;
  const percent = readPercent(entry.percent) ?? 0;
  const make = (row: ProcedureRow | undefined, typed: Cents): Item => ({
    key: ++key,
    ProcNum: row?.ProcNum ?? null,
    amount: typed === 0 ? 0 : isLess ? -typed : typed,
    type: type.DefNum,
    day,
    ProvNum: entry.ProvNum || (row ? row.charge.ProvNum : patient.ProvNum),
    ClinicNum: entry.ClinicNum || (row ? row.charge.ClinicNum : patient.ClinicNum),
    procDay: row?.charge.Date ?? null,
    note: entry.note,
  });
  if (chosen.length === 0) return { added: [make(undefined, entry.amount ?? 0)], over: [], nothingLeft: false };
  const added: Item[] = [];
  const over: Item[] = [];
  let nothing = 0;
  for (const row of chosen) {
    const typed =
      entry.way === "fixed"
        ? (entry.amount ?? 0)
        : entry.way === "fee"
          ? percentOf(toCents(row.charge.AmountOriginal), percent)
          : toEven((percent / 10_000) * row.after);
    const item = make(row, typed);
    const wasTyped = entry.way === "fixed" ? (entry.amount ?? 0) > 0 : percent > 0;
    // A percent of less than nothing would add to what is owed.
    if (row.before <= 0 && item.amount > 0 && isLess && wasTyped) nothing += 1;
    else if (asksOver && item.amount < 0 && row.after + item.amount < 0) over.push(item);
    else added.push(item);
  }
  return { added, over, nothingLeft: nothing === chosen.length };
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
