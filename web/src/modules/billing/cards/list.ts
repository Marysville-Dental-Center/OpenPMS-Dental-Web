// SPDX-License-Identifier: AGPL-3.0-or-later
// Card transactions as the list shows them: every card that was run, at the desk, in the patient portal or by a recurring charge, and every save of
// the account that stopped; what became of each, and what somebody has to do about it.
import type { Operations, Schemas } from "../../../api/types";
import { type Day, shortDate } from "../../../ui/dates";
import { type Cents, dollars, showMoney, toCents } from "../../../ui/money";
import type { Words } from "../lists";
import { momentOf, momentText } from "../moments";
import * as saves from "./saves";

export type Transaction = Schemas["CardTransaction"];
export type Recurring = Schemas["RecurringChargeInDoubt"];
export type Portal = Schemas["PortalPayment"];
export type Save = Schemas["LedgerSave"];
export type List = Schemas["CardTransactionList"];
type Reason = NonNullable<Transaction["ActionReasons"]>[number];

export type Row =
  | { is: "transaction"; of: Transaction }
  | { is: "recurring"; of: Recurring }
  | { is: "portal"; of: Portal }
  | { is: "save"; of: Save };

export function keyOf(row: Row): string {
  if (row.is === "transaction") return `transaction ${row.of.CardTransactionNum}`;
  if (row.is === "recurring") return `recurring ${row.of.RecurringChargeNum}`;
  if (row.is === "save") return `save ${row.of.LedgerSaveNum}`;
  return `portal ${row.of.Processor} ${row.of.Number}`;
}

// ---- Companies and filters -----------------------------------------------------------------------------------------------------------

type Source = Schemas["CardTransactionSource"];
export type Company = "XCharge" | "PayConnect" | "PaySimple" | "GlobalV1" | "GlobalV2" | "XWeb";
const companies: Readonly<Record<Company, { name: string; sources: readonly Source[] }>> = {
  XCharge: { name: "X-Charge", sources: ["XServer"] },
  PayConnect: { name: "PayConnect", sources: ["PayConnect"] },
  PaySimple: { name: "PaySimple", sources: ["PaySimple", "PaySimpleACH"] },
  GlobalV1: { name: "Global Payments V1", sources: ["EdgeExpressRCM", "EdgeExpressCNP"] },
  GlobalV2: { name: "Global Payments V2", sources: ["MeetInTheCloudTerminal"] },
  XWeb: { name: "X-Web", sources: ["XWeb"] },
};
export const companyChoices = (Object.keys(companies) as Company[]).map((value) => ({
  value,
  text: companies[value].name,
}));
const companyOfSource = (source: Source | null | undefined): string =>
  source === "CareCredit"
    ? "CareCredit"
    : (Object.values(companies).find(({ sources }) => source && sources.includes(source))?.name ?? "card company");

/** In a sentence. */
export function companyOf(row: Row): string {
  if (row.is === "save") return "";
  if (row.is === "portal") return row.of.Processor === "XWeb" ? "X-Web" : "PayConnect";
  if (!row.of.Source) return "the card company";
  return companyOfSource(row.of.Source);
}
export const companyCell = (row: Row): string =>
  row.is === "recurring" && !row.of.Source ? "Not known" : companyOf(row);

