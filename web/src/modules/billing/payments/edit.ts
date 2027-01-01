// SPDX-License-Identifier: AGPL-3.0-or-later
// The data of an insurance payment as they are typed, and what has to be there before it is saved.
import type { Operations, Schemas } from "../../../api/types";
import { type Day, readDate, shortDate } from "../../../ui/dates";
import { type Cents, readMoney, showMoney, toCents, toDollars } from "../../../ui/money";
import type { Payment } from "./payment";

export interface Form {
  clinic: number | null;
  type: number | null;
  date: string;
  issued: string;
  amount: string;
  checkNum: string;
  bankBranch: string;
  carrier: string;
  group: number | null;
  note: string;
  depositDate: string;
  depositBatch: string;
  depositAccount: number | null;
}
export type FieldName = keyof Form;

export interface Settings {
  today: Day;
  hasClinics: boolean;
  /** What a new one begins with: the clinic one works in, 0 at the headquarters. */
  clinic: number | null;
  /** In their order; `isLeftOut`: payments of this type go on no deposit. */
  types: readonly { num: number; isLeftOut: boolean }[];
  groups: readonly number[];
  /** Staff choose the type themselves (preference ClaimPaymentPickStatementType). */
  isTypeLeftOpen: boolean;
  isAutoDeposit: boolean;
  allowFutureInsPayments: boolean;
  futureTransDatesAllowed: boolean;
  required: readonly Required[];
}
/** A field that the practice wants filled in, with what it depends on. */
export interface Required {
  name: string;
  conditions: readonly string[];
}

export function emptyForm(settings: Settings): Form {
  return {
    clinic: settings.clinic,
    type: settings.isTypeLeftOpen ? null : (settings.types[0]?.num ?? null),
    date: shortDate(settings.today),
    issued: "",
    amount: showMoney(0),
    checkNum: "",
    bankBranch: "",
    carrier: "",
    group: settings.groups[0] ?? null,
    note: "",
    depositDate: settings.isAutoDeposit ? shortDate(settings.today) : "",
    depositBatch: "",
    depositAccount: null,
  };
}

export function formOf({ ClaimPayment: payment, Deposit }: Payment, settings: Settings): Form {
  return {
    ...emptyForm(settings),
    clinic: payment.ClinicNum ?? null,
    type: payment.PayType || (settings.isTypeLeftOpen ? null : (settings.types[0]?.num ?? null)),
    date: shortDate(payment.CheckDate),
    issued: shortDate(payment.DateIssued),
    amount: showMoney(toCents(payment.CheckAmt ?? 0)),
    checkNum: payment.CheckNum ?? "",
    bankBranch: payment.BankBranch ?? "",
    carrier: payment.CarrierName ?? "",
    group: payment.PayGroup || (settings.groups[0] ?? null),
    note: payment.Note ?? "",
    ...(Deposit && {
      depositDate: shortDate(Deposit.DateDeposit),
      depositBatch: Deposit.Batch,
      depositAccount: Deposit.DepositAccountNum || null,
    }),
  };
}

/** A deposit is made with the payment when the practice makes them by itself, there is none yet, and the type goes on deposits. */
export const makesDeposit = ({ type }: Form, settings: Settings, payment: Payment | null): boolean =>
  settings.isAutoDeposit && !payment?.Deposit && !settings.types.find(({ num }) => num === type)?.isLeftOut;

export const showsDeposit = (settings: Settings, payment: Payment | null): boolean =>
  settings.isAutoDeposit || !!payment?.Deposit;

/** Conditions of one kind are met by one of them; of each kind one has to be. */
function areMet(conditions: readonly string[], settings: Settings, isDepositShown: boolean): boolean {
  const isMet = (condition: string): boolean => {
    if (condition === "InsPayEditClinic") return !settings.hasClinics;
    return !["DepositDate", "BatchNumber", "DepositAccountNumber"].includes(condition) || isDepositShown;
  };
  return conditions.every(isMet);
}

