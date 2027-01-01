// SPDX-License-Identifier: AGPL-3.0-or-later
// Workflow's words: states, counts, schedules, why a job can't be turned on (WorkflowView and PracticeJobs of the Windows app).
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import type { Now } from "../../app/clock";
import { troubleOf } from "../../app/problems";
import { shortDate, timeText } from "../../ui/dates";
import type { MarkKind } from "../../ui/Mark";
import { inWords } from "./form";

export type Job = Schemas["WorkflowJob"];
export type JobType = Schemas["WorkflowJobType"];
export type WorkflowRun = Schemas["WorkflowRun"];
export type RunItem = Schemas["WorkflowRunItem"];
export type Template = Schemas["WorkflowTemplate"];

export type InPractice = (at: number | string) => Now;

/** The time alone today, otherwise with its day. */
export function momentText(at: string | null | undefined, inPractice: InPractice, now = Date.now()): string {
  if (!at) return "";
  const { day, minutes } = inPractice(at);
  return day === inPractice(now).day ? timeText(minutes) : `${shortDate(day)} ${timeText(minutes)}`;
}

/** "Cancelled" is what the API says; here it has one l. */
export const word = (name: string | null | undefined): string =>
  name ? inWords(name).replace("Cancelled", "Canceled") : "";

export function countsText(counts: Schemas["WorkflowRunCounts"]): string {
  const all = [
    [counts.Sent, "sent"],
    [counts.Done, "done"],
    [counts.Skipped, "skipped"],
    [counts.Deferred, "deferred"],
    [counts.Failed, "failed"],
  ] as const;
  const parts = all
    .filter(([count]) => (count ?? 0) > 0)
    .map(([count, name]) => `${count?.toLocaleString("en-US")} ${name}`);
  return parts.join(", ") || "nothing";
}

export const runMarks: Readonly<Record<WorkflowRun["State"], MarkKind>> = {
  Queued: "plain",
  Running: "accent",
  Succeeded: "good",
  PartlySucceeded: "attention",
  Failed: "danger",
  Cancelled: "plain",
};
export const outcomeMarks: Readonly<Record<string, MarkKind>> = {
  Sent: "good",
  Done: "good",
  Failed: "danger",
  Deferred: "attention",
};
export const canCancel = ({ State }: WorkflowRun): boolean => State === "Queued" || State === "Running";

export const jobStates: Readonly<Record<Job["State"], { text: string; mark: MarkKind }>> = {
  Idle: { text: "Waiting", mark: "plain" },
  Running: { text: "Running", mark: "accent" },
  Failing: { text: "Failing", mark: "danger" },
  Paused: { text: "Off", mark: "plain" },
};

export const availabilityText = (availability: JobType["Availability"]): string =>
  availability === "Available"
    ? "Yes"
    : availability === "WaitingForBillingEngine"
      ? "Waits for the billing engine"
      : availability === "Unconfigured"
        ? "Needs a connection set up"
        : inWords(availability);

/** Nothing when it can be turned on. */
export function whyNotOn(availability: JobType["Availability"] | undefined): string | undefined {
  if (availability === "WaitingForBillingEngine")
    return "This kind of job waits for the server's billing engine. It can be saved, but not turned on.";
  if (availability === "Unconfigured")
    return "This kind of job needs an outside connection the practice has not turned on yet (a messaging provider or a clearinghouse channel). It can be saved, but not turned on.";
  return undefined;
}

// ---- When a job runs ------------------------------------------------------------------------------------------------------------------

/** These take their times from the practice's setup; a server that knows it lists the feature on `/workflow/jobs`. */
const fromPractice: Readonly<Record<string, { feature?: string; where: string }>> = {
  InsuranceCheck: {
    feature: "PracticeSchedule",
    where: "the Ins Verify Batch times in Setup > Advanced Setup > Scheduled Processes",
  },
  RecallSync: {
    feature: "RecallSync",
    where: "the Recall Sync times in Setup > Advanced Setup > Scheduled Processes",
  },
  ClaimSnapshot: {
    feature: "ClaimSnapshot",
    where: "the run time of claim snapshots in Setup > Preferences > Family - General",
  },
  HieExport: { where: "its HIE setting in Setup > Advanced Setup > HIE" },
};
export const isSetByPractice = ({ TriggerFrom }: Pick<Job, "TriggerFrom">): boolean => TriggerFrom === "Practice";
export const willBeSetByPractice = (type: string, jobs: readonly Job[], features: ReadonlySet<string>): boolean =>
  jobs.some((job) => job.JobType === type && isSetByPractice(job)) ||
  features.has(fromPractice[type]?.feature ?? "nothing");
