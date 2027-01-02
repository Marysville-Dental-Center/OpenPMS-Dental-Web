// SPDX-License-Identifier: AGPL-3.0-or-later
// One ERA: its claims, what each is matched with, and which step comes next.
import type { Schemas } from "../../../api/types";
import { shortDate } from "../../../ui/dates";
import { type Cents, showMoney, toCents } from "../../../ui/money";
import { amountText, centsOf, sumOf } from "./amounts";
import { beforeHint, beforeText, restHint, restInClaimHint } from "./before";

export type Era = Schemas["EraEditData"];
export type Message = Schemas["EraMessage"];
export type EraClaim = Schemas["EraClaim"];
export type EraProcedure = Schemas["EraProcedure"];
type Name = Schemas["EraName"];
type Code = Schemas["EraCode"];

export function nameText({ LName, FName, MiddleName, Suffix }: Name): string {
  const last = [LName, Suffix].filter(Boolean).join(" ");
  const first = [FName, MiddleName].filter(Boolean).join(" ");
  return [last, first].filter(Boolean).join(", ");
}

/** What the payer says of a whole claim's adjustments, for a note about it (X835.GetRemarks). */
export const remarksOf = ({ Adjustments }: Pick<EraClaim, "Adjustments">): string =>
  Adjustments.map(({ Group, Reason }) => `${Group.Descript ?? ""} - ${Reason?.Descript ?? ""}`).join("\n");
export const codeText = ({ Code: code, Descript }: Code): string => [code, Descript].filter(Boolean).join(" - ");

export function datesText({ DateServiceFrom: from, DateServiceTo: to }: EraClaim | EraProcedure): string {
  const start = shortDate(from);
  return from && to && to > from ? `${start} to ${shortDate(to)}` : start || shortDate(to);
}

/** What the payer pays, with the minus of a payment that it takes back. */
export function paymentCents(message: Message): Cents | null {
  const cents = centsOf(message, "Amount");
  return cents !== null && !message.IsCredit ? 0 - cents : cents;
}

export interface Balance {
  claims: Cents | null;
  adjustments: Cents | null;
  /** The claims less the provider's adjustments. */
  calculated: Cents | null;
  payment: Cents | null;
  /** Null: an amount of it can't be read. */
  isEven: boolean | null;
}
export function balanceOf(message: Message): Balance {
  const claims = centsOf(message, "ClaimsPaidSum");
  const adjustments = centsOf(message, "ProviderAdjustmentsSum");
  const payment = paymentCents(message);
  const calculated = claims === null || adjustments === null ? null : claims - adjustments;
  return {
    claims,
    adjustments,
    calculated,
    payment,
    isEven: calculated === null || payment === null ? null : calculated === payment,
  };
}

/** The first way to ask the payer. */
export const contactOf = ({ Payer }: Message): string => Payer.Contacts[0]?.Text ?? "";

const columnNames = [
  "Recd",
  "Patient",
  "DateService",
  "Claim Identifier",
  "Payor Control#",
  "Status",
  "ClaimFee",
  "InsPaid",
  "PatPort",
  "Deduct",
  "Writeoff",
  "Subscriber ID",
  "Allowed",
  "Matched Claim",
] as const;
export type Column = (typeof columnNames)[number];
const standard = columnNames.slice(0, 11);

/** As they are set up under Display Fields. Whether a claim is entered, and whose it is, always stand in front. */
export function columnsOf(setUp: readonly string[]): Column[] {
  const known = setUp.filter((name): name is Column => columnNames.some((column) => column === name));
  const chosen = known.length > 0 ? known : standard;
  return [...new Set<Column>([...(chosen.includes("Recd") ? [] : (["Recd"] as const)), ...chosen])].flatMap(
    (column, _, all): Column[] => (column === "Recd" && !all.includes("Patient") ? ["Recd", "Patient"] : [column]),
  );
}

export type Entered = "yes" | "no" | "part" | "maybe" | "detached" | "unmatched";

