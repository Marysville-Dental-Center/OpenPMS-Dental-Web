// SPDX-License-Identifier: AGPL-3.0-or-later
// What Settle asks about a row of Card Transactions: one question and two answers, none chosen beforehand, and what each of them sends.
import type { Operations, Schemas } from "../../../api/types";
import { type Day, shortDate } from "../../../ui/dates";
import { type Cents, dollars, toCents } from "../../../ui/money";
import { momentOf } from "../moments";
import * as rows from "./list";
import * as saves from "./saves";

export interface Answer {
  first: string;
  text: string;
}
export interface Question {
  title: string;
  question: string;
  facts: readonly { name: string; value: string }[];
  first: Answer;
  /** Null: there is only one. */
  second: Answer | null;
  /** The first answer needs the card company's number, the amount, or the payment that it is. */
  hasNumber: boolean;
  hasAmount: boolean;
  hasPayments: boolean;
  /** Asked once more before the second one is sent. */
  askAgain: string | null;
  notSure: string;
}

type Case = "notKnown" | "cardNotKnown" | "notOnAccount" | "inPart" | "toCheck";
export function caseOf(row: rows.Row): Case | null {
  if (!rows.isToSettle(row) || row.is === "save" || row.is === "portal") return null;
  if (row.is === "recurring") return "notKnown";
  if (row.of.State === "InDoubt") return row.of.Kind === "SaveCard" ? "cardNotKnown" : "notKnown";
  if (row.of.AccountState === "NeedsPerson") return "notOnAccount";
  return rows.has(row, "Unfinished") ? "inPart" : "toCheck";
}

type Kind = rows.Transaction["Kind"];
const asked: Partial<Record<Kind, string>> = {
  Refund: "Was the money given back?",
  Void: "Was the charge voided?",
  Authorize: "Is the amount held on the card?",
  Adjust: "Was the amount of the charge changed?",
};
const yes: Partial<Record<Kind, Answer>> = {
  Refund: { first: "It was given back.", text: "The refund goes on the account now." },
  Void: { first: "It was voided.", text: "The void goes on the account now." },
  Authorize: { first: "It is held.", text: "Nothing goes on the account." },
  Adjust: { first: "It was changed.", text: "The payment gets the new amount now." },
};
const no: Partial<Record<Kind, Answer>> = {
  Refund: { first: "It was not given back.", text: "Nothing goes on the account, and the refund can be run again." },
  Void: { first: "It was not voided.", text: "The charge stays on the account." },
  Authorize: { first: "It is not held.", text: "The card can be run again." },
  Adjust: { first: "It was not changed.", text: "The payment stays as it is." },
};
const noun = (kind: Kind | null): string => (kind === "Refund" ? "refund" : kind === "Void" ? "void" : "payment");

function factsOf(row: rows.Row, names: rows.Names, more: readonly { name: string; value: string }[] = []) {
  const join = (...parts: readonly string[]) => parts.filter(Boolean).join(", ");
  return [
    { name: "Patient", value: rows.patientCell(row, names) },
    { name: "Amount", value: join(rows.amountText(row), rows.typeOf(row)) },
    { name: "When", value: join(rows.whenText(row), rows.whoCell(row, names), rows.computerCell(row)) },
    { name: rows.companyOf(row), value: rows.numbersOf(row) },
    ...more,
  ].filter(({ value }) => value !== "");
}

