// SPDX-License-Identifier: AGPL-3.0-or-later
// Claims that were sent and are not at their payer yet: held for the practice's word, failed, or waiting to be mailed.
import type { Schemas } from "../../../api/types";
import { type Moment, momentOf, momentText } from "../moments";

export type Delivery = Schemas["ClearinghouseDelivery"];
export type Part = Schemas["ClearinghouseDeliveryPart"];
export type Mailing = Schemas["ClearinghouseMailing"];
export type Payer = Schemas["ClearinghousePayer"];
export type Channel = Schemas["ClearinghouseChannel"];

/** The views of the page, in their order. */
export const views = ["All", "Held", "To mail", "Failed", "Waiting for Seat"] as const;
export type View = (typeof views)[number];

/** How it goes: each way once, in the order of its parts. */
export const waysOf = ({ Parts }: Delivery): Channel[] => [...new Set(Parts.map((part) => part.Channel))];

const classWords: Readonly<Record<Schemas["ClearinghouseFailureClass"], string>> = {
  SiteDown: "The payer's site was down.",
  WorkflowFault: "The server could not work the payer's site.",
  WorkerFault: "The server's sender failed.",
  Undecided: "The server is checking the payer's site.",
  NeedsPerson: "The site needs a person (a sign-in, a code or its terms).",
  PayerRefused: "The payer refused it: correct it and send it again.",
  MayBeWithPayer: "It may be with the payer.",
};
const waitingWords: Readonly<Record<string, string>> = {
  Site: "Goes again by itself when the site is back.",
  WorkflowFix: "Goes again by itself once that is fixed.",
  WorkerRestart: "Goes again by itself after a restart.",
  Attachments: "Goes by itself once its attachments are completed.",
};

/** The part that the row speaks of. */
export const reasonPart = ({ Parts }: Delivery): Part | undefined =>
  Parts.find(({ State }) => State === "Failed") ??
  Parts.find(({ State, WaitingFor }) => State === "Held" && WaitingFor === "Attachments");

const isLookedFor = ({ State, WaitingFor, RecentClaimsCheck }: Part): boolean =>
  State === "Failed" && (WaitingFor === "RecentClaimsCheck" || RecentClaimsCheck?.State === "Waiting");

/** The server says so, or doesn't say, or looked for it on the payer's site and didn't find it. */
export const mayBeWithPayer = (part: Part): boolean =>
  part.State === "Failed" &&
  (part.MayBeWithPayer !== false ||
    isLookedFor(part) ||
    (!!part.RecentClaimsCheck && part.RecentClaimsCheck.State !== "Found"));

/** The days from the send to the last look. 0 when that isn't known. */
function daysLooked({ RecentClaimsCheck, DateTimeSent }: Part): number {
  const last = RecentClaimsCheck?.DateTimeChecked ?? RecentClaimsCheck?.DateTimeDue;
  if (!last || !DateTimeSent) return 0;
  return Math.max(0, Math.round((Date.parse(last) - Date.parse(DateTimeSent)) / 86_400_000));
}

type Zoned = (at: number) => Moment;

/** What staff must know before a claim goes a second time. Nothing when the payer surely doesn't have it. */
export function withPayerText(parts: readonly Part[], zoned?: Zoned): string {
  const unsure = parts.filter(mayBeWithPayer);
  if (unsure.length === 0) return "";
  const first = "This claim may already be with the payer.";
  const askPayer = "Ask the payer before you send it again.";
  const looked = unsure.find(isLookedFor);
  if (looked) {
    const next = momentText(momentOf(looked.RecentClaimsCheck?.DateTimeDue, zoned));
    const when = next && ` The next look is ${next}.`;
    return `${first} Don't send it again. It is being looked for on the payer's site.${when}`;
  }
  const notFound = unsure.find(({ RecentClaimsCheck }) => RecentClaimsCheck?.State === "NotFound");
  if (!notFound) return `${first} ${askPayer}`;
  const days = daysLooked(notFound);
  return `${first} Not found on the payer's site${days < 2 ? "" : ` in ${days} days`}. ${askPayer}`;
}