export type StatusFilter = "All" | "Approved" | "Declined" | "NotKnown" | "NotOnAccount" | "NotCharged" | "NotSent";
export const statusChoices: readonly { value: StatusFilter; text: string }[] = [
  { value: "All", text: "All" },
  { value: "Approved", text: "Approved" },
  { value: "Declined", text: "Declined" },
  { value: "NotKnown", text: "Not known" },
  { value: "NotOnAccount", text: "Not on account" },
  { value: "NotCharged", text: "Not charged" },
  { value: "NotSent", text: "Not sent" },
];
export interface Filter {
  isToSettle: boolean;
  status: StatusFilter;
  company: Company | null;
  /** Empty: all. */
  clinics: ReadonlySet<number>;
  patient: number | null;
  from: Day;
  to: Day;
}
const states: Partial<Record<StatusFilter, Schemas["CardTransactionState"]>> = {
  Approved: "Approved",
  Declined: "Declined",
  NotKnown: "InDoubt",
  NotCharged: "NotCharged",
  NotSent: "NotSent",
};
export const atOnce = 1000;
export function queryOf(filter: Filter): NonNullable<Operations["listCardTransactions"]["Query"]> {
  const { isToSettle, status, company, clinics, patient, from, to } = filter;
  const state = states[status];
  return {
    Limit: atOnce,
    ...(isToSettle
      ? { NeedsAction: true }
      : {
          DateFrom: from,
          DateTo: to,
          ...(state && { State: state }),
          ...(status === "NotOnAccount" && { AccountState: "NeedsPerson" as const }),
        }),
    ...(patient !== null && { PatNum: patient }),
    ...(clinics.size > 0 && { ClinicNums: [...clinics] }),
    ...(company && { Sources: [...companies[company].sources] }),
  };
}

const isStopped = (one: Save, listed: readonly Transaction[], { patient, clinics }: Filter): boolean =>
  one.State === "Stopped" &&
  // The save of a card payment is that transaction's row.
  !one.Operation.includes("CardTransaction") &&
  !listed.some(({ LedgerSaveNum }) => LedgerSaveNum === one.LedgerSaveNum) &&
  (patient === null || one.PatNum === patient || one.PatNums.includes(patient)) &&
  // One whose clinic nobody knows is not overlooked.
  (clinics.size === 0 || one.ClinicNum == null || clinics.has(one.ClinicNum));

export interface Shown {
  rows: readonly Row[];
  /** How many somebody has to act on, by these filters. */
  toSettle: number;
}
export function rowsOf(list: List, all: { saves: readonly Save[]; portal: readonly Portal[] }, filter: Filter): Shown {
  const { isToSettle, status, company } = filter;
  const stopped = company ? [] : all.saves.filter((one) => isStopped(one, list.Items, filter));
  const hasRecurring = isToSettle || status === "All" || status === "NotKnown";
  const inList = new Set(list.Items.map(({ PayNum }) => PayNum).filter(Boolean));
  const portal = isToSettle
    ? []
    : all.portal.filter(
        (one) =>
          // Run at the desk through a web page: it is in the list already.
          !(one.PayNum && inList.has(one.PayNum)) &&
          (company === null || company === (one.Processor === "XWeb" ? "XWeb" : "PayConnect")) &&
          (status === "All" || status === (one.IsDeclined ? "Declined" : "Approved")),
      );
  const rows: Row[] = [
    ...list.Items.map((of) => ({ is: "transaction" as const, of })),
    ...(hasRecurring ? (list.RecurringChargesInDoubt ?? []) : []).map((of) => ({ is: "recurring" as const, of })),
    ...(isToSettle ? stopped : []).map((of) => ({ is: "save" as const, of })),
    ...portal.map((of) => ({ is: "portal" as const, of })),
  ];
  return {
    rows: rows.toSorted((one, other) => startedAt(other).localeCompare(startedAt(one))),
    toSettle: (list.ActionCount ?? 0) + stopped.length,
  };
}

// ---- Names ---------------------------------------------------------------------------------------------------------------------------

export interface Names {
  patient: (PatNum: number | null | undefined) => string;
  payment: (PayNum: number | null | undefined) => { date: Day | null; amount: Cents } | null;
  /** "12/30/2026, Discount, $10.00" */
  adjustment: (AdjNum: number) => string;
  words: Words;
}
const patientName = ({ LName, FName, MiddleI, Preferred }: Schemas["PatientNames"]): string =>
  `${LName}, ${Preferred ? `'${Preferred}' ` : ""}${FName}${MiddleI ? ` ${MiddleI}` : ""}`;