function ofCard(row: Exclude<rows.Row, { is: "save" | "portal" }>, names: rows.Names): Question | null {
  const is = caseOf(row);
  if (is === null) return null;
  const kind = row.is === "transaction" ? row.of.Kind : null;
  const company = rows.companyOf(row);
  const plain = { title: "Settle Card Transaction", hasNumber: false, hasAmount: false, hasPayments: false };
  const none = { ...plain, second: null, askAgain: null, notSure: "" };
  if (is === "notKnown") {
    const isInsurer = row.is === "transaction" && Boolean(row.of.ClaimPaymentCarrier);
    const again =
      kind === "Void"
        ? "The card company shows no void of this charge?"
        : kind === "Refund"
          ? "The card company shows no refund? It can then be run again."
          : "The card company shows no such charge? The card can then be run again.";
    return {
      ...plain,
      question: `${(kind && asked[kind]) ?? "Was this card charged?"} Look it up first at ${company}.`,
      facts: factsOf(
        row,
        names,
        row.is === "recurring" && row.of.DetailsUnreadable
          ? [{ name: "Details", value: "can't be read any more; the amount and the time are right" }]
          : [],
      ),
      first: (kind && yes[kind]) ?? {
        first: "It was charged.",
        text: isInsurer
          ? "The insurance payment itself is entered in its own window."
          : "The payment goes on the account now.",
      },
      second: (kind && no[kind]) ?? {
        first: "It was not charged.",
        text:
          row.is === "recurring"
            ? "Nothing goes on the account, and the card is due again."
            : "Nothing goes on the account, and the card can be run again.",
      },
      hasNumber: true,
      // A recurring charge has its amount.
      hasAmount: row.is !== "recurring",
      askAgain: `${company}: ${rows.amountText(row)}, ${rows.whenText(row)}. ${again}`,
      notSure: "Not sure yet? Close this: it stays in the list.",
    };
  }
  if (row.is !== "transaction") return null;
  const toDo = rows.toDoOf(row.of, names);
  if (is === "cardNotKnown")
    return {
      ...none,
      question: "The card company was asked to store a card, and its answer did not arrive.",
      facts: factsOf(row, names),
      first: {
        first: "Done.",
        text: "The card is not saved with the patient. If it is wanted, add it again in Credit Card Manage.",
      },
    };
  if (is === "notOnAccount")
    return {
      ...none,
      question: `${rows.approved(row.of.Kind)} Is the ${noun(kind)} on the account already?`,
      facts: factsOf(row, names, [{ name: "Note", value: toDo.slice(1).join("\n") }]),
      first: { first: "Yes, it is this one.", text: "Nothing new is entered." },
      second: { first: "No.", text: `Put this ${noun(kind)} on the account now: ${rows.amountText(row)}` },
      hasPayments: true,
    };
  if (is === "inPart")
    return {
      ...none,
      question: "Is the account right now?",
      facts: factsOf(row, names, [{ name: "To do", value: toDo[0] ?? "" }]),
      first: { first: "Yes.", text: "The account was put right by hand, and the server leaves it as it is." },
    };
  return {
    ...none,
    question: "Is this done?",
    facts: factsOf(row, names, [{ name: "To do", value: toDo.join("\n") }]),
    first: { first: "Yes, it is done.", text: "The row leaves To settle." },
  };
}

const same = {
  payment: ["Is it the same payment, or are there two?", "It is the same payment: keep one.", "These are two payments"],
  adjustment: [
    "Is it the same adjustment, or are there two?",
    "It is the same adjustment: keep one.",
    "These are two adjustments",
  ],
  card: ["Is it the same card, or are there two?", "It is the same card: keep one.", "These are two cards"],
  other: ["Is it the same one, or are there two?", "It is the same one: keep one.", "There are two"],
} as const;
function ofSave(save: rows.Save, names: rows.Names): Question {
  const row: rows.Row = { is: "save", of: save };
  const who = rows.whoCell(row, names);
  const base = {
    title: "Settle Unfinished Save",
    hasNumber: false,
    hasAmount: false,
    hasPayments: false,
    askAgain: null,
    notSure: "Not sure yet? Close this: it stays under To settle.",
  };
  const when = { name: "When", value: [rows.whenText(row), who].filter(Boolean).join(", ") };
  const patient = { name: "Patient", value: rows.patientCell(row, names) };
  const facts = (more: readonly { name: string; value: string }[]) => more.filter(({ value }) => value !== "");
  if (save.EnteredSince) {
    const [question, first, second] = same[saves.enteredOf(save.EnteredSince)?.is ?? "other"];
    return {
      ...base,
      question,
      facts: facts([
        patient,
        { name: "Not saved", value: saves.described(save, names) },
        when,
        { name: "Entered since", value: saves.enteredText(save, names) },
      ]),
      first: { first, text: "The account has it already. Nothing new is entered." },
      second: { first: `${second}: record this one too.`, text: "The account then has both." },
    };
  }
  return {
    ...base,
    question: `${saves.whatHappened(save, false)} Finish it?`,
    facts: facts([
      patient,
      { name: saves.typeOf(save), value: saves.described(save, names) },
      when,
      ...(saves.isBegun(save) ? saves.howFar(save).map(({ name, text }) => ({ name, value: text })) : []),
    ]),
    first: {
      first: "Finish it.",
      text: who ? `The server does what is missing, in the name of ${who}.` : "The server does what is missing.",
    },
    second: {
      first: "Leave the account as it is.",
      text: saves.isBegun(save) ? "Somebody has looked at it and put it right by hand." : "Nothing is entered.",
    },
  };
}

/** Null: there is nothing to settle. */
export function questionOf(row: rows.Row, names: rows.Names): Question | null {
  if (row.is === "save") return ofSave(row.of, names);
  return row.is === "portal" ? null : ofCard(row, names);
}

// ---- What is sent --------------------------------------------------------------------------------------------------------------------

export interface Given {
  number: string;
  amount: Cents | null;
  PayNum: number | null;
}
/** What is missing for the first answer. */
export function missingFor(
  { hasNumber, hasAmount, hasPayments }: Question,
  { number, amount, PayNum }: Given,
): string | null {
  if (hasNumber && number.trim() === "") return "Enter the card company's transaction number.";
  if (hasAmount && (amount === null || amount <= 0)) return "Enter the amount.";
  if (hasPayments && PayNum === null)
    return "No payment of this amount is on the account. Enter it there first, without running the card, or choose the other answer.";
  return null;
}

