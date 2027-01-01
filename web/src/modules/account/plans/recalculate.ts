// SPDX-License-Identifier: AGPL-3.0-or-later
// Recalculate, and the negative adjustment, of a patient plan with a fixed schedule (PayPlanEdit: RecalculateScheduleCharges,
// CreatePayPlanAdjustments). The API takes every charge as it is sent, so their arithmetic is the page's, to the cent.
import { type Day, shortDate } from "../../../ui/dates";
import { type Cents, showMoney, toDollars } from "../../../ui/money";
import { type Draft, type FixedTerms, isAdjustment, nextNum, rateOf, rounded } from "./fixed";
import { periodDay } from "./terms";

/** What was paid on the plan. */
export interface Paid {
  day: Day;
  amount: Cents;
}
export interface How {
  /** What was paid too much pays the next charges; else it makes the principal smaller. */
  isPrepay: boolean;
  isInterestAnew: boolean;
}

const sum = (amounts: readonly Cents[]): Cents => amounts.reduce((all, one) => all + one, 0);
const ofNote = (Note: string, words: string) => Note.trim().toLowerCase().includes(words);
const isOfRecalculation = ({ Note }: Draft) => ofNote(Note, "recalculated based on");
const isDown = ({ Note, isDownPayment }: Draft) =>
  isDownPayment || ofNote(Note, "downpayment") || ofNote(Note, "down payment");

/** Why it can't be done. `paid`: all of it, whatever its day. */
export function recalculateFault(
  charges: readonly Draft[],
  { count, payment }: FixedTerms,
  paid: Cents,
): string | undefined {
  if (charges.length === 0) return "There is no payment plan to recalculate.";
  if (count === 0 && payment === 0) return "Please enter a term or payment amount first.";
  const cost = sum(charges.map((one) => one.principal + one.interest));
  return cost <= paid ? "The payment plan has been completely paid and can't be recalculated." : undefined;
}

const mostCharges = 2000;

/**
 * The charges until today stay, and those to come are made anew from what is left. What was paid above the charges until today gets a charge of
 * its own today; what is still owed of them counts for the interest of the next one. The principal of all charges is always the plan's: what was paid
 * beyond it stays a credit on the plan.
 */
export function recalculated(
  charges: readonly Draft[],
  terms: FixedTerms,
  payments: readonly Paid[],
  { isPrepay, isInterestAnew }: How,
  today: Day,
): readonly Draft[] {
  const past = charges.filter((one) => one.day <= today);
  const future = charges.filter((one) => one.day > today);
  const rate = rateOf(terms);
  const isCounted = (one: Draft) => !isOfRecalculation(one) && !isDown(one);
  const remaining = terms.count - past.filter(isCounted).length;
  const futureInterest = sum(future.map((one) => one.interest));
  const firstDay =
    future.map((one) => one.day).toSorted()[0] ??
    periodDay(
      past
        .map((one) => one.day)
        .toSorted()
        .at(-1) ?? today,
      1,
      terms.frequency,
    );
  let principal = terms.total - sum(past.map((one) => one.principal));

  // Each payment, rounded up, so that the last one is the smaller.
  const payment = ((): Cents => {
    if (terms.count === 0) return terms.payment;
    const left = toDollars(principal);
    const interest = toDollars(futureInterest);
    if (remaining <= 0) return Math.ceil((left + interest) * 100);
    if (terms.APR === 0) return Math.ceil((left / remaining) * 100);
    if (!isInterestAnew) return Math.ceil(((left + interest) / remaining) * 100);
    return Math.ceil(((left * rate) / (1 - (1 + rate) ** -remaining)) * 100);
  })();

  let over = sum(payments.filter((one) => one.day <= today).map((one) => one.amount));
  over -= sum(past.map((one) => one.principal + one.interest));
  // The charge for it is principal, so it is no more than is left: what was paid beyond that stays a credit on the plan.
  over = Math.min(over, Math.max(0, principal));
  const extra = Math.max(0, over);
  if (!isPrepay && over > 0) {
    principal -= over;
    over = 0;
  }
  const hasInterest = (day: Day) => !terms.interestFrom || day >= terms.interestFrom;
  let num = nextNum(charges);
  const make = (day: Day, more: Partial<Draft>): Draft => ({
    ...{ num: num--, day, principal: 0, interest: 0, Note: "", isDownPayment: false },
    ...more,
  });
  const match = make(today, {
    principal: extra,
    Note: `Recalculated based on ${isPrepay ? "prepayment" : "pay on principal"}`,
  });

  const added: Draft[] = [];
  let ahead = Math.max(0, over);
  let left = principal;
  let interestLeft = futureInterest;
  /** With the old interest: the charges that share it. */
  let sharing = remaining;
  while (left > 0 && added.length < mostCharges) {
    const day = periodDay(firstDay, added.length, terms.frequency);
    let interest = 0;
    if (hasInterest(day)) {
      if (isInterestAnew) interest = rounded(toDollars(left) * rate);
      else if (remaining > 0) interest = sharing > 0 ? rounded(toDollars(futureInterest) / sharing) : 0;
      else interest = rounded(toDollars(futureInterest) / ((principal + futureInterest) / payment));
      // The shares are rounded, and together no more than there is: else the last one would take some back.
      if (!isInterestAnew) interest = Math.min(interest, Math.max(0, interestLeft));
    }
    let own = Math.min(left, payment - interest);
    let Note = "";
    // What is paid ahead pays this one, or a part of it.
    let applied = 0;
    if (ahead >= own + interest && ahead > 0) {
      applied = own + interest;
      own = 0;
      interest = 0;
      Note = "Prepaid";
    } else if (ahead > 0) {
      applied = ahead;
      own -= ahead;
      if (isInterestAnew && hasInterest(day)) interest = rounded(toDollars(Math.max(0, left - ahead)) * rate);
    }
    if (interest === 0) sharing--;
    const isLast = (remaining > 0 && added.length === remaining - 1) || left + interest <= payment;
    const isEnd = isLast || left < applied;
    if (isEnd) {
      // What is paid ahead and not used yet is in the charge of today already.
      own = Math.max(0, left - ahead);
      if (!isInterestAnew && hasInterest(day)) interest = interestLeft;
    }
    ahead -= applied;
    left = isEnd ? 0 : left - applied - own;
    interestLeft -= interest;
    added.push(make(day, { principal: own, interest, Note }));
  }
  const result = [...past, ...(extra > 0 ? [match] : []), ...added];

  // Less was paid than was due: the next charge has interest for that too.
  if (over < 0 && hasInterest(added[0]?.day ?? firstDay)) {
    const interest = rounded(toDollars(principal + Math.abs(over)) * rate);
    const noteOf = (more: Cents) => `Increased interest: ${more < 0 ? "-" : ""}$${showMoney(Math.abs(more))}`;
    const [next] = added;
    if (next)
      return result.map((one) => (one === next ? { ...one, interest, Note: noteOf(interest - next.interest) } : one));
    if (future.length === 0) return [...result, make(firstDay, { interest, Note: noteOf(interest) })];
  }
  // No principal is to come, and interest that is kept is. It stands by itself: the interest for what is owed doesn't take its place.
  if (!isInterestAnew && added.length === 0 && futureInterest > 0 && hasInterest(firstDay))
    return [...result, make(firstDay, { interest: futureInterest })];
  return result;
}