export function namesFrom(
  lists: readonly Pick<List, "Patients" | "Payments" | "Adjustments">[],
  portal: readonly Portal[],
  words: Words,
): Names {
  const patients = new Map(lists.flatMap(({ Patients = [] }) => Patients).map((one) => [one.PatNum, patientName(one)]));
  const payments = new Map(
    lists
      .flatMap(({ Payments = [] }) => Payments)
      .map((one) => [one.PayNum, { date: one.PayDate, amount: toCents(one.PayAmt) }]),
  );
  for (const one of portal)
    if (one.PayNum && one.PaymentExists)
      payments.set(one.PayNum, { date: one.PayDate, amount: toCents(one.PayAmt ?? 0) });
  const adjustments = new Map(
    lists
      .flatMap(({ Adjustments = [] }) => Adjustments)
      .map((one) => [
        one.AdjNum,
        [shortDate(one.AdjDate), words.def(one.AdjType), dollars(one.AdjAmt)].filter(Boolean).join(", "),
      ]),
  );
  return {
    patient: (PatNum) => patients.get(PatNum ?? 0) ?? "",
    payment: (PayNum) => payments.get(PayNum ?? 0) ?? null,
    adjustment: (AdjNum) => adjustments.get(AdjNum) ?? "",
    words,
  };
}

// ---- Cells ---------------------------------------------------------------------------------------------------------------------------

export const startedAt = (row: Row): string =>
  (row.is === "recurring" ? row.of.DateTimeCharge : row.is === "portal" ? row.of.DateTime : row.of.DateTimeStarted) ??
  "";
export const whenText = (row: Row): string => momentText(momentOf(startedAt(row)));

export const patNumOf = (row: Row): number | null =>
  row.is === "save" ? saves.patNumOf(row.of) : (row.of.PatNum ?? null);
export function payNumOf(row: Row): number | null {
  if (row.is === "save") return saves.payNumOf(row.of);
  if (row.is === "recurring") return null;
  if (row.is === "portal" && !row.of.PaymentExists) return null;
  return row.of.PayNum ?? null;
}
export function amountOf(row: Row): Cents | null {
  const amount =
    row.is === "transaction"
      ? (row.of.AmountApproved ?? row.of.Amount)
      : row.is === "recurring"
        ? row.of.ChargeAmt
        : row.of.Amount;
  return amount == null ? null : toCents(amount);
}
const isBack = (row: Row): boolean => row.is === "transaction" && (row.of.Kind === "Refund" || row.of.Kind === "Void");
export function amountCell(row: Row): string {
  const amount = amountOf(row);
  return amount === null ? "" : showMoney(isBack(row) ? -Math.abs(amount) : amount);
}
/** Without its sign. */
export function amountText(row: Row): string {
  const amount = amountOf(row);
  return amount === null ? "" : dollars(Math.abs(amount) / 100);
}

export const has = (row: Row, reason: Reason): boolean =>
  row.is === "transaction" && (row.of.ActionReasons ?? []).includes(reason);
export const isToSettle = (row: Row): boolean =>
  row.is === "recurring" || row.is === "save" || (row.is === "transaction" && (row.of.ActionReasons ?? []).length > 0);

export function statusOf(row: Row): string {
  if (row.is === "recurring") return "Not known";
  if (row.is === "portal") return row.of.IsDeclined ? "Declined" : "Approved";
  if (row.is === "save") return saves.statusOf(row.of);
  const { State, AccountState, Kind, VoidedByTransactionNum } = row.of;
  const plain: Partial<Record<Transaction["State"], string>> = {
    Prepared: "Not sent yet",
    Sent: "Waiting for the answer",
    Declined: "Declined",
    NotSent: "Not sent",
    InDoubt: "Not known",
    NotCharged: "Not charged",
  };
  const word = plain[State];
  if (word) return word;
  if (AccountState === "NeedsPerson") return "Approved, not on account";
  if (AccountState === "Unfinished") return isToSettle(row) ? "Approved, recorded in part" : "Approved, being recorded";
  if (isToSettle(row)) return "Approved, to check";
  if (VoidedByTransactionNum) return "Voided";
  if (AccountState === "PaymentDeleted") return "Approved, payment deleted";
  return Kind === "Authorize" ? "On hold" : "Approved";
}
/** The color only repeats what the word says. */
export function kindOf(row: Row): "good" | "attention" | "danger" | "plain" {
  const status = statusOf(row);
  if (status === "Not known") return "danger";
  if (isToSettle(row)) return "attention";
  return status.startsWith("Approved") || status === "On hold" ? "good" : "plain";
}

