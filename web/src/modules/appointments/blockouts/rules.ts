// SPDX-License-Identifier: AGPL-3.0-or-later
// Who may do what with a blockout (BlockoutPerms.cs), where a new one begins, and which days a copy goes to (FormBlockoutCutCopyPaste.cs).
import { useSyncExternalStore } from "react";
import { defsOf, type ListRows, type Lists } from "../../../app/lists";
import type { Rights } from "../../../app/rights";
import type { Blocked } from "../../../ui/Button";
import { addDays, type Day, weekday } from "../../../ui/dates";
import { type Block, minutesOf, type Operatory } from "../book/answers";

export type Action = "add" | "edit" | "delete";
const unflagged = { add: "BlockoutAdd", edit: "Blockouts", delete: "BlockoutDelete" } as const;
type Type = ListRows["Defs"];

/** No scheduling on it, or never cut and copied: these types have a right of their own, for everything. */
const isFlagged = (type: Pick<Type, "ItemValue"> | undefined): boolean => /NS|DC/.test(type?.ItemValue ?? "");
export const blocksScheduling = (type: Pick<Type, "ItemValue"> | undefined): boolean =>
  (type?.ItemValue ?? "").includes("NS");
export const isNeverCopied = (type: Pick<Type, "ItemValue"> | undefined): boolean =>
  (type?.ItemValue ?? "").includes("DC");

type Missing = Rights["missing"];
export const whyNot = (action: Action, type: Pick<Type, "ItemValue"> | undefined, missing: Missing): Blocked =>
  missing(isFlagged(type) ? "BlockoutsFlagged" : unflagged[action]);
/** For what is about several: one of the two rights is enough, and the API then takes only those kinds. */
export function whyNone(action: Action, missing: Missing): Blocked {
  const flagged = missing("BlockoutsFlagged");
  return flagged.needs || flagged.why ? missing(unflagged[action]) : {};
}
export const isFree = ({ needs, why }: Blocked) => !needs && !why;
/** To paste over what is there: who pastes the plain types deletes those too (BlockoutPerms.CanReplaceOnPaste). */
export const whyNotReplace = (missing: Missing): Blocked =>
  missing(isFree(missing(unflagged.add)) ? unflagged.delete : "BlockoutsFlagged");
/** The panel copies, pastes and clears: who may do one of it can open it. */
export const whyNotOpen = (missing: Missing): Blocked =>
  isFree(whyNone("delete", missing)) ? {} : whyNone("add", missing);

export const typeOf = (lists: Lists<"Defs">, number: number | null | undefined): Type | undefined =>
  defsOf(lists.Defs, "BlockoutTypes", { withHidden: true }).find((one) => one.DefNum === number);
/** Those that this person may use for it. */
export const typesFor = (action: Action, lists: Lists<"Defs">, missing: Missing): readonly Type[] =>
  defsOf(lists.Defs, "BlockoutTypes").filter((one) => isFree(whyNot(action, one, missing)));

/** A time in the book that somebody pointed at. */
export interface Spot {
  day: Day;
  operatory: number;
  minutes: number;
}
export const blockoutsAt = (blocks: readonly Block[], { day, operatory, minutes }: Spot): readonly Block[] =>
  blocks.filter(
    (one) =>
      one.SchedType === "Blockout" &&
      one.SchedDate === day &&
      one.OperatoryNums.includes(operatory) &&
      minutesOf(one.StartTime) <= minutes &&
      minutes < minutesOf(one.StopTime),
  );

/** A time that Online Scheduling once offered to patients on the ASAP list. */
export const asapSlotAt = (blocks: readonly Block[], { day, operatory, minutes }: Spot): Block | undefined =>
  blocks.find(
    (one) =>
      one.SchedType === "WebSchedASAP" &&
      one.SchedDate === day &&
      one.OperatoryNums.includes(operatory) &&
      minutesOf(one.StartTime) <= minutes &&
      minutes < minutesOf(one.StopTime),
  );

/**
 * The operatories of these blockouts that the view doesn't show, by name, in the order of the book (BlockoutsOutsideView.GetOpNames). Where
 * two have one name, the abbreviation says which.
 */