/** The server makes these jobs itself, one for each setting. */
export const isMadeByServer = (type: string): boolean => type === "HieExport";

const clock = (time: string): string => {
  const found = /^(\d\d):(\d\d)$/.exec(time);
  return found ? timeText(Number(found[1]) * 60 + Number(found[2])) : time;
};
const and = (words: readonly string[]): string =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

/** "Daily at 9:00 AM and 5:30 PM" */
export function triggerText({ Kind, Schedule, EventTypes }: Schemas["WorkflowTrigger"]): string {
  if (Kind === "Manual") return "Only with Run now";
  if (Kind === "Event") return EventTypes?.length ? `On ${EventTypes.join(", ")}` : "On an event";
  if (!Schedule) return "No time set";
  const at = Schedule.Times?.length ? ` at ${and(Schedule.Times.map(clock))}` : "";
  const days = Schedule.DaysOfWeek?.length ? ` on ${and(Schedule.DaysOfWeek)}` : "";
  switch (Schedule.Kind) {
    case "Interval": {
      const window =
        Schedule.WindowStart && Schedule.WindowEnd
          ? `, ${clock(Schedule.WindowStart)} to ${clock(Schedule.WindowEnd)}`
          : "";
      return `Every ${Schedule.Every ?? "?"}${days}${window}`;
    }
    case "Daily":
      return `Daily${at}`;
    case "Weekly":
      return `Weekly${days}${at}`;
    default:
      return `Monthly${Schedule.DaysOfMonth?.length ? ` on day ${and(Schedule.DaysOfMonth.map(String))}` : ""}${at}`;
  }
}

/** For a job whose times are the practice's: what they are, and where they are set. */
export function practiceText(type: string, trigger?: Schemas["WorkflowTrigger"]): string {
  const where = fromPractice[type]?.where ?? "the practice's setup";
  if (!trigger) return `It runs by ${where}.`;
  if (!trigger.Schedule) return `No time is set, so it runs only with Run now. It runs by ${where}.`;
  return `${triggerText(trigger)}, by ${where}.`;
}

// ---- What went wrong ------------------------------------------------------------------------------------------------------------------

const more: Readonly<Record<string, string>> = {
  job_type_unavailable: "This kind of job cannot run yet on this server.",
  run_in_progress: "A run of this job is in progress: turn the job off or wait for the run to end.",
  job_disabled: "The job is off: turn it on first.",
  job_required: "The server needs this job: turn it off instead.",
  job_made_by_implementation: "The server makes these jobs itself, one for each HIE setting.",
  trigger_from_practice: "This job runs at the times of its action in Scheduled Processes: change them there.",
};

export function wordsFor(error: unknown): string {
  const { title, text } = troubleOf(error);
  const code = error instanceof ApiError ? error.code : "";
  return [title, text, more[code]].filter(Boolean).join(". ").replaceAll("..", ".");
}

/** Which field the server didn't take, by the field's path: `Settings.Steps[1].TemplateNum` belongs to `Settings.Steps`. */
export function faultsOf(error: unknown, keys: readonly string[]): { byKey: Record<string, string>; rest: string[] } {
  const byKey: Record<string, string> = {};
  const rest: string[] = [];
  for (const { field = "", message = "" } of error instanceof ApiError ? (error.problem.errors ?? []) : []) {
    const words = message || "Not accepted.";
    let path = field.replace(/\[\d+\]/g, "");
    while (path && !keys.includes(path)) path = path.includes(".") ? path.slice(0, path.lastIndexOf(".")) : "";
    if (path) byKey[path] = [byKey[path], path === field ? words : `${field}: ${words}`].filter(Boolean).join(" ");
    else rest.push(field ? `${field}: ${words}` : words);
  }
  return { byKey, rest };
}

/** Somebody else has saved it since it was opened here. The form goes on from theirs (`useBegun`). */
export const isFaster = (error: unknown): boolean => error instanceof ApiError && error.status === 412;
export const faster =
  "Someone else changed this just now. What you changed still stands here, and the rest is as they saved it. Save puts yours in place of theirs.";
