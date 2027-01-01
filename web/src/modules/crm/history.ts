// SPDX-License-Identifier: AGPL-3.0-or-later
// Everything that was between the practice and a contact, newest first, one line each: what it was, who, and what can be done with it
// (CommTimelineRows and CrmTextRows of the Windows app).
import type { Schemas } from "../../api/types";
import type { IconName } from "../../ui/Icon";
import { errorText, type Text } from "./texts";
import {
  type Around,
  type Contact,
  clockText,
  type LostReason,
  lostText,
  momentText,
  oneLine,
  type Stage,
  stageText,
} from "./words";

export type Entry = Schemas["CommTimelineEntry"];
export type Note = Schemas["CommNote"];

export interface Remark {
  note: Note;
  /** "Lena", and ", edited" when it was. */
  by: string;
  text: string;
}

export interface Line {
  key: string;
  icon: IconName;
  title: string;
  /** What was said, or what else there is to know. */
  about: string;
  isProblem: boolean;
  when: string;
  at: string;
  /** Notes on this call or text, oldest first. */
  remarks: readonly Remark[];
  /** A note can be written on a call or a text. */
  call?: number;
  text?: number;
  voicemail?: number;
  /** A note of its own. */
  note?: { number: number; author: number };
  pictures: readonly number[];
}

const icons: Readonly<Record<string, IconName>> = {
  Call: "call",
  PlacedCall: "call",
  Voicemail: "call",
  Text: "chat",
  Email: "mail",
  Fax: "print",
  Note: "edit",
  Change: "family",
  InboxItem: "alert",
};

const way = (direction: Entry["Direction"]): string => (direction === "Outbound" ? "out" : "in");

function kindText({ Kind, Direction }: Entry): string {
  switch (Kind) {
    case "Call":
    case "Text":
    case "Email":
    case "Fax":
      return `${Kind} ${way(Direction)}`;
    case "PlacedCall":
      return "Call out";
    case "InboxItem":
      return "Inbox";
    case "Change":
      return "";
    default:
      return Kind;
  }
}

/** "Fran marked as Lead", "Assigned to Lena": the changes that have words of their own. */
function changeText({ Change, UserNum, Summary }: Entry, around: Around): string {
  const user = UserNum ? around.user(UserNum) : "";
  switch (Change?.Action) {
    case "Classified":
    case "StatusChanged": {
      if (!Change.To) break;
      const why = Change.Reason ? ` (${lostText(Change.Reason as LostReason)})` : "";
      const status = `${stageText(Change.To as Stage)}${why}`;
      if (UserNum) return `${user ? `${user} marked` : "Marked"} as ${status}`;
      if (Change.To === "Lead" && Change.From === "NewPatient") return "No longer booked: back to Lead";
      return `Found automatically: marked as ${status}`;
    }
    case "Assigned": {
      if (!Change.AssigneeUserNum) return "Unassigned";
      const name = around.user(Change.AssigneeUserNum);
      if (name) return `Assigned to ${name}`;
      break;
    }
    case "FollowUpSet":
      return Change.FollowUpAt ? `Follow-up set for ${momentText(Change.FollowUpAt, around)}` : "Follow-up cleared";
    case "ChartCreated":
      return `Patient created from this contact${Change.EmailLeftOut ? " (the email was left off: another chart has it)" : ""}`;
    case "ChartLinked":
      return "Linked to a patient";
    case "ChartUnlinked":
      return "Unlinked from its patient";
    case "Merged":
      return oneLine(Summary) || "Another contact was merged into this one";
  }
  return oneLine(Summary);
}

const purposeText = (purpose: string | null | undefined): string => oneLine(purpose, 60);

function senderOf(text: Text, around: Around): string {
  const who = () => {
    if (text.Direction !== "Outbound") return "Them";
    switch (text.SentBy) {
      case "Staff":
        return (text.SentByUserNum && around.user(text.SentByUserNum)) || "Staff";
      case "Workflow":
        return ["Automatic", purposeText(text.Purpose)].filter(Boolean).join(": ");
      case "Other":
        return "Another program";
      case "Unverified":
        return "The practice (sender not confirmed yet)";
      default:
        return "The practice";
    }
  };
  const keywords = { Stop: " (STOP: no more texts)", Start: " (START: texts again)", Help: " (HELP)" };
  return who() + (text.Keyword ? keywords[text.Keyword] : "");
}

const minute = 60_000;
/** Where a text is; nothing for one that only went or came. */
export function stateText(text: Text, around: Around): string {
  const age = around.now - Date.parse(text.DateTime);
  const unknown =
    age < 15 * minute
      ? "The text service did not answer, so it may have gone."
      : "The text service never confirmed it: it probably did not go.";
  switch (text.State) {
    case "Sending":
      return age < 2 * minute ? "Sending..." : unknown;
    case "Unknown":
      return unknown;
    case "Delivered":
      return text.DateTimeDelivered ? `Delivered ${clockText(text.DateTimeDelivered, around)}` : "Delivered";
    case "Failed":
      return `Not sent: ${errorText(text.ErrorCode)}`;
    default:
      return "";
  }
}

