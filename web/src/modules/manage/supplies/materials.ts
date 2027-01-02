// SPDX-License-Identifier: AGPL-3.0-or-later
// What completed procedures used: what each one holds already and what its code expects, as rows that can be changed (FormMaterialsUsed).
// Every row names its lot: the record of the patient says what was really used, and the server alone would take an expired one without a word. So the page
// plans the lots itself, by the rule of the server but without the expired ones, and sends each by its number.
import type { Operations, Schemas } from "../../../api/types";
import { type Day, shortDate } from "../../../ui/dates";
import { qtyText, type Supply } from "./words";

export type Materials = Schemas["SupplyMaterials"];
export type Proc = Materials["Procs"][number];
type Lot = Materials["Lots"][number];

/** `none`: stock without a lot. Otherwise a lot, or a number from the package. */
export type OfLot = "none" | { number: number } | { typed: string; expires: Day | null };

export interface Used {
  key: number;
  ProcNum: number;
  SupplyNum: number;
  quantity: number;
  lot: OfLot;
}

const round = (quantity: number) => Math.round(quantity * 100) / 100;
export const isImplant = (supplies: readonly Supply[], number: number): boolean =>
  supplies.find((one) => one.SupplyNum === number)?.Settings?.IsImplant ?? false;
export const isLotTracked = (supplies: readonly Supply[], number: number): boolean =>
  (supplies.find((one) => one.SupplyNum === number)?.Settings?.IsLotTracked ?? false) || isImplant(supplies, number);

const isSameLot = (one: OfLot, other: OfLot): boolean => {
  if (typeof one === "string" || typeof other === "string") return one === other;
  if ("number" in one) return "number" in other && one.number === other.number;
  return "typed" in other && one.typed.toLowerCase() === other.typed.toLowerCase();
};

/** So much more of a supply, on the row of that lot where there is one. */
export function withMore(rows: readonly Used[], more: Omit<Used, "key">): readonly Used[] {
  const is = (one: Used) =>
    one.ProcNum === more.ProcNum && one.SupplyNum === more.SupplyNum && isSameLot(one.lot, more.lot);
  if (rows.some(is))
    return rows.map((one) => (is(one) ? { ...one, quantity: round(one.quantity + more.quantity) } : one));
  return [...rows, { ...more, key: Math.max(0, ...rows.map((one) => one.key)) + 1 }];
}

/** A lot may be used through the day that stands on it. What counts is the day of the procedure, and not the day on which somebody writes it down. */
export const isExpired = (expires: string | null | undefined, day: Day | null): boolean =>
  Boolean(expires && day && expires < day);
/** The soonest first, and those without a date at the end. */
const bySoonest = (one: Lot, other: Lot): number =>
  (one.DateExpiry ?? "9999").localeCompare(other.DateExpiry ?? "9999") ||
  (one.SupplyLotNum ?? 0) - (other.SupplyLotNum ?? 0);

/** From which lots so much is taken: those that expire first, but never an expired one. What they don't have is without a lot, and somebody says more. */
function planned(
  SupplyNum: number,
  quantity: number,
  day: Day | null,
  lots: readonly Lot[],
  left: Map<number, number>,
) {
  const taken: { lot: OfLot; quantity: number }[] = [];
  let open = quantity;
  const usable = lots.filter((one) => one.SupplyNum === SupplyNum && !isExpired(one.DateExpiry, day));
  for (const { SupplyLotNum: number = 0 } of usable.sort(bySoonest)) {
    const some = Math.min(open, left.get(number) ?? 0);
    if (some <= 0) continue;
    taken.push({ lot: { number }, quantity: round(some) });
    left.set(number, round((left.get(number) ?? 0) - some));
    open = round(open - some);
  }
  return open > 0 ? [...taken, { lot: "none" as const, quantity: open }] : taken;
}
const heldIn = ({ Procs }: Pick<Materials, "Procs">, { ProcNum, SupplyNum }: Used, number: number | null): number =>
  (Procs.find((one) => one.ProcNum === ProcNum)?.Held ?? [])
    .filter((one) => one.SupplyNum === SupplyNum && (one.SupplyLotNum || null) === number)
    .reduce((sum, one) => sum + one.Quantity, 0);
const numberOf = ({ lot }: Used): number | null => (typeof lot === "object" && "number" in lot ? lot.number : null);
/** How much of this row isn't written down yet. */
const newIn = (materials: Pick<Materials, "Procs">, row: Used): number =>
  typeof row.lot === "object" && "typed" in row.lot
    ? row.quantity
    : round(row.quantity - heldIn(materials, row, numberOf(row)));

