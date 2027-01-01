// SPDX-License-Identifier: AGPL-3.0-or-later
// One supply as it is edited (FormSupplyEdit), and the rules of moving several in the list (FormSupplies).
import type { Operations } from "../../../api/types";
import type { Faults } from "../../../app/form";
import { type Cents, toCents, toDollars } from "../../../ui/money";
import { levelText, readQty, type Supply } from "./words";

export interface Fields {
  supplier: number | null;
  category: number | null;
  catalog: string;
  description: string;
  level: string;
  orderQty: string;
  price: Cents | null;
  onHand: string;
  isHidden: boolean;
  barcode: string;
  reorder: string;
  isLotTracked: boolean;
  isImplant: boolean;
}
type Body = Operations["saveSupply"]["Body"];

export const fieldsOf = (one: Supply): Fields => ({
  supplier: one.SupplierNum ?? null,
  category: one.Category ?? null,
  catalog: one.CatalogNumber ?? "",
  description: one.Descript ?? "",
  level: levelText(one.LevelDesired),
  orderQty: levelText(one.OrderQty),
  price: one.Price ? toCents(one.Price) : null,
  onHand: levelText(one.LevelOnHand),
  isHidden: one.IsHidden ?? false,
  barcode: one.BarCodeOrID ?? "",
  reorder: levelText(one.Settings?.ReorderLevel),
  isLotTracked: one.Settings?.IsLotTracked ?? false,
  isImplant: one.Settings?.IsImplant ?? false,
});
export const newFields = (supplier: number | null, category: number | null): Fields => ({
  supplier,
  category,
  catalog: "",
  description: "",
  level: "",
  orderQty: "",
  price: null,
  onHand: "",
  isHidden: false,
  barcode: "",
  reorder: "",
  isLotTracked: false,
  isImplant: false,
});

export function faultsOf(mine: Fields): Faults<Fields> {
  const number = (typed: string) => (readQty(typed) === undefined ? "Must be a number, 0 or more." : null);
  return {
    supplier: mine.supplier === null ? "Please select a supplier." : null,
    category: mine.category === null ? "Please select a category." : null,
    description: mine.description.trim() ? null : "Please enter a description.",
    level: number(mine.level),
    orderQty: readQty(mine.orderQty, { isWhole: true }) === undefined ? "Must be a whole number, 0 or more." : null,
    // Stock that fell below zero stays as it is until it is counted.
    onHand: readQty(mine.onHand, { mayBeLess: true }) === undefined ? "Must be a number." : null,
    reorder: number(mine.reorder),
  };
}

/** Of a stored one only what is different; the stock only where it may be typed. */
export function bodyOf(
  mine: Fields,
  before: Fields | null,
  { SupplyNum, InsertBefore }: { SupplyNum: number | null; InsertBefore: number | null },
): Body {
  const isNew = (field: keyof Fields) => !before || mine[field] !== before[field];
  const Settings = {
    ...(isNew("reorder") && { ReorderLevel: readQty(mine.reorder) ?? 0 }),
    ...(isNew("isLotTracked") && { IsLotTracked: mine.isLotTracked }),
    ...(isNew("isImplant") && { IsImplant: mine.isImplant }),
  };
  const onHand = readQty(mine.onHand, { mayBeLess: true });
  return {
    ...(SupplyNum !== null && { SupplyNum }),
    ...(!before && { SupplierNum: mine.supplier, InsertBefore }),
    ...(isNew("category") && { Category: mine.category }),
    ...(isNew("catalog") && { CatalogNumber: mine.catalog }),
    ...(isNew("description") && { Descript: mine.description }),
    ...(isNew("level") && { LevelDesired: readQty(mine.level) ?? 0 }),
    ...(isNew("orderQty") && { OrderQty: readQty(mine.orderQty) ?? 0 }),
    ...(isNew("price") && { Price: toDollars(mine.price ?? 0) }),
    ...(isNew("barcode") && { BarCodeOrID: mine.barcode.trim() }),
    ...(isNew("isHidden") && { IsHidden: mine.isHidden }),
    ...((before ? isNew("onHand") : onHand) && { LevelOnHand: onHand ?? 0 }),
    ...(Object.keys(Settings).length > 0 && { Settings }),
  };
}

/** Past which supply the marked ones go, or why they can't. */
export function wayOf(
  rows: readonly Supply[],
  marked: readonly Supply[],
  direction: "Up" | "Down",
  { isSearched, isAllSuppliers }: { isSearched: boolean; isAllSuppliers: boolean },
): { past: number } | { why: string } {
  if (isSearched) return { why: "Not allowed unless search text is empty." };
  if (!isAllSuppliers) return { why: "Not allowed unless All suppliers are selected." };
  const places = marked.map((one) => rows.indexOf(one)).sort((one, other) => one - other);
  const first = places[0];
  const last = places.at(-1);
  if (first === undefined || last === undefined) return { why: "Please select at least one supply, first." };
  const category = rows[first]?.Category;
  if (marked.some((one) => one.Category !== category))
    return { why: "All selected supplies must be in the same category." };
  if (last - first !== places.length - 1) return { why: "Selection must not have gaps." };
  const next = rows[direction === "Up" ? first - 1 : last + 1];
  if (next?.Category !== category || next?.SupplyNum === undefined)
    return { why: direction === "Up" ? "Already at top of category." : "Already at bottom of category." };
  return { past: next.SupplyNum };
}