/** The reason in the row and at the top of the panel. */
export function reasonText(delivery: Delivery, zoned?: Zoned): string {
  const part = reasonPart(delivery);
  const unsure = withPayerText(delivery.Parts, zoned);
  const kind = part?.FailureClass;
  return [
    unsure,
    kind && !(kind === "MayBeWithPayer" && unsure) ? (classWords[kind] ?? "") : "",
    waitingWords[part?.WaitingFor ?? ""] ?? "",
    (part?.FailReason ?? delivery.FailReason ?? "").trim(),
  ]
    .filter(Boolean)
    .join(" ");
}

/** The newest delivery of a claim counts: an older one that failed was sent again since. */
export function wasSentAgain(delivery: Delivery, latest: readonly Delivery[]): boolean {
  return latest.some(
    (one) =>
      one.DeliveryNum > delivery.DeliveryNum &&
      (delivery.ClaimNum ? one.ClaimNum === delivery.ClaimNum : one.ClaimIdentifier === delivery.ClaimIdentifier),
  );
}

/** Why the payer gets no claims by fax now, or nothing when it does. */
export function faxBlocked(payer: Payer | undefined): string | undefined {
  const fax = payer?.Channels.find((one) => one.Channel === "Fax" && one.Transactions.includes("Claims837"));
  if (!fax) return "This payer has no fax channel for claims.";
  return fax.State === "Ok" ? undefined : fax.StateDetail?.trim() || "The payer's fax channel cannot take claims now.";
}

export const canSend = ({ Parts }: Delivery): boolean => Parts.some(({ State }) => State === "Held");
export const notWaiting = "This claim is not waiting to be sent.";
export const sentWords = (way?: "Mail" | "Fax"): string =>
  way === "Mail"
    ? "The claim will be printed with the day's mailings."
    : way === "Fax"
      ? "The claim is being faxed to the payer."
      : "The claim is being sent.";

const contentWords: Readonly<Record<string, string>> = { Claim: "Claim", Narrative: "Narrative", Images: "Images" };
/** "Part 1 (Claim): Electronic, Failed, attempts: 2" */
export function partText({ PartNum, Contents, Channel, State, Attempts }: Part): string {
  const contents = Contents.map((one) => contentWords[one] ?? one).join(", ");
  return `Part ${PartNum} (${contents}): ${Channel}, ${State}${Attempts ? `, attempts: ${Attempts}` : ""}`;
}

export interface Retry {
  text: string;
  /** What it says before the claim goes again. */
  lines: readonly string[];
  /** The payer may have it: then Yes isn't the button that Enter presses. */
  isRisky: boolean;
  /** Only when it goes another way than the part that failed. */
  channel?: Channel;
}

/** The question before a failed claim goes again, or the sentence why it doesn't. The delivery was read just before. */
export function retryOf(
  delivery: Delivery,
  way: "Same" | "Mail" | "Fax",
  { isSentAgain = false, zoned }: { isSentAgain?: boolean; zoned?: Zoned } = {},
): Retry | { blocked: string } {
  if (isSentAgain) return { blocked: "This claim was sent again since, so its failed delivery is not retried." };
  const failed = delivery.Parts.find(({ State }) => State === "Failed");
  if (!failed) return { blocked: "This claim has no failed part any more: it was sent again or delivered meanwhile." };
  const unsure = withPayerText(delivery.Parts, zoned);
  const how = {
    Same: "Retry sends the failed part again the way it went.",
    Mail: "Retry by Mail prints it with the day's mailings instead.",
    Fax: "Retry by Fax faxes it to the payer instead.",
  }[way];
  return {
    text: unsure
      ? "The payer may already have this claim. Sending it again could reach the payer twice. Ask the payer first. Retry it anyway?"
      : "The payer does not have this claim: it never went, or the payer refused it. Retry it?",
    lines: [
      `Why it failed: ${(failed.FailReason ?? delivery.FailReason ?? "").trim() || "The server gave no reason."}`,
      ...delivery.Parts.map(partText),
      how,
    ],
    isRisky: unsure !== "",
    ...(way !== "Same" && way !== failed.Channel && { channel: way }),
  };
}

