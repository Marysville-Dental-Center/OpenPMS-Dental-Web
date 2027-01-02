// SPDX-License-Identifier: AGPL-3.0-or-later
// Charging a card: which ways there are, what the server is asked, and what its answer says. The server sends it to the card company, never the
// page: nobody types a card number here, and the page is given none. What the server can't send yet isn't offered.

import type { Operations, Schemas } from "../../../api/types";
import type { Now } from "../../../app/clock";
import { hasFeature } from "../../../app/picking/server";
import type { Day } from "../../../ui/dates";
import { type Cents, toDollars } from "../../../ui/money";
import type { Lists } from "../lists";
import { cents, currency, date } from "../words";
import { cardText, expiryText, isBank, type SavedCard, shownCards } from "./cards";

export type Transaction = Schemas["CardTransaction"];
export type Source = Schemas["CardTransactionSource"];
type Start = Operations["startCardTransaction"]["Body"];
type Parts = Schemas["SystemCapabilities"]["Parts"];
type Terminal = Schemas["PayTerminal"];

const path = "/cardtransactions";
/** The card companies whose transactions the server sends. Without the feature for waiting neither a terminal nor a page is possible. */
export interface Served {
  sources: ReadonlySet<Source>;
  waits: boolean;
  signs: boolean;
}
const all: readonly Source[] = [
  "XWeb",
  "PaySimple",
  "PaySimpleACH",
  "PayConnect",
  "MeetInTheCloudTerminal",
  "EdgeExpressCNP",
];
/** One switch is for the cards and the bank accounts of PaySimple. */
const switchOf = (source: Source) => (source === "PaySimpleACH" ? "PaySimple" : source);
export const servedBy = (parts: Parts): Served => ({
  sources: new Set(
    hasFeature(parts, path, "CardCallsByServer")
      ? all.filter((one) => hasFeature(parts, path, `CardCallsByServer.${switchOf(one)}`))
      : [],
  ),
  waits: hasFeature(parts, path, "CardWaitsByServer"),
  signs: hasFeature(parts, path, "SignedByServer"),
});

export const companyNames: Readonly<Record<Source, string>> = {
  XServer: "X-Charge",
  XWeb: "X-Web",
  PayConnect: "PayConnect",
  PaySimple: "PaySimple",
  PaySimpleACH: "PaySimple",
  EdgeExpressRCM: "Global Payments V1",
  EdgeExpressCNP: "Global Payments V1",
  MeetInTheCloudTerminal: "Global Payments V2",
  CareCredit: "CareCredit",
};

/** How a card is charged: what `startCardTransaction` has to know of it. */
export interface Way {
  key: string;
  kind: "terminal" | "saved" | "page";
  Source: Source;
  text: string;
  about: string;
  TerminalID?: string;
  CreditCardNum?: number;
}

/** By which company a saved card is charged: the first one that has it and that the server can ask. */
function sourceOf(card: SavedCard, { sources, waits }: Served): Source | undefined {
  const has = (company: NonNullable<SavedCard["TokensFor"]>[number]) => card.TokensFor?.includes(company) === true;
  const ways: readonly (Source | false)[] = [
    has("PaySimple") && (isBank(card) ? "PaySimpleACH" : "PaySimple"),
    has("PayConnect") && "PayConnect",
    has("GlobalPaymentsV2") && "MeetInTheCloudTerminal",
    waits && has("GlobalPaymentsV1") && "EdgeExpressCNP",
  ];
  return ways.find((one): one is Source => one !== false && sources.has(one));
}

