// SPDX-License-Identifier: AGPL-3.0-or-later
// What a payment sends, what has to be put right first, and what can be done with it. No card is charged here: a payment by card has a place
// of its own.
import type { Schemas } from "../../../api/types";
import type { Lists as AppLists } from "../../../app/lists";
import type { Rights } from "../../../app/rights";
import type { Blocked } from "../../../ui/Button";
import type { Day } from "../../../ui/dates";
import { type Cents, showMoney, toDollars } from "../../../ui/money";
import type { Lists } from "../lists";
import { cents } from "../words";
import { freeSplit, isEnforced, type Payer, type Split, totalOf } from "./splits";

type Window = Schemas["PaymentEditWindow"];
type Body = Schemas["PaymentSave"];

/** The fields of the payment as they are typed. */
export interface Fields {
  PayDate: Day;
  /** 0: none chosen. A transfer has none. */
  PayType: number;
  amount: Cents;
  ClinicNum: number;
  CheckNum: string;
  BankBranch: string;
  /** Surcharge Fee, of a payment that no card company has. */
  surcharge: Cents;
  PayNote: string;
  /** Income transfer: money goes from one split to another. */
  isTransfer: boolean;
  /** Pay into Account. 0: nobody chose one, and the API takes the first of the payment type. */
  depositAccount: number;
  /** Mark as Processed, of a payment from online. */
  isProcessed: boolean;
  /** Apply to Recurring Charge: the card, or 0, and the day of the charge that is paid. */
  recurringCard: number;
  recurringDay: Day | null;
}

/** Those of the practice; a hidden one only where it is chosen already. */
export const paymentTypes = (lists: Lists, now: number): readonly { value: number; text: string }[] =>
  lists
    .defs("PaymentTypes")
    .filter((one) => !one.IsHidden || one.DefNum === now)
    .map((one) => ({ value: one.DefNum, text: one.ItemName }));

/** What a new payment begins with. */
export const newFields = (today: Day, lists: Lists, ClinicNum: number): Fields => ({
  PayDate: today,
  // Where the practice wants to be asked, somebody has to choose it.
  PayType: lists.isOn("PaymentsPromptForPayType")
    ? 0
    : (lists.defs("PaymentTypes").find((one) => !one.IsHidden)?.DefNum ?? 0),
  amount: 0,
  ClinicNum,
  CheckNum: "",
  BankBranch: "",
  surcharge: 0,
  PayNote: "",
  isTransfer: false,
  depositAccount: 0,
  isProcessed: false,
  recurringCard: 0,
  recurringDay: null,
});

export const storedFields = (stored: Schemas["Payment"]): Fields => ({
  PayDate: stored.PayDate ?? "",
  PayType: stored.PayType ?? 0,
  amount: cents(stored.PayAmt),
  ClinicNum: stored.ClinicNum ?? 0,
  CheckNum: stored.CheckNum ?? "",
  BankBranch: stored.BankBranch ?? "",
  surcharge: cents(stored.MerchantFee),
  PayNote: stored.PayNote ?? "",
  isTransfer: !stored.PayType,
  depositAccount: 0,
  isProcessed: stored.ProcessStatus === "OnlineProcessed",
  recurringCard: 0,
  recurringDay: null,
});

/** The office says of it whether it has dealt with it. */
export const isFromOnline = (stored: Schemas["Payment"] | null | undefined): boolean =>
  stored?.ProcessStatus === "OnlineProcessed" || stored?.ProcessStatus === "OnlinePending";

/** The accounts of the practice that a payment of this type can go to: "12,15". Nothing where the practice doesn't book them by itself. */
export function depositAccounts(
  PayType: number,
  { AccountingAutoPays, Accounts }: AppLists<"AccountingAutoPays" | "Accounts">,
): readonly { value: number; text: string }[] {
  const PickList = AccountingAutoPays.find((one) => one.PayType === PayType)?.PickList ?? "";
  return PickList.split(",")
    .map(Number)
    .filter((number) => number > 0)
    .map((value) => ({
      value,
      text: Accounts.find((one) => one.AccountNum === value)?.Description ?? `Account ${value}`,
    }));
}

