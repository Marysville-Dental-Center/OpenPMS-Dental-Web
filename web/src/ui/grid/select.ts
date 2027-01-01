// SPDX-License-Identifier: AGPL-3.0-or-later
// Which rows are selected after a click, a key or a drag. By the key of the row and not by its place, so that a selection outlives sorting
// and a colleague's change.

export type Key = string | number;
export type SelectionMode = "none" | "one" | "many";

export interface Chosen {
  selected: ReadonlySet<Key>;
  /** Where the next arrow key starts. */
  active: Key | null;
  /** Where a range with Shift starts. */
  anchor: Key | null;
}

/**
 * - only: a click. This row and no other
 * - toggle: a click with Ctrl
 * - range: a click or an arrow with Shift
 * - move: an arrow with Ctrl. Nothing is selected
 */
export type How = "only" | "toggle" | "range" | "move";

/** The rows from top to bottom. A row that is no record, such as a subtotal, has none and is never selected. */
export type Keys = readonly (Key | null)[];

export const recordsOf = (keys: Keys): readonly Key[] => keys.filter((key) => key !== null);

/** The record at a place, or the next one in that direction, or else the next one the other way. -1 if there is none. */
export function recordNear(keys: Keys, at: number, way: 1 | -1): number {
  for (const step of [way, -way])
    for (let index = at; index >= 0 && index < keys.length; index += step) if (keys[index] !== null) return index;
  return -1;
}

/** All rows from one to the other, whichever comes first. */
function between(keys: Keys, from: number, to: number): readonly Key[] {
  return recordsOf(keys.slice(Math.min(from, to), Math.max(from, to) + 1));
}

export function choose(now: Chosen, keys: Keys, at: number, how: How, mode: SelectionMode): Chosen {
  const key = keys[at];
  if (key === undefined || key === null) return now;
  if (mode === "none" || how === "move") return { ...now, active: key };
  if (mode === "one" || how === "only") return { selected: new Set([key]), active: key, anchor: key };
  if (how === "toggle") {
    const selected = new Set(now.selected);
    if (!selected.delete(key)) selected.add(key);
    return { selected, active: key, anchor: key };
  }
  const from = now.anchor === null ? -1 : keys.indexOf(now.anchor);
  if (from < 0) return { selected: new Set([key]), active: key, anchor: key };
  return { selected: new Set(between(keys, from, at)), active: key, anchor: now.anchor };
}

/**
 * A drag over rows. Without Ctrl it selects what it goes over; with Ctrl it turns each of these around and leaves the others as they were
 * before the mouse went down.
 */
export function drag(before: ReadonlySet<Key>, keys: Keys, from: number, to: number, isControl: boolean): Chosen {
  const selected = new Set(isControl ? before : []);
  for (const key of between(keys, from, to)) if (!selected.delete(key)) selected.add(key);
  return { selected, active: keys[to] ?? null, anchor: keys[from] ?? null };
}
