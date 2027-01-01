// SPDX-License-Identifier: AGPL-3.0-or-later
// What one writes in a commlog, and what of it goes to the API (the window Communication Item, FrmCommItem).
import type { Schemas } from "../../api/types";
import { defsOf, type Lists } from "../../app/lists";
import type { Day } from "../../ui/dates";

export type Commlog = Schemas["Commlog"];
export type Mode = Schemas["CommItemMode"];
export type Way = Schemas["CommSentOrReceived"];
export type Drawn = Schemas["CommlogDrawn"];
type Defs = Lists<"Defs">["Defs"];

/** In the order of the window. */
export const modes: readonly { value: Mode; text: string }[] = [
  { value: "None", text: "None" },
  { value: "Email", text: "Email" },
  { value: "Mail", text: "Mail" },
  { value: "Phone", text: "Phone" },
  { value: "InPerson", text: "In Person" },
  { value: "Text", text: "Text" },
  { value: "EmailAndText", text: "Email and Text" },
  { value: "PhoneAndText", text: "Phone and Text" },
  { value: "Fax", text: "Fax" },
];
export const ways: readonly { value: Way; text: string }[] = [
  { value: "Neither", text: "Neither" },
  { value: "Sent", text: "Sent" },
  { value: "Received", text: "Received" },
];

export interface Draft {
  day: Day | null;
  /** Since midnight. */
  minutes: number | null;
  type: number | null;
  mode: Mode | null;
  way: Way | null;
  note: string;
}

/** Day and time in the practice of a moment (`useInPractice`). */
export type Zone = (at: number | string) => { day: Day; minutes: number };

/** What is stored, as it stands in the fields. */
export function draftOf({ CommDateTime, CommType, Mode_, SentOrReceived, Note }: Commlog, zone: Zone): Draft {
  const at = CommDateTime ? zone(CommDateTime) : { day: null, minutes: null };
  return {
    day: at.day,
    minutes: at.minutes,
    type: CommType || null,
    mode: Mode_ ?? "None",
    way: SentOrReceived ?? "Neither",
    note: Note ?? "",
  };
}

// ---- Types -----------------------------------------------------------------------------------------------------------------------------

/** Entries about a referral source have types of their own. */
export const categoryOf = ({ ReferralNum }: Pick<Commlog, "ReferralNum">): string =>
  ReferralNum ? "CommLogReferralTypes" : "CommLogTypes";

/** What one may choose. A hidden one only where the entry has it already, which the field sees to. */
export const typesOf = (defs: Defs, category: string) =>
  defsOf(defs, category, { withHidden: true }).filter(({ ItemValue }) => ItemValue !== "ODHQ");

/** What the practice has marked for everything else; else its first type. */
function usualType(defs: Defs): number | null {
  const all = defsOf(defs, "CommLogTypes", { withHidden: true });
  return (all.find(({ ItemValue }) => ItemValue === "MISC") ?? all[0])?.DefNum ?? null;
}

/** `omitsDefaults`: the practice wants type, mode and direction chosen each time (`EnterpriseCommlogOmitDefaults`). */
export function newDraft(now: { day: Day; minutes: number }, defs: Defs, omitsDefaults: boolean): Draft {
  return {
    ...now,
    type: omitsDefaults ? null : usualType(defs),
    mode: omitsDefaults ? null : "Phone",
    way: omitsDefaults ? null : "Received",
    note: "",
  };
}

// ---- Faults ----------------------------------------------------------------------------------------------------------------------------

/** As many bytes as the table holds. */
const longest = 65_535;
export type Faults = Partial<Record<keyof Draft, string>>;

/** What stands in the way of a save. What is typed wrong in a date or a time says its field. */
export function faultsOf({ day, minutes, type, mode, way, note }: Draft, omitsDefaults: boolean): Faults {
  return {
    ...(!day && { day: "Date is required." }),
    ...(minutes === null && { minutes: "Time is required." }),
    ...(omitsDefaults && type === null && { type: "Type is required." }),
    ...((mode === null && { mode: "Mode is required." }) as Faults),
    ...((way === null && { way: "Sent or Received is required." }) as Faults),
    ...(new TextEncoder().encode(note).length > longest && { note: "The note is too long to be stored." }),
  };
}

// ---- What is sent ----------------------------------------------------------------------------------------------------------------------

const fields = ["day", "minutes", "type", "mode", "way", "note"] as const;
export const isSame = (one: Draft, other: Draft): boolean => fields.every((field) => one[field] === other[field]);

/** The moment of a day and time in the practice, also in the weeks around a change of the clock. */
export function momentAt(day: Day, minutes: number, zone: Zone): string {
  const wall = Date.parse(`${day}T00:00:00Z`) + minutes * 60_000;
  let at = wall;
  for (let step = 0; step < 2; step++) {
    const shown = zone(at);
    at += wall - (Date.parse(`${shown.day}T00:00:00Z`) + shown.minutes * 60_000);
  }
  return new Date(at).toISOString();
}

export function newBody(draft: Draft, PatNum: number, zone: Zone): Schemas["CommlogNew"] {
  const { day, minutes, type, mode, way, note } = draft;
  return {
    PatNum,
    CommDateTime: day && minutes !== null ? momentAt(day, minutes, zone) : null,
    CommType: type,
    Mode_: mode ?? "None",
    SentOrReceived: way ?? "Neither",
    Note: note,
  };
}

/** Only what differs. So seconds that the fields don't show, and whatever a colleague changed beside it, stay as they are. */
export function changeBody(before: Draft, after: Draft, zone: Zone): Schemas["CommlogChange"] {
  const { day, minutes } = after;
  const isMoved = before.day !== day || before.minutes !== minutes;
  return {
    ...(isMoved && day && minutes !== null && { CommDateTime: momentAt(day, minutes, zone) }),
    ...(before.type !== after.type && { CommType: after.type }),
    ...(before.mode !== after.mode && after.mode && { Mode_: after.mode }),
    ...(before.way !== after.way && after.way && { SentOrReceived: after.way }),
    ...(before.note !== after.note && { Note: after.note }),
  };
}

const names: Record<(typeof fields)[number], string> = {
  day: "the date",
  minutes: "the time",
  type: "the type",
  mode: "the mode",
  way: "sent or received",
  note: "the note",
};

/**
 * Somebody else has changed the entry meanwhile. What one hasn't touched becomes theirs; what both changed stays as one typed it, and is
 * named, so that one looks before saving over it.
 */
export function joined(before: Draft, theirs: Draft, mine: Draft): { draft: Draft; both: readonly string[] } {
  const isMine = (field: (typeof fields)[number]) => mine[field] !== before[field];
  const clash = fields.filter(
    (field) => isMine(field) && theirs[field] !== before[field] && theirs[field] !== mine[field],
  );
  const draft = Object.fromEntries(fields.map((field) => [field, isMine(field) ? mine[field] : theirs[field]]));
  return { draft: draft as unknown as Draft, both: clash.map((field) => names[field]) };
}