/** In the order of the panel: terminals, saved cards, the card company's own page. */
export function waysOf({
  served,
  terminals,
  cards,
  lists,
  ClinicNum,
}: {
  served: Served;
  terminals: readonly Terminal[];
  cards: readonly SavedCard[];
  lists: Lists;
  ClinicNum: number;
}): readonly Way[] {
  const { sources, waits } = served;
  const isInUse = (name: string) => lists.find("Programs", "ProgName", name)?.Enabled === true;
  const atTerminal = terminals.flatMap((one): Way[] => {
    const Source = one.CCIntegration === "MeetInTheCloud" ? "MeetInTheCloudTerminal" : "PayConnect";
    // With clinics it is a terminal of just that clinic; without, one of the practice.
    const isHere = (one.ClinicNum ?? 0) === (lists.hasClinics ? ClinicNum : 0);
    if (!waits || !sources.has(Source) || !isHere || !one.TerminalID) return [];
    const text = one.Name || one.TerminalID;
    return [
      { key: `terminal ${one.PayTerminalNum}`, kind: "terminal", Source, text, about: "", TerminalID: one.TerminalID },
    ];
  });
  const saved = shownCards(cards).flatMap((card): Way[] => {
    const Source = sourceOf(card, served);
    if (!Source) return [];
    const text = [cardText(card), expiryText(card.CCExpiration)].filter(Boolean).join(", ");
    const about = isBank(card) ? "Bank account" : companyNames[Source];
    return [
      { key: `card ${card.CreditCardNum}`, kind: "saved", Source, text, about, CreditCardNum: card.CreditCardNum },
    ];
  });
  const pages: readonly (readonly [Source, string])[] = [
    ["PayConnect", "PayConnect"],
    ["EdgeExpressCNP", "EdgeExpress"],
  ];
  const onPage = pages
    .filter(([source, program]) => waits && sources.has(source) && isInUse(program))
    .map(([Source]): Way => ({ key: `page ${Source}`, kind: "page", Source, text: companyNames[Source], about: "" }));
  return [...atTerminal, ...saved, ...onPage];
}

// ---- What is sent --------------------------------------------------------------------------------------------------------------------------

/** What every transaction says of this page: the server runs it, and the page waits for it. */
const own = ({ waits }: Served, ComputerName: string) => ({
  ComputerName,
  CanRun: true,
  ...(waits && { CanWait: true }),
});

export type Draft = Schemas["PaymentDraft"];
/**
 * Of a payment as Save would send it. A payment by card has no check number, and the type of the card company's setup, unless the practice
 * wants somebody to choose it. An account that was chosen is one of the type on the page: it goes along only when the company's type is the same one.
 */
export function draftOf(
  body: Schemas["PaymentSave"],
  { hasChosenType = false, typeOfCompany }: { hasChosenType?: boolean; typeOfCompany?: number | undefined } = {},
): Draft {
  const { PayNum, PatNum, PayDate, PayType, ClinicNum, Splits, PayNote, IsFromCollections } = body;
  const { DepositAccountNum, IsRecurringCharge, CreditCardNum, RecurringChargeDate } = body;
  return {
    ...(PayNum && { PayNum }),
    PatNum,
    PayDate,
    ...(hasChosenType && PayType && { PayType }),
    ClinicNum: ClinicNum ?? null,
    Splits,
    // A stored payment has its note.
    ...(PayNote && !PayNum && { PayNote }),
    ...(IsFromCollections && { IsFromCollections }),
    ...(DepositAccountNum &&
      (hasChosenType || typeOfCompany === undefined || typeOfCompany === PayType) && { DepositAccountNum }),
    ...(IsRecurringCharge && { IsRecurringCharge, CreditCardNum, RecurringChargeDate }),
  } as Draft;
}
export const saleBody = (
  way: Way,
  {
    draft,
    amount,
    served,
    ComputerName,
    savesCard,
  }: { draft: Draft; amount: Cents; served: Served; ComputerName: string; savesCard: boolean },
): Start => ({
  Kind: "Sale",
  Source: way.Source,
  ClinicNum: draft.ClinicNum ?? 0,
  PatNum: draft.PatNum,
  Amount: toDollars(amount),
  Payment: draft,
  ...(way.TerminalID && { TerminalID: way.TerminalID }),
  ...(way.CreditCardNum && { CreditCardNum: way.CreditCardNum }),
  ...(savesCard && way.kind !== "saved" && { SaveCardChosen: true }),
  ...own(served, ComputerName),
});