/** How far a claim of the ERA is, as its row shows it. */
export function enteredOf(claim: EraClaim): Entered {
  if (claim.MatchKind === "Detached") return "detached";
  if (claim.IsEntered) return "yes";
  if (isPartEntered(claim)) return "part";
  if (claim.MayBeEntered) return "maybe";
  return claim.Claim ? "no" : "unmatched";
}

const missing = ({ UnknownAmounts }: EraClaim): boolean => UnknownAmounts.includes("NotEnteredPaid");

/** Some of it is entered, and some isn't. */
export const isPartEntered = (claim: EraClaim): boolean =>
  !claim.IsEntered && (missing(claim) || toCents(claim.NotEnteredPaid) !== 0);

/** The window of the payment enters the rest: it asks whether it is the same payment. Else the claim is opened, as that window would enter all of it. */
const isRestHere = (claim: EraClaim): boolean => isPartEntered(claim) && claim.EnterRestIn === "PaymentWindow";

/** Those with money that isn't entered yet; of the parts of one split claim only the first, as each names the whole amount. */
export const withRest = (claims: readonly EraClaim[]): EraClaim[] =>
  claims.filter(
    (claim, at) =>
      isPartEntered(claim) &&
      !claims.slice(0, at).some((one) => isPartEntered(one) && claim.SplitWith.includes(one.ClpSegmentIndex)),
  );

const detachInstead = "Not entering it? Click Detach Claim.";

/** What staff have to know before they enter a claim that isn't entered whole; empty for nothing. */
export function enteredHint(claim: EraClaim): string {
  if (claim.MatchKind === "Detached" || claim.IsEntered) return "";
  if (missing(claim))
    return `An amount of this payment can't be read and isn't entered yet. Enter it by hand in its procedure's row, on the claim that it is for, also when it is 0. ${detachInstead}`;
  if (isRestHere(claim)) return restHint(amountText(claim, "NotEnteredPaid"));
  if (isPartEntered(claim) && claim.EnterRestIn === "Claim")
    return restInClaimHint(amountText(claim, "NotEnteredPaid"));
  if (isPartEntered(claim))
    return `$${amountText(claim, "NotEnteredPaid")} of this payment isn't entered yet, for a procedure on a claim that was split off. Type it in that claim, not from this ERA. Entered on another claim already? Put this ERA's check number on that insurance payment. ${detachInstead}`;
  if (!claim.MayBeEntered) return "";
  if (claim.PaymentBefore) return beforeHint(claim.PaymentBefore);
  return centsOf(claim, "Paid") === null
    ? "The amount of this payment can't be read. If the claim has this payment, enter the ERA's check number in the insurance payment. If not, enter it from this ERA, also when it is 0."
    : "The claim has a payment that was not entered from this ERA. If it is this one, enter the ERA's check number in the insurance payment.";
}

export interface Steps {
  entered: number;
  toEnter: number;
  unmatched: number;
  detached: number;
}
export function stepsOf(claims: readonly EraClaim[]): Steps {
  const count = (...which: Entered[]): number => claims.filter((claim) => which.includes(enteredOf(claim))).length;
  return {
    entered: count("yes"),
    toEnter: count("no", "part", "maybe"),
    unmatched: count("unmatched"),
    detached: count("detached"),
  };
}
/** "3 received, 4 to enter, 1 without a match" */
export const stepsText = ({ entered, toEnter, unmatched, detached }: Steps): string =>
  [
    entered && `${entered} received`,
    toEnter && `${toEnter} to enter`,
    unmatched && `${unmatched} without a match`,
    detached && `${detached} detached`,
  ]
    .filter(Boolean)
    .join(", ");

/** A claim keeps its place while the page is open, also when the ERA was read anew. */
export function inOrder(claims: readonly EraClaim[], before: readonly number[]): EraClaim[] {
  const placeOf = ({ ClpSegmentIndex }: EraClaim): number => {
    const at = before.indexOf(ClpSegmentIndex);
    return at < 0 ? before.length : at;
  };
  return claims.toSorted((a, b) => placeOf(a) - placeOf(b));
}

