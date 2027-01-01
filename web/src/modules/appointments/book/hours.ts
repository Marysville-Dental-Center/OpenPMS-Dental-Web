// SPDX-License-Identifier: AGPL-3.0-or-later
// Who works where and when, as the book draws it behind the appointments (Schedules.cs, ControlApptPanel, ApptTimeBars.cs).
import { type Appointment, type Block, isOfDay, minutesOf, type Operatory } from "./answers";
import type { View } from "./view";

export const isHoliday = (blocks: readonly Block[]): boolean =>
  // A clinic's own holiday comes with the choice of a clinic.
  blocks.some((one) => one.SchedType === "Practice" && one.Status === "Holiday" && !one.ClinicNum);

/** What the practice has written for the day. */
export const notesOf = (blocks: readonly Block[]): readonly string[] =>
  blocks.filter((one) => one.SchedType === "Practice" && one.Note).map((one) => one.Note);

/** The hours that count in an operatory. Hours that name no operatory count where the provider belongs. */
export function hoursIn(operatory: Operatory, blocks: readonly Block[], unassigned: number): readonly Block[] {
  const own = operatory.IsHygiene ? operatory.ProvHygienist : operatory.ProvDentist;
  return blocks.filter(
    (one) =>
      one.SchedType === "Provider" &&
      isOfDay(one) &&
      (one.OperatoryNums.length > 0
        ? one.OperatoryNums.includes(operatory.OperatoryNum)
        : one.ProvNum === (own || unassigned)),
  );
}

export const blockoutsIn = (operatory: Operatory, blocks: readonly Block[]): readonly Block[] =>
  blocks.filter((one) => one.SchedType === "Blockout" && one.OperatoryNums.includes(operatory.OperatoryNum));

/** Offered to patients on the ASAP list. Nobody changes them here, as in the Windows app (DrawWebSchedASAPSlots). */
export const asapSlotsIn = (operatory: Operatory, blocks: readonly Block[]): readonly Block[] =>
  blocks.filter((one) => one.SchedType === "WebSchedASAP" && one.OperatoryNums.includes(operatory.OperatoryNum));
export const asapSlotText = (one: Block): string =>
  ["Online Scheduling ASAP Slot", one.Note].filter(Boolean).join("\n");

export interface Tint {
  provider: number;
  start: number;
  stop: number;
  at: number;
  of: number;
}

/** The hours in the providers' colors: who works at the same time shares the width, in the order in which they begin. */
export function tintsOf(hours: readonly Block[]): readonly Tint[] {
  const all = hours
    .map((one) => ({ provider: one.ProvNum ?? 0, start: minutesOf(one.StartTime), stop: minutesOf(one.StopTime) }))
    .filter((one) => one.provider !== 0 && one.stop > one.start);
  const begins = new Map<number, number>();
  for (const { provider, start } of all) begins.set(provider, Math.min(begins.get(provider) ?? start, start));
  const order = [...begins].sort(([a, one], [b, other]) => one - other || a - b).map(([provider]) => provider);
  const edges = [...new Set(all.flatMap(({ start, stop }) => [start, stop]))].sort((one, other) => one - other);
  const tints: Tint[] = [];
  for (const [index, start] of edges.entries()) {
    const stop = edges[index + 1];
    if (stop === undefined) break;
    const here = order.filter((who) =>
      all.some((one) => one.provider === who && one.start <= start && one.stop >= stop),
    );
    for (const [at, provider] of here.entries()) {
      const before = tints.find(
        (one) => one.stop === start && one.provider === provider && one.at === at && one.of === here.length,
      );
      if (before) before.stop = stop;
      else tints.push({ provider, start, stop, at, of: here.length });
    }
  }
  return tints;
}

/**
 * For the bars at the left: how many appointments need each provider in each step of the day. As in the Windows app, an appointment counts
 * for its second provider only where the first has a bar too.
 */
export function loadsOf(
  providers: readonly number[],
  appointments: readonly Appointment[],
  step: number,
): ReadonlyMap<number, readonly number[]> {
  const loads = new Map(providers.map((one) => [one, Array<number>(Math.ceil((24 * 60) / step)).fill(0)]));
  for (const one of appointments) {
    const [first, second] = one.IsHygiene ? [one.ProvHyg, one.ProvNum] : [one.ProvNum, one.ProvHyg];
    if (one.AptStatus === "Broken" || !loads.has(first ?? 0)) continue;
    const from = Math.floor(minutesOf(one.AptDateTime) / step);
    const add = (who: number | null, pattern: string) => {
      const load = loads.get(who ?? 0);
      for (const [index, mark] of steps(pattern.slice(0, one.Pattern.length), step).entries())
        if (load && mark === "X" && from + index < load.length) load[from + index] = (load[from + index] ?? 0) + 1;
    };
    add(first, one.Pattern);
    add(second, one.PatternSecondary);
  }
  return loads;
}

/** Of the letters for five minutes each, those that stand for a step of the book: every second for ten minutes. */
export const steps = (pattern: string, step: number): readonly string[] =>
  [...pattern].filter((_, index) => index % (step / 5) === 0);

const standing = new Set(["Scheduled", "Complete", "ASAP", "Broken", "PtNote", "PtNoteCompleted"]);

/** What is at the top when the book opens: the view's time, or where the work or the first appointment begins. */
export function firstOf(
  { operatories, startsAt, startsWithWork }: View,
  blocks: readonly Block[],
  appointments: readonly Appointment[],
  unassigned: number,
): number {
  if (!startsWithWork) return startsAt;
  const starts = [
    ...operatories.flatMap((one) => hoursIn(one, blocks, unassigned)).map((one) => minutesOf(one.StartTime)),
    ...appointments
      .filter((one) => standing.has(one.AptStatus) && operatories.some(({ OperatoryNum }) => OperatoryNum === one.Op))
      .map((one) => minutesOf(one.AptDateTime)),
  ];
  return starts.length > 0 ? Math.min(...starts) : startsAt;
}
