// SPDX-License-Identifier: AGPL-3.0-or-later
// A save of the account that stopped: what it is called, what of it is there and what is missing, and what was entered since.
import type { Schemas } from "../../../api/types";
import { shortDate } from "../../../ui/dates";
import { dollars } from "../../../ui/money";
import type { Names, Save, Told } from "./list";

type Kind = Schemas["RecordKind"];
interface Called {
  type: string;
  /** After "This", or "These" for many. */
  noun: string;
  isMany?: true;
  /** What is saved has a type of its own, by its definition. */
  hasType?: true;
}
/** By a part of the operation's name; the first that fits. */
const called: readonly (readonly [part: string, called: Called])[] = [
  ["InstallmentPlan", { type: "Installment plan", noun: "installment plan" }],
  ["PayPlanCharge", { type: "Payment plan", noun: "payment plan charge" }],
  ["PayPlanPayments", { type: "Payment", noun: "payments", isMany: true }],
  ["PayPlan", { type: "Payment plan", noun: "payment plan" }],
  ["RepeatCharge", { type: "Repeating charge", noun: "repeating charge" }],
  ["IncomeTransfer", { type: "Income transfer", noun: "income transfer" }],
  ["Deposit", { type: "Deposit", noun: "deposit" }],
  ["SalesTax", { type: "Adjustment", noun: "sales tax adjustments", isMany: true, hasType: true }],
  ["Adjustments", { type: "Adjustment", noun: "adjustments", isMany: true, hasType: true }],
  ["Adjustment", { type: "Adjustment", noun: "adjustment", hasType: true }],
  ["splitClaim", { type: "Claim", noun: "split of a claim" }],
  ["ClaimPayment", { type: "Insurance payment", noun: "insurance payment", hasType: true }],
  ["EraPayment", { type: "Insurance payment", noun: "insurance payment", hasType: true }],
  ["EraClaim", { type: "Insurance payment", noun: "insurance payment", hasType: true }],
  ["InsurancePayments", { type: "Insurance payment", noun: "insurance payment", hasType: true }],
  ["CreditCard", { type: "Saved card", noun: "saved card" }],
  ["refundPayment", { type: "Refund", noun: "refund", hasType: true }],
  ["Payment", { type: "Payment", noun: "payment", hasType: true }],
  ["Transaction", { type: "Accounting", noun: "accounting transaction" }],
];
const calledOf = ({ Operation }: Save): Called =>
  called.find(([part]) => Operation.includes(part))?.[1] ?? { type: "Account", noun: "entry in the account" };
export const typeOf = (save: Save): string => calledOf(save).type;

const isDelete = ({ Operation }: Save): boolean => Operation.startsWith("delete");
/** Something of it is done. A change and a delete name their record from the start. */
export const isBegun = (save: Save): boolean =>
  save.StepsDone.length > 0 ||
  (save.Resources.length > 0 && !save.EnteredSince && !isDelete(save) && !save.Operation.startsWith("update"));

/** The server doesn't name this record to somebody who may not see it. The page doesn't either. */
const isWithheld = ({ References = [] }: Save, kind: Kind, num: number): boolean =>
  References.some(({ Kind, Num, Withheld }) => Withheld === true && Kind === kind && Num === num);

export interface Entered {
  is: "payment" | "adjustment" | "card";
  num: number;
}
export function enteredOf(path: string | null | undefined): Entered | null {
  const found = /^\/(payments|adjustments|creditcards)\/(\d{1,15})$/.exec(path ?? "");
  const num = Number(found?.[2] ?? 0);
  if (!found || num === 0) return null;
  return { is: found[1] === "payments" ? "payment" : found[1] === "adjustments" ? "adjustment" : "card", num };
}
export const patNumOf = (save: Save): number | null => {
  const num = save.PatNum ?? save.PatNums[0] ?? null;
  return num === null || isWithheld(save, "Patient", num) ? null : num;
};
/** The one that was entered since, otherwise the one that it wrote. */
export function payNumOf(save: Save): number | null {
  if (save.EnteredSince) {
    const entered = enteredOf(save.EnteredSince);
    return entered?.is === "payment" && !isWithheld(save, "Payment", entered.num) ? entered.num : null;
  }
  for (const path of save.Resources) {
    const entered = enteredOf(path);
    if (entered?.is === "payment") return entered.num;
  }
  return null;
}

export const statusOf = (save: Save): string =>
  save.EnteredSince ? "Not finished, entered since" : isBegun(save) ? "Saved in part" : "Not finished";

/** "This payment was saved only in part." */
export function whatHappened(save: Save, hasEntered: boolean): string {
  const { noun, isMany } = calledOf(save);
  const subject = `${isMany ? "These" : "This"} ${noun} ${isMany ? "were" : "was"}`;
  if (hasEntered) return `${subject} not saved, and another one was entered since.`;
  const done = isDelete(save) ? "deleted" : "saved";
  return isBegun(save) ? `${subject} ${done} only in part.` : `${subject} not ${done}.`;
}
/** Amount, type and day, as far as the server has them: enough to know whether it is the same one. */
export function described(save: Save, { words }: Names): string {
  const { noun, hasType } = calledOf(save);
  return [
    save.Amount != null && dollars(save.Amount),
    (hasType && words.def(save.TypeDefNum ?? null)) || noun,
    save.RecordDate && shortDate(save.RecordDate),
  ]
    .filter(Boolean)
    .join(", ");
}

