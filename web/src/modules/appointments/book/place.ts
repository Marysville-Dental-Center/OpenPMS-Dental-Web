// SPDX-License-Identifier: AGPL-3.0-or-later
// Appointments at the same time stand side by side. The same steps in the same order as in the Windows app (ControlApptPanel,
// PlaceAppointments), so that both show the same picture.

export interface Times {
  key: number;
  /** In minutes since midnight. */
  start: number;
  stop: number;
}

/** The share of a column: the third of five has `at` 2 and `of` 5. */
export interface Place {
  at: number;
  of: number;
}

interface Placed extends Times, Place {}

const isSameTime = (one: Times, other: Times): boolean => one.start < other.stop && other.start < one.stop;

/** Shares as whole numbers over a common ground, so that two that only touch don't count as one upon the other. */
const isSameShare = (one: Place, other: Place): boolean =>
  one.at * other.of < (other.at + 1) * one.of && other.at * one.of < (one.at + 1) * other.of;

const isOver = (one: Placed, other: Placed): boolean => isSameTime(one, other) && isSameShare(one, other);

/** An appointment that became narrower, or moved to the left by it, may now cover another one: that one is narrowed too, and so on. */
function settle(all: readonly Placed[], changed: readonly Placed[], depth = 0): void {
  if (depth >= 10) return;
  for (const one of changed)
    for (const other of all) {
      if (other === one || !isOver(one, other)) continue;
      other.of = Math.max(other.of, one.of);
      settle(all, [other], depth + 1);
    }
}

/** Where each stands within one operatory. The order matters: the appointments come by their numbers. */
export function place(appointments: readonly Times[]): ReadonlyMap<number, Place> {
  const all: Placed[] = [];
  for (const one of appointments) {
    const next: Placed = { ...one, at: 0, of: 1 };
    const others = all.filter((other) => isOver(other, next));
    if (others.length > 0) {
      const most = Math.max(...others.map((other) => other.of));
      for (const other of others)
        if (other.of !== most) {
          other.of = most;
          settle(all, others);
        }
      const free = Array.from({ length: most }, (_, at) => at).find(
        (at) => !others.some((other) => isOver(other, { ...next, at, of: most })),
      );
      next.of = free === undefined ? most + 1 : most;
      next.at = free ?? most;
      if (free === undefined) {
        for (const other of others) other.of = most + 1;
        all.push(next);
        settle(all, others);
        continue;
      }
    }
    all.push(next);
  }
  return new Map(all.map(({ key, at, of }) => [key, { at, of }]));
}
