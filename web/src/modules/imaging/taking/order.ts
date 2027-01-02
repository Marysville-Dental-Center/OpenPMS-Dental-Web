// SPDX-License-Identifier: AGPL-3.0-or-later
// Which slot comes next. The page orders, and the helper's answer says what holds: what is shown as next is always the helper's word.
import type { ImageLine, Order, Slot, StateLine } from "../../../api/helper";

/** What is known of a slot. `isFilled`: it has an image of the chart. */
export interface Place {
  slot: Slot;
  isFilled: boolean;
}

/** Of a slot without an image of the chart: its image is on its way there, or waits for a person. Then it isn't empty all the same. */
export function pendingOf(images: readonly ImageLine[], slot: number): "Arrived" | "Waits" | "Filed" | null {
  const own = images.filter((one) => one.Slot?.MountItemNum === slot);
  for (const state of ["Waits", "Arrived"] as const) if (own.some((one) => one.State === state)) return state;
  return own.length > 0 ? "Filed" : null;
}

/** The sensor is for no slot, but for an extra: whatever is ordered now is to come before that, and not after it. */
const isForNoSlot = (state: StateLine): boolean => state.Extras === true && state.Slot === null;

const active = new Set(["Opening", "Ready", "Receiving", "Storing"]);

/** The slot that the sensor is made ready for now, or about to be. */
export function targetOf(state: StateLine, isDone: (slot: number) => boolean): Slot | null {
  if (!active.has(state.State) || (isForNoSlot(state) && state.State !== "Opening")) return null;
  // Between two images the state still names the last one.
  if (state.State === "Opening" && state.Slot && isDone(state.Slot.MountItemNum)) return state.Next[0] ?? null;
  return state.Slot ?? state.Next[0] ?? null;
}

/** Each slot that was ordered is taken, and the next image goes beside the mount. */
export const isForExtra = (state: StateLine, isDone: (slot: number) => boolean): boolean =>
  state.Extras === true && active.has(state.State) && targetOf(state, isDone) === null;

const numbers = (slots: readonly Slot[]) => slots.map((one) => one.MountItemNum);
type Target = Extract<Order, { does: "target" }>;
const target = (Take: number, Next: readonly number[], AtOnce = false): Target => ({
  does: "target",
  given: { Take, Next, AtOnce },
});

/** This one after the one that is waited for, then the others as they were. At once, if the sensor waits for an extra. */
export const takeNext = (state: StateLine, slot: number): Target =>
  target(state.Take, [slot, ...numbers(state.Next).filter((one) => one !== slot)], isForNoSlot(state));

/** After all others that are ordered: as a retake, for which the patient's place needn't be left at once. */
export const takeLast = (state: StateLine, slots: readonly number[]): Target =>
  target(state.Take, [...numbers(state.Next).filter((one) => !slots.includes(one)), ...slots], isForNoSlot(state));

/** The slot isn't taken after all. */
export const leaveOut = (state: StateLine, slot: number): Target => only(state, (one) => one !== slot);

/** Only these of what is ordered. For a take that has failed this says too whether its own slot is due again: not if it isn't among them. */
export const only = (state: StateLine, isWanted: (slot: number) => boolean): Target =>
  target(state.Take, numbers(state.Next).filter(isWanted));

/** Leaves the slot that is waited for. It can be taken at the end. */
export const skip = (state: StateLine): Target =>
  target(
    state.Take,
    numbers(state.Next).filter((one) => one !== state.Slot?.MountItemNum),
    true,
  );

/**
 * What became of an order, by what the helper says since. `passed`: the helper was further already, and the order meant another moment; nothing
 * was changed by it.
 */
export function became({ given: { Take, Next, AtOnce } }: Target, state: StateLine): "done" | "passed" | null {
  const now = numbers(state.Next);
  const isSame = (one: readonly number[], other: readonly number[]) =>
    one.length === other.length && one.every((slot, at) => slot === other[at]);
  const isBegun = state.Take > Take && state.Slot?.MountItemNum === Next[0] && isSame(now, Next.slice(1));
  if (isBegun) return "done";
  if (isSame(now, Next)) return !AtOnce || state.Take > Take || state.State !== "Ready" ? "done" : null;
  return state.Take > Take ? "passed" : null;
}
