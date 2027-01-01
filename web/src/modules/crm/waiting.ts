// SPDX-License-Identifier: AGPL-3.0-or-later
// The follow-up inbox: who waits, for what and since when; what can be done with a row; and how a closed item closed.
import type { Schemas } from "../../api/types";
import {
  type Around,
  bookedText,
  type Contact,
  callerId,
  clockText,
  contactName,
  durationText,
  lostText,
  numberBelow,
  oneLine,
  phoneText,
  type Reason,
  reachedText,
  reasonText,
  type Status,
  shortMoment,
  statusLines,
  statusOf,
  waitedText,
} from "./words";

export type InboxRow = Schemas["CommInboxRow"];
export type InboxItem = Schemas["CommInboxItem"];

// ---- Needs attention ------------------------------------------------------------------------------------------------------------------

export interface Waiting {
  key: number;
  row: InboxRow;
  name: string;
  number: string;
  callerId: string;
  status: { text: string; about?: string };
  reached: string;
  booked: string;
  why: string;
  latest: string;
  /** The items that stand there. Only these are closed, never one that came since. */
  open: readonly number[];
}

const openOf = ({ Items }: InboxRow): readonly InboxItem[] => Items.filter(({ IsOpen }) => IsOpen);
/** All that is missing is the note of a call that somebody answered. */
export const isOnlyNote = (row: InboxRow): boolean => {
  const open = openOf(row);
  return open.length > 0 && open.every(({ Reason }) => Reason === "CallNote");
};

export function waitingOf(row: InboxRow, around: Around): Waiting {
  const open = openOf(row);
  const { Contact } = row;
  let latest = oneLine(row.LatestInboundSummary);
  if (!latest && isOnlyNote(row)) {
    const by = row.LatestInboundAnsweredByUserNum ? oneLine(around.user(row.LatestInboundAnsweredByUserNum)) : "";
    latest = by ? `Answered by ${by}` : "Answered";
  }
  return {
    key: Contact.ContactNum,
    row,
    name: contactName(Contact),
    callerId: callerId(Contact, row.CallerName),
    number: numberBelow(Contact),
    status: statusLines(Contact),
    reached: reachedText(Contact, around),
    booked: bookedText(Contact, around),
    why: [...new Set(open.map(({ Reason }) => reasonText(Reason)))].join(", "),
    latest,
    open: open.map(({ InboxItemNum }) => InboxItemNum),
  };
}

/** After so many minutes the time is colored: a setting of the practice. Without it nothing is. */
export interface Limits {
  amber?: number | undefined;
  red?: number | undefined;
}

export type Urgency = "none" | "amber" | "red";

export function waitOf(since: string, now: number, { amber, red }: Limits): { text: string; urgency: Urgency } {
  const waited = now - Date.parse(since);
  const minutes = waited / 60_000;
  const text = waitedText(waited);
  // A color alone says nothing to some, so the word stands there too.
  if (red !== undefined && minutes >= red) return { text: `${text}, Overdue`, urgency: "red" };
  return { text, urgency: amber !== undefined && minutes >= amber ? "amber" : "none" };
}

/** What can be done with a row. Calls without a number are collected in one contact, which can't be a lead or a patient. */
export function actionsFor(row: InboxRow): {
  statuses: readonly Status[];
  now: Status;
  handle: "Mark handled" | "Add note" | undefined;
  canBeNoFit: boolean;
} {
  const { IsNoCallerId, Stage } = row.Contact;
  return {
    statuses: IsNoCallerId ? ["Spam", "Business"] : ["Lead", "Patient", "Spam", "Business"],
    now: statusOf(Stage),
    handle: openOf(row).length === 0 ? undefined : isOnlyNote(row) ? "Add note" : "Mark handled",
    canBeNoFit: !IsNoCallerId,
  };
}

// ---- Recently closed ------------------------------------------------------------------------------------------------------------------

export interface Closed {
  key: number;
  item: InboxItem;
  contact: Contact;
  name: string;
  number: string;
  callerId: string;
  was: string;
  /** For the order, and as people read it. */
  at: string;
  closed: string;
  how: string;
  by: string;
  note: string;
}