export function patientCell(row: Row, names: Names): string {
  if (row.is === "portal") return patientName(row.of.PatientName);
  if (row.is === "transaction" && row.of.ClaimPaymentCarrier) return `${row.of.ClaimPaymentCarrier} (insurer)`;
  return names.patient(patNumOf(row));
}
const kinds: Readonly<Record<Transaction["Kind"], string>> = {
  Sale: "Sale",
  DebitSale: "Debit",
  Authorize: "Hold",
  Force: "Voice approval",
  Refund: "Refund",
  Void: "Void",
  SaveCard: "Card saved",
  Adjust: "Amount changed",
};
export function typeOf(row: Row): string {
  if (row.is === "recurring") return "Recurring";
  if (row.is === "save") return saves.typeOf(row.of);
  if (row.is === "transaction") return kinds[row.of.Kind] ?? row.of.Kind;
  return { Payment: "Portal", Void: "Portal, void", Return: "Portal, return" }[row.of.Type];
}
export function cardCell(row: Row): string {
  if (row.is === "portal") return (row.of.CardNumberMasked ?? "").replace(/\D/g, "").slice(-4);
  if (row.is !== "transaction") return "";
  return [row.of.CardBrand, row.of.CardLast4].filter(Boolean).join(" ");
}
export const whoCell = (row: Row, { words }: Names): string =>
  row.is === "portal" ? "" : words.user(row.of.UserNum ?? null);
export const computerCell = (row: Row): string => (row.is === "transaction" ? (row.of.ComputerName ?? "") : "");
export function clinicCell(row: Row, { words }: Names): string {
  if (row.is === "recurring" && row.of.DetailsUnreadable && row.of.ClinicNum === 0) return "Not known";
  if (row.of.ClinicNum == null) return "";
  return row.of.ClinicNum === 0 ? "Unassigned" : words.clinic(row.of.ClinicNum);
}
export const paymentText = ({ date, amount }: { date: Day | null; amount: Cents }): string =>
  `${shortDate(date)}, ${showMoney(amount)}`;
export function paymentCell(row: Row, names: Names): string {
  if (row.is === "transaction" && row.of.AccountState === "PaymentDeleted") return "Deleted";
  const PayNum = payNumOf(row);
  if (!PayNum) return row.is === "portal" && row.of.PayNum ? "Deleted" : "";
  const payment = names.payment(PayNum);
  // A save says itself which payment it wrote, without its day.
  return payment ? paymentText(payment) : row.is === "save" ? "" : "Deleted";
}

// ---- What happened, and what to do ----------------------------------------------------------------------------------------------------

export interface Told {
  first: string;
  lines: string[];
}
export const notKnown = (kind: Transaction["Kind"] | null): string =>
  (
    ({
      Refund: "Nobody knows whether the money was given back.",
      Void: "Nobody knows whether the charge was voided.",
      Authorize: "Nobody knows whether the amount is held on the card.",
      SaveCard: "Nobody knows whether the card company stored the card.",
      Adjust: "Nobody knows whether the amount of the charge was changed.",
    }) as Partial<Record<string, string>>
  )[kind ?? ""] ?? "Nobody knows whether this card was charged.";
export const approved = (kind: Transaction["Kind"]): string =>
  (
    ({
      Refund: "The money was given back to the card.",
      Void: "The charge was voided.",
      Authorize: "The amount is held on the card.",
      SaveCard: "The card company stored the card.",
      Adjust: "The amount of the charge was changed.",
    }) as Partial<Record<string, string>>
  )[kind] ?? "The card was charged.";

const orderNumber = (row: Row): string =>
  row.is === "transaction"
    ? row.of.ProcessorReference || row.of.Reference
    : row.is === "recurring"
      ? row.of.Reference
      : "";
