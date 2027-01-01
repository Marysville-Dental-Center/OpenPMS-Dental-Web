// SPDX-License-Identifier: AGPL-3.0-or-later
// Everything between the practice and one patient as lines of one list: commlogs, calls, voicemails, texts, faxes, e-mails, letters, and the
// notes of the CRM. The words are those of the Windows app's CRM (CommFormat).
import type { Schemas } from "../../api/types";
import type { IconName } from "../../ui/Icon";
import { modes } from "./draft";

export const filters = ["All", "Calls", "Texts", "E-mail", "Letters", "Commlog"] as const;
export type Filter = (typeof filters)[number];

export interface Line {
  key: string;
  /** Under which filter it stands. */
  of: Exclude<Filter, "All">;
  icon: IconName;
  title: string;
  /** What was said or written. */
  about: string;
  /** In milliseconds. */
  at: number;
  /** Small, at the right: who, or which number. */
  aside: string;
  /** How a text, a fax or an e-mail is on its way: green only when it has arrived. */
  state?: { text: string; kind: "plain" | "good" | "danger" } | undefined;
  /** No person sent it. */
  isAutomated: boolean;
  opens?: { commlog: number } | { email: number };
  /** What one can listen to. */
  sound?: { of: "call" | "voicemail"; number: number };
  /** Written in the CRM about this call or text. */
  notes: readonly { key: number; text: string; who: string }[];
}

/** What the words need beside the records. */
export interface Names {
  user: (UserNum: number | null | undefined) => string;
  /** The name of a commlog's type. */
  type: (DefNum: number | null | undefined) => string;
  /** Who stands at the other end where nobody is named. */
  patient: string;
}

// ---- Words -----------------------------------------------------------------------------------------------------------------------------

/** +15035550142 as (503)555-0142, as the practice's records have it. Others stay as they are. */
export function phoneText(phone: string | null | undefined): string {
  const local = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(phone ?? "");
  return local ? `(${local[1]})${local[2]}-${local[3]}` : (phone ?? "");
}

/** 00:03:12 as "3 min 12 s". */
export function lasted(duration: string | null | undefined): string {
  const [, hours = 0, minutes = 0, seconds = 0] = /^(\d+):(\d+):(\d+)/.exec(duration ?? "")?.map(Number) ?? [];
  return [hours && `${hours} h`, minutes && `${minutes} min`, seconds && `${seconds} s`].filter(Boolean).join(" ");
}

const firstLine = (text: string | null | undefined): string =>
  (text ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean) ?? "";
const joined = (between: string, ...parts: readonly (string | false | null | undefined)[]): string =>
  parts.filter(Boolean).join(between);

// ---- Calls -----------------------------------------------------------------------------------------------------------------------------

function wentHow({ Outcome, State, AnsweredByUserNum }: Schemas["CommCall"], names: Names): string {
  const by = names.user(AnsweredByUserNum);
  switch (Outcome) {
    case "GreetingHangup":
      return "Hung up at the greeting";
    case "RingHangup":
      return "Not answered";
    case "AnsweredByService":
      return "Answered by the answering service";
    case "AnsweredByStaff":
      return by ? `Answered by ${by}` : "Answered";
    case "MenuVoicemail":
    case "DirectVoicemail":
      return "Voicemail";
    case "MenuVoicemailEmpty":
    case "DirectVoicemailEmpty":
      return "Reached voicemail, no message";
    case "OutboundAnswered":
      return "Answered";
    case "OutboundUnanswered":
      return "Not answered";
    default:
      return State === "Ringing" ? "Ringing now" : State === "Answered" ? "On the phone now" : "";
  }
}

export function ofCall(call: Schemas["CommCall"], names: Names): Line {
  const phone = phoneText(call.Phone);
  return {
    key: `call ${call.CallNum}`,
    of: "Calls",
    icon: "call",
    title: `Call ${call.Direction === "Inbound" ? "from" : "to"} ${call.ContactName || names.patient}`,
    about: joined(", ", wentHow(call, names), lasted(call.Duration)),
    at: Date.parse(call.DateTimeStart),
    aside: phone || "No caller ID",
    isAutomated: false,
    ...(call.HasRecording && { sound: { of: "call", number: call.CallNum } as const }),
    notes: [],
  };
}

