// SPDX-License-Identifier: AGPL-3.0-or-later
// Where an employee stands with the time clock, and what can follow (ControlManage.SelectEmpI). The API decides; this says what to offer.

import { ApiError } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { timeText } from "../../../ui/dates";
import { timeFrom } from "../../../ui/times";

export type State = Schemas["ClockState"];
export type Punch = Operations["punchClockEvent"]["Body"]["Punch"];
/** What one clocks out for. */
export type Out = Exclude<Punch, "In">;
export type ClockEvent = Schemas["ClockEvent"];

/** `never`: a new employee. `in`: at work, also until a clock-out that was entered ahead of time. */
export type Standing = "never" | "in" | "break" | "out";

export function standingOf(state: State, now: number): Standing {
  if (state.LastClockStatus === null) return state.IsOpen ? "in" : "never";
  if (state.LastClockStatus === "Break" && state.IsOpen) return "break";
  if (state.IsOpen) return "in";
  return state.Until !== null && Date.parse(state.Until) > now ? "in" : "out";
}

/** Without breaks (preference ClockEventAllowBreak) Lunch is called Break, and works as Lunch. */
export const statusText = (status: string, hasBreaks: boolean): string =>
  !hasBreaks && status === "Lunch" ? "Break" : status;

export function standingText(state: State, standing: Standing, hasBreaks: boolean): string {
  if (standing === "never") return "Never clocked in";
  if (standing === "in") return "Working";
  return statusText(state.LastClockStatus ?? "", hasBreaks);
}

/** "Clock Out For:", in the order of the Windows app. */
export const outsOf = (hasBreaks: boolean): readonly { value: Out; text: string }[] =>
  (hasBreaks ? (["Home", "Lunch", "Break"] as const) : (["Home", "Lunch"] as const)).map((value) => ({
    value,
    text: statusText(value, hasBreaks),
  }));

/** Whether what the server has is what this punch makes. */
export const isMade = (punch: Punch, state: State, standing: Standing): boolean =>
  punch === "In" ? standing === "in" : standing !== "in" && standing !== "never" && state.LastClockStatus === punch;

/** "8:02 AM" of a time as the API writes it: it is the practice's already. */
export const clockText = (time: string | null | undefined): string => {
  const minutes = timeFrom(time);
  return minutes === null ? "" : timeText(minutes);
};

export const doneText = (punch: Punch, time: string, hasBreaks: boolean): string =>
  punch === "In"
    ? `Clocked in at ${clockText(time)}.`
    : `Clocked out for ${statusText(punch, hasBreaks)} at ${clockText(time)}.`;

/** What the API says against a punch, in the words of the Windows app (Punches.GetRefusal). Nothing: what holds everywhere says enough. */
export function refusalText(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  const { NotBefore, Until } = error.problem;
  switch (error.code) {
    case "too_early":
      return NotBefore ? `Cannot clock in until ${clockText(NotBefore)}.` : "It is too early to clock in.";
    case "already_clocked_in":
      return "Already clocked in.";
    case "clocked_in_until":
      return Until ? `Already clocked in until ${clockText(Until)}.` : "Already clocked in.";
    case "never_clocked_in":
      return "New employee never clocked in.";
    case "on_break":
      return "Already clocked out for break.";
    case "already_clocked_out":
      return "Already clocked out.";
    case "timecard_not_own":
      return "This is somebody else's time card.";
    default:
      return null;
  }
}

export interface Span {
  key: number;
  from: string;
  /** Empty while it lasts. */
  to: string;
  /** What it was ended for; of a break "Break". */
  for: string;
  isBreak: boolean;
}

/** What the server has of a day, in the order of its times. */
export const spansOf = (events: readonly ClockEvent[], hasBreaks: boolean): readonly Span[] =>
  [...events]
    .sort((one, other) => ((one.TimeDisplayed1 ?? "") < (other.TimeDisplayed1 ?? "") ? -1 : 1))
    .map((one) => ({
      key: one.ClockEventNum ?? 0,
      from: clockText(one.TimeDisplayed1),
      to: clockText(one.TimeDisplayed2),
      for: one.ClockStatus === "Break" || one.TimeDisplayed2 ? statusText(one.ClockStatus ?? "", hasBreaks) : "",
      isBreak: one.ClockStatus === "Break",
    }));
