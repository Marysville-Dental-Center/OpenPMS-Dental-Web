// SPDX-License-Identifier: AGPL-3.0-or-later
// A lab case in words: how far it is, when it is due, and for which visit.
import type { Operations, Schemas } from "../../api/types";
import { addDays, type Day, shortDate, timeText } from "../../ui/dates";

/** `DateTimeDue` comes with the server after 1.0.0; an older one leaves it out. It goes from here when the specification has it. */
export type Shown = Schemas["LabCaseShown"] & { DateTimeDue?: string | null };
export type Window = Operations["getLabCaseEdit"]["Answer"];
export type LabCase = Window["LabCase"];
export type Visit = NonNullable<Window["Appointment"]>;
export type Product = NonNullable<LabCase["Products"]>[number];
export type Online = NonNullable<Window["Glidewell"]>;
export type Laboratory = Schemas["Laboratory"];
export type Turnaround = Schemas["LabTurnaround"];

// ---- Times ---------------------------------------------------------------------------------------------------------------------------

export interface Moment {
  day: Day;
  /** Since midnight, in the practice. */
  minutes: number;
}
/**
 * A time of the API as staff read it. It carries the practice's offset, so day and time stand in the text. Only what ends in "Z" has to be
 * brought into the practice's zone: `inPractice`.
 */
export function momentOf(time: string | null | undefined, inPractice: (time: string) => Moment): Moment | null {
  const parts = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(time ?? "");
  if (!time || !parts) return null;
  return time.endsWith("Z")
    ? inPractice(time)
    : { day: parts[1] as Day, minutes: Number(parts[2]) * 60 + Number(parts[3]) };
}
export const momentText = (moment: Moment | null): string =>
  moment ? `${shortDate(moment.day)} ${timeText(moment.minutes)}` : "";

/** How many days the second is after the first. */
export const daysBetween = (one: Day, other: Day): number =>
  Math.round((Date.parse(`${other}T00:00:00Z`) - Date.parse(`${one}T00:00:00Z`)) / 86_400_000);

// ---- How far it is -------------------------------------------------------------------------------------------------------------------

export const steps = [
  { field: "DateTimeCreated", name: "Created" },
  { field: "DateTimeSent", name: "Sent" },
  { field: "DateTimeRecd", name: "Received" },
  { field: "DateTimeChecked", name: "Quality Checked" },
] as const;
export type StepField = (typeof steps)[number]["field"];
type Times = Pick<LabCase, "DateTimeSent" | "DateTimeRecd" | "DateTimeChecked">;

export interface State {
  text: "Not Sent" | "Sent" | "Received" | "Quality Checked";
  /** When; of what isn't sent there is nothing. */
  time: string | null;
  kind: "plain" | "accent" | "good";
}
/** The last of the steps that has a time, whatever is missing before it. */
export function stateOf({ DateTimeSent, DateTimeRecd, DateTimeChecked }: Times): State {
  if (DateTimeChecked) return { text: "Quality Checked", time: DateTimeChecked, kind: "good" };
  if (DateTimeRecd) return { text: "Received", time: DateTimeRecd, kind: "good" };
  if (DateTimeSent) return { text: "Sent", time: DateTimeSent, kind: "accent" };
  return { text: "Not Sent", time: null, kind: "plain" };
}
/** What one clicks next in the list. */
export function nextStep(times: Times): { field: Exclude<StepField, "DateTimeCreated">; name: string } | null {
  const { text } = stateOf(times);
  if (text === "Not Sent") return { field: "DateTimeSent", name: "Sent" };
  if (text === "Sent") return { field: "DateTimeRecd", name: "Received" };
  return text === "Received" ? { field: "DateTimeChecked", name: "Checked" } : null;
}

// ---- The visit -----------------------------------------------------------------------------------------------------------------------

/** The procedures are the same words for a planned one, but of its time only the day means anything, and mostly not even that. */
export function visitText({ AptStatus, AptDateTime }: Visit, today: Day, inPractice: (time: string) => Moment): string {
  if (AptStatus === "UnschedList") return "Unscheduled";
  const at = momentOf(AptDateTime, inPractice);
  if (!at) return "No date";
  return `${at.day === today ? "Today, " : ""}${shortDate(at.day)}, ${timeText(at.minutes)}`;
}

/** How the day it is due stands to the visit, and whether it came in time. Nothing where there is nothing to say. */
export function dueWords({
  due,
  received,
  visit,
  now,
}: {
  due: Moment | null;
  received: Moment | null;
  visit: Moment | null;
  now: Moment;
}): string {
  if (!due) return "";
  const isLater = (one: Moment, other: Moment) =>
    one.day > other.day || (one.day === other.day && one.minutes > other.minutes);
  const words: string[] = [];
  if (visit) {
    const days = daysBetween(due.day, visit.day);
    const count = days === 1 ? "One day" : `${days} days`;
    words.push(
      days < 0 ? "Later than the visit." : days === 0 ? "On the day of the visit." : `${count} before the visit.`,
    );
  }
  if (received) words.push(isLater(received, due) ? "It came late." : "It came in time.");
  else if (isLater(now, due)) words.push("It isn't here yet.");
  return words.join(" ");
}

// ---- The list ------------------------------------------------------------------------------------------------------------------------

export const views = ["Open", "All", "Without a visit"] as const;
export type View = (typeof views)[number];

/** So many days before a visit its case should be here. */
const near = 3;
/** The visit is near, or was already, and the case isn't here. */
export function isMissing(row: Shown, today: Day): boolean {
  const day = row.AptDateTime?.slice(0, 10);
  const isToCome = row.AptStatus === "Scheduled" || row.AptStatus === "ASAP";
  return isToCome && !row.DateTimeRecd && !row.DateTimeChecked && day !== undefined && day <= addDays(today, near);
}
export const inView = (rows: readonly Shown[], view: View): readonly Shown[] =>
  view === "All" ? rows : rows.filter((row) => (view === "Without a visit") === (row.AptNum === null));

/** As the appointment book calls them. */
const statusWords: Partial<Record<NonNullable<Shown["AptStatus"]>, string>> = {
  UnschedList: "Unscheduled",
  PtNote: "Patient Note",
};
export const statusText = ({ AptStatus }: Shown): string => (AptStatus ? (statusWords[AptStatus] ?? AptStatus) : "");

/** Last name first, as in every list. */
export function patientName({
  LName,
  FName,
  MiddleI,
  Preferred,
}: Pick<Shown, "LName" | "FName" | "MiddleI" | "Preferred">): string {
  const rest = [Preferred && `'${Preferred}'`, FName, MiddleI].filter(Boolean).join(" ");
  return rest ? `${LName}, ${rest}` : LName;
}

/** Where Go to Appointment leads, or why not. */
export function wayToVisit({
  AptNum,
  AptStatus,
  AptDateTime,
}: Pick<Shown, "AptNum" | "AptStatus" | "AptDateTime">): { to: string } | { why: string } {
  if (AptNum === null) return { why: "There are no appointments for unattached lab cases." };
  if (AptStatus === "UnschedList") return { why: "Cannot go to an unscheduled appointment." };
  if (AptStatus === "Planned") return { why: "It is a planned appointment: it isn't in the book." };
  return AptDateTime
    ? { to: `/appointments/book?date=${AptDateTime.slice(0, 10)}` }
    : { why: "The appointment has no date." };
}
