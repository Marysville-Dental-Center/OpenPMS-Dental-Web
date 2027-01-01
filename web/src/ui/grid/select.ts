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

/** All rows from one to the other, whichever comes first. */
function between(keys: readonly Key[], from: number, to: number): readonly Key[] {
  return keys.slice(Math.min(from, to), Math.max(from, to) + 1);
}

export function choose(now: Chosen, keys: readonly Key[], at: number, how: How, mode: SelectionMode): Chosen {
  const key = keys[at];
  if (key === undefined) return now;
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
export function drag(
  before: ReadonlySet<Key>,
  keys: readonly Key[],
  from: number,
  to: number,
  isControl: boolean,
): Chosen {
  const selected = new Set(isControl ? before : []);
  for (const key of between(keys, from, to)) if (!selected.delete(key)) selected.add(key);
  return { selected, active: keys[to] ?? null, anchor: keys[from] ?? null };
}
