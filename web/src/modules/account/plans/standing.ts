// SPDX-License-Identifier: AGPL-3.0-or-later
// How a payment plan stands: what is paid of each installment, what is paid ahead, since when something is overdue. All of it is the API's answer
// (`PayPlanStanding`), put into words here. An older server doesn't say it, and then nothing of this shows.
import type { Schemas } from "../../../api/types";
import { type Cents, showMoney } from "../../../ui/money";
import type { Lists } from "../lists";
import { cents, currency, date } from "../words";
import type { PlanRow } from "./plan-rows";

export type Standing = Schemas["PayPlanStanding"];
type Installment = Standing["Installments"][number];

/** With it the server works out every plan in one way, and no installment is chosen any more. */
export const planFeature = ["/payplans", "PayPlanReckoning"] as const;

/** "Paid ahead: $150.00. Covers 02/01/2027 and $50.00 of 03/01/2027." Always days, as plans go by weeks too. */
export function paidAheadText({ PaidAhead, Installments }: Standing): string {
  const ahead = cents(PaidAhead);
  if (ahead <= 0) return "";
  const covered = Installments.filter((one) => one.IsToCome && one.Date && cents(one.Paid) > 0);
  const whole = covered.filter((one) => cents(one.Left) <= 0).map((one) => date(one.Date));
  const parts = covered
    .filter((one) => cents(one.Left) > 0)
    .map((one) => `${currency(cents(one.Paid))} of ${date(one.Date)}`);
  const all = covered.length > 2 && whole.length > 1 ? [`the installments until ${whole.at(-1)}`] : whole;
  const names = [...all, ...parts].join(" and ");
  return `Paid ahead: ${currency(ahead)}${names && `. Covers ${names}.`}`;
}

export const overdueText = ({ OverdueSince }: Standing): string =>
  OverdueSince ? `Overdue since ${date(OverdueSince)}` : "";

/** What is due and not paid yet: "11/01/2026", 50.00. */
export const openInstallments = ({ Installments }: Standing): readonly { key: string; day: string; left: Cents }[] =>
  Installments.filter((one) => !one.IsToCome && cents(one.Left) > 0).map((one, at) => ({
    key: `${one.Date} ${at}`,
    day: [date(one.Date), one.IsDownPayment && "Down Payment"].filter(Boolean).join(" "),
    left: cents(one.Left),
  }));

const chargeIn = ({ Installments }: Standing, number: number): Installment["Charges"][number] | undefined =>
  Installments.flatMap(({ Charges }) => Charges).find((one) => one.PayPlanChargeNum === number);

/** What a payment should still put on a stored charge; its interest apart. `undefined`: the answer doesn't have it. */
export function leftOnCharge(standing: Standing, number: number, part: "Principal" | "Interest"): Cents | undefined {
  const one = chargeIn(standing, number);
  if (!one) return undefined;
  return part === "Interest" ? cents(one.InterestLeft) : cents(one.Left) - cents(one.InterestLeft);
}

type Charge = Pick<Schemas["PayPlanCharge"], "PayPlanChargeNum" | "Principal" | "Interest">;
/** How much of a stored charge is paid. One that is paid in full stays as it is. */
export function paidOn(standing: Standing, charge: Charge): { paid: Cents; isWhole: boolean } {
  const number = charge.PayPlanChargeNum ?? 0;
  const paid = cents(chargeIn(standing, number)?.Paid);
  const owed = cents(charge.Principal) + cents(charge.Interest);
  // What was taken off an installment need not be paid.
  const isDone = standing.Installments.some(
    (one) => cents(one.Left) <= 0 && one.Charges.some(({ PayPlanChargeNum }) => PayPlanChargeNum === number),
  );
  return { paid, isWhole: paid > 0 && (isDone || paid >= owed) };
}

/** What of a row of charges can still be changed or deleted, and how much is paid of that. */
export function openPart(
  standing: Standing,
  numbers: readonly number[],
  charges: readonly Charge[],
): { numbers: readonly number[]; paid: Cents } {
  const open = charges.flatMap((one) => {
    const { paid, isWhole } = paidOn(standing, one);
    return numbers.includes(one.PayPlanChargeNum ?? 0) && !isWhole ? [{ number: one.PayPlanChargeNum ?? 0, paid }] : [];
  });
  return { numbers: open.map(({ number }) => number), paid: open.reduce((all, one) => all + one.paid, 0) };
}

