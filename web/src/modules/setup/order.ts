// SPDX-License-Identifier: AGPL-3.0-or-later
// The order of a list of which only some rows show.

/** All keys in their new order, when those that show were moved: the others keep their places. */
export function orderIn(all: readonly number[], shown: readonly number[]): readonly number[] {
  const some = new Set(shown);
  const next = [...all];
  let at = 0;
  for (const [place, key] of all.entries()) if (some.has(key)) next[place] = shown[at++] as number;
  return next;
}
