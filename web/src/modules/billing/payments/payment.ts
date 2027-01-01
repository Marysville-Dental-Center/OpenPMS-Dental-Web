// SPDX-License-Identifier: AGPL-3.0-or-later
// One insurance payment: the claims it pays, those it can still be for, their order, and when it is finished.
import type { Operations, Schemas } from "../../../api/types";
import type { Day } from "../../../ui/dates";
import { shortDate } from "../../../ui/dates";
import { type Cents, showMoney, toCents } from "../../../ui/money";

export type Payment = Schemas["ClaimPaymentEditData"];
export type Attached = Payment["Claims"][number];
export type Outstanding = Schemas["ClaimPaySplit"];

const statuses: Record<string, string> = { S: "Sent", R: "Received" };
export const statusText = ({ ClaimStatus }: Outstanding): string => statuses[ClaimStatus] ?? "Unknown";

/** Only a received claim has an amount that can be attached. */
export const needsPayment = ({ ClaimStatus }: Outstanding): boolean => ClaimStatus !== "R";

export interface Balance {
  amount: Cents;
  attached: Cents;
  /** Below zero: more is attached than was paid. */
  left: Cents;
}
export function balanceOf({ ClaimPayment, TotalAttached }: Payment): Balance {
  const amount = toCents(ClaimPayment.CheckAmt ?? 0);
  const attached = toCents(TotalAttached);
  return { amount, attached, left: amount - attached };
}
export function balanceText({ left }: Balance): string {
  if (left === 0) return "Equal";
  return left > 0 ? `still ${showMoney(left)}` : `${showMoney(-left)} too much`;
}

export const isFinished = ({ ClaimPayment }: Payment): boolean => !ClaimPayment.IsPartial;

/** What the payment can still be for: what the API lists and what was just taken off, without what is attached. */
export function outstandingOf(
  listed: readonly Outstanding[],
  attached: readonly Outstanding[],
  takenOff: readonly Outstanding[],
): Outstanding[] {
  const gone = new Set(attached.map(({ ClaimNum }) => ClaimNum));
  const have = new Set(listed.map(({ ClaimNum }) => ClaimNum));
  return [...listed, ...takenOff.filter(({ ClaimNum }) => !have.has(ClaimNum))].filter(
    ({ ClaimNum }, at, all) => !gone.has(ClaimNum) && all.findIndex((one) => one.ClaimNum === ClaimNum) === at,
  );
}

/** Name without regard to capitals, the claim's number as it is written. */
export function shownOf(
  claims: readonly Outstanding[],
  { name, claimId }: { name: string; claimId: string },
): Outstanding[] {
  const wanted = name.trim().toLowerCase();
  const id = claimId.trim();
  return claims.filter(
    ({ PatName, ClaimIdentifier }) => PatName.toLowerCase().includes(wanted) && ClaimIdentifier.includes(id),
  );
}

export const sumOf = (claims: readonly Outstanding[], name: "FeeBilled" | "InsPayAmt"): Cents =>
  claims.reduce((sum, claim) => sum + toCents(claim[name]), 0);

export const attachNothing = "Please select at least one paid claim from the Outstanding Claims grid below.";
export const detachNothing = "Please select a claim from the attached claims grid above.";
export const detachQuestion = "Remove selected claims from this check?";
export const deleteQuestion = "Delete this insurance check?";

/** Which of those that were to be attached have nothing that can be. Empty when all of them are attached. */
export function notAttached(asked: readonly number[], after: Payment): string {
  const has = new Set(after.Claims.map(({ ClaimNum }) => ClaimNum));
  if (asked.every((num) => has.has(num))) return "";
  return asked.length === 1
    ? "There are no valid received payments for this claim."
    : "There was at least one outstanding claim selected with no valid received payments.";
}

type Order = Operations["setClaimPaymentRowOrder"]["Body"]["Rows"];

/** One place up or down for all marked ones together. At the edge nothing moves. */
export function stepped(claims: readonly Attached[], marked: ReadonlySet<number>, by: -1 | 1): Attached[] {
  const order = [...claims];
  const isMarked = (at: number): boolean => marked.has(order[at]?.ClaimNum ?? 0);
  if (marked.size === 0 || isMarked(by < 0 ? 0 : order.length - 1)) return order;
  const places = order.map((_, at) => at).filter(isMarked);
  for (const at of by < 0 ? places : places.toReversed()) {
    const [moved] = order.splice(at, 1);
    if (moved) order.splice(at + by, 0, moved);
  }
  return order;
}

/** Dropped in front of another; null is the end. */
export function dropped(claims: readonly Attached[], claimNum: number, before: number | null): Attached[] {
  const moved = claims.find(({ ClaimNum }) => ClaimNum === claimNum);
  if (!moved || claimNum === before) return [...claims];
  const rest = claims.filter((claim) => claim !== moved);
  const at = rest.findIndex(({ ClaimNum }) => ClaimNum === before);
  return rest.toSpliced(at < 0 ? rest.length : at, 0, moved);
}

/** Only those whose place is another one now. */
export const changedOrder = (order: readonly Attached[]): Order =>
  order.flatMap(({ ClaimNum, PaymentRow }, at) => (PaymentRow === at + 1 ? [] : [{ ClaimNum, PaymentRow: at + 1 }]));

export interface Settings {
  today: Day;
  /** Preferences AllowFutureInsPayments and FutureTransDatesAllowed. */
  isFutureAllowed: boolean;
}

/** Why the payment can't be finished, or null. Once it is, it is locked. */
export function finishOff(payment: Payment, { today, isFutureAllowed }: Settings): string | null {
  const balance = balanceOf(payment);
  if (balance.left !== 0) return `Amounts do not match: ${balanceText(balance)}.`;
  if (payment.Claims.length === 0) return "At least one claim must be attached to this insurance payment.";
  if (!isFutureAllowed && (payment.ClaimPayment.CheckDate ?? "") > today)
    return "Insurance Payment Date must not be a future date.";
  return null;
}

/** Claims of a further insurance for the same procedures, for staff to look at. */
export const secondaryOf = ({ SecondaryClaims = [] }: Payment): { patNum: number; text: string }[] =>
  SecondaryClaims.map(({ PatNum, PatName, ProcDate }) => ({
    patNum: PatNum,
    text: `${PatName}, ${shortDate(ProcDate)}`,
  }));

export const patientsOf = ({ Claims }: Payment): number[] => [...new Set(Claims.map(({ PatNum }) => PatNum))];
