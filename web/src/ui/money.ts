// SPDX-License-Identifier: AGPL-3.0-or-later
// Money is counted in whole cents, so that no sum is off by one. The page shows amounts; sums that count come from the API.
import type { Typed } from "./dates";

export type Cents = number;

const format = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 1,240.00, and -86.00 for what is owed the other way */
export function showMoney(cents: Cents | null | undefined): string {
  return cents === null || cents === undefined ? "" : format.format((cents || 0) / 100);
}

/** From the API's number of dollars, with the sign: $212.40, and -$86.00 */
export function dollars(amount: number): string {
  const cents = toCents(amount);
  return `${cents < 0 ? "-" : ""}$${format.format(Math.abs(cents) / 100)}`;
}

/** From the API's number of dollars. Some of its sums are minus zero: that is zero. */
export const toCents = (dollars: number): Cents => Math.round(dollars * 100) || 0;
export const toDollars = (cents: Cents): number => cents / 100;

/** An amount as it is typed: 1240, 1,240.50, .5, -86, $20. Nothing typed is no amount, and no fault. */
export function readMoney(text: string): Typed<Cents> {
  const typed = text.trim();
  if (!typed) return { value: null, fault: null };
  const match = /^(-?)\$?(-?)(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d*))?$/.exec(typed);
  const whole = match?.[3]?.replaceAll(",", "") ?? "";
  const part = match?.[4] ?? "";
  if (!match || !(whole || part) || (match[1] && match[2]))
    return { value: null, fault: "Must be a number. No letters or symbols allowed" };
  if (part.length > 2) return { value: null, fault: "No more than two digits after the point" };
  const cents = Number(whole) * 100 + Number(part.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) return { value: null, fault: "Too large" };
  return { value: (match[1] || match[2]) && cents ? -cents : cents, fault: null };
}