/** The next one to enter, from the one just entered on and then from the top. */
export function nextToEnter(claims: readonly EraClaim[], after: number): EraClaim | undefined {
  const at = claims.findIndex(({ ClpSegmentIndex }) => ClpSegmentIndex === after);
  return [...claims.slice(at + 1), ...claims.slice(0, Math.max(at, 0))].find((claim) =>
    ["no", "part", "maybe", "unmatched"].includes(enteredOf(claim)),
  );
}

/** The parts that the payer made of one claim of ours are entered together. */
export const togetherWith = (claims: readonly EraClaim[], claim: EraClaim): EraClaim[] =>
  claims.filter(
    (other) =>
      other.ClpSegmentIndex === claim.ClpSegmentIndex ||
      (claim.SplitWith.includes(other.ClpSegmentIndex) && other.MatchKind !== "Detached"),
  );

/**
 * What is stored when a claim is worked with, one call each, until one is refused. A claim picked by hand also takes the number that the payer
 * sent back as ours.
 */
export function attachesOf(
  claims: readonly EraClaim[],
  claim: EraClaim,
  claimNum: number,
  isPicked: boolean,
): { ClpSegmentIndex: number; ClaimNum: number; ClaimIdentifier?: string }[] {
  const number = claim.ControlNumber;
  return togetherWith(claims, claim)
    .filter(({ MatchKind, Claim }) => isPicked || MatchKind !== "Attached" || Claim?.ClaimNum !== claimNum)
    .map(({ ClpSegmentIndex }) => ({
      ClpSegmentIndex,
      ClaimNum: claimNum,
      ...(isPicked &&
        ClpSegmentIndex === claim.ClpSegmentIndex &&
        number !== "" &&
        number !== "0" && { ClaimIdentifier: number }),
    }));
}

export const namesDiffer =
  "A matching claim was found, but the patient name the carrier sent does not match the patient on the claim.";

/** What Enter does on a claim. */
export function openingOf(claim: EraClaim): "pick" | "claim" | "payment" {
  if (claim.MatchKind === "Detached" || !claim.Claim) return "pick";
  return claim.IsEntered || (isPartEntered(claim) && !isRestHere(claim)) ? "claim" : "payment";
}

export type Ask<T> = { refused: string } | { chosen: T[]; question: string };

/** Detach takes the marked claims off at once, whatever is done on the page afterwards. A claim without a match can be set aside with it too. */
export function detachOf(marked: readonly EraClaim[]): Ask<EraClaim> {
  const chosen = marked.filter(({ MatchKind }) => MatchKind !== "Detached");
  if (marked.length === 0) return { refused: "Please select a claim from the claims paid grid and try again." };
  if (chosen.length === 0) return { refused: "Detached already." };
  const received = chosen.some(({ MatchKind, Claim }) => MatchKind === "Attached" && Claim?.ClaimStatus === "R");
  const question = [
    ...(received
      ? [
          "You have selected some claims which are already received. Detaching these will not reverse any payment information.",
        ]
      : []),
    ...(chosen.length > 1 ? ["All selected claims will be detached from this ERA at once."] : []),
  ].join("\n");
  return { chosen, question };
}

/** Find Claim Matches looks again for claims that aren't attached. The API has to be told of those that somebody detached. */
export function findAgainOf(marked: readonly EraClaim[]): Ask<number> {
  if (marked.length === 0) return { refused: "Select at least one manually detached row and try again." };
  if (marked.some(({ MatchKind }) => MatchKind === "Attached"))
    return { refused: "Only manually detached rows can be selected." };
  const chosen = marked
    .filter(({ MatchKind }) => MatchKind === "Detached")
    .map(({ ClpSegmentIndex }) => ClpSegmentIndex);
  return { chosen, question: "" };
}

/** Of those looked for, what was found and is to be stored. */
export const foundAgain = (claims: readonly EraClaim[], asked: readonly number[]): { claim: EraClaim; num: number }[] =>
  claims.flatMap((claim) =>
    asked.includes(claim.ClpSegmentIndex) && claim.MatchKind === "Found" && claim.Claim
      ? [{ claim, num: claim.Claim.ClaimNum }]
      : [],
  );

