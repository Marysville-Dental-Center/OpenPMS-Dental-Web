// SPDX-License-Identifier: AGPL-3.0-or-later
// What completed procedures used: what each one holds already and what its code expects, as rows that can be changed (FormMaterialsUsed).
// From which lot something is taken without one being named, the API decides when it is confirmed.
import type { Operations, Schemas } from "../../../api/types";
import { type Day, shortDate } from "../../../ui/dates";
import { qtyText, type Supply } from "./words";

export type Materials = Schemas["SupplyMaterials"];
export type Proc = Materials["Procs"][number];
type Lot = Materials["Lots"][number];

/** `auto`: the one that expires first, chosen by the server. `none`: stock without a lot. Otherwise a lot, or a number from the package. */
export type OfLot = "auto" | "none" | { number: number } | { typed: string; expires: Day | null };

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

/**
 * What a procedure holds: an implant with the lot that it was taken from, all else as one row whose lots the server keeps. Of a procedure
 * that waits for its materials the larger counts: what it holds, or what its code expects.
 */
export function rowsAtFirst({ Procs, Supplies }: Pick<Materials, "Procs" | "Supplies">): readonly Used[] {
  let rows: readonly Used[] = [];
  for (const { ProcNum, Held, Defaults } of Procs) {
    const held = new Map<number, number>();
    for (const { SupplyNum, SupplyLotNum, Quantity } of Held) {
      held.set(SupplyNum, round((held.get(SupplyNum) ?? 0) + Quantity));
      if (Quantity <= 0) continue;
      const lot: OfLot = isImplant(Supplies, SupplyNum) ? (SupplyLotNum ? { number: SupplyLotNum } : "none") : "auto";
      rows = withMore(rows, { ProcNum, SupplyNum, quantity: Quantity, lot });
    }
    const left = new Map(held);
    for (const { SupplyNum, SupplyLotNum, Lot: way, Quantity } of Defaults) {
      // What it holds already is taken off what its code expects.
      const has = Math.max(0, left.get(SupplyNum) ?? 0);
      left.set(SupplyNum, round(has - Quantity));
      const quantity = round(Quantity - has);
      if (quantity <= 0) continue;
      const lot: OfLot = SupplyLotNum ? { number: SupplyLotNum } : way === "None" ? "none" : "auto";
      rows = withMore(rows, { ProcNum, SupplyNum, quantity, lot });
    }
  }
  return rows;
}

/** The lots that one can choose: those with stock, and the one that is chosen. */
export function lotsFor(row: Used, lots: readonly Lot[]): readonly Lot[] {
  const chosen = typeof row.lot === "object" && "number" in row.lot ? row.lot.number : null;
  return lots.filter(
    (one) => one.SupplyNum === row.SupplyNum && ((one.QtyOnHand ?? 0) > 0 || one.SupplyLotNum === chosen),
  );
}

export function procText(proc: Proc, tooth: string): string {
  return [shortDate(proc.ProcDate), proc.ProcCode, tooth && `#${tooth}`, proc.AbbrDesc].filter(Boolean).join(" ");
}
export const lotText = (lot: Lot): string =>
  `${lot.LotNumber}${lot.DateExpiry ? `, exp ${shortDate(lot.DateExpiry)}` : ""} (${qtyText(lot.QtyOnHand)})`;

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
      ...(lot === "auto" && { Lot: "Auto" as const }),
      ...(lot === "none" && { Lot: "None" as const }),
      ...(typeof lot === "object" &&
        ("number" in lot ? { SupplyLotNum: lot.number } : { LotNumber: lot.typed, DateExpiry: lot.expires })),
    }));
