// SPDX-License-Identifier: AGPL-3.0-or-later
// The second copy of an appointment, in the operatory of its other provider, for the time that this one needs (Appointments.GetMirrors). It is
// drawn and never stored: it counts for nothing, and whoever clicks it has the appointment itself.
import { type Appointment, type Block, isOfDay, minutesOf, type Operatory } from "./answers";

export interface Mirror {
  appointment: Appointment;
  operatory: number;
  /** In minutes of the day. */
  start: number;
  stop: number;
  provider: number;
}

const withCopy = new Set<Appointment["AptStatus"]>(["Scheduled", "Complete", "Broken"]);

/** Where the other provider works: where the day's hours have them at that time, else on that day, else whose operatory it is. */
function operatoryFor(
  { ProvNum, ProvHyg, IsHygiene, Op, AptDateTime }: Appointment,
  time: { start: number; stop: number },
  operatories: readonly Operatory[],
  blocks: readonly Block[],
): number | null {
  const provider = IsHygiene ? ProvNum : ProvHyg;
  const hours = blocks.filter(
    (one) =>
      one.SchedType === "Provider" &&
      one.ProvNum === provider &&
      one.SchedDate === AptDateTime?.slice(0, 10) &&
      isOfDay(one),
  );
  const atThatTime = hours.filter(
    (one) => minutesOf(one.StartTime) < time.stop && minutesOf(one.StopTime) > time.start,
  );
  const inOrder = operatories.toSorted(
    (one, other) => one.ItemOrder - other.ItemOrder || one.OperatoryNum - other.OperatoryNum,
  );
  const hasOne = (some: readonly Block[]) =>
    inOrder.find(({ OperatoryNum }) => some.some((one) => one.OperatoryNums.includes(OperatoryNum)));
  const found =
    hasOne(atThatTime) ??
    hasOne(hours) ??
    inOrder.find((one) => (IsHygiene ? one.ProvDentist : one.ProvHygienist) === provider);
  return found && found.OperatoryNum !== Op ? found.OperatoryNum : null;
}

/** One for each stretch of time that the other provider needs. */
export function mirrorsOf(
  appointment: Appointment,
  operatories: readonly Operatory[],
  blocks: readonly Block[],
): readonly Mirror[] {
  const provider = appointment.IsHygiene ? appointment.ProvNum : appointment.ProvHyg;
  if (!appointment.IsMirrored || !appointment.AptDateTime || !provider || !withCopy.has(appointment.AptStatus))
    return [];
  const from = minutesOf(appointment.AptDateTime);
  const stretches = [...appointment.PatternSecondary.matchAll(/X+/gi)].map(({ 0: run, index }) => ({
    start: from + index * 5,
    stop: from + (index + run.length) * 5,
  }));
  const [first] = stretches;
  const last = stretches.at(-1);
  if (!first || !last) return [];
  const operatory = operatoryFor(appointment, { start: first.start, stop: last.stop }, operatories, blocks);
  return operatory === null ? [] : stretches.map((one) => ({ appointment, operatory, provider, ...one }));
}
