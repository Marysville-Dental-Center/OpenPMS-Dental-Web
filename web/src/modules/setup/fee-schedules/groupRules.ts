// SPDX-License-Identifier: AGPL-3.0-or-later
// Clinics that share the fees of a schedule: which can be added, and what a group can't be saved with (FormFeeSchedGroupEdit.cs).
import type { Group } from "../procedure-codes/fees";

export interface Draft {
  name: string;
  sched: number | null;
  clinics: readonly number[];
  /** Whose fees all get at the beginning. 0: the default fees of the schedule. */
  from: number;
}

/** The clinics of the schedule's other groups. */
export const takenIn = (groups: readonly Group[], own: number, sched: number | null): ReadonlySet<number> =>
  new Set(groups.filter((one) => one.key !== own && one.sched === sched).flatMap(({ clinics }) => clinics));

/** New, without clinics, or of another schedule: then all get the fees of one clinic, or the default ones. */
export const beginsAnew = (group: Group | undefined, draft: Draft): boolean =>
  !group || group.clinics.length === 0 || group.sched !== draft.sched;

export function faultOf(draft: Draft, taken: ReadonlySet<number>, nameOf: (clinic: number) => string): string | null {
  if (!draft.name.trim()) return "Please enter a description.";
  if (!draft.sched) return "Please select a fee schedule.";
  const twice = draft.clinics.filter((one) => taken.has(one));
  if (twice.length > 0)
    return `The following clinic(s) already exist in a fee schedule group for the selected fee schedule: ${twice
      .map(nameOf)
      .join(", ")}`;
  if (draft.clinics.length === 0)
    return "This group contains no clinics. Clinics are required to make Fee Schedule Groups.";
  return null;
}

const isSame = (one: readonly number[], other: readonly number[]) =>
  one.length === other.length && one.every((key) => other.includes(key));

/** What is asked before fees are changed. Nothing when none are. */
export const questionOf = (group: Group | undefined, draft: Draft): string | null =>
  beginsAnew(group, draft)
    ? "Fees are about to be updated. Continue?"
    : group && !isSame(group.clinics, draft.clinics)
      ? "Clinics added to the group will have their fees updated to match the group. Clinics removed from the group will not have their fees changed. Continue?"
      : null;