const steps: Readonly<Record<string, string>> = {
  InstallmentPlan: "the installment plan",
  Splits: "its splits",
  RecurringCharge: "the recurring charge's entry",
  PlanOverpayment: "the payment plan's overpayment",
  SavedCard: "the saved card",
  WebAnswer: "the card company's answer",
  Collections: "the collection agency's records",
  LateCharges: "the statements' late charges",
  CardTransaction: "the mark on the card transaction",
  Deposit: "the deposit",
  DepositPayments: "the deposit's payments",
  InsurancePayment: "the insurance payment",
  PayPlan: "the payment plan",
  PayPlanCharges: "the plan's charges",
  PayPlanLinks: "the plan's production",
  Transfer: "the transfer of prepayments to the plan",
  BillingDay: "the patient's billing day",
  RepeatCharge: "the repeating charge",
  Procedure: "the procedure",
  Commlogs: "the commlogs",
  Fees: "the allowed fees",
  Estimates: "what follows from it, such as the other claims' estimates",
  PrepaidReturn: "the transfer of money paid ahead",
  Delete: "the deletion",
  Logs: "the line in the Audit Trail",
  Aging: "the family's balances",
};
function stepText(save: Save, step: string): string {
  const { noun } = calledOf(save);
  const isAccounting = save.Operation.endsWith("Transaction");
  switch (step) {
    case "Payment":
      return `the ${noun}`;
    case "Adjustments":
      return save.Operation.includes("Adjustments") ? "the adjustments" : "the adjustment";
    case "Document":
      return isAccounting ? "its invoice" : "its accounting transaction";
    case "Entries":
      return isAccounting ? "its entries" : "its accounting transaction";
    case "Accounting":
      return isAccounting ? `the ${noun}` : "its accounting transaction";
    case "ClaimProcs":
      return save.Operation.includes("PayPlan") ? "the insurance payments of the plan" : "the claim's procedures";
    case "Claim":
      return save.Operation === "splitClaim" ? "the new claim" : "the claim's totals and status";
    default:
      return steps[step] ?? "something else";
  }
}
/** "On the account" and "Missing", as far as there is something. */
export function howFar(save: Save): { name: string; text: string }[] {
  const all = [
    { name: isDelete(save) ? "Done" : "On the account", steps: save.StepsDone },
    { name: "Missing", steps: save.StepsMissing },
  ];
  return all
    .filter((one) => one.steps.length > 0)
    .map((one) => ({
      name: one.name,
      text: [...new Set(one.steps.map((step) => stepText(save, step)))].join(", "),
    }));
}

const kinds = { payment: "a payment", adjustment: "an adjustment", card: "a saved card" } as const;
/** The one entered since, by its amount and day where that is known. */
export function enteredText(save: Save, names: Names): string {
  const entered = enteredOf(save.EnteredSince);
  if (!entered) return "another one";
  const kind = entered.is === "payment" ? "Payment" : entered.is === "adjustment" ? "Adjustment" : null;
  if (kind && isWithheld(save, kind, entered.num)) return kinds[entered.is];
  const payment = entered.is === "payment" ? names.payment(entered.num) : null;
  const named = save.References?.find(({ Kind, Num }) => Kind === kind && Num === entered.num)?.Name;
  if (payment) return `${dollars(payment.amount / 100)}, ${shortDate(payment.date)}`;
  return named || kinds[entered.is];
}

export function toldOf(save: Save, names: Names, { who, when }: { who: string; when: string }): Told {
  const hasEntered = Boolean(save.EnteredSince);
  const own = patNumOf(save);
  const others = [...new Set(save.PatNums)]
    .filter((num) => num !== own && !isWithheld(save, "Patient", num))
    .map(names.patient)
    .filter(Boolean);
  return {
    first: whatHappened(save, hasEntered),
    lines: [
      `${described(save, names)}. ${who ? `${who} saved it` : "Saved"} on ${when}, and the connection or the server stopped.`,
      ...(hasEntered
        ? [`Entered since: ${enteredText(save, names)}.`]
        : isBegun(save)
          ? [
              `${howFar(save)
                .map(({ name, text }) => `${name}: ${text}`)
                .join(". ")}.`,
            ]
          : []),
      ...(others.length > 0 ? [`It is also about ${others.join("; ")}.`] : []),
      ...(save.Operation === "saveDynamicPayPlan"
        ? ["The payment plan is charged nothing until this is settled."]
        : []),
      hasEntered
        ? "Settle asks whether it is the same one."
        : isBegun(save)
          ? "Settle finishes it, or leaves the account as it is after somebody has put it right by hand."
          : "Settle finishes it, or leaves the account as it is.",
    ],
  };
}