/** How much of what the payer's message says isn't on the claim, though it counts as entered. Null: nothing, or it can't be told. */
export function notOnClaim(
  claims: readonly EraClaim[],
  claim: EraClaim,
): { paid: Cents; has: Cents; missing: Cents } | null {
  if (!claim.IsEntered || !claim.Sums || claim.MatchKind === "Detached" || claim.IsPreauth || claim.IsReversal)
    return null;
  const paid = sumOf(togetherWith(claims, claim), "Paid");
  const has = toCents(claim.Sums.InsPayAmt);
  return paid !== null && has < paid ? { paid, has, missing: paid - has } : null;
}

/**
 * What insurance has paid on a claim on which this payment isn't entered. The server says "No" of it also when somebody typed the payer's paper with the
 * number of this check. Null: nothing. A later server says it itself (`PaymentBefore`), and "Look".
 */
export function onClaimBefore(claim: EraClaim): Cents | null {
  if (claim.PaymentBefore !== undefined) return null;
  if (!["no", "maybe"].includes(enteredOf(claim)) || claim.IsPreauth || claim.IsReversal) return null;
  return toCents(claim.Sums?.InsPayAmt ?? 0) || null;
}

/** A line for each claim at which somebody has to look, and one for the parts that the payer made of it. */
export const linesToLook = (claims: readonly EraClaim[]): string[] =>
  claims.flatMap((claim) => {
    if (togetherWith(claims, claim)[0]?.ClpSegmentIndex !== claim.ClpSegmentIndex) return [];
    if (claim.PaymentBefore && enteredOf(claim) === "maybe")
      return [`${nameText(claim.Patient)}: ${beforeText(claim.PaymentBefore)}`];
    const before = onClaimBefore(claim);
    if (before !== null) {
      const paid = sumOf(togetherWith(claims, claim), "Paid");
      const message = paid === null ? "" : ` The payer's message says ${showMoney(paid)}.`;
      // Whether it is this payment nobody knows here: also what the server counts as another one may be this, typed by hand.
      return [
        `${nameText(claim.Patient)}: ${showMoney(before)} was entered on this claim already.${message} It may be this payment.`,
      ];
    }
    const gap = notOnClaim(claims, claim);
    if (!gap) return [];
    const amounts = `The payer's message says ${showMoney(gap.paid)}, the claim has ${showMoney(gap.has)}.`;
    return [`${nameText(claim.Patient)}: ${showMoney(gap.missing)} not on this claim. ${amounts}`];
  });

/**
 * What a person reads before an ERA is finalized on which claims are still to be entered: the server allows it where they are received. Nothing when all
 * are entered. How much is missing is said only where no earlier payment stands on the claim, as that one may be another ERA's.
 */
export function stillToEnter(claims: readonly EraClaim[]): string[] {
  const left = claims.filter((claim) => ["no", "part", "maybe"].includes(enteredOf(claim)));
  if (left.length === 0) return [];
  const lines = left.flatMap((claim) => {
    if (togetherWith(claims, claim)[0]?.ClpSegmentIndex !== claim.ClpSegmentIndex || !claim.Sums) return [];
    const paid = sumOf(togetherWith(claims, claim), "Paid");
    const has = toCents(claim.Sums.InsPayAmt);
    if (paid === null || has === paid) return [];
    const missing = has < paid && !claim.IsSupplemental ? `${showMoney(paid - has)} not on this claim. ` : "";
    return [
      `${nameText(claim.Patient)}: ${missing}The payer's message says ${showMoney(paid)}, the claim has ${showMoney(has)}.`,
    ];
  });
  return [left.length === 1 ? "1 claim is still to enter." : `${left.length} claims are still to enter.`, ...lines];
}

/** A later server finds out itself whether all is on payments already (`AllOnPayments`): then the claims needn't be read for it. */
export const saysAllOnPayments = ({ MayBeFinished }: Era): boolean => MayBeFinished !== undefined;
export const nothingToFinalize = "What was entered is on a payment already; there is nothing to finalize.";

/** Why a button of the page is off, or null. */
export function autoProcessOff({ AutoProcessRefusal }: Era): string | null {
  if (AutoProcessRefusal === "Status")
    return "Only ERAs with a status of Unprocessed, Partial, or NotFinalized can be processed automatically.";
  return AutoProcessRefusal ? "Something of this ERA can't be read, so its claims have to be entered by hand." : null;
}

