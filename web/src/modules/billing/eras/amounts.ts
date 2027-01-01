// SPDX-License-Identifier: AGPL-3.0-or-later
// An amount in a payer's message that can't be read is no amount. The API names it in `UnknownAmounts`; its place stays empty, and so does
// every sum it belongs to.
import { type Cents, showMoney, toCents } from "../../../ui/money";

interface WithUnknown {
  UnknownAmounts?: readonly string[];
}
/** The members of an object that hold an amount. */
type AmountIn<T> = {
  [K in keyof T]-?: NonNullable<T[K]> extends number ? K : never;
}[keyof T] &
  string;

/** Null: it can't be read. */
export function centsOf<T extends WithUnknown>(of: T, name: AmountIn<T>): Cents | null {
  const value = of[name] as number | null | undefined;
  return value === null || value === undefined || of.UnknownAmounts?.includes(name) ? null : toCents(value);
}

export const amountText = <T extends WithUnknown>(of: T, name: AmountIn<T>): string => showMoney(centsOf(of, name));

/** Null as soon as one of them can't be read. */
export const sumOf = <T extends WithUnknown>(all: readonly T[], name: AmountIn<T>): Cents | null =>
  all.reduce<Cents | null>((sum, of) => {
    const cents = centsOf(of, name);
    return sum === null || cents === null ? null : sum + cents;
  }, 0);