type Settle = Operations["settleCardTransaction"]["Body"];
export type Sending =
  | { to: "card"; CardTransactionNum: number; body: Settle }
  | { to: "recurring"; RecurringChargeNum: number; body: Operations["resolveRecurringChargeInDoubt"]["Body"] }
  | { to: "save"; LedgerSaveNum: number; body: Operations["settleLedgerSave"]["Body"] };
export function sendingOf(row: rows.Row, isFirst: boolean, given: Given): Sending | null {
  if (row.is === "portal") return null;
  if (row.is === "save") {
    // "The same one" closes it, "two" finishes it.
    const isFinish = row.of.EnteredSince ? !isFirst : isFirst;
    return { to: "save", LedgerSaveNum: row.of.LedgerSaveNum, body: { Action: isFinish ? "Finish" : "Close" } };
  }
  const TransactionID = given.number.trim();
  if (row.is === "recurring")
    return {
      to: "recurring",
      RecurringChargeNum: row.of.RecurringChargeNum,
      body: isFirst ? { Outcome: "Charged", TransactionId: TransactionID } : { Outcome: "NotCharged" },
    };
  const card = (body: Settle): Sending => ({ to: "card", CardTransactionNum: row.of.CardTransactionNum, body });
  switch (caseOf(row)) {
    case "notKnown":
      return card(
        isFirst
          ? {
              Action: "Charged",
              TransactionID,
              Amount: (given.amount ?? 0) / 100,
              ...(given.PayNum !== null && { PayNum: given.PayNum }),
            }
          : { Action: "NotCharged" },
      );
    case "cardNotKnown":
      return card({ Action: "NotCharged" });
    case "notOnAccount":
      return card(isFirst ? { Action: "Link", PayNum: given.PayNum ?? 0 } : { Action: "Write" });
    case "inPart":
      return row.of.LedgerSaveNum
        ? { to: "save", LedgerSaveNum: row.of.LedgerSaveNum, body: { Action: "Close" } }
        : null;
    case "toCheck":
      return card({ Action: "Close" });
    default:
      return null;
  }
}

type Payment = Schemas["Payment"];
const daysApart = (one: Day | null | undefined, other: Day): number =>
  one ? Math.abs(Date.parse(one) - Date.parse(other)) : Number.POSITIVE_INFINITY;
/** The payments that this transaction may be: of its amount and of no other card transaction. The server's own guess first, then the nearest day. */
export function paymentsFor(row: rows.Row, payments: readonly Payment[], taken: ReadonlySet<number>): Payment[] {
  if (row.is !== "transaction") return [];
  const amount = Math.abs(rows.amountOf(row) ?? 0);
  const guess = row.of.PossiblePayNum ?? 0;
  const { Kind } = row.of;
  const day = momentOf(rows.startedAt(row))?.day ?? "";
  const fits = ({ PayNum = 0, PayAmt = 0 }: Payment) =>
    PayNum === guess ||
    (!taken.has(PayNum) &&
      Math.abs(toCents(PayAmt)) === amount &&
      // The void of a refund is positive, so there either sign may be.
      (Kind === "Void" || PayAmt < 0 === (Kind === "Refund")));
  return payments
    .filter(fits)
    .toSorted(
      (one, other) =>
        Number(other.PayNum === guess) - Number(one.PayNum === guess) ||
        daysApart(one.PayDate, day) - daysApart(other.PayDate, day) ||
        (other.PayNum ?? 0) - (one.PayNum ?? 0),
    );
}

/** When a recurring charge that was not made is due again. */
export function nextDue(day: Day | null | undefined, today: Day): string {
  if (!day) return "The card is not due again: the recurring charge has stopped, or nothing is owed.";
  return day <= today
    ? "The card is due today: the next run of the recurring charges charges it."
    : `The card is due again on ${shortDate(day)}.`;
}
/** What came of a save that somebody else settled at the same time. */
export function saveSaid(action: "Finish" | "Close", state: rows.Save["State"]): string {
  if (action === "Finish" && state === "Closed")
    return "Somebody else has settled it meanwhile, and nothing more was entered. Look at the account.";
  if (action === "Close" && state === "Finished")
    return "It was finished meanwhile, so it is on the account. Look at the account.";
  return "";
}
export const notFinished = (code: string): string | null =>
  code === "record_changed"
    ? "It can't be finished, because somebody has changed the account since. Put the account right by hand. Then answer: Leave the account as it is."
    : code === "needs_request"
      ? "Only the window that saved it has what is missing, for example a note or a payment plan's schedule. If that window is still open, press Save there. If not, put the account right by hand, and then answer: Leave the account as it is."
      : null;
export const existingText = (payment: Payment): string =>
  `A payment is on the account already: ${shortDate(payment.PayDate)}, ${dollars(payment.PayAmt ?? 0)}. Is it this one?`;