/**
 * The status says only that each claim has a row on some insurance payment, which may be one of an earlier check, and nothing of this ERA's own rows. So
 * it closes nothing: whether everything that was entered is on a payment is read from the claims.
 */
export const countsAsFinalized = ({ Summary }: Era): boolean =>
  Summary?.Status === "Finalized" || Summary?.Status === "FinalizedSomeDetached";
export const mayBeFinalized =
  "This ERA counts as finalized, as each of its claims is on an insurance payment. That can be this ERA's own, or an earlier check's. A new payment gets this ERA's number and takes all that is on none yet. Choose Yes if that was entered from this ERA, and No if somebody typed it from another check.";

/** Each claim is entered or detached first. */
export function finalizeOff({ BatchRefusal, Message }: Era): string | null {
  if (BatchRefusal === "NoPayment") return "Every claim is detached or a preauthorization, so there is no payment.";
  if (BatchRefusal === "ClaimsNotReceived") {
    const { toEnter, unmatched } = stepsOf(Message?.Claims ?? []);
    const text = stepsText({ entered: 0, toEnter, unmatched, detached: 0 });
    return `Enter or detach each claim first${text && `: ${text}`}.`;
  }
  if (BatchRefusal === "AllOnPayments") return nothingToFinalize;
  return BatchRefusal ? "A claim has a procedure whose payment isn't entered yet." : null;
}

export const deleteOff = ({ DeleteRefusal }: Era): string | null =>
  DeleteRefusal
    ? "You cannot delete an ERA with received claims attached. Manually change status of attached claims before trying again."
    : null;

/** Whose account is made new when the page closes, where the practice wants that. */
export const patientsOf = (claims: readonly EraClaim[]): number[] => [
  ...new Set(claims.flatMap(({ Claim }) => (Claim ? [Claim.PatNum] : []))),
];

const groupSums = ["PR", "CO", "PI"] as const;
export interface Procedure {
  patient: Cents | null;
  contract: Cents | null;
  payer: Cents | null;
  other: Cents | null;
  /** The fee less all of them. */
  calculated: Cents | null;
}
/** How the fee of a procedure becomes what the payer pays. */
export function procedureSums(procedure: EraProcedure): Procedure {
  const ofGroup = (...codes: string[]) =>
    sumOf(
      procedure.Adjustments.filter(({ Group }) => codes.includes(Group.Code)),
      "Amount",
    );
  const rest = procedure.Adjustments.filter(({ Group }) => !groupSums.some((code) => code === Group.Code));
  const fee = centsOf(procedure, "Fee");
  const all = sumOf(procedure.Adjustments, "Amount");
  return {
    patient: ofGroup("PR"),
    contract: ofGroup("CO"),
    payer: ofGroup("PI"),
    other: sumOf(rest, "Amount"),
    calculated: fee === null || all === null ? null : fee - all,
  };
}

/** The same for a claim: its own adjustments and those of its procedures. */
export function claimCalculated(claim: EraClaim): Cents | null {
  const fee = centsOf(claim, "Fee");
  const all = sumOf([...claim.Adjustments, ...claim.Procedures.flatMap(({ Adjustments }) => Adjustments)], "Amount");
  return fee === null || all === null ? null : fee - all;
}

export const totalText = (
  claims: readonly EraClaim[],
  name: "Fee" | "Paid" | "PatientPortion" | "Deductible" | "Writeoff",
): string => showMoney(sumOf(claims, name));

/** The lines that end a file. Where one is missing the file came without its end, which is said also when it leaves nothing to a person. */
const ends = ["SE", "GE", "IEA"];
/** What can't be read in the message or isn't there, in the server's sentences, each once. */
export const unreadOf = ({ Unreadable }: Pick<Message, "Unreadable">): readonly string[] => [
  ...new Set(
    Unreadable.filter(({ Leaves, Place }) => Leaves !== "Nothing" || ends.includes(Place)).map(({ Words }) => Words),
  ),
];
