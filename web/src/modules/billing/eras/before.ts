// SPDX-License-Identifier: AGPL-3.0-or-later
// A payment that stands on a claim already when its ERA comes, and of which Open PMS doesn't know from which ERA it is: whether it is the same one,
// what is missing of it, and the ERA that stays open until all of it is entered or somebody marks it as finished. What is missing the API says;
// nothing is worked out here.
import type { Schemas } from "../../../api/types";
import type { Question } from "../../../app/saving";
import { type Cents, showMoney, toCents } from "../../../ui/money";

export type PaymentBefore = NonNullable<Schemas["EraClaim"]["PaymentBefore"]>;

/**
 * At the top of the body of `previewEraClaim`, `receiveEraClaim` and `splitEraClaim`, in all three or in none: this page knows what "same payment"
 * means, so the server may offer it. An earlier server refuses a member that it doesn't know.
 */
export const takesSame = (isKnown: boolean): { TakesSamePayment?: true } => (isKnown ? { TakesSamePayment: true } : {});

const text = (dollars: number | null): string => (dollars === null ? "Can't be read" : showMoney(toCents(dollars)));

/** The question has the same with small letters. */
export function beforeOf({ payment }: Question): PaymentBefore | null {
  if (!payment) return null;
  const { paid, paidWithoutEra, paidFromEras, eraPays, paidAfter, missing, whyNotTheSame, typedMore } = payment;
  return {
    Paid: paid,
    PaidWithoutEra: paidWithoutEra,
    PaidFromEras: paidFromEras,
    EraPays: eraPays,
    PaidAfter: paidAfter,
    Missing: missing,
    WhyNotTheSame: whyNotTheSame,
    TypedMore: typedMore.map((one) => ({
      ProcNum: one.procNum,
      Code: one.code,
      Typed: one.typed,
      EraPays: one.eraPays,
    })),
  };
}

/** What is on the claim, and what each answer makes of it. */
export const factsOf = (of: PaymentBefore): { name: string; value: string }[] => [
  { name: "On this claim already, from which ERA isn't known", value: text(of.PaidWithoutEra) },
  ...(of.PaidFromEras === 0 ? [] : [{ name: "On this claim already, from ERAs", value: text(of.PaidFromEras) }]),
  { name: "This ERA pays", value: text(of.EraPays) },
  ...(of.Missing === null ? [] : [{ name: "The same payment adds", value: text(of.Missing) }]),
  { name: "With another payment the claim has then", value: text(of.PaidAfter) },
];
export const moreOf = ({ TypedMore }: PaymentBefore): string[] =>
  TypedMore.map(({ Code, Typed, EraPays }) => `${Code}: ${text(Typed)} on the claim, ${text(EraPays)} in the ERA`);

/** Why a claim that isn't entered wants a look. */
export const beforeText = (of: PaymentBefore): string =>
  `${text(of.PaidWithoutEra)} stands on this claim already, and Open PMS doesn't know from which ERA. ${
    of.EraPays === null ? "What this ERA pays can't be read." : `This ERA pays ${text(of.EraPays)}.`
  }`;
export const beforeHint = (of: PaymentBefore): string => `${beforeText(of)} Enter the payment: it asks which it is.`;

export const restHint = (rest: string): string =>
  `$${rest} of this payment isn't entered yet. Enter the payment: the same payment adds only what is missing. Nothing more to enter? Mark the ERA as finished.`;

/** It is for a claim that was split off, or the claim has more for one of the procedures than the ERA says. */
export const restInClaimHint = (rest: string): string =>
  `$${rest} of this payment isn't entered yet, and a person has to say for which procedure. Enter it in the claim, or in the claim that was split off. Nothing more to enter? Mark the ERA as finished.`;

type Finished = NonNullable<Schemas["EraFinished"]>;
/** Who said so, when, and how much was on no claim then. */
export const finishedText = ({ NotEnteredPaid }: Finished, user: string, day: string): string =>
  `Marked as finished${user && ` by ${user}`}, ${day}: ${
    NotEnteredPaid === null
      ? "how much is not entered isn't known"
      : `${showMoney(toCents(NotEnteredPaid))} not entered`
  }.`;

/** How much of an ERA in the list is on no claim. Undefined: an earlier server doesn't say. Null: it can't be told. */
export const openOf = ({ NotEnteredPaid }: { NotEnteredPaid?: number | null }): Cents | null | undefined =>
  NotEnteredPaid === undefined || NotEnteredPaid === null ? NotEnteredPaid : toCents(NotEnteredPaid);