/** By what one finds it at the card company. */
export const numbersOf = (row: Row): string =>
  [
    row.is === "transaction" && row.of.TransactionID && `number ${row.of.TransactionID}`,
    orderNumber(row) && `order number ${orderNumber(row)}`,
    row.is === "transaction" && row.of.TerminalID && `terminal ${row.of.TerminalID}`,
    row.is === "transaction" && row.of.CardLast4 && `card ending ${row.of.CardLast4}`,
  ]
    .filter(Boolean)
    .join(", ");
const lookFor = (row: Row): string => [amountText(row), whenText(row), numbersOf(row)].filter(Boolean).join(", ");

const reasons: readonly Reason[] = [
  "InDoubt",
  "NeedsPerson",
  "Unfinished",
  "SecondCharge",
  "LateApproval",
  "ResultDiffers",
  "AccountingEntry",
  "DepositAmount",
  "NotesMissing",
  "RefundAdjustments",
];
const skipped: Partial<Record<string, string>> = {
  Locked: " The day is locked in Accounting.",
  EntriesDiffer: " The payment's accounting transaction was changed by hand.",
  AccountInactive: " The account is inactive.",
};
export function possiblePayment(one: Transaction, names: Names): string[] {
  const payment = names.payment(one.PossiblePayNum);
  if (!payment) return ["A payment on the account may be this one already."];
  const asked = Math.abs(toCents(one.AmountApproved ?? one.Amount ?? 0));
  const there = Math.abs(payment.amount);
  return [
    `A payment on the account may be this one already: ${paymentText(payment)}`,
    ...(asked === there
      ? []
      : [`The amounts differ. Approved: ${dollars(asked / 100)}. On the account: ${dollars(there / 100)}.`]),
  ];
}
function toDoFor(reason: Reason, one: Transaction, names: Names): string[] {
  switch (reason) {
    case "InDoubt":
      return [notKnown(one.Kind)];
    case "NeedsPerson":
      return [
        `${approved(one.Kind)} That is not on the account.`,
        ...(names.payment(one.PossiblePayNum) ? possiblePayment(one, names) : []),
      ];
    case "Unfinished":
      return [
        "It is on the account in part only, and the server can't go on, because somebody has changed the account since.",
        "Put the account right by hand. Then press Settle.",
      ];
    case "SecondCharge":
      return [
        "The card was charged twice for one payment.",
        "Void one of the two, unless the patient meant to pay twice.",
      ];
    case "LateApproval":
      return [
        "The card company's answer came late, and the payment was put on the account then.",
        "See that the payment is on the account only once.",
      ];
    case "ResultDiffers":
      return [
        "Another result was reported later than the one recorded.",
        "Look at the card company which one is right, and correct the account if it has to be.",
      ];
    case "AccountingEntry":
      return [
        `Its accounting transaction could not be made.${skipped[one.AccountingSkipReason ?? ""] ?? ""}`,
        "Make it by hand in Accounting.",
      ];
    case "DepositAmount":
      return [
        `The payment is on a deposit and kept its amount, though another one was approved: ${dollars(one.AmountApproved ?? one.Amount ?? 0)}`,
        "Correct the deposit and the payment.",
      ];
    case "NotesMissing":
      return ["The adjustments of this refund have no notes. Add them in the account."];
    case "RefundAdjustments":
      return [
        "The refund was voided, and these adjustments that were made with it are still on the account. Delete them if the work is not refunded:",
        ...(one.KeptAdjNums ?? []).map(names.adjustment).filter(Boolean),
      ];
  }
}
export function toDoOf(one: Transaction, names: Names): string[] {
  const all = reasons
    .filter((reason) => one.ActionReasons?.includes(reason))
    .flatMap((reason) => toDoFor(reason, one, names));
  // A reason that this page doesn't know yet.
  return all.length > 0 ? all : ["Somebody has to look at this card transaction and at the patient's account."];
}