/** One more of a supply, for this procedure, with the lot that is next. */
export function withOne(
  rows: readonly Used[],
  materials: Materials,
  ProcNum: number,
  SupplyNum: number,
): readonly Used[] {
  const left = new Map(materials.Lots.map((one) => [one.SupplyLotNum ?? 0, one.QtyOnHand ?? 0]));
  for (const row of rows) {
    const number = numberOf(row);
    if (number !== null) left.set(number, (left.get(number) ?? 0) - newIn(materials, row));
  }
  const day = materials.Procs.find((one) => one.ProcNum === ProcNum)?.ProcDate ?? null;
  const [next] = planned(SupplyNum, 1, day, materials.Lots, left);
  return withMore(rows, { ProcNum, SupplyNum, quantity: 1, lot: next?.lot ?? "none" });
}

/** What a procedure holds, each with the lot that it was taken from. Of one that waits for its materials the larger counts: that, or what its code expects. */
export function rowsAtFirst({ Procs, Lots }: Pick<Materials, "Procs" | "Lots">): readonly Used[] {
  let rows: readonly Used[] = [];
  const left = new Map(Lots.map((one) => [one.SupplyLotNum ?? 0, one.QtyOnHand ?? 0]));
  for (const { ProcNum, ProcDate, Held, Defaults } of Procs) {
    const held = new Map<number, number>();
    for (const { SupplyNum, SupplyLotNum, Quantity } of Held) {
      held.set(SupplyNum, round((held.get(SupplyNum) ?? 0) + Quantity));
      if (Quantity <= 0) continue;
      const lot: OfLot = SupplyLotNum ? { number: SupplyLotNum } : "none";
      rows = withMore(rows, { ProcNum, SupplyNum, quantity: Quantity, lot });
    }
    // An implant has a line for each lot, which the server has planned with the expired ones.
    const expected = new Map<number, number>();
    for (const { SupplyNum, Quantity } of Defaults)
      expected.set(SupplyNum, round((expected.get(SupplyNum) ?? 0) + Quantity));
    for (const [SupplyNum, Quantity] of expected) {
      const more = round(Quantity - Math.max(0, held.get(SupplyNum) ?? 0));
      if (more <= 0) continue;
      for (const part of planned(SupplyNum, more, ProcDate, Lots, left))
        rows = withMore(rows, { ProcNum, SupplyNum, ...part });
    }
  }
  return rows;
}

/** The lots that one can choose: those with stock, and the one that is chosen. */
export function lotsFor(row: Used, lots: readonly Lot[], day: Day | null): readonly Lot[] {
  const chosen = numberOf(row);
  // The expired ones at the end.
  const last = ({ DateExpiry }: Lot) => Number(isExpired(DateExpiry, day));
  return lots
    .filter((one) => one.SupplyNum === row.SupplyNum && ((one.QtyOnHand ?? 0) > 0 || one.SupplyLotNum === chosen))
    .sort((one, other) => last(one) - last(other) || bySoonest(one, other));
}

export function procText(proc: Proc, tooth: string): string {
  return [shortDate(proc.ProcDate), proc.ProcCode, tooth && `#${tooth}`, proc.AbbrDesc].filter(Boolean).join(" ");
}
export const lotText = (lot: Lot, day: Day | null = null): string =>
  `${lot.LotNumber}${lot.DateExpiry ? `, exp ${shortDate(lot.DateExpiry)}` : ""}${isExpired(lot.DateExpiry, day) ? ", expired" : ""} (${qtyText(lot.QtyOnHand)})`;
const shortLot = (number: string | undefined, expires: string | null | undefined) =>
  `lot ${number}${expires ? `, exp ${shortDate(expires)}` : ""}`;

const dayOf = ({ Procs }: Pick<Materials, "Procs">, { ProcNum }: Used): Day | null =>
  Procs.find((one) => one.ProcNum === ProcNum)?.ProcDate ?? null;
/** The day that stands on the lot of this row, when it was over on the day of the procedure. */
export function expiredOn(row: Used, materials: Pick<Materials, "Procs" | "Lots">): Day | null {
  const { lot } = row;
  if (lot === "none") return null;
  const expires =
    "typed" in lot ? lot.expires : materials.Lots.find((one) => one.SupplyLotNum === lot.number)?.DateExpiry;
  return expires && isExpired(expires, dayOf(materials, row)) ? expires : null;
}
/** "GOOD, expires 06/30/2028": whole, as the field cuts a long one. */
export function lotOf({ lot }: Used, lots: readonly Lot[]): string {
  if (lot === "none") return "";
  const known = "number" in lot ? lots.find((one) => one.SupplyLotNum === lot.number) : undefined;
  const [number, expires] = "typed" in lot ? [lot.typed, lot.expires] : [known?.LotNumber ?? "", known?.DateExpiry];
  return `${number}, ${expires ? `expires ${shortDate(expires)}` : "no expiry date"}`;
}
/** It is tracked by lot, or its stock is all in lots, and this row names none. */
export function lacksLot(row: Used, { Procs, Supplies, Lots }: Materials): boolean {
  if (row.lot !== "none" || newIn({ Procs }, row) <= 0) return false;
  if (isLotTracked(Supplies, row.SupplyNum)) return true;
  const inLots = Lots.filter((one) => one.SupplyNum === row.SupplyNum).reduce(
    (sum, one) => sum + (one.QtyOnHand ?? 0),
    0,
  );
  const all = Supplies.find((one) => one.SupplyNum === row.SupplyNum)?.LevelOnHand ?? 0;
  return inLots > 0 && newIn({ Procs }, row) > round(all - inLots);
}

