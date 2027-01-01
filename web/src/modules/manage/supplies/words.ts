// SPDX-License-Identifier: AGPL-3.0-or-later
// Quantities, and what the windows of Supply Inventory say and ask (InventoryTracking, MaterialsUsedL).
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { wordsFor } from "../../../app/form";
import { type ListRows, type Lists, prefOf } from "../../../app/lists";
import type { Numbering } from "../../../ui/tooth-chart/teeth";

export type Supply = Schemas["SupplyShown"];
export type Supplier = Schemas["Supplier"];
export type Order = Schemas["SupplyOrder"];
export type OrderWhole = Schemas["SupplyOrderWhole"];
export type OrderLine = OrderWhole["Items"][number];

/** Up to two decimals and no zeros at the end. */
export const qtyText = (quantity: number | null | undefined): string =>
  String(Math.round(((quantity ?? 0) + Number.EPSILON) * 100) / 100);
export const signedText = (quantity: number): string => `${quantity > 0 ? "+" : ""}${qtyText(quantity)}`;
/** Nothing in place of 0, as the lists show it. */
export const levelText = (quantity: number | null | undefined): string => (quantity ? qtyText(quantity) : "");

/** What was typed: nothing is `null`, and what is no number `undefined`. */
export function readQty(typed: string, { isWhole = false, mayBeLess = false } = {}): number | null | undefined {
  const text = typed.trim().replaceAll(",", "");
  if (!text) return null;
  if (!/^[-+]?(\d+(\.\d*)?|\.\d+)$/.test(text)) return undefined;
  const number = Math.round(Number(text) * 100) / 100;
  if (isWhole && !Number.isInteger(number)) return undefined;
  return number < 0 && !mayBeLess ? undefined : number;
}

/** A barcode that was read into the wrong field looks like a very large quantity. */
export const most = 9999;
const many = 999;
export const tooLarge = `Quantities above ${most} are not accepted. A barcode scanned into a quantity looks like this; scan into the field Scan instead.`;
/** Whether somebody is asked before it counts. */
export const isLarge = (quantity: number, usual: number): boolean => quantity > Math.max(many, usual);
export const largeQuestion = (quantity: number) => ({
  title: "This is a large quantity. Use it?",
  text: qtyText(quantity),
  yes: "Use it",
});

/** An order without a day isn't placed yet. */
export const isPending = (order: Order): boolean => !order.DatePlaced;

/** The program's own settings stand in a list of their own, and a row is there only once it was saved. */
export const isTracking = (settings: Lists<"ForkSettings">["ForkSettings"]): boolean =>
  settings.some((one) => one.SettingKey.toLowerCase() === "inventorytrackingenabled" && one.SettingValue === "1");

export const supplierName = (suppliers: readonly Supplier[], number: number | null | undefined): string =>
  suppliers.find((one) => one.SupplierNum === number)?.Name ?? "";
export const categoryName = (defs: readonly ListRows["Defs"][], number: number | null | undefined): string =>
  defs.find((one) => one.DefNum === number)?.ItemName ?? "";

/** At or below the level at which the practice wants to hear of it. */
export const isLow = (one: Supply): boolean =>
  (one.Settings?.ReorderLevel ?? 0) > 0 && (one.LevelOnHand ?? 0) <= (one.Settings?.ReorderLevel ?? 0);

/** The words of a refusal: the API's own sentence, or what is said at a field. */
export function supplyWords(error: unknown): string {
  if (!(error instanceof ApiError)) return wordsFor(error);
  const faults = (error.problem.errors ?? []).flatMap(({ message }) => (message ? [message] : []));
  return faults.length > 0 ? faults.join(" ") : wordsFor(error);
}

const numberings: readonly Numbering[] = ["universal", "fdi", "haderup", "palmer"];
/** How the practice numbers teeth. */
export const numberingOf = (prefs: Lists<"Prefs">["Prefs"] | undefined): Numbering =>
  numberings[Number(prefs ? prefOf(prefs, "UseInternationalToothNumbers") : 0)] ?? "universal";
