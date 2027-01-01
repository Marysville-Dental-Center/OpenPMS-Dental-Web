// SPDX-License-Identifier: AGPL-3.0-or-later
// What a row of the inbox says about its message (EmailMessages.GetUnreadTypes and GetEmailSentOrReceivedDescript, EmailMessage.GetMsgTypesForEmailClient).
import type { Schemas } from "../../../api/types";
import { isSignature } from "../email/message";

export type Source = Schemas["EmailMessageSource"];
type State = Schemas["EmailSentOrReceived"];
type Row = Schemas["EmailMessageSearchRow"];

// ---- Read and unread -------------------------------------------------------------------------------------------------------------------

/** Those that the API marks as read. An encrypted one that nobody could open stays as it is. */
const canBeRead: ReadonlySet<State> = new Set([
  "Received",
  "WebMailReceived",
  "ReceivedDirect",
  "SecureEmailReceivedUnread",
]);
export const becomesRead = (state: State | undefined): boolean => state !== undefined && canBeRead.has(state);
export const isUnread = ({ SentOrReceived }: Row): boolean =>
  canBeRead.has(SentOrReceived) || SentOrReceived === "ReceivedEncrypted";

// ---- Marks -----------------------------------------------------------------------------------------------------------------------------

/** What kind of message it is, where it isn't an ordinary one. */
export function kindText({ SentOrReceived }: Pick<Row, "SentOrReceived">): string {
  if (SentOrReceived.startsWith("WebMail")) return "Secure Web Mail";
  if (SentOrReceived.startsWith("SecureEmail")) return "Secure Email";
  return /Direct|Encrypted/.test(SentOrReceived) ? "Encrypted" : "";
}
/** A signature is trusted by the address of the sender. Whose certificate it is, the API doesn't say. */
export const signatureText = ({ Signature }: Pick<Row, "Signature">): string =>
  Signature === "Trusted" ? "Signed" : Signature === "NotTrusted" ? "Signed, sender not trusted" : "";
export const filesOf = ({ Attachments }: Pick<Row, "Attachments">): readonly string[] =>
  Attachments.filter((one) => !isSignature(one)).map(({ DisplayedFileName }) => DisplayedFileName || "Attachment");
export const isHidden = ({ HideIn }: Pick<Row, "HideIn">): boolean => HideIn.includes("EmailInbox");

// ---- Sources ---------------------------------------------------------------------------------------------------------------------------

/** In the order of the window. Cryo, JobManager and WebMail are in no group there. */
export const groups: readonly { name: string; sources: readonly { source: Source; text: string }[] }[] = [
  {
    name: "Manual",
    sources: [
      { source: "Undefined", text: "Undefined" },
      { source: "Legacy", text: "Legacy" },
      { source: "Confirmation", text: "Confirmation" },
      { source: "EHR", text: "EHR" },
      { source: "Forward", text: "Forward" },
      { source: "Hosting", text: "Hosting" },
      { source: "Manual", text: "Manual" },
      { source: "PaymentReceipt", text: "Payment receipt" },
      { source: "Recall", text: "Recall" },
      { source: "Reply", text: "Reply" },
      { source: "Sheet", text: "Sheet" },
      { source: "Statement", text: "Statement" },
      { source: "TreatmentPlan", text: "Treatment plan" },
      { source: "Verification", text: "Verification" },
      { source: "GeneralMessage", text: "General message" },
      { source: "NewPatThankYou", text: "New patient thank-you" },
      { source: "MsgToPay", text: "Message to pay" },
      { source: "EClipboardWeb", text: "eClipboard web" },
    ],
  },
  {
    name: "Automated",
    sources: [
      { source: "EConfirmation", text: "eConfirmation" },
      { source: "EReminder", text: "eReminder" },
      { source: "PatPortalInvite", text: "Patient portal invite" },
      { source: "PatPortalReset", text: "Patient portal reset" },
      { source: "Promotion", text: "Promotion" },
      { source: "ThankYou", text: "Thank-you" },
      { source: "WebSchedASAP", text: "Web Sched ASAP" },
      { source: "WebSchedRecall", text: "Web Sched recall" },
    ],
  },
];
const all = groups.flatMap(({ sources }) => sources);
export const everySource: ReadonlySet<Source> = new Set(all.map(({ source }) => source));
export const isEverySource = (chosen: ReadonlySet<Source>): boolean => all.every(({ source }) => chosen.has(source));
export const sourceText = (source: Source): string => all.find((one) => one.source === source)?.text ?? source;
export const isAutomated = ({ MsgType }: Pick<Row, "MsgType">): boolean =>
  groups[1]?.sources.some(({ source }) => source === MsgType) ?? false;
