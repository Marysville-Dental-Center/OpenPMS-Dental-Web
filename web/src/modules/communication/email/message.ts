// SPDX-License-Identifier: AGPL-3.0-or-later
// One e-mail: what it is, what one writes in it, and what of that goes to the API (the window Edit Email Message, FormEmailMessageEdit).
import type { Schemas } from "../../../api/types";
import { markupFault } from "../../../app/markup/validate";
import { isAddress, isSame as isSameAddress, join, simple, split } from "./address";
import { hiddenIn } from "./fill";
import { readable } from "./text";

export type Message = Schemas["EmailMessage"];
export type Source = Schemas["EmailAttachSource"];
type State = Schemas["EmailSentOrReceived"];

// ---- What it is ------------------------------------------------------------------------------------------------------------------------

const received: ReadonlySet<State> = new Set([
  "Received",
  "Read",
  "WebMailReceived",
  "WebMailRecdRead",
  "ReceivedEncrypted",
  "ReceivedDirect",
  "ReadDirect",
  "SecureEmailReceivedUnread",
  "SecureEmailReceivedRead",
]);
export const isReceived = ({ SentOrReceived = "Neither" }: Message): boolean => received.has(SentOrReceived);

/** A draft, or one that didn't go: it can be written on. Not while it may have gone. */
export const isUnsent = ({ SentOrReceived = "Neither", IsSendInDoubt }: Message): boolean =>
  SentOrReceived === "Neither" || (SentOrReceived === "SendFailed" && !IsSendInDoubt);

const direct = "SentDirect failed with error:";
/** What the reason of a new draft says, so that it is known as such a one when it is opened again. */
export const meantAsDirect = `${direct} It was not sent.`;
/** It was to go as a Direct message, which is encrypted, and didn't. Only the stored reason says so, as the API and the Windows app write it. */
export const isFailedDirect = ({ SentOrReceived = "Neither", FailReason }: Message): boolean =>
  ["Neither", "SendFailed"].includes(SentOrReceived) && (FailReason ?? "").includes(direct);

/** Whether deleting it asks `EmailMessageDelete`: one that was sent or received, or whose sending failed. A draft asks nothing. */
export const asksToDelete = ({ SentOrReceived = "Neither" }: Message): boolean => SentOrReceived !== "Neither";

export const stateOf = (message: Message): { text: string; kind: "plain" | "good" | "danger" } => {
  const { SentOrReceived = "Neither", IsSendInDoubt } = message;
  if (IsSendInDoubt) return { text: "May have been sent", kind: "danger" };
  if (SentOrReceived === "Neither") return { text: "Not sent", kind: "plain" };
  if (SentOrReceived === "SendFailed") return { text: "Sending failed", kind: "danger" };
  if (SentOrReceived === "ReceivedEncrypted") return { text: "Received, encrypted", kind: "plain" };
  if (SentOrReceived.startsWith("Ack")) return { text: "Receipt", kind: "plain" };
  return isReceived(message) ? { text: "Received", kind: "plain" } : { text: "Sent", kind: "good" };
};

/** Web mail goes through the patient portal: its From and To are names, and it can't be answered from here. */
export const isWebMail = ({ SentOrReceived = "Neither" }: Message): boolean => SentOrReceived.startsWith("WebMail");

// ---- What one writes -------------------------------------------------------------------------------------------------------------------

export interface Draft {
  /** The address it goes out through. */
  from: number | null;
  /** What the recipients see as From. */
  fromText: string;
  to: readonly string[];
  cc: readonly string[];
  bcc: readonly string[];
  subject: string;
  /** What `text` is: plain text, the program's own markup (`Html`), or a whole HTML document (`RawHtml`). */
  kind: Schemas["EmailType"];
  text: string;
  files: readonly Source[];
}
export const emptyDraft: Draft = {
  from: null,
  fromText: "",
  to: [],
  cc: [],
  bcc: [],
  subject: "",
  kind: "Regular",
  text: "",
  files: [],
};

const lines = (text: string | undefined) => (text ?? "").replace(/\r\n?/g, "\n");

/** Files that lie among the practice's e-mail attachments already: a draft's, a template's. */
export const sourcesOf = (files: readonly Schemas["EmailAttach"][]): Source[] =>
  files.map(({ DisplayedFileName = "", ActualFileName = "" }) => ({ DisplayedFileName, ActualFileName }));

/** What is stored, as it stands in the fields. */
export const draftOf = (message: Message, files: readonly Schemas["EmailAttach"][], from: number | null): Draft => ({
  from,
  fromText: message.FromAddress ?? "",
  to: split(message.ToAddress ?? ""),
  cc: split(message.CcAddress ?? ""),
  bcc: split(message.BccAddress ?? ""),
  subject: message.Subject ?? "",
  kind: message.HtmlType ?? "Regular",
  text: lines(message.BodyText),
  files: sourcesOf(files),
});