/** What somebody has to look at before it goes into the patient's record, a sentence each. Only what is new. An implant without a lot needs a reason instead. */
export function lotQuestions(
  rows: readonly Used[],
  materials: Materials,
  nameOf: (SupplyNum: number) => string,
): readonly string[] {
  return rows.flatMap((row) => {
    const name = nameOf(row.SupplyNum);
    if (row.quantity <= 0 || newIn(materials, row) <= 0) return [];
    const expired = expiredOn(row, materials);
    const { lot } = row;
    if (expired && lot !== "none") {
      const number =
        "typed" in lot ? lot.typed : materials.Lots.find((one) => one.SupplyLotNum === lot.number)?.LotNumber;
      return `${name}: lot ${number} expired on ${shortDate(expired)}, before this procedure of ${shortDate(dayOf(materials, row))}.`;
    }
    return lacksLot(row, materials) && !isImplant(materials.Supplies, row.SupplyNum)
      ? `${name}: no lot is chosen, so the patient's record will have no lot number.`
      : [];
  });
}

type Moved = Schemas["SupplyLedger"];
/** What the server has written down, by its own answer: each supply with its lot. `textOf`: the procedure, where there are several. */
export function writtenText(
  moved: readonly Moved[],
  rows: readonly Used[],
  { Lots }: Pick<Materials, "Lots">,
  nameOf: (SupplyNum: number) => string,
  textOf?: (ProcNum: number) => string,
): string {
  const of = (type: Moved["LedgerType"]) =>
    moved
      .filter((one) => one.LedgerType === type)
      .map(({ SupplyNum, SupplyLotNum, ProcNum, Quantity = 0 }) => {
        const own = rows.filter((one) => one.ProcNum === ProcNum && one.SupplyNum === SupplyNum);
        const typed = own.find((one) => typeof one.lot === "object" && "typed" in one.lot)?.lot;
        const known = Lots.find((one) => one.SupplyLotNum === SupplyLotNum);
        // A number from the package has got its lot only with this save.
        const made = !known && typeof typed === "object" && "typed" in typed ? typed : null;
        const lot = !SupplyLotNum
          ? "no lot"
          : known
            ? shortLot(known.LotNumber, known.DateExpiry)
            : made
              ? shortLot(made.typed, made.expires)
              : "a lot that wasn't there when this was opened: look at it in Materials of the procedure";
        // The stock may have changed while this was open.
        const isOther = type === "Use" && !made && !own.some((one) => numberOf(one) === (SupplyLotNum || null));
        const procedure = textOf ? `${textOf(ProcNum ?? 0)}: ` : "";
        return `${procedure}${nameOf(SupplyNum ?? 0)}, ${qtyText(Math.abs(Quantity))}, ${lot}${isOther ? " (not the one that was shown here)" : ""}`;
      })
      .join("; ");
  const [used, back] = [of("Use"), of("Restore")];
  return (
    [used && `Written down: ${used}.`, back && `Given back to the stock: ${back}.`].filter(Boolean).join(" ") ||
    "Nothing new was written down: it was all there already."
  );
}

/** Implants that are taken now without the number of their lot: it belongs to the patient's procedure. */
export function implantsWithoutLot(rows: readonly Used[], { Procs, Supplies }: Materials): readonly Used[] {
  return rows.filter((one) => {
    if (one.lot !== "none" || one.quantity <= 0 || !isImplant(Supplies, one.SupplyNum)) return false;
    const held = Procs.find((proc) => proc.ProcNum === one.ProcNum)?.Held ?? [];
    const before = held
      .filter((other) => other.SupplyNum === one.SupplyNum && !other.SupplyLotNum)
      .reduce((sum, other) => sum + other.Quantity, 0);
    return round(one.quantity - before) > 0;
  });
}

type Lines = Operations["confirmSupplyMaterials"]["Body"]["Lines"];
/** What each procedure used in the end. */
export const linesOf = (rows: readonly Used[]): Lines =>
  rows
    .filter((one) => one.quantity > 0)
    .map(({ ProcNum, SupplyNum, quantity, lot }) => ({
      ProcNum,
      SupplyNum,
      Quantity: quantity,
      ...(lot === "none" && { Lot: "None" as const }),
      ...(typeof lot === "object" &&
        ("number" in lot ? { SupplyLotNum: lot.number } : { LotNumber: lot.typed, DateExpiry: lot.expires })),
    }));