/** The card of an insurer: no patient pays, and the insurance payment is saved by whoever enters it. */
export const insurerBody = (
  way: Way,
  {
    ClinicNum,
    carrier,
    day,
    amount,
    served,
    ComputerName,
  }: { ClinicNum: number; carrier: string; day: Day; amount: Cents; served: Served; ComputerName: string },
): Start => ({
  Kind: "Sale",
  Source: way.Source,
  ClinicNum,
  PatNum: null,
  Amount: toDollars(amount),
  ClaimPaymentCarrier: carrier,
  PayDate: day,
  ...(way.TerminalID && { TerminalID: way.TerminalID }),
  ...own(served, ComputerName),
});

/** What a return or a void undoes: the charge that a stored payment has. */
export interface Original {
  PatNum: number;
  ClinicNum: number;
  Source: Source;
  amount: Cents;
  OriginalTransactionNum?: number;
  OriginalPayNum?: number;
  /** X-Web's own number, of a payment in the patient portal. */
  OriginalTransactionID?: string;
}
const moneyKinds: ReadonlySet<Transaction["Kind"]> = new Set<Transaction["Kind"]>(["Sale", "Force", "DebitSale"]);
/** The charge itself, or for a payment from before there were card transactions the payment. */
export function originalOf({
  Payment: stored,
  CardTransactions,
}: Pick<Schemas["PaymentEditWindow"], "Payment" | "CardTransactions">): Original | undefined {
  if (!stored?.PayNum || !stored.PatNum || (stored.PayAmt ?? 0) <= 0) return undefined;
  const { PatNum, PayNum, PaymentSource } = stored;
  const known = { PatNum, ClinicNum: stored.ClinicNum ?? 0 };
  const charge = CardTransactions.find(
    (one) => one.State === "Approved" && moneyKinds.has(one.Kind) && !one.VoidedByTransactionNum,
  );
  if (charge)
    return {
      ...known,
      ClinicNum: charge.ClinicNum,
      Source: charge.Source,
      amount: cents(charge.AmountApproved ?? charge.Amount),
      OriginalTransactionNum: charge.CardTransactionNum,
    };
  if (CardTransactions.length > 0 || !PaymentSource || !(PaymentSource in companyNames)) return undefined;
  return { ...known, Source: PaymentSource as Source, amount: cents(stored.PayAmt), OriginalPayNum: PayNum };
}
/** PaySimple gives back the whole payment, whatever it is asked for. */
export const isWholeOnly = ({ Source }: Original): boolean => switchOf(Source) === "PaySimple";

export const undoBody = (
  Kind: "Refund" | "Void",
  { PatNum, ClinicNum, Source, OriginalTransactionNum, OriginalPayNum, OriginalTransactionID, amount: whole }: Original,
  { amount, served, ComputerName, note }: { amount: Cents; served: Served; ComputerName: string; note: string },
): Start => ({
  Kind,
  Source,
  ClinicNum,
  PatNum,
  Amount: toDollars(Kind === "Void" ? whole : amount),
  ...(OriginalTransactionNum
    ? { OriginalTransactionNum }
    : OriginalPayNum || !OriginalTransactionID
      ? { OriginalPayNum: OriginalPayNum ?? null }
      : {}),
  ...(OriginalTransactionID && { OriginalTransactionID }),
  ...(note && { PayNote: note }),
  ...own(served, ComputerName),
});
/** A card that is stored for later charges, on the company's page. Nothing is charged. */
export const keepCardBody = (PatNum: number, ClinicNum: number, served: Served, ComputerName: string): Start => ({
  Kind: "SaveCard",
  Source: "EdgeExpressCNP",
  ClinicNum,
  PatNum,
  ...own(served, ComputerName),
});

// ---- What became of it ---------------------------------------------------------------------------------------------------------------------

/** Nothing more happens by itself. An approval whose payment is still being written isn't at its end. */
export const isAtEnd = ({ State, AccountState }: Transaction): boolean =>
  State === "Approved" ? AccountState !== "Unfinished" : State !== "Sent" && State !== "Prepared";

/** Only a person can end it: nobody knows whether the card was charged, or it was, and its payment isn't entered by itself. */
export const waitsForPerson = ({ State, AccountState }: Transaction): boolean =>
  State === "InDoubt" || (State === "Approved" && AccountState === "NeedsPerson");
/** `useInPractice`: the server writes the times of its card transactions in UTC. */
export type InPractice = (moment: string) => Now;