/** Left to split; below nothing when the splits are more than the payment. */
export const leftToSplit = ({ amount }: Pick<Fields, "amount">, splits: readonly Split[]): Cents =>
  amount - totalOf(splits);

/** What is left of a payment becomes a split on no charge: Unearned, or the provider's. A transfer has nothing left. */
export function withRest(fields: Fields, splits: readonly Split[], payer: Payer, lists: Lists): readonly Split[] {
  const left = leftToSplit(fields, splits);
  return fields.isTransfer || left <= 0
    ? splits
    : [...splits, freeSplit({ ...payer, ClinicNum: fields.ClinicNum }, left, lists)];
}

interface Property {
  ProgramNum?: number | null | undefined;
  PropertyDesc?: string | undefined;
  PropertyValue?: string | null | undefined;
  ClinicNum?: number | null | undefined;
}
const isSurcharge = "PayConnect2.0 Integration Type: 0 for normal, 1 for surcharge";
/**
 * Surcharge Fee: with PayConnect where the clinic charges one, and on every payment that has one. A card company's own is not changed, nor
 * that of a payment that was voided.
 */
export function surchargeField(
  stored: Schemas["Payment"] | null | undefined,
  { isTransfer, ClinicNum }: Pick<Fields, "isTransfer" | "ClinicNum">,
  lists: Lists,
  properties: readonly Property[] = [],
): { readOnly: boolean } | undefined {
  const program = lists.all("Programs").find((one) => one.ProgName === "PayConnect" && one.Enabled);
  const settingOf = (name: string) => {
    const all = properties.filter((one) => one.ProgramNum === program?.ProgramNum && one.PropertyDesc === name);
    const own = all.find((one) => (one.ClinicNum ?? 0) === (lists.hasClinics ? ClinicNum : 0));
    return (own ?? all.find((one) => !one.ClinicNum))?.PropertyValue;
  };
  const isCharged = program !== undefined && settingOf("Program Version") === "2" && settingOf(isSurcharge) === "1";
  if (isTransfer || (!isCharged && !(cents(stored?.MerchantFee) > 0))) return undefined;
  const isOfCard = Boolean(stored?.PaymentSource && stored.PaymentSource !== "None");
  return { readOnly: isOfCard || Boolean(stored?.PayNote?.toLowerCase().includes("void")) };
}

/** In the order and the words of the Windows app. What only the account knows, the API asks. */
export function paymentFault(
  fields: Fields,
  splits: readonly Split[],
  lists: Lists,
  { today }: { today: Day },
): string | undefined {
  const { amount, PayDate, PayType, isTransfer } = fields;
  if (!PayDate) return "Please fix data entry errors first.";
  const mayBeLater = lists.isOn("FutureTransDatesAllowed") || lists.isOn("AccountAllowFutureDebits");
  if (PayDate > today && !mayBeLater) return "Payment date cannot be in the future.";
  if (isTransfer && amount !== 0) return "Amount must be zero for a transfer.";
  if (!isTransfer && amount === 0 && splits.length === 0) return "Please enter an amount or create payment splits.";
  if (!isTransfer && !PayType) return "A payment type must be selected.";
  const isFree = (one: Split) => !one.ProcNum && !one.AdjNum && !one.UnearnedType && !one.PayPlanNum;
  if (isEnforced(lists) && splits.some(isFree))
    return "A procedure, adjustment, unearned type, or payment plan must be selected for each of the payment splits. In order to save this payment, verify that all attached payment splits meet this criteria.";
  if (amount !== totalOf(splits)) return "Split totals must equal payment amount.";
  return splits.some((one) => one.amount !== 0) ? undefined : "Please create payment splits.";
}