const packetWords: Readonly<Record<string, string>> = {
  ClaimForm: "claim form",
  Images: "images",
  Narrative: "narrative",
  CoverLetter: "cover letter",
  Eob: "EOB",
  Label: "label",
};
/** "Claim form, images, label; 4 pages" */
export function packetText({ Contents, Pages }: Mailing): string {
  const words = Contents.flatMap((one) => packetWords[one] ?? []).join(", ");
  const pages = Pages ? `${Pages} ${Pages === 1 ? "page" : "pages"}` : "";
  return [words && words.charAt(0).toUpperCase() + words.slice(1), pages].filter(Boolean).join("; ");
}

/** Marked ones, or else all that nobody has printed yet. */
export function toPrint(mailings: readonly Mailing[], marked: ReadonlySet<number>): Mailing[] {
  const picked = mailings.filter(({ MailingNum }) => marked.has(MailingNum));
  return picked.length > 0 ? picked : mailings.filter(({ State }) => State === "Waiting");
}

// biome-ignore lint/suspicious/noControlCharactersInRegex: these are what it looks for
const control = /[\u0000-\u001f\u007f-\u009f]/;
export function trackingWrong(text: string): string | undefined {
  if (text.trim().length > 100) return "The tracking number is at most 100 characters.";
  return control.test(text) ? "The tracking number has a character that can't be saved." : undefined;
}
export function cancelWrong(text: string): string | undefined {
  if (text.trim() === "") return "Please enter why the mailing will not be sent.";
  return text.trim().length > 255 ? "The reason is at most 255 characters." : undefined;
}
export function answerWrong(text: string): string | undefined {
  const answer = text.trim();
  return answer === "" || answer.length > 100 || control.test(answer)
    ? "Please enter what the payer's site asked for (at most 100 characters)."
    : undefined;
}

export type Hold = Schemas["ClaimSeatHoldListItem"];

/** Days that the claim has waited for its crown, bridge or denture to be seated. */
export function daysWaiting({ Hold: { WaitFrom, PrepDate } }: Hold, today: string): number {
  const days = (Date.parse(today) - Date.parse((WaitFrom ?? PrepDate).slice(0, 10))) / 86_400_000;
  return Math.max(0, Math.round(days));
}
export const holdAlert = ({ Alert }: Hold): string =>
  Alert === "NotBooked" ? "No seat booked" : Alert === "SeatMissed" ? "Seat appointment missed" : "";
export const prepDateQuestion =
  "Send this claim dated on the preparation day? The payer may deny it until the work is delivered.";

export type Intervention = Schemas["ClearinghouseIntervention"];

/** What waits for the answer to a payer's site. */
export function waitingText({ WaitingItems = 0 }: Intervention): string {
  if (WaitingItems <= 0) return "Nothing is waiting on it.";
  return WaitingItems === 1 ? "1 piece of work waits on it." : `${WaitingItems} pieces of work wait on it.`;
}
const isOver = ({ DateTimeExpires }: Intervention, now: number): boolean =>
  !!DateTimeExpires && Date.parse(DateTimeExpires) <= now;

export function expiryText(one: Intervention, now: number, zoned?: Zoned): string {
  if (!one.DateTimeExpires) return "";
  return isOver(one, now) ? "It has expired." : `It expires at ${momentText(momentOf(one.DateTimeExpires, zoned))}.`;
}
/** Why it takes no answer any more, or nothing while it does. */
export function closedText(one: Intervention, now: number): string | undefined {
  if (one.State === "Open" && !isOver(one, now)) return undefined;
  const words: Partial<Record<Intervention["State"], string>> = {
    Answered: "This request was already answered.",
    Done: "This request was already done on the payer's site.",
    Dismissed: "This request was dismissed.",
  };
  return words[one.State] ?? "This request has expired.";
}