/** Which fields the practice wants filled in and are empty. */
export function missingOf(form: Form, settings: Settings, payment: Payment | null): FieldName[] {
  const isDepositShown = showsDeposit(settings, payment);
  const fields: Record<string, FieldName | undefined> = {
    ...(settings.hasClinics && { InsPayEditClinic: "clinic" }),
    PaymentType: "type",
    CheckDate: "issued",
    PaymentAmount: "amount",
    CheckNumber: "checkNum",
    ...(isDepositShown && {
      DepositDate: "depositDate",
      BatchNumber: "depositBatch",
      DepositAccountNumber: "depositAccount",
    }),
  };
  return settings.required.flatMap(({ name, conditions }) => {
    const field = fields[name];
    const value = field && form[field];
    const isEmpty = value === null || (typeof value === "string" && value.trim() === "");
    return field && isEmpty && areMet(conditions, settings, isDepositShown) ? [field] : [];
  });
}

export interface Fault {
  field: FieldName;
  text: string;
}

/** The first thing that has to be put right, in the order in which it is looked at. */
export function faultOf(form: Form, settings: Settings, payment: Payment | null): Fault | null {
  const { today, allowFutureInsPayments, futureTransDatesAllowed, types } = settings;
  if (form.date.trim() === "") return { field: "date", text: "Please enter a date." };
  const date = readDate(form.date, today);
  const isFuture = date.value !== null && date.value > today;
  if (isFuture && !futureTransDatesAllowed && !allowFutureInsPayments)
    return { field: "date", text: "Payment date cannot be in the future." };
  if (form.carrier.trim() === "") return { field: "carrier", text: "Please enter a carrier." };
  const isDepositShown = showsDeposit(settings, payment);
  const typed: [FieldName, string | null][] = [
    ["date", date.fault],
    ["amount", readMoney(form.amount).fault],
    ["issued", readDate(form.issued, today).fault],
    ["depositDate", isDepositShown ? readDate(form.depositDate, today).fault : null],
  ];
  for (const [field, text] of typed) if (text) return { field, text };
  if (isFuture && !allowFutureInsPayments)
    return { field: "date", text: "Insurance Payment Date must not be a future date." };
  if (form.amount.trim() === "") return { field: "amount", text: "Please enter an amount, also when it is 0.00." };
  if (form.type === null) return { field: "type", text: "Payment type is required." };
  if (!types.some(({ num }) => num === form.type))
    return {
      field: "type",
      text: "The payment type of this insurance payment no longer exists. Choose one, then save again.",
    };
  if (makesDeposit(form, settings, payment) && readDate(form.depositDate, today).value === null)
    return { field: "depositDate", text: "Please enter a valid Auto Deposit Date." };
  return null;
}

/** What a card of the payer is charged with, or why none can be yet. */
export function cardOf(
  form: Form,
  { today, allowFutureInsPayments }: Pick<Settings, "today" | "allowFutureInsPayments">,
): { amount: Cents; carrier: string; day: Day; ClinicNum: number } | { fault: string } {
  const amount = readMoney(form.amount);
  if (amount.fault) return { fault: "Please enter a valid amount." };
  if (!amount.value || amount.value < 0) return { fault: "Please enter an amount first." };
  const day = readDate(form.date, today);
  if (day.fault || day.value === null) return { fault: "Please enter a date." };
  if (!allowFutureInsPayments && day.value > today)
    return { fault: "Insurance Payment Date must not be a future date." };
  const carrier = form.carrier.trim();
  if (!carrier) return { fault: "Please enter a carrier." };
  return { amount: amount.value, carrier, day: day.value, ClinicNum: form.clinic ?? 0 };
}

/** What the server may refuse of a stored payment: another amount on a deposit, another clinic with claims attached. Saved first, no card is charged for it. */
export const isSavedFirst = (form: Form, payment: Payment | null): boolean =>
  payment !== null &&
  (readMoney(form.amount).value !== toCents(payment.ClaimPayment.CheckAmt ?? 0) ||
    (form.clinic ?? 0) !== (payment.ClaimPayment.ClinicNum ?? 0));