/** `isReckoned`: the server says which installments the money of a plan pays, so a new split names none; a stored one stays as it was read. */
const splitBody = (one: Split, isReckoned: boolean): Schemas["PaymentDraftSplit"] => ({
  ...(one.SplitNum && { SplitNum: one.SplitNum }),
  PatNum: one.PatNum,
  SplitAmt: toDollars(one.amount),
  ProvNum: one.ProvNum || null,
  ClinicNum: one.ClinicNum || null,
  ProcNum: one.ProcNum || null,
  AdjNum: one.AdjNum || null,
  PayPlanNum: one.PayPlanNum || null,
  ...((one.SplitNum || !isReckoned) && {
    PayPlanChargeNum: one.PayPlanChargeNum || null,
    ...(one.PayPlanNum && { PayPlanDebitType: one.PayPlanDebitType }),
  }),
  UnearnedType: one.UnearnedType || null,
  ...(one.isEditAnyway && { IsEditAnyway: true }),
});

/**
 * The whole payment with all its splits; a stored one that is not named is deleted. A new payment leaves out splits of nothing. What belongs to
 * a card or to an account of the practice isn't named, so it stays as it is.
 */
export function paymentBody(
  { PatNum, Payment: stored }: Pick<Window, "PatNum" | "Payment">,
  fields: Fields,
  splits: readonly Split[],
  { isFromCollections = false, isReckoned = false } = {},
): Body {
  const isOfCard = Boolean(stored?.PaymentSource && stored.PaymentSource !== "None");
  const isOfTransfer = fields.isTransfer || (fields.amount === 0 && !fields.PayType);
  return {
    ...(stored?.PayNum && { PayNum: stored.PayNum }),
    PatNum: stored?.PatNum ?? PatNum,
    PayDate: fields.PayDate,
    PayType: isOfTransfer ? null : fields.PayType,
    // 0 says that it is of no clinic; without a number it isn't said.
    ClinicNum: fields.ClinicNum,
    PayAmt: toDollars(fields.amount),
    CheckNum: fields.CheckNum,
    BankBranch: fields.BankBranch,
    ...(!isOfCard && fields.surcharge !== cents(stored?.MerchantFee) && { MerchantFee: toDollars(fields.surcharge) }),
    PayNote: fields.PayNote,
    ...(isFromCollections && { IsFromCollections: true }),
    ...(fields.depositAccount && !isOfTransfer && { DepositAccountNum: fields.depositAccount }),
    ...(isFromOnline(stored) &&
      fields.isProcessed !== (stored?.ProcessStatus === "OnlineProcessed") && { IsProcessed: fields.isProcessed }),
    ...(fields.recurringCard && {
      IsRecurringCharge: true,
      CreditCardNum: fields.recurringCard,
      RecurringChargeDate: fields.recurringDay,
    }),
    Splits: splits.filter((one) => stored || one.amount !== 0).map((one) => splitBody(one, isReckoned)),
  };
}

/** The answer to `plan_overpaid` goes into a field of its own. */
export function planOverpayment(answer: string | undefined): Pick<Body, "PlanOverpayment"> {
  return answer === "Principal" || answer === "Prepayment" ? { PlanOverpayment: answer } : {};
}

const achWords = {
  PaySimpleAchPosted: "Posted",
  PaySimpleAchSettled: "Settled",
  PaySimpleAchFailed: "Failed",
} as const;
/** "ACH status: Posted", of money that PaySimple takes from a bank account. It can still change until it has failed. */
export function achStatus(stored: Schemas["Payment"] | null | undefined, lists: Lists) {
  const { PaymentStatus = "None", ExternalId } = stored ?? {};
  if (PaymentStatus === "None" || !lists.find("Programs", "ProgName", "PaySimple")?.Enabled) return undefined;
  return {
    text: `ACH status: ${achWords[PaymentStatus]}`,
    canCheck: Boolean(ExternalId?.trim()) && PaymentStatus !== "PaySimpleAchFailed",
  };
}
/** What PaySimple said when it was asked now. */
export function achAnswer(answer: Schemas["SystemPaySimpleAchCheck"]): string {
  const { Checked, SkippedNoCredentials, SkipReason, PaymentStatusBefore, PaymentStatus, Problems = [] } = answer;
  if (!Checked) {
    if (SkippedNoCredentials) return "The payment was not checked: its clinic has no PaySimple credentials in the API.";
    return `The payment was not checked${SkipReason?.trim() ? `: ${SkipReason.trim()}` : "."}`;
  }
  const wordOf = (status: string | null | undefined) => achWords[status as keyof typeof achWords] ?? status ?? "none";
  const first =
    PaymentStatusBefore === PaymentStatus
      ? "PaySimple has no change for this payment."
      : `The payment's status changed from ${wordOf(PaymentStatusBefore)} to ${wordOf(PaymentStatus)}.`;
  return [first, ...Problems].join(" ");
}

