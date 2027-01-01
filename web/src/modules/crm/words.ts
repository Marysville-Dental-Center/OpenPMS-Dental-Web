// SPDX-License-Identifier: AGPL-3.0-or-later
// The CRM's words: statuses, why somebody is in the inbox, how an item closed (CommFormat and CrmFlow of the Windows app). What the API may
// name later and this page doesn't know is shown as it is.
import type { Schemas } from "../../api/types";
import type { Now } from "../../app/clock";
import { parts, shortDate, timeText } from "../../ui/dates";

export type Contact = Schemas["CommContact"];
export type Stage = Schemas["CommContactStage"];
export type LostReason = Schemas["CommLostReason"];
export type Reason = Schemas["CommInboxReason"];

/** Of any moment, the day and the time in the practice: `useInPractice()`. */
export type InPractice = (at: number | string) => Now;

/** What the words need to know: the practice's clock, and who is who. */
export interface Around {
  inPractice: InPractice;
  /** In milliseconds, by the server's clock. */
  now: number;
  /** Empty for a user that nobody knows. */
  user: (UserNum: number) => string;
}

const noCallerId = "(no caller ID)";

/** (503) 555-0100; another number as the API gives it. */
export function phoneText(phone: string | null | undefined): string {
  const text = phone?.trim();
  if (!text) return noCallerId;
  const found = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(text);
  return found ? `(${found[1]}) ${found[2]}-${found[3]}` : text;
}

/** One line, and not endless: what a text or a web message says comes from outside. */
export function oneLine(text: string | null | undefined, most = 300): string {
  const line = (text ?? "").replace(/[\p{Cc}\s]+/gu, " ").trim();
  return line.length > most ? `${line.slice(0, most)}...` : line;
}

// ---- Status ---------------------------------------------------------------------------------------------------------------------------

/** The statuses that one can give, in their order. "Patient": a lead becomes a new patient, anyone else an existing one. */
export const statuses = [
  { stage: "New", text: "New", means: "Not sorted yet." },
  { stage: "Lead", text: "Lead", means: "Could become a new patient." },
  { stage: "Patient", text: "Patient", means: "A lead who booked, or a number that is already a patient's." },
  {
    stage: "Lost",
    text: "Not going ahead",
    means: "A lead who will not book. Nothing of theirs comes to the inbox until they call or text again.",
  },
  { stage: "Spam", text: "Spam", means: "Sales calls, robocalls and the like." },
  { stage: "Business", text: "Business", means: "A lab, an insurer, a pharmacy; not a lead." },
] as const satisfies readonly { stage: Stage; text: string; means: string }[];
export type Status = (typeof statuses)[number]["stage"];

/** Under which of them a contact stands. */
export const statusOf = (stage: Stage): Status =>
  stage === "NewPatient" || stage === "ExistingPatient" ? "Patient" : stage;

export const stageText = (stage: Stage): string => {
  if (stage === "NewPatient") return "Patient (new patient)";
  if (stage === "ExistingPatient") return "Patient (already a patient)";
  return statuses.find((one) => one.stage === stage)?.text ?? stage;
};

const lost: Readonly<Record<LostReason, string>> = {
  InNetworkOnly: "Wants in-network only",
  PublicCoverage: "Public coverage we don't take",
  InsuranceNotTaken: "Insurance we don't take",
  TreatmentNotOffered: "Treatment we don't offer",
  TooFar: "Too far away",
  Cost: "Cost",
  ChoseElsewhere: "Chose another office",
  NoResponse: "Stopped responding",
  Other: "Other (see notes)",
};
export const lostText = (reason: LostReason): string => lost[reason] ?? reason;
/** First what means that the practice was no fit, then what was the person's own choice. */
export const lostGroups: readonly { title: string; reasons: readonly LostReason[] }[] = [
  {
    title: "Not a good fit for us",
    reasons: ["InNetworkOnly", "PublicCoverage", "InsuranceNotTaken", "TreatmentNotOffered", "TooFar"],
  },
  { title: "Their choice", reasons: ["Cost", "ChoseElsewhere", "NoResponse", "Other"] },
];

/** In the words of a list: "Patient", and below it "already a patient". */
export function statusLines({ Stage, LostReason }: Contact): { text: string; about?: string } {
  const text = statuses.find((one) => one.stage === statusOf(Stage))?.text ?? Stage;
  if (Stage === "NewPatient") return { text, about: "new patient" };
  if (Stage === "ExistingPatient") return { text, about: "already a patient" };
  return Stage === "Lost" && LostReason ? { text, about: lostText(LostReason) } : { text };
}

// ---- Who ------------------------------------------------------------------------------------------------------------------------------

/** Whether there is a name, of their own or of their chart. Otherwise `DisplayName` is only the number. */
const hasName = ({ FName, LName, PatientName }: Contact): boolean =>
  [FName, LName, PatientName].some((one) => one?.trim());

/** The name; without one the number. What the phone company calls them is no name of theirs and stands apart, as `callerId`. */
export const contactName = (contact: Contact): string =>
  hasName(contact) && contact.DisplayName?.trim() ? oneLine(contact.DisplayName, 200) : phoneText(contact.Phone);
/** The name that the phone company sends, of the row's own call when it has one. */
export const callerId = (contact: Contact, ofCall?: string | null): string =>
  oneLine(ofCall?.trim() ? ofCall : contact.CallerName, 100);
/** Below a name; empty where the number stands in the name's place already. */
export const numberBelow = (contact: Contact): string => (hasName(contact) ? phoneText(contact.Phone) : "");

// ---- Times ----------------------------------------------------------------------------------------------------------------------------

const monthDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** "Nov 28", and with its year in another one: "Nov 28, 2025". Also of today, as it stands within a sentence. */
export function dayText(at: string, { inPractice, now }: Around): string {
  const { day } = inPractice(at);
  const { year } = parts(day);
  const text = monthDay.format(new Date(`${day}T00:00:00Z`));
  return year === parts(inPractice(now).day).year ? text : `${text}, ${year}`;
}

export const clockText = (at: string, { inPractice }: Around): string => timeText(inPractice(at).minutes);

/** "10:42 AM" today, otherwise "Nov 28 10:42 AM". */
export function shortMoment(at: string, around: Around): string {
  const isToday = around.inPractice(at).day === around.inPractice(around.now).day;
  return isToday ? clockText(at, around) : `${dayText(at, around)} ${clockText(at, around)}`;
}

/** "12 min", "3 h 5 min", "2 days". */
export function waitedText(milliseconds: number): string {
  const minutes = Math.floor(milliseconds / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"}`;
}

/** "00:03:12" as 3:12, "01:03:12" as 1:03:12. */
export function durationText(duration: string | null | undefined): string {
  const found = /^(\d+):(\d+):(\d+)$/.exec(duration?.trim() ?? "");
  if (!found) return duration?.trim() ?? "";
  const [hours, minutes] = [Number(found[1]), Number(found[2])];
  const seconds = (found[3] ?? "").padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

// ---- Reached, booked ------------------------------------------------------------------------------------------------------------------

export function reachedText({ Contacted }: Contact, around: Around): string {
  if (!Contacted) return "";
  const day = Contacted.DateTime ? ` ${dayText(Contacted.DateTime, around)}` : "";
  if (Contacted.State === "NotYet") return "Not reached yet";
  return Contacted.State === "Tried" ? `Called${day}, no answer` : `Reached${day}`;
}

export function bookedText({ Booking }: Contact, around: Around): string {
  if (!Booking) return "";
  const day = Booking.AptDateTime ? ` ${dayText(Booking.AptDateTime, around)}` : "";
  if (Booking.State === "None") return "Not booked";
  return Booking.State === "Scheduled" ? `Booked${day}` : `First visit${day}`;
}

// ---- Inbox ----------------------------------------------------------------------------------------------------------------------------

const reasonTexts: Readonly<Record<Reason, string>> = {
  NewNumber: "New number to sort",
  MissedCall: "Missed call",
  AnsweredByService: "Answering service took the call",
  Voicemail: "Voicemail",
  InboundText: "Text",
  RepeatHangup: "Called twice, hung up",
  FollowUpDue: "Follow-up due",
  CallNote: "Answered: needs a note",
  PutInInbox: "Put in inbox",
  IncomingFax: "Fax",
  WebMessage: "Web message",
};
export const reasons = Object.keys(reasonTexts) as readonly Reason[];
export const reasonText = (reason: Reason): string => reasonTexts[reason] ?? reason;
export const isReason = (text: string | undefined): text is Reason => text !== undefined && text in reasonTexts;

// ---- Calls and sync ---------------------------------------------------------------------------------------------------------------------

/** "11/28/2026 10:42 AM" */
export function momentText(at: string | null | undefined, around: Pick<Around, "inPractice">): string {
  if (!at) return "";
  const { day, minutes } = around.inPractice(at);
  return `${shortDate(day)} ${timeText(minutes)}`;
}

const outcomes: Readonly<Record<Schemas["CommCallOutcome"], string>> = {
  GreetingHangup: "Hung up at the greeting",
  RingHangup: "Not answered",
  AnsweredByService: "Answering service",
  AnsweredByStaff: "Answered",
  MenuVoicemail: "Voicemail",
  DirectVoicemail: "Voicemail",
  MenuVoicemailEmpty: "Reached voicemail, no message",
  DirectVoicemailEmpty: "Reached voicemail, no message",
  OutboundAnswered: "Answered",
  OutboundUnanswered: "Not answered",
  Other: "Other",
};
export const outcomeText = ({ State, Outcome }: Pick<Schemas["CommCall"], "State" | "Outcome">): string =>
  State === "Ended" ? (Outcome ? (outcomes[Outcome] ?? Outcome) : "") : State;
export const directionText = (direction: Schemas["CommDirection"]): string => (direction === "Inbound" ? "In" : "Out");

type Source = Schemas["CommSourceStatus"];
const sources: Readonly<Record<Source["Source"], string>> = {
  CallHistory: "Call history",
  LiveCalls: "Calls going on now",
  Texts: "Texts",
  Email: "Email",
  Fax: "Fax",
  ChartMatching: "Chart matching",
  Inbox: "Inbox",
};
const states: Readonly<Record<Source["State"], string>> = {
  Ok: "OK",
  Stale: "Behind",
  Failing: "Down",
  Disabled: "Off",
};
export const sourceText = (source: Source["Source"]): string => sources[source] ?? source;
export const stateText = (state: Source["State"]): string => states[state] ?? state;
export const isDown = ({ State }: Pick<Source, "State">): boolean => State === "Stale" || State === "Failing";

/** What went wrong with a source of late, in one line. */
export function problemText(source: Source, around: Around): string {
  const { ConsecutiveFailures = 0, DateTimeLastError, LastError, LastWarning, DateTimeLastWarning } = source;
  const all: string[] = [];
  if (ConsecutiveFailures > 0) {
    const last = DateTimeLastError ? `, last ${clockText(DateTimeLastError, around)}` : "";
    const error = oneLine(LastError, 200);
    all.push(`${ConsecutiveFailures.toLocaleString("en-US")} failed in a row${last}${error && `: ${error}`}`);
  }
  const warning = oneLine(LastWarning, 200);
  if (warning)
    all.push(`Warning${DateTimeLastWarning ? ` at ${clockText(DateTimeLastWarning, around)}` : ""}: ${warning}`);
  return all.join("; ");
}