/** "Paid", "Paid ahead", "$50.00 paid, $50.00 left"; nothing where nothing is paid. For a row of one procedure alone, what lies on that one. */
export function stateOf(standing: Standing, row: PlanRow, { isUngrouped = false } = {}): string {
  if (row.isPayment || row.due <= 0) return "";
  const numbers = new Set(row.PayPlanChargeNums);
  // A charge whose day was just changed on the screen is none of that day's.
  const ofDay = standing.Installments.filter(
    (one) =>
      one.Date === row.day &&
      (numbers.size === 0 || one.Charges.some(({ PayPlanChargeNum }) => numbers.has(PayPlanChargeNum))),
  );
  const stored = row.PayPlanChargeNums.map((number) => cents(chargeIn(standing, number)?.Paid));
  // One that is still to come isn't stored, so nobody says which of its procedures is paid.
  if (isUngrouped && stored.length === 0) return "";
  const paid = isUngrouped
    ? stored.reduce((all, one) => all + one, 0)
    : ofDay.reduce((all, one) => all + cents(one.Paid), 0);
  const left = isUngrouped ? row.due - paid : ofDay.reduce((all, one) => all + cents(one.Left), 0);
  if (paid <= 0) return "";
  if (left > 0) return `${currency(paid)} paid, ${currency(left)} left`;
  return row.isToCome ? "Paid ahead" : "Paid";
}

/** The question before a charge goes that is paid in part, the same in both programs. */
export const partlyPaidText = (paid: Cents): string =>
  `${currency(paid)} of this installment is paid. That money goes on to the next one. Delete it?`;

// ---- Money that was entered for another one ------------------------------------------------------------------------------------------------

type Split = Schemas["IncomeTransferMade"]["Splits"][number];
export interface Share {
  key: string;
  ProvNum: number;
  ClinicNum: number;
  amount: Cents;
}
/** From whom it goes and who gets it, by provider and clinic, as the preview of the move has it. */
export function sharesOf(splits: readonly Split[]): { from: readonly Share[]; to: readonly Share[] } {
  const by = (isFrom: boolean): readonly Share[] => {
    const all = new Map<string, Share>();
    for (const { SplitAmt, ProvNum, ClinicNum } of splits) {
      const amount = cents(SplitAmt);
      if (amount === 0 || amount < 0 !== isFrom) continue;
      const key = `${ProvNum ?? 0} ${ClinicNum ?? 0}`;
      const before = all.get(key)?.amount ?? 0;
      all.set(key, { key, ProvNum: ProvNum ?? 0, ClinicNum: ClinicNum ?? 0, amount: before + Math.abs(amount) });
    }
    return [...all.values()];
  };
  return { from: by(true), to: by(false) };
}

/** "$80.00 was entered for Dr. A and belongs to Dr. B.", and the words on the button. Without a preview, only how much. */
export function moveWords(
  amount: Cents,
  shares: ReturnType<typeof sharesOf> | undefined,
  lists: Lists,
): { text: string; button: string } {
  const [from, ...otherFrom] = shares?.from ?? [];
  const [to, ...otherTo] = shares?.to ?? [];
  const many = { text: `${currency(amount)} was entered for one provider and belongs to others.`, button: "Move It" };
  if (!from || !to || otherFrom.length > 0) return many;
  const isSameProvider = from.ProvNum === to.ProvNum;
  const nameOf = ({ ProvNum, ClinicNum }: Share) =>
    isSameProvider ? (lists.clinic(ClinicNum)?.Abbr ?? "Unassigned") : lists.provider(ProvNum) || "no provider";
  if (otherTo.length > 0)
    return { text: `${currency(amount)} was entered for ${nameOf(from)} and belongs to others.`, button: "Move It" };
  if (isSameProvider && from.ClinicNum === to.ClinicNum)
    return {
      text: `${currency(amount)} was entered for other work of this plan than it belongs to.`,
      button: "Move It",
    };
  return {
    text: `${currency(amount)} was entered for ${nameOf(from)} and belongs to ${nameOf(to)}.`,
    button: `Move to ${nameOf(to)}`,
  };
}

/** "80.00 Dr. A, North": one line of the preview. */
export const shareText = ({ ProvNum, ClinicNum, amount }: Share, lists: Lists): string =>
  [
    `${showMoney(amount)} ${lists.provider(ProvNum) || "No provider"}`,
    lists.hasClinics && (lists.clinic(ClinicNum)?.Abbr ?? "Unassigned"),
  ]
    .filter(Boolean)
    .join(", ");
