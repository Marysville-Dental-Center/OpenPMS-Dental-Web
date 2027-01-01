// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether the orders are still those that somebody was asked about, or marked. The API takes no version of an order with an approval.
import type { Schemas } from "../../../api/types";

export type Order = Schemas["RadiologyOrder"];
/** The orders of a provider, as the page had them at one moment. */
export interface Seen {
  ProvNum: number | null;
  orders: readonly Order[];
}

/** What a provider puts their name to: whose order it is, for what, and when. */
const isSame = (one: Order, other: Order): boolean =>
  one.PatNum === other.PatNum &&
  one.CodeNum === other.CodeNum &&
  Date.parse(one.AptDateTime) === Date.parse(other.AptDateTime);

export interface Since {
  isOtherProvider: boolean;
  gone: readonly Order[];
  added: readonly Order[];
  /** As they are now. */
  changed: readonly Order[];
}

/** Null when nothing is another one. */
export function since(before: Seen, now: Seen): Since | null {
  const had = new Map(before.orders.map((one) => [one.ProcNum, one]));
  const has = new Set(now.orders.map((one) => one.ProcNum));
  const found: Since = {
    isOtherProvider: before.ProvNum !== now.ProvNum,
    gone: before.orders.filter((one) => !has.has(one.ProcNum)),
    added: now.orders.filter((one) => !had.has(one.ProcNum)),
    changed: now.orders.filter((one) => {
      const old = had.get(one.ProcNum);
      return old !== undefined && !isSame(old, one);
    }),
  };
  const count = found.gone.length + found.added.length + found.changed.length;
  return found.isOtherProvider || count > 0 ? found : null;
}

const few = 5;
/** "Changed: Sample, Anna, EX902, 01/12/2027; …" A line for each kind, for a person. */
export function linesOf(found: Since, nameOf: (order: Order) => string): readonly string[] {
  const line = (head: string, orders: readonly Order[]) => {
    const names = orders.slice(0, few).map(nameOf);
    const more = orders.length > few ? [`${orders.length - few} more`] : [];
    return orders.length === 0 ? [] : [`${head}: ${[...names, ...more].join("; ")}.`];
  };
  return [
    ...(found.isOtherProvider ? ["These are the orders of another provider now."] : []),
    ...line("Changed", found.changed),
    ...line("New", found.added),
    ...line("No longer waiting", found.gone),
  ];
}