/** Not settled: until it is, no card is charged again for the same. */
export const isOpen = (one: Transaction): boolean => !isAtEnd(one) || waitsForPerson(one);

/**
 * Why no card of this patient is run, voided or refunded now: an approval that is on no payment yet (`listOpenCardApprovals`). One that was
 * voided since is none.
 */
export function openApproval(all: readonly Transaction[], inPractice: InPractice): string | undefined {
  const one = all.find(({ Kind, VoidedByTransactionNum }) => !VoidedByTransactionNum || Kind === "Void");
  if (!one) return undefined;
  const what = `On ${date(inPractice(one.DateTimeResult ?? one.DateTimeStarted).day)} a card of this patient was approved for ${currency(cents(one.AmountApproved ?? one.Amount))}, and that is on no payment yet.`;
  return one.AccountState === "Unfinished"
    ? `${what} The server is putting it on the account: try again in a minute. No card was run.`
    : `${what} Settle it in Card Transactions in Billing first. No card was run.`;
}

/** The company's page is open, or was: nothing else shows when its address didn't arrive. */
export const isOnPage = ({ Page, Progress }: Transaction): boolean => Boolean(Page) || Progress === "PageOpen";

const inList = "Look at Card Transactions in Billing.";
const reasons: Readonly<Partial<Record<NonNullable<Transaction["ResultCode"]>, string>>> = {
  Declined: "The card was declined.",
  KeyRefused: "The card company refused the practice's key. Nothing was charged.",
  NothingSent: "The card company could not be reached. Nothing was charged.",
  OriginalUnknown: "The card company doesn't know the original charge.",
  VoidTooLate: "It can't be voided any more. Use Return.",
  Duplicate: "The card company refused it, as there was one of the same amount on this card shortly before.",
  Cancelled: "It was canceled. Nothing was charged.",
  TerminalRefused: "The terminal refused it. Nothing was charged.",
  NotFound: "The card company knows of no payment. Nothing was charged.",
};
export interface Outcome {
  kind: "good" | "warning" | "danger";
  title: string;
  text: string;
}
/** At its end, in words. `asked`: what was to be charged. */
export function outcomeOf(one: Transaction, asked: Cents): Outcome {
  const { State, Kind, AccountState, ActionReasons = [], ResultCode, ResultText } = one;
  const words = ResultText ? ` ${companyNames[one.Source]}: ${ResultText}` : "";
  if (State === "Approved") {
    const approved = cents(one.AmountApproved ?? one.Amount);
    const text = [
      one.CardLast4 && `•••• ${one.CardLast4}`,
      one.AuthCode && `approval ${one.AuthCode}`,
      one.MerchantFee && `surcharge ${currency(cents(one.MerchantFee))}`,
    ]
      .filter(Boolean)
      .join(" · ");
    if (one.IsPartial && approved < asked)
      return {
        kind: "warning",
        title: `Approved for only ${currency(approved)} of ${currency(asked)}`,
        text: `The splits were cut to it. ${text}`,
      };
    if (AccountState === "NeedsPerson" || ActionReasons.length > 0)
      return { kind: "warning", title: "Approved, but somebody has to look at it", text: inList };
    const title = Kind === "Void" ? "Voided" : Kind === "SaveCard" ? "The card is saved" : "Approved";
    return { kind: "good", title, text };
  }
  if (State === "InDoubt")
    return {
      kind: "danger",
      title: "Nobody knows whether the card was charged",
      text: `Don't charge it again before that is known. ${inList}${words}`,
    };
  const why = (ResultCode && reasons[ResultCode]) || (State === "Declined" ? reasons.Declined : "Nothing was charged.");
  return { kind: "danger", title: State === "Declined" ? "Declined" : "Not charged", text: `${why}${words}` };
}

const minute = 60_000;
/** How long a page waits from the sending on. After that the list of card transactions tells the end. */
export function longestWait({ DateTimeSent, DateTimeWaitEnds }: Transaction): number {
  const sent = Date.parse(DateTimeSent ?? "");
  const ends = Date.parse(DateTimeWaitEnds ?? "");
  return Number.isNaN(sent) || Number.isNaN(ends) ? 4 * minute : ends - sent + 2 * minute;
}
