// SPDX-License-Identifier: AGPL-3.0-or-later
// Orders in words, one order as it is edited (FormSupplyOrderEdit), and what arrives of it (FormSupplyReceive).
import type { Operations } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import { type Cents, toCents, toDollars } from "../../../ui/money";
import { isPending, most, type Order, type OrderLine, qtyText, readQty, tooLarge } from "./words";

/** Received ones first, then by the day they were placed; those that aren't placed yet at the end, which is where one works. */
export function inOrder(orders: readonly Order[]): readonly Order[] {
  const key = (one: Order) => `${one.DateReceived ? 0 : 1} ${one.DatePlaced ?? "9999"}`;
  return [...orders].sort((one, other) =>
    key(one) === key(other) ? (one.SupplyOrderNum ?? 0) - (other.SupplyOrderNum ?? 0) : key(one) < key(other) ? -1 : 1,
  );
}

export interface Fields {
  placed: Day | null;
  by: number | null;
  total: Cents | null;
  shipping: Cents | null;
  received: Day | null;
  note: string;
}
export const fieldsOf = (one: Order): Fields => ({
  placed: one.DatePlaced ?? null,
  by: one.UserNum ?? null,
  total: toCents(one.AmountTotal ?? 0),
  shipping: toCents(one.ShippingCharge ?? 0),
  received: one.DateReceived ?? null,
  note: one.Note ?? "",
});

type Body = Operations["updateSupplyOrder"]["Body"];
/** Only what is different. An order without a day isn't placed, and so by nobody. */
export function bodyOf(mine: Fields, before: Fields, MarkItemsReceived: boolean): Body {
  const isNew = (field: keyof Fields) => mine[field] !== before[field];
  const by = mine.placed === null ? null : mine.by;
  return {
    ...(isNew("placed") && { DatePlaced: mine.placed }),
    ...((by !== before.by || isNew("placed")) && { UserNum: by }),
    ...(isNew("total") && { AmountTotal: toDollars(mine.total ?? 0) }),
    ...(isNew("shipping") && { ShippingCharge: toDollars(mine.shipping ?? 0) }),
    ...(isNew("received") && { DateReceived: mine.received }),
    ...(isNew("note") && { Note: mine.note }),
    ...(MarkItemsReceived && { MarkItemsReceived }),
  };
}

// ---- What arrives ------------------------------------------------------------------------------------------------------------------

/** One item, or a second lot of it. Nothing of it is stored before Post. */
export interface Arrival {
  key: number;
  SupplyOrderItemNum: number;
  SupplyNum: number | null;
  quantity: string;
  lot: string;
  expires: Day | null;
  expiresFault: string | null;
}
export const arrivalsOf = (lines: readonly OrderLine[]): readonly Arrival[] =>
  lines.map(({ Item }, key) => ({
    key,
    SupplyOrderItemNum: Item.SupplyOrderItemNum ?? 0,
    SupplyNum: Item.SupplyNum ?? null,
    quantity: "",
    lot: "",
    expires: null,
    expiresFault: null,
  }));

/** A second lot of the same item, right below it. */
export function withLot(arrivals: readonly Arrival[], of: Arrival): readonly Arrival[] {
  const key = Math.max(...arrivals.map((one) => one.key)) + 1;
  const other = { ...of, key, quantity: "", lot: "", expires: null, expiresFault: null };
  return arrivals.flatMap((one) => (one.key === of.key ? [one, other] : [one]));
}

/** One more of what was scanned: of the marked row if it is that supply, else of its first one. `null`: it isn't on the order. */
export function scanned(
  arrivals: readonly Arrival[],
  numbers: readonly number[],
  marked: number | null,
): { arrivals: readonly Arrival[]; key: number } | null {
  const fits = (one: Arrival) => one.SupplyNum !== null && numbers.includes(one.SupplyNum);
  const of = arrivals.find((one) => one.key === marked && fits(one)) ?? arrivals.find(fits);
  if (!of) return null;
  const quantity = qtyText((readQty(of.quantity) ?? 0) + 1);
  return { arrivals: arrivals.map((one) => (one === of ? { ...one, quantity } : one)), key: of.key };
}

type Lines = Operations["receiveSupplies"]["Body"]["Lines"];
/** What goes out, or what is missing, in the words of the Windows app. */
export function linesOf(
  arrivals: readonly Arrival[],
  lines: readonly OrderLine[],
): { Lines: Lines } | { why: string; key?: number } {
  const Lines: Lines = [];
  for (const one of arrivals) {
    const quantity = readQty(one.quantity);
    const line = lines.find(({ Item }) => Item.SupplyOrderItemNum === one.SupplyOrderItemNum);
    const name = line?.Supply?.Descript ?? "this item";
    if (quantity === undefined) return { why: `Please enter a quantity of 0 or more for ${name}.`, key: one.key };
    if (!quantity) continue;
    if (quantity > most) return { why: tooLarge, key: one.key };
    if (line?.IsLotTracked && !one.lot.trim()) return { why: `Please enter the lot number of ${name}.`, key: one.key };
    if (one.expiresFault) return { why: `Please enter a valid expiry date for ${name}.`, key: one.key };
    Lines.push({
      SupplyOrderItemNum: one.SupplyOrderItemNum,
      Quantity: quantity,
      ...(one.lot.trim() && { LotNumber: one.lot.trim(), DateExpiry: one.expires }),
    });
  }
  return Lines.length > 0 ? { Lines } : { why: "Please enter or scan what arrived first." };
}

export const orderName = (one: Order, supplier: string): string =>
  [supplier, isPending(one) ? "pending" : ""].filter(Boolean).join(", ");