/** What could not go to what it was for any more, and is a prepayment now. */
export function unallocatedOf(one: Transaction, names: Names): string[] {
  const splits = one.UnallocatedSplits ?? [];
  const [only] = splits;
  if (!only) return [];
  const subject = one.Kind === "Refund" ? "refund" : one.Kind === "Void" ? "void" : "payment";
  const amount = ({ PatNum, SplitAmt }: (typeof splits)[number]) => {
    const name = PatNum === one.PatNum ? "" : names.patient(PatNum);
    return `${dollars(Math.abs(SplitAmt))}${name && ` of ${name}`}`;
  };
  const gone = ({ PayPlanNum, PayPlanChargeNum, AdjNum }: (typeof splits)[number]) =>
    PayPlanNum || PayPlanChargeNum ? "its payment plan" : AdjNum ? "its adjustment" : "its procedure";
  if (splits.length === 1)
    return [
      `The ${subject} is recorded, but ${amount(only)} could not go to ${gone(only)} any more: it is a prepayment now.`,
    ];
  return [
    `The ${subject} is recorded, but these amounts could not go to what they were for any more. They are prepayments now:`,
    ...splits.map((split) => `${amount(split)}, ${gone(split)}`),
  ];
}

const nothingMoved = "No money moved, and nothing is on the account.";
const noAnswer = "The card company was asked, and its answer did not arrive.";
function toldOfState(row: Exclude<Row, { is: "save" }>, names: Names): Told {
  const company = companyOf(row);
  const look = `Look for it at ${company}: ${lookFor(row)}.`;
  if (row.is === "recurring")
    return {
      first: notKnown(null),
      lines: [
        `It is a recurring charge. ${noAnswer}`,
        ...(row.of.DetailsUnreadable
          ? [
              "The server can't read the details that it kept of this charge any more. The amount and the time are right.",
            ]
          : []),
        look,
        "Until it is settled, the card is left out of the recurring charges.",
      ],
    };
  if (row.is === "portal")
    return {
      first: row.of.IsDeclined
        ? "The patient tried to pay online, and the card company declined the card."
        : "A payment of the patient portal.",
      lines: [`${company}, number ${row.of.TransactionID}`],
    };
  const one = row.of;
  switch (one.State) {
    case "Prepared":
      return {
        first: "The card company was not asked yet.",
        lines: ["If nobody runs the card, this ends by itself after a while."],
      };
    case "Sent":
      return {
        first: "The card company was asked, and its answer is not here yet.",
        lines: ["Do not run the card again. If the answer doesn't come within a few minutes, this is under To settle."],
      };
    case "Declined":
      return { first: "The card company declined this.", lines: [nothingMoved] };
    case "NotSent":
      return { first: "The card company was never asked.", lines: [nothingMoved] };
    case "NotCharged": {
      const user = names.words.user(one.SettledByUserNum ?? null);
      return { first: "The card was not charged.", lines: user ? [`${user} looked it up at ${company}.`] : [] };
    }
    case "InDoubt":
      return {
        first: notKnown(one.Kind),
        lines: [
          noAnswer,
          look,
          ...(one.ComputerName
            ? [
                `If this computer is on, look at Card Transactions there first, because it may have the answer: ${one.ComputerName}`,
              ]
            : []),
          ...(one.PatNum ? ["Until it is settled, the same amount cannot be run again for this patient."] : []),
        ],
      };
  }
  const where = `${company}: ${lookFor(row)}`;
  if (isToSettle(row)) {
    const [first = "", ...lines] = toDoOf(one, names);
    return { first, lines: [...lines, where] };
  }
  return {
    first: approved(one.Kind),
    lines: [
      ...(one.AccountState === "Unfinished"
        ? ["The server is putting it on the account."]
        : one.VoidedByTransactionNum
          ? ["It was voided later."]
          : one.AccountState === "PaymentDeleted"
            ? ["The payment was deleted, and the charge was kept."]
            : []),
      ...(one.IsPartial ? [`The card company approved less than was asked for: ${dollars(one.Amount ?? 0)}`] : []),
      where,
    ],
  };
}
export function toldOf(row: Row, names: Names): Told {
  if (row.is === "save") return saves.toldOf(row.of, names, { who: whoCell(row, names), when: whenText(row) });
  const told = toldOfState(row, names);
  return row.is === "transaction" ? { ...told, lines: [...told.lines, ...unallocatedOf(row.of, names)] } : told;
}