export const ofVoicemail = (mail: Schemas["CommVoicemail"]): Line => ({
  key: `voicemail ${mail.VoicemailNum}`,
  of: "Calls",
  icon: "call",
  title: "Voicemail",
  about: joined(": ", lasted(mail.Duration), firstLine(mail.Transcript)),
  at: Date.parse(mail.DateTimeLeft),
  aside: phoneText(mail.Phone),
  isAutomated: false,
  ...(mail.IsAvailable !== false && { sound: { of: "voicemail", number: mail.VoicemailNum } as const }),
  notes: [],
});

// ---- Texts and faxes -------------------------------------------------------------------------------------------------------------------

const notSent: Record<string, string> = {
  invalid_destination: "this number cannot take texts",
  message_too_long: "it is too long for the text service",
  limit_reached: "the text service's daily limit is reached",
  no_connection: "the text service could not be reached",
  no_answer: "the text service did not answer",
};
/** Why a text failed. */
export const failedBecause = (code: string | null | undefined): string =>
  (code && notSent[code]) || `the text service refused it${code ? ` (${code})` : ""}`;

const textStates: Partial<Record<Schemas["CommTextState"], string>> = {
  Sending: "Sending",
  Sent: "Sent",
  Delivered: "Delivered",
  Failed: "Not sent",
  Unknown: "Not known yet",
};

export function ofText(text: Schemas["CommText"], names: Names): Line {
  const isIn = text.Direction === "Inbound";
  const isAutomated = !isIn && text.SentBy === "Workflow";
  const isBad = text.State === "Failed";
  const state = isIn ? undefined : textStates[text.State];
  const words = text.Body || (text.HasPicture || text.Media?.length ? "A picture" : "");
  return {
    key: `text ${text.TextNum}`,
    of: "Texts",
    icon: "text",
    title: isIn ? "Text received" : joined(" · ", "Text sent", isAutomated && "automated"),
    about: isBad ? joined(" ", words, `(Not sent: ${failedBecause(text.ErrorCode)}.)`) : words,
    at: Date.parse(text.DateTime),
    aside: (!isIn && names.user(text.SentByUserNum)) || phoneText(text.Phone),
    state: state ? { text: state, kind: isBad ? "danger" : text.State === "Delivered" ? "good" : "plain" } : undefined,
    isAutomated,
    notes: [],
  };
}

const faxStates: Partial<Record<Schemas["CommFaxState"], string>> = {
  Queued: "Waiting",
  Sending: "Sending",
  Sent: "Sent",
  Failed: "Not sent",
};

export function ofFax(fax: Schemas["CommFax"], names: Names): Line {
  const isIn = fax.Direction === "Inbound";
  const isBad = fax.State === "Failed";
  const state = faxStates[fax.State];
  return {
    key: `fax ${fax.FaxNum}`,
    of: "Letters",
    icon: "letter",
    title: joined(" · ", isIn ? "Fax received" : "Fax", fax.Recipient),
    about: joined(
      ", ",
      Boolean(fax.Pages) && `${fax.Pages} ${fax.Pages === 1 ? "page" : "pages"}`,
      firstLine(fax.Note),
    ),
    at: Date.parse(fax.DateTimeCreated),
    aside: (!isIn && names.user(fax.SentByUserNum)) || phoneText(fax.FaxNumber),
    state: state ? { text: state, kind: isBad ? "danger" : fax.DateTimeConfirmed ? "good" : "plain" } : undefined,
    isAutomated: false,
    notes: [],
  };
}

// ---- E-mails, letters, commlogs --------------------------------------------------------------------------------------------------------

/** As the e-mail window of the Windows app sorts them (EmailMessage.GetAutomatedTypes). */
const automatedMail: readonly (string | undefined)[] = [
  "EConfirmation",
  "EReminder",
  "PatPortalInvite",
  "PatPortalReset",
  "Promotion",
  "ThankYou",
  "WebSchedASAP",
  "WebSchedRecall",
];
const receivedMail: readonly (string | undefined)[] = [
  "Received",
  "Read",
  "WebMailReceived",
  "WebMailRecdRead",
  "ReceivedEncrypted",
  "ReceivedDirect",
  "ReadDirect",
  "SecureEmailReceivedUnread",
  "SecureEmailReceivedRead",
];