export const missingQuestion = "Required fields are missing or incorrect. Save anyway?";

/** Asked of a payment that is there already: its claims come to another amount. */
export function amountQuestion(form: Form, payment: Payment | null): string | null {
  if (!payment || readMoney(form.amount).value === toCents(payment.TotalAttached)) return null;
  return "Amount entered does not match Total Payments attached.\nIf you choose to continue, this insurance payment will be flagged as a partial payment, which will affect reports.";
}

/** Which permission the save needs, for which day. One that was just made is still being created. */
export function permissionsOf(
  form: Form,
  settings: Settings,
  payment: Payment | null,
  isNew: boolean,
): { permission: "InsPayCreate" | "InsPayEdit" | "DepositSlips"; day: Day | null }[] {
  const dayOf = (text: string): Day | null => readDate(text, settings.today).value;
  return [
    ...(makesDeposit(form, settings, payment)
      ? [{ permission: "DepositSlips" as const, day: dayOf(form.depositDate) }]
      : []),
    { permission: isNew ? ("InsPayCreate" as const) : ("InsPayEdit" as const), day: dayOf(form.date) },
  ];
}

type Fields = Schemas["ClaimPaymentUpdate"];

function fieldsOf(form: Form, { today, hasClinics }: Settings): Fields & { CheckAmt: number } {
  return {
    CheckDate: readDate(form.date, today).value,
    DateIssued: readDate(form.issued, today).value,
    CheckAmt: toDollars(readMoney(form.amount).value ?? 0),
    CheckNum: form.checkNum,
    BankBranch: form.bankBranch,
    CarrierName: form.carrier,
    Note: form.note,
    PayType: form.type,
    ...(form.group !== null && { PayGroup: form.group }),
    ...(hasClinics && { ClinicNum: form.clinic }),
  };
}

const depositOf = (form: Form, { today }: Settings): Schemas["ClaimPaymentAutoDeposit"] => ({
  DateDeposit: readDate(form.depositDate, today).value ?? today,
  Batch: form.depositBatch,
  ...(form.depositAccount !== null && { DepositAccountNum: form.depositAccount }),
});

export const createBody = (
  form: Form,
  settings: Settings,
  isFieldMissing: boolean,
): Operations["createClaimPayment"]["Body"] => ({
  ...fieldsOf(form, settings),
  ...(makesDeposit(form, settings, null) && { AutoDeposit: depositOf(form, settings) }),
  ...(isFieldMissing && { SavedWithRequiredFieldsMissing: true }),
});

/** Only what was changed. Null: nothing was. */
export function updateBody(
  form: Form,
  settings: Settings,
  payment: Payment,
  isFieldMissing: boolean,
): Operations["updateClaimPayment"]["Body"] | null {
  const now = fieldsOf(form, settings);
  const before: Fields = fieldsOf(formOf(payment, settings), settings);
  const changed = Object.fromEntries(
    Object.entries(now).filter(([name, value]) => value !== before[name as keyof Fields]),
  ) as Fields;
  // A type or a group that was proposed is a change too.
  const { PayType, PayGroup, IsPartial } = payment.ClaimPayment;
  if (now.PayType !== PayType) changed.PayType = now.PayType ?? null;
  if (now.PayGroup !== undefined && now.PayGroup !== PayGroup) changed.PayGroup = now.PayGroup;
  if (amountQuestion(form, payment) && !IsPartial) changed.IsPartial = true;
  const isNeeded = makesDeposit(form, settings, payment);
  const isOwnChanged = payment.Deposit?.IsAuto && changed.CheckAmt !== undefined;
  if (Object.keys(changed).length === 0 && !isNeeded) return null;
  return {
    ...changed,
    ...((isNeeded || isOwnChanged) && { AutoDeposit: depositOf(form, settings) }),
    ...(isFieldMissing && { SavedWithRequiredFieldsMissing: true }),
  };
}