/** Staff called or texted back without knowing of the item. Its own time is that of the call or text. */
function responded({ DateTimeResolved, ClosedByResource }: InboxItem, around: Around): string {
  const how = ClosedByResource?.startsWith("/comm/texts/") ? "texted them" : "called back";
  return `Closed automatically: staff ${how}${DateTimeResolved ? ` at ${clockText(DateTimeResolved, around)}` : ""}`;
}

export function howClosed(item: InboxItem, contact: Contact, around: Around): string {
  const isByPerson = Boolean(item.ResolvedByUserNum);
  switch (item.Resolution) {
    case "Responded":
      return responded(item, around);
    case "Booked":
      return isByPerson ? "Sorted as patient (new patient)" : "Closed automatically: booked";
    case "NotALead":
      if (!isByPerson) return "Closed automatically: found to be a patient";
      if (contact.Stage === "ExistingPatient") return "Sorted as patient (already a patient)";
      if (contact.Stage === "Business") return "Sorted as business";
      if (contact.Stage === "Lost")
        return `Not going ahead${contact.LostReason ? `: ${lostText(contact.LostReason)}` : ""}`;
      return "Sorted as not a lead";
    case "Handled":
      // A new number that is made a lead closes its item as handled, without a note.
      return item.Reason === "NewNumber" && !item.ResolutionNote?.trim() ? "Sorted as lead" : "Marked handled";
    case "MarkedSpam":
      return "Marked spam";
    case "FollowUpChanged":
      return "Follow-up date changed";
    case "Noted":
      return "Note written";
    case "Filed":
      return "Fax filed";
    default:
      return item.Resolution ?? "";
  }
}

/** One line for each closed item, not for each contact, the newest first. */
export function closedOf(rows: readonly InboxRow[], around: Around): readonly Closed[] {
  return rows
    .flatMap(({ Contact, Items, CallerName }) =>
      Items.filter(({ IsOpen }) => !IsOpen).map((item): Closed => {
        const at = item.DateTimeResolved ?? item.DateTimeLastEvent;
        return {
          key: item.InboxItemNum,
          item,
          contact: Contact,
          name: contactName(Contact),
          callerId: callerId(Contact, CallerName),
          number: numberBelow(Contact),
          was: reasonText(item.Reason as Reason),
          at,
          closed: shortMoment(at, around),
          how: howClosed(item, Contact, around),
          by: item.ResolvedByUserNum ? around.user(item.ResolvedByUserNum) : "",
          note: oneLine(item.ResolutionNote),
        };
      }),
    )
    .sort((one, other) => Date.parse(other.at) - Date.parse(one.at) || other.key - one.key);
}

// ---- On a call now --------------------------------------------------------------------------------------------------------------------

type Live = Schemas["CommLiveCallList"];

export interface LiveCall {
  key: number;
  who: string;
  /** The name that the phone company sends. */
  callerId: string;
  state: string;
  /** Since it began, "2:41". */
  time: string;
  contact: number | undefined;
  /** To make a contact of it; empty when the caller hides the number. */
  phone: string | undefined;
}

/** Nothing when the practice doesn't read them or nobody calls; "stale" when they can't be seen right now. */
export function liveOf(live: Live | undefined, now: number, around: Around): readonly LiveCall[] | "stale" {
  if (!live || live.IsEnabled === false) return [];
  if (live.IsStale) return "stale";
  return live.Items.toSorted((one, other) => Date.parse(one.DateTimeStart) - Date.parse(other.DateTimeStart)).map(
    (call) => {
      const name = oneLine(call.ContactName, 200);
      const by = call.AnsweredByUserNum ? around.user(call.AnsweredByUserNum) : "";
      const seconds = Math.max(0, Math.floor((now - Date.parse(call.DateTimeStart)) / 1000));
      const two = (number: number) => String(number).padStart(2, "0");
      const clock = `${two(Math.floor(seconds / 3600))}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
      return {
        key: call.CallNum,
        who: name || phoneText(call.Phone),
        callerId: oneLine(call.CallerName, 100),
        state: call.State === "Ringing" ? "Ringing" : by ? `Answered by ${by}` : "Answered",
        time: durationText(clock),
        contact: call.ContactNum ?? undefined,
        phone: call.Phone ?? undefined,
      };
    },
  );
}