export function ofEmail(mail: Schemas["EmailMessage"], names: Names): Line | null {
  const { EmailMessageNum, SentOrReceived, MsgDateTime, Subject, HtmlType } = mail;
  if (!EmailMessageNum || !MsgDateTime) return null;
  const isIn = receivedMail.includes(SentOrReceived);
  const isBad = SentOrReceived === "SendFailed";
  const went = isIn
    ? "received"
    : isBad
      ? mail.IsSendInDoubt
        ? "may have been sent"
        : "not sent"
      : SentOrReceived === "Neither"
        ? "not sent yet"
        : "sent";
  const isAutomated = automatedMail.includes(mail.MsgType);
  return {
    key: `email ${EmailMessageNum}`,
    of: "E-mail",
    icon: "mail",
    title: joined(" · ", `E-mail ${went}`, isAutomated && "automated", firstLine(Subject)),
    // What is formatted isn't text that one reads in a line.
    about: HtmlType === "Regular" || !HtmlType ? firstLine(mail.BodyText) : "",
    at: Date.parse(MsgDateTime),
    aside: isIn ? (mail.FromAddress ?? "") : names.user(mail.UserNum) || (mail.ToAddress ?? ""),
    state: isBad ? { text: mail.IsSendInDoubt ? "Not known" : "Not sent", kind: "danger" } : undefined,
    isAutomated,
    opens: { email: EmailMessageNum },
    notes: [],
  };
}

export const ofLetter = (letter: Schemas["ChartLetter"], names: Names): Line => ({
  key: `letter ${letter.DocNum}`,
  of: "Letters",
  icon: "letter",
  title: joined(" · ", "Letter", letter.Description),
  about: letter.IsSigned ? "Kept in the chart, signed" : "Kept in the chart",
  at: Date.parse(letter.DateCreated),
  aside: names.user(letter.UserNum),
  isAutomated: false,
  notes: [],
});

export function ofCommlog(commlog: Schemas["Commlog"], names: Names): Line | null {
  const { CommlogNum, CommDateTime, CommType, Mode_, SentOrReceived, Note, CommSource } = commlog;
  if (!CommlogNum || !CommDateTime) return null;
  const mode = Mode_ && Mode_ !== "None" && modes.find(({ value }) => value === Mode_)?.text;
  const way = SentOrReceived !== "Neither" && SentOrReceived;
  return {
    key: `commlog ${CommlogNum}`,
    of: "Commlog",
    icon: "edit",
    title: joined(" · ", "Commlog", names.type(CommType) || joined(", ", mode, way)),
    about: (Note ?? "").trim(),
    at: Date.parse(CommDateTime),
    aside: names.user(commlog.UserNum),
    // As the program has it (Commlogs.IsAutomated).
    isAutomated: CommSource !== undefined && CommSource !== "User",
    opens: { commlog: CommlogNum },
    notes: [],
  };
}

// ---- The list --------------------------------------------------------------------------------------------------------------------------

/** Notes stand below the call or the text that they are about; the others are lines of their own. */
export function withNotes(
  lines: readonly Line[],
  notes: readonly Schemas["CommNote"][],
  names: Names,
): readonly Line[] {
  const about = ({ CallNum, TextNum }: Schemas["CommNote"]) =>
    CallNum ? `call ${CallNum}` : TextNum ? `text ${TextNum}` : null;
  const keys = new Set(lines.map(({ key }) => key));
  const isOf = (note: Schemas["CommNote"], key: string) => about(note) === key;
  return [
    ...lines.map((line) => {
      const own = notes.filter((note) => isOf(note, line.key));
      if (own.length === 0) return line;
      return {
        ...line,
        notes: own.map((note) => ({ key: note.NoteNum, text: note.Body, who: names.user(note.AuthorUserNum) })),
      };
    }),
    ...notes
      .filter((note) => !keys.has(about(note) ?? ""))
      .map(
        (note): Line => ({
          key: `note ${note.NoteNum}`,
          of: "Commlog",
          icon: "edit",
          title: note.CallNum ? "Note on a call" : note.TextNum ? "Note on a text" : "Note in the CRM",
          about: note.Body,
          at: Date.parse(note.DateTimeCreated),
          aside: names.user(note.AuthorUserNum),
          isAutomated: false,
          notes: [],
        }),
      ),
  ];
}

/** The newest first; each once. */
export function sorted(lines: readonly Line[]): readonly Line[] {
  const seen = new Set<string>();
  return lines
    .filter(({ key }) => !seen.has(key) && seen.add(key))
    .sort((one, other) => other.at - one.at || one.key.localeCompare(other.key));
}

export const shownOf = (lines: readonly Line[], filter: Filter, withAutomated: boolean): readonly Line[] =>
  lines.filter((line) => (filter === "All" || line.of === filter) && (withAutomated || !line.isAutomated));