export function outsideOf(
  some: readonly Pick<Block, "OperatoryNums">[],
  shown: readonly Operatory[],
  all: readonly Operatory[],
): readonly string[] {
  const here = new Set(shown.map((one) => one.OperatoryNum));
  const theirs = new Set(some.flatMap((one) => one.OperatoryNums));
  return all
    .filter((one) => theirs.has(one.OperatoryNum) && !here.has(one.OperatoryNum))
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
    .map((one) =>
      one.Abbrev && all.some((other) => other !== one && other.OpName === one.OpName)
        ? `${one.OpName} (${one.Abbrev})`
        : one.OpName,
    );
}

/** The clinics of these operatories, in their order; 0 is headquarters. */
export const clinicsOf = (operatories: readonly Pick<Operatory, "ClinicNum">[]): readonly number[] => [
  ...new Set(operatories.map((one) => one.ClinicNum ?? 0)),
];

/** As a question names it. One that isn't in the list is never called headquarters. */
export const clinicName = (ClinicNum: number, { Clinics }: Lists<"Clinics">): string =>
  ClinicNum === 0
    ? "Headquarters"
    : (Clinics.find((one) => one.ClinicNum === ClinicNum)?.Abbr ?? `Clinic ${ClinicNum}`);

const lastMinute = 23 * 60 + 59;
/** One hour from there on; in the last hour of the day that hour. */
export function hourFrom(minutes: number, step: number): { start: number; stop: number } {
  const start = Math.floor(minutes / step) * step;
  return start > 23 * 60 ? { start: 23 * 60, stop: lastMinute } : { start, stop: Math.min(start + 60, lastMinute) };
}
const two = (number: number) => String(number).padStart(2, "0");
export const timeOf = (minutes: number): string => `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}:00`;

// ---- What was copied. It is there as long as this window is open, and nothing of it is kept in the browser ----

export interface Copied {
  /** One blockout, to paste at a time. */
  one: Pick<Block, "BlockoutType" | "StartTime" | "StopTime" | "Note" | "OperatoryNums"> | null;
  /** The blockouts of a day, or of a week from its Monday on, in the operatories of a view. */
  days: { from: Day; to: Day; view: number } | null;
}
let copied: Copied = { one: null, days: null };
const listeners = new Set<() => void>();
export function keep(next: Partial<Copied>): void {
  copied = { ...copied, ...next };
  for (const listener of listeners) listener();
}
const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useCopied = (): Copied => useSyncExternalStore(listen, () => copied);

const isWeekend = (day: Day) => weekday(day) === 0 || weekday(day) === 6;
/** The Monday before, also of a Sunday. */
export const mondayOf = (day: Day): Day => addDays(day, -((weekday(day) + 6) % 7));
export const weekFrom = (day: Day, hasWeekend: boolean) => {
  const from = mondayOf(day);
  return { from, to: addDays(from, hasWeekend ? 6 : 4) };
};

/** The last day that gets blockouts, when it is pasted so many times from the day or week shown on. */
export function lastDay(days: { from: Day; to: Day }, day: Day, times: number, hasWeekend: boolean): Day {
  if (days.from !== days.to) {
    const { from } = weekFrom(day, true);
    return addDays(addDays(from, (times - 1) * 7), weekday(days.to) === 0 ? 6 : 4);
  }
  let last = day;
  for (let left = times - 1; left > 0; left--) {
    last = addDays(last, 1);
    while (!hasWeekend && isWeekend(last)) last = addDays(last, 1);
  }
  return last;
}

/** Why it can't be pasted there. */
export function whyNotPaste(
  days: { from: Day; to: Day } | null,
  day: Day,
  times: number,
  hasWeekend: boolean,
): string | null {
  if (!days) return "Please copy a selection to the clipboard first.";
  if (isWeekend(day) && !hasWeekend)
    return "You must check 'Include Weekends' if you would like to paste into weekends.";
  const to = days.from === days.to ? day : mondayOf(day);
  if (to === days.from && times === 1) return "Not allowed to paste back onto the same date as is on the clipboard.";
  return null;
}