/** Interest that is kept falls away where the plan ends before the day from which it has interest. Staff who keep it hear that first. */
export function interestLost(...given: Parameters<typeof recalculated>): string | undefined {
  const [charges, { interestFrom }, , { isInterestAnew }, today] = given;
  const toCome = (all: readonly Draft[]) => sum(all.filter((one) => one.day > today).map((one) => one.interest));
  const before = toCome(charges);
  if (isInterestAnew || !interestFrom || before <= 0 || toCome(recalculated(...given)) !== 0) return undefined;
  return `$${showMoney(before)} of interest was still to come. It falls away, because the plan now ends before its interest begins on ${shortDate(interestFrom)}.`;
}

/** What is still to be paid, with the interest until today. */
export const balanceOf = (charges: readonly Draft[], paid: Cents, today: Day): Cents =>
  sum(charges.map((one) => one.principal + (one.day <= today ? one.interest : 0))) - paid;

/** Why so much can't be taken off. */
export function adjustmentFault(amount: Cents | null, balance: Cents): string | undefined {
  if (!amount) return "Please enter a valid value.";
  if (amount < 0) return "Please enter a positive value for the negative adjustment.";
  return amount > balance ? "Cannot add an adjustment totaling more than remaining balance due." : undefined;
}

/**
 * The schedule with so much taken off: from the last charge on, each up to its principal, as a charge below zero on the same day. Those that were to come
 * already are laid out anew with it where they no longer fit.
 */
export function adjusted(charges: readonly Draft[], amount: Cents, today: Day): readonly Draft[] {
  const isOfComing = (one: Draft) => isAdjustment(one) && one.day > today;
  const before = charges.filter(isOfComing);
  const result = charges.filter((one) => !isOfComing(one));
  let rest = amount - sum(before.map((one) => one.principal));
  let num = nextNum(charges);
  const all = charges.filter((one) => one.principal >= 0).toSorted((one, other) => other.day.localeCompare(one.day));
  for (const charge of all) {
    if (rest <= 0) break;
    let open = charge.principal;
    for (const old of before.filter((one) => one.day === charge.day && !result.includes(one))) {
      const own = -old.principal;
      if (own > open || own > rest) continue;
      result.push(old);
      open -= own;
      rest -= own;
    }
    const own = Math.min(open, rest);
    if (own <= 0) continue;
    const { day, ProcNum } = charge;
    result.push({
      ...{ num: num--, day, principal: -own, interest: 0, Note: "", isDownPayment: false },
      ...(ProcNum && { ProcNum }),
    });
    rest -= own;
  }
  return result;
}