/** `change`: what is stored already. Splits alone can be added all the same by who may do that. */
export type PaymentAction = "change" | "save" | "changeAmount" | "addSplit" | "delete" | "refund";

const because = (isSo: boolean, why: string): Blocked => (isSo ? { why } : {});
const first = (...blocks: readonly Blocked[]): Blocked => blocks.find((one) => one.needs || one.why) ?? {};

/** Why something can't be done with it now. An empty one can. */
export function paymentBlocks(
  { Payment: stored, Deposit, Splits }: Pick<Window, "Payment" | "Deposit" | "Splits">,
  { missing }: Pick<Rights, "missing">,
  { today }: { today: Day },
): Record<PaymentAction, Blocked> {
  const create = missing("PaymentCreate", { day: today });
  if (!stored) {
    const notYet: Blocked = { why: "Save the payment first." };
    return { change: create, save: create, changeAmount: create, addSplit: create, delete: notYet, refund: notYet };
  }
  const edit = missing("PaymentEdit", { day: stored.PayDate ?? undefined });
  // Splits alone may be added later, with a permission of its own.
  const late = missing("SplitCreatePastLockDate");
  const add = edit.needs || edit.why ? (late.needs || late.why ? edit : {}) : {};
  return {
    change: edit,
    save: add,
    addSplit: add,
    changeAmount: first(edit, because(Boolean(Deposit), "This payment is on a deposit, so its amount can't change.")),
    delete: first(
      edit,
      because(
        Boolean(Deposit) && cents(stored.PayAmt) !== 0,
        "This payment is attached to a deposit. Not allowed to delete.",
      ),
    ),
    refund: first(
      create,
      because(
        Splits.some((one) => cents(one.SplitAmt) < 0),
        "Cannot refund payments that have negative splits.",
      ),
      because(
        Splits.some((one) => one.PayPlanNum),
        "Cannot refund payments attached to payment plans.",
      ),
    ),
  };
}

export const deleteQuestion = "This will delete the entire payment and all splits.";

/** After this payment: the family's balance as the account shows it, less what the payment changes. `counts`: of a member, and not hidden. */
export function afterPayment(
  { BalTotal, EstBal }: Pick<Schemas["AccountModuleAging"], "BalTotal" | "EstBal">,
  { before, now }: { before: readonly Split[]; now: readonly Split[] },
  counts: (split: Split) => boolean,
) {
  const of = (splits: readonly Split[]) => totalOf(splits.filter(counts));
  const less = of(now) - of(before);
  return {
    total: { before: cents(BalTotal), after: cents(BalTotal) - less },
    estimate: { before: cents(EstBal), after: cents(EstBal) - less },
  };
}

/** After a save: the family's balance, where the account came with the answer. The names as in `AfterPayment`. */
export function balanceSaved(saved: object, lists: Lists): string {
  const { Screen } = saved as { Screen?: unknown };
  const { Result, Operation, Body } = (Screen ?? {}) as {
    Result?: string;
    Operation?: string;
    Body?: Pick<Schemas["AccountModule"], "IsFamily" | "Aging">;
  };
  if (Result !== "There" || Operation !== "getAccountModule" || !Body?.IsFamily || !Body.Aging) return "";
  return `${lists.isOn("BalancesDontSubtractIns") ? "After Ins" : "=Est Bal"} is now ${showMoney(cents(Body.Aging.EstBal))}.`;
}