/** What one wrote, as it is stored now: its files have their names there, and an autograph with HTML has made a formatted text of a plain one. */
export const asStored = (
  draft: Draft,
  { message, files }: { message: Message; files: readonly Schemas["EmailAttach"][] },
): Draft => {
  const kind = message.HtmlType ?? "Regular";
  return { ...draft, ...(kind !== draft.kind && { kind, text: lines(message.BodyText) }), files: sourcesOf(files) };
};

const fields = ["fromText", "to", "cc", "bcc", "subject", "kind", "text"] as const satisfies readonly (keyof Draft)[];
const pickOf = (draft: Draft) => JSON.stringify(fields.map((field) => draft[field]));
/** The fields without the attachments, which are saved by themselves. */
export const isSameText = (one: Draft, other: Draft): boolean => pickOf(one) === pickOf(other);
export const hasSameFiles = (one: Draft, other: Draft): boolean =>
  JSON.stringify(one.files) === JSON.stringify(other.files);
export const isSame = (one: Draft, other: Draft): boolean => isSameText(one, other) && hasSameFiles(one, other);

/** As the API takes them for a draft. A change of the text ends its lines as all e-mails do. */
export const fieldsOf = (draft: Draft) => ({
  FromAddress: draft.fromText,
  ToAddress: join(draft.to),
  CcAddress: join(draft.cc),
  BccAddress: join(draft.bcc),
  Subject: draft.subject,
  BodyText: draft.text.replace(/\r?\n/g, "\r\n"),
  HtmlType: draft.kind,
});

export interface Faults {
  from?: string;
  to?: string;
  text?: string;
}

/** Why it can't be sent. Saving asks for nothing. */
export function faultsOf(draft: Draft, maySee: { Birthdate: boolean; SSN: boolean }): Faults {
  const faults: Faults = {};
  if (draft.from === null || !draft.fromText) faults.from = "Sender address is required.";
  const all = [...draft.to, ...draft.cc, ...draft.bcc];
  const wrong = all.find((one) => !isAddress(one));
  if (all.length === 0) faults.to = "At least one recipient is required.";
  else if (wrong) faults.to = `"${wrong}" is no e-mail address.`;
  const hidden = hiddenIn(`${draft.subject}\n${draft.text}`, maySee);
  const wrongly = draft.kind === "Html" ? markupFault(draft.text) : null;
  if (hidden ?? wrongly) faults.text = hidden ?? wrongly ?? "";
  return faults;
}

// ---- An answer, and sending on ---------------------------------------------------------------------------------------------------------

/** The signature of a signed message: nothing for people, and it signs that message alone. */
export const isSignature = ({ DisplayedFileName = "" }: Pick<Schemas["EmailAttach"], "DisplayedFileName">): boolean =>
  DisplayedFileName.toLowerCase() === "smime.p7s";

const startingWith = (word: string, subject: string) =>
  subject.trim().toLowerCase().startsWith(word.toLowerCase()) ? subject : `${word} ${subject}`;

/** The text that came, below the place for one's own. `when`: "01/12/2027 9:05 AM". */
function quoted(message: Message, when: string): string {
  const lines = readable(message)
    .text.split("\n")
    .map((line) => `>${line}`)
    .join("\n");
  return `\n\n\nOn ${when} ${simple(message.FromAddress)} sent:\n${lines}`;
}

/** What an answer to a received message begins with: to who wrote it. */
export const replyTo = (message: Message, when: string): Draft => ({
  ...emptyDraft,
  to: split(message.FromAddress ?? ""),
  subject: startingWith("RE:", message.Subject ?? ""),
  text: quoted(message, when),
});

/**
 * Who else had the message, without oneself: `own` are the names of the address to which it came. Each stands there once.
 */
export function othersOf(message: Message, own: readonly (string | undefined)[]): Pick<Draft, "to" | "cc"> {
  const known = [...split(message.FromAddress ?? ""), ...own.flatMap((one) => one || [])];
  const others = (text: string | undefined) =>
    split(text ?? "").filter((one) => {
      const isNew = !known.some((other) => isSameAddress(other, one));
      if (isNew) known.push(one);
      return isNew;
    });
  return { to: others(message.ToAddress), cc: others(message.CcAddress) };
}

/** The same to everybody who had it. */
export function replyToAll(message: Message, when: string, own: readonly (string | undefined)[]): Draft {
  const reply = replyTo(message, when);
  const { to, cc } = othersOf(message, own);
  return { ...reply, to: [...reply.to, ...to], cc };
}

/** Sent on to somebody else, with what was attached. */
export const forwardOf = (message: Message, when: string, files: readonly Schemas["EmailAttach"][]): Draft => ({
  ...emptyDraft,
  subject: startingWith("FWD:", message.Subject ?? ""),
  text: quoted(message, when),
  files: sourcesOf(files.filter((one) => !isSignature(one))),
});
