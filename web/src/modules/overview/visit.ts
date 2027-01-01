// SPDX-License-Identifier: AGPL-3.0-or-later
// The card Next visit: which one it is, and what is known of it. And the card Family, as both come with the same answer.
import { type Day, shortDate, timeText } from "../../ui/dates";
import type { LabCase, Times, Visit, Visits } from "./answers";
import { type Lists, type Stamp, stamps } from "./lists";
import { joined, type Moment, momentOf, visitWords, type Zone } from "./words";

export interface NextVisit {
  AptNum: number;
  /** "Today, 9:00 AM" */
  when: string;
  /** What is done, who does it, and where. */
  about: string;
}

export interface VisitFacts {
  next: NextVisit | null;
  /** What could be given a time before another visit is made. */
  unscheduled: number;
  planned: number;
  /** "Recall due 5/12/2027", or "" without one. */
  recall: string;
  isRecallPast: boolean;
  /** No appointment may be made for this patient. */
  isRestricted: boolean;
}

/** DR (HYG): who does it, and who else; the hygienist first where it is a hygiene visit. */
export function providersOf({ IsHygiene, ProvNum, ProvHyg }: Visit, lists: Lists): string {
  const [first, second] = (IsHygiene ? [ProvHyg, ProvNum] : [ProvNum, ProvHyg]).map(lists.provider);
  return first && second ? `${first} (${second})` : first || second || "";
}

/** The first one with a time that isn't over by its status: today's as well, also when its hour has passed. */
export function nextOf(visits: Visits, today: Day): Visit | undefined {
  return visits.Items.filter(
    ({ AptStatus, AptDateTime }) =>
      (AptStatus === "Scheduled" || AptStatus === "ASAP") && (AptDateTime?.slice(0, 10) ?? "") >= today,
  ).sort((one, other) => ((one.AptDateTime ?? "") < (other.AptDateTime ?? "") ? -1 : 1))[0];
}

/** As the program counts: one whose procedures are all complete is done. */
const isPlanned = ({ AptStatus, Procedures = [] }: Visit): boolean =>
  AptStatus === "Planned" && !(Procedures.length > 0 && Procedures.every(({ ProcStatus }) => ProcStatus === "C"));

type Recall = Visits["Family"][number]["Recall"];

/** From its day on a recall counts as due, as in the program, where the date turns red. */
const isPast = (recall: Recall, today: Day): boolean =>
  recall !== null && !recall.IsDisabled && recall.DateDue !== null && recall.DateDue <= today;

function recallWords(recall: Recall): string {
  if (!recall) return "";
  if (recall.IsDisabled) return "Recall disabled";
  const due = recall.DateDue ? `Recall due ${shortDate(recall.DateDue)}` : "";
  const scheduled = recall.DateScheduled ? `scheduled ${shortDate(recall.DateScheduled)}` : "";
  return due && scheduled ? `${due}, ${scheduled}` : due || (scheduled && `Recall ${scheduled}`);
}

export function visitFacts(visits: Visits, lists: Lists, today: Day, zone: Zone): VisitFacts {
  const next = nextOf(visits, today);
  const at = momentOf(next?.AptDateTime, zone);
  const recall = visits.Family.find(({ PatNum }) => PatNum === visits.Patient.PatNum)?.Recall ?? null;
  return {
    next:
      next && at
        ? {
            AptNum: next.AptNum,
            when: visitWords(at, today),
            about: joined(next.ProcDescript, providersOf(next, lists), lists.operatory(next.Op)),
          }
        : null,
    unscheduled: visits.Undated.length + visits.Items.filter(({ AptStatus }) => AptStatus === "UnschedList").length,
    planned: visits.Items.filter(isPlanned).length,
    recall: recallWords(recall),
    isRecallPast: isPast(recall, today) && !recall?.DateScheduled,
    isRestricted: visits.Patient.IsScheduleRestricted,
  };
}

// ---- Its status, from a read of its own ----------------------------------------------------------------------------------------------

/** The times that were filled in, in their order. Their day counts for nothing: the visit's does. */
export function stampsOf(times: Times, zone: Zone): readonly { stamp: Stamp; at: Moment }[] {
  return stamps.flatMap((stamp) => {
    const at = momentOf(times[`DateTime${stamp}`], zone);
    return at && at.minutes !== null ? [{ stamp, at }] : [];
  });
}

export interface StatusFacts {
  /** The practice's word, with the time where the practice has tied one to it: "Arrived 8:52 AM". */
  text: string;
  /** The patient is here, and nobody has taken them in yet. */
  isWaiting: boolean;
}

/** Null where the practice has no word for it. */
export function statusFacts(times: Times, lists: Lists, zone: Zone): StatusFacts | null {
  const name = lists.def(times.Confirmed);
  const tied = stampsOf(times, zone).find(({ stamp }) => lists.statusOf[stamp] === times.Confirmed);
  const text = tied?.at.minutes ? `${name || tied.stamp} ${timeText(tied.at.minutes)}` : name;
  return text ? { text, isWaiting: times.Confirmed === lists.statusOf.Arrived } : null;
}

export interface LabFacts {
  LabCaseNum: number;
  text: string;
  /** It is there, so nothing stands in the way of the visit. */
  isHere: boolean;
}

/** In the words that stand on an appointment in the book. */
export const labFacts = (cases: readonly LabCase[]): readonly LabFacts[] =>
  cases.map(({ LabCaseNum = 0, DateTimeChecked, DateTimeRecd, DateTimeSent, DateTimeDue }) => {
    const due = DateTimeDue ? `, Due: ${shortDate(DateTimeDue.slice(0, 10))}` : "";
    if (DateTimeChecked) return { LabCaseNum, text: "Lab Quality Checked", isHere: true };
    if (DateTimeRecd) return { LabCaseNum, text: "Lab Received", isHere: true };
    return { LabCaseNum, text: `${DateTimeSent ? "Lab Sent" : "Lab Not Sent"}${due}`, isHere: false };
  });

// ---- Family --------------------------------------------------------------------------------------------------------------------------

export interface Member {
  PatNum: number;
  name: string;
  /** "49 · guarantor", "12 · due for recall" */
  about: string;
  isDue: boolean;
}

/** Everybody but the patient. The answer has the guarantor first. */
export function familyFacts(visits: Visits, today: Day): readonly Member[] {
  return visits.Family.map((one, at) => {
    const isDue = isPast(one.Recall, today) && !one.Recall?.DateScheduled;
    return {
      PatNum: one.PatNum,
      name: `${one.FName} ${one.LName}`.trim(),
      about: joined(one.AgeYears?.toString(), at === 0 && "guarantor", isDue && "due for recall"),
      isDue,
    };
  }).filter(({ PatNum }) => PatNum !== visits.Patient.PatNum);
}
