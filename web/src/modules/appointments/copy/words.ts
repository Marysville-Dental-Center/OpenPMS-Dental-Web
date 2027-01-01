// SPDX-License-Identifier: AGPL-3.0-or-later
// The words of the copy of the schedule (docs/pages/schedule-copy.md). Nothing may be read as "no allergies" that doesn't mean it.
import type { CopiedDay, CopiedRow } from "../../../api/client";
import { longDate, timeText } from "../../../ui/dates";

const statuses: Readonly<Record<string, string>> = {
  Scheduled: "Scheduled",
  Complete: "Complete",
  Broken: "Broken",
  PtNote: "Patient note",
  PtNoteCompleted: "Patient note",
};

export const statusOf = ({ Status, Confirmation }: CopiedRow): string =>
  [statuses[Status] ?? Status, Confirmation].filter(Boolean).join("\n");

export const minutesOf = (Time: string): number => Number(Time.slice(0, 2)) * 60 + Number(Time.slice(3, 5));

export const phonesOf = ({ WirelessPhone, HmPhone, WkPhone }: CopiedRow): string =>
  Object.entries({ Cell: WirelessPhone, Hm: HmPhone, Wk: WkPhone })
    .filter(([, number]) => number.trim())
    .map(([kind, number]) => `${kind}: ${number.trim()}`)
    .join("\n");

const unknown = "see the chart";
const states: Readonly<Record<string, string>> = {
  None: "None",
  NoneActive: "None active",
  NotEntered: "Not entered",
};

/** Whatever the word says: an entry beside "None" is told. */
const listed = (state: string, items: readonly string[]): string =>
  items.length > 0 ? items.join(", ") : (states[state] ?? unknown);

/** What matters before a treatment, a line each. Empty only where the copy knows nothing, which `notKnown` says below the list. */
export function medicalOf({ Premed, MedUrgNote, Medical, HasMedicalAlert }: CopiedRow): string {
  const lines = [Premed ? "Premedicate" : "", MedUrgNote.trim()].filter(Boolean);
  if (Medical === null)
    return [...lines, ...(HasMedicalAlert && !lines.length ? ["Problem or allergy on file"] : [])].join("\n");
  if (!Medical.IsShown) return [...lines, "Allergies and problems: not shown to you"].join("\n");
  const allergies = Medical.Allergies.map(({ Description, Reaction, IsUnknown }) => {
    const name = (!IsUnknown && Description.trim()) || `unknown entry, ${unknown}`;
    return Reaction.trim() ? `${name} (${Reaction.trim()})` : name;
  });
  const problems = Medical.Problems.map(
    ({ DiseaseName, IsUnknown }) => (!IsUnknown && DiseaseName.trim()) || `unknown entry, ${unknown}`,
  );
  return [
    ...lines,
    `Allergies: ${listed(Medical.AllergiesState, allergies)}`,
    `Problems: ${listed(Medical.ProblemsState, problems)}`,
  ].join("\n");
}

export const isAlert = ({ Premed, MedUrgNote, Medical, HasMedicalAlert }: CopiedRow): boolean =>
  Premed ||
  MedUrgNote.trim() !== "" ||
  (Medical ? Medical.Allergies.length + Medical.Problems.length > 0 : HasMedicalAlert);

/** What the list doesn't have. */
export const leftOut = ({ NotShown, Rows }: CopiedDay): string[] => [
  ...(NotShown.length > 0 ? [`Not shown to you: ${NotShown.join(", ")}`] : []),
  ...(Rows.some(({ Medical }) => Medical === null)
    ? [
        "This copy does not name everybody's allergies and problems. An empty field under Medical does not mean that there are none: ask the patient.",
      ]
    : []),
];

/** The clock of the practice stands in the time itself: "2027-01-11T10:42:03-08:00". */
export const dayOf = (ReadAt: string): string => ReadAt.slice(0, 10);

/** Which day it is there now. The copy may be yesterday's, whose second day is today. */
export function todayBy(ReadAt: string, now: number): string {
  const ahead = Date.parse(`${ReadAt.slice(0, 19)}Z`) - Date.parse(ReadAt);
  return new Date(now + ahead).toISOString().slice(0, 10);
}

export function agoOf(ReadAt: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(ReadAt)) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 120) return minutes === 1 ? "a minute ago" : `${minutes} minutes ago`;
  return `${Math.floor(minutes / 60)} hours ago`;
}

/** "Copy of Monday, January 11, 2027, 10:42 AM" */
export const copyOf = (ReadAt: string): string =>
  `Copy of ${longDate(dayOf(ReadAt))}, ${timeText(minutesOf(ReadAt.slice(11, 16)))}`;

export const isBackText = "The schedule is back. Enter there what you wrote down.";
export const advice =
  "For reading only. What was changed since is not in it. Write down what you change, and enter it when the schedule is back.";