function aboutText(text: Text, around: Around): string {
  const { Channel, Media = [], HasPicture } = text;
  return [
    `${senderOf(text, around)}: ${oneLine(text.Body, 2048)}`,
    stateText(text, around),
    Channel === "Mms" ? "Picture message" : "",
    Media.length === 0 && HasPicture ? "Picture sent (the text service has not listed it yet)" : "",
  ]
    .filter(Boolean)
    .join(" \u00b7 ");
}

const isEdited = ({ RevisionCount, DateTimeModified }: Note): boolean =>
  Boolean(RevisionCount) || Boolean(DateTimeModified);

function remarkOf(note: Note, around: Around): Remark {
  const by = around.user(note.AuthorUserNum) || "Note";
  return { note, by: isEdited(note) ? `${by}, edited` : by, text: note.Body };
}

/** The call that staff answered and that still wants a note: while it does, the contact waits in the inbox for it. */
export function callWithoutNote(contact: Contact, entries: readonly Entry[]): Entry | undefined {
  if (!contact.OpenInboxReasons?.includes("CallNote")) return undefined;
  return entries
    .filter(
      ({ Kind, Direction, UserNum, Notes, Key }) =>
        Kind === "Call" && Direction === "Inbound" && Boolean(UserNum) && !Notes?.length && Boolean(Key),
    )
    .toSorted((one, other) => Date.parse(other.DateTime) - Date.parse(one.DateTime))[0];
}

function lineOf(entry: Entry, text: Text | undefined, without: Entry | undefined, around: Around): Line {
  const { Kind, Key, UserNum, Resource, DateTime } = entry;
  const user = UserNum ? around.user(UserNum) : "";
  const isNote = Kind === "Note";
  const isChange = Kind === "Change";
  const summary = oneLine(entry.Summary);
  const answered = Kind === "Call" && entry.Direction === "Inbound" && user ? `answered by ${user}` : "";
  const title = [isChange ? changeText(entry, around) : kindText(entry), answered].filter(Boolean).join(", ");
  const about = text
    ? aboutText(text, around)
    : isChange
      ? ""
      : isNote || Kind === "Text"
        ? [user, summary].filter(Boolean).join(": ")
        : summary;
  return {
    key: Resource || `${Kind} ${Key ?? ""} ${DateTime}`,
    icon: icons[Kind] ?? "alert",
    title,
    about: [about, entry === without ? "No note yet" : ""].filter(Boolean).join(" \u00b7 "),
    isProblem: text?.State === "Failed",
    when: momentText(DateTime, around),
    at: DateTime,
    remarks: isNote ? [] : (entry.Notes ?? []).map((note) => remarkOf(note, around)),
    ...(Kind === "Call" && Key && { call: Key }),
    ...(Kind === "Text" && Key && { text: Key }),
    ...(Kind === "Voicemail" && Key && { voicemail: Key }),
    ...(isNote && Key && { note: { number: Key, author: UserNum ?? 0 } }),
    pictures: text?.Media?.map(({ MediaIndex }) => MediaIndex) ?? [],
  };
}

/**
 * The entries of a page with what is known of their texts. A text that isn't among them yet, as one that was just sent, stands by its
 * time; on a later page only when it belongs there.
 */
export function linesOf(
  entries: readonly Entry[],
  texts: readonly Text[],
  contact: Contact,
  around: Around,
  isFirstPage = true,
): readonly Line[] {
  const byNumber = new Map(texts.map((text) => [text.TextNum, text]));
  const there = new Set(entries.filter(({ Kind }) => Kind === "Text").map(({ Key }) => Key));
  const times = entries.map(({ DateTime }) => Date.parse(DateTime));
  const [oldest, newest] = [Math.min(...times), Math.max(...times)];
  const others = texts
    .filter(({ TextNum, DateTime }) => {
      const at = Date.parse(DateTime);
      return !there.has(TextNum) && (entries.length === 0 || (at >= oldest && (isFirstPage || at <= newest)));
    })
    .map(
      (text): Entry => ({
        Kind: "Text",
        Resource: `/comm/texts/${text.TextNum}`,
        Key: text.TextNum,
        DateTime: text.DateTime,
        Direction: text.Direction,
        Summary: text.Body,
        UserNum: text.SentByUserNum ?? null,
      }),
    );
  const without = callWithoutNote(contact, entries);
  return [...entries, ...others]
    .map((entry, at) => ({ entry, at }))
    .toSorted((one, other) => Date.parse(other.entry.DateTime) - Date.parse(one.entry.DateTime) || one.at - other.at)
    .map(({ entry }) =>
      lineOf(entry, entry.Kind === "Text" && entry.Key ? byNumber.get(entry.Key) : undefined, without, around),
    );
}
