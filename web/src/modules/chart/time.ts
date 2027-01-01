// SPDX-License-Identifier: AGPL-3.0-or-later
// The teeth through time: what happened on a day of the slider, and how fast the days go by when they are played.
import type { Day } from "../../ui/dates";
import type { Line } from "./rows";

const done: Readonly<Record<string, string>> = {
  C: "Completed",
  EC: "Existing, current provider",
  EO: "Existing, other provider",
  R: "Referred",
  Cn: "Condition",
};
const order = ["Planned", ...Object.values(done)];

const nameOf = ({ tooth, surfaces, quadrant, description }: Line): string =>
  [tooth, surfaces || (tooth ? "" : quadrant), description].filter(Boolean).join(" ");

/** "Planned: 3 MO Sample filling, 14 Sample crown. Completed: Sample exam". Empty when nothing was. */
export function happenedOn(lines: readonly Line[], day: Day): string {
  const groups = new Map<string, string[]>();
  const add = (word: string, line: Line) => groups.set(word, [...(groups.get(word) ?? []), nameOf(line)]);
  for (const line of lines) {
    const { ProcStatus = "", DateTP, DateEntryC } = line.row.Procedure ?? {};
    const word = done[ProcStatus];
    // What was planned and done on one day is said once, by what it became.
    const isDoneThen = word !== undefined && DateEntryC === day;
    if (isDoneThen) add(word, line);
    else if (DateTP === day && (ProcStatus === "TP" || ProcStatus === "TPi" || ProcStatus === "C"))
      add("Planned", line);
  }
  return order.flatMap((word) => (groups.has(word) ? [`${word}: ${groups.get(word)?.join(", ")}`] : [])).join(". ");
}

/** The whole of it takes about twelve seconds, but one never sees a day for less than a quarter of a second or for more than one. */
export const paceOf = (count: number): number => Math.round(Math.min(Math.max(12_000 / Math.max(count, 1), 250), 1000));

/** The next step while it plays. Null: that was the last one. */
export const stepAfter = (at: number, count: number): number | null => (at + 1 < count ? at + 1 : null);
