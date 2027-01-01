// SPDX-License-Identifier: AGPL-3.0-or-later
// A day as a picture: a line for each note of the practice and for each person, with their hours along it (GraphScheduleDay.cs).
import { type Block, whoseOf } from "./blocks";
import type { Names } from "./people";

export type Sort = "name" | "start" | "stop";
export interface Look {
  notes: boolean;
  providers: boolean;
  employees: boolean;
  sort: Sort;
  /** Whole hours, 0 to 24. */
  from: number;
  to: number;
}
/** As the window begins. */
export const firstLook: Look = { notes: true, providers: true, employees: true, sort: "stop", from: 4, to: 19 };

export interface Line {
  key: string;
  /** In the order of their start. */
  blocks: readonly Block[];
}

const kinds = { Practice: 0, Provider: 1, Employee: 2 };
const start = (one: Block | undefined) => one?.times?.start ?? 0;
const stop = (one: Block | undefined) => one?.times?.stop ?? 0;

/** What is the practice's first, by its words; then providers, then employees, each by what was chosen. */
export function linesOf(
  blocks: readonly (readonly [key: string, block: Block])[],
  look: Pick<Look, "notes" | "providers" | "employees" | "sort">,
  names: Names,
): readonly Line[] {
  const shown = { Practice: look.notes, Provider: look.providers, Employee: look.employees };
  const lines = new Map<string, Block[]>();
  for (const [key, one] of blocks) {
    if (!shown[one.SchedType]) continue;
    const whose = whoseOf(one) ?? key;
    const own = lines.get(whose);
    if (own) own.push(one);
    else lines.set(whose, [one]);
  }
  const placeOf = (one: Block) => names.place(one.ProvNum, one.EmployeeNum);
  return [...lines]
    .map(([key, own]) => ({ key, blocks: own.toSorted((one, other) => start(one) - start(other)) }))
    .sort((a, b) => {
      // By the stop it is the last one of each that counts, otherwise the first.
      const at = look.sort === "stop" ? -1 : 0;
      const [one, other] = [a.blocks.at(at), b.blocks.at(at)];
      if (!one || !other) return 0;
      if (one.SchedType !== other.SchedType) return kinds[one.SchedType] - kinds[other.SchedType];
      if (one.SchedType === "Practice") return one.Note.localeCompare(other.Note, "en");
      const byName = placeOf(one) - placeOf(other);
      if (look.sort === "name") return byName || start(one) - start(other);
      return (look.sort === "start" ? start(one) - start(other) : stop(one) - stop(other)) || byName;
    });
}

/** Where it lies between the two hours, in percent of the width; `null`: outside. */
export function placeIn(
  { from, to }: Pick<Look, "from" | "to">,
  first: number,
  last: number,
): { left: number; width: number } | null {
  const [begin, whole] = [from * 60, (to - from) * 60];
  const [left, right] = [Math.max(first, begin), Math.min(last, begin + whole)];
  return right > left ? { left: ((left - begin) / whole) * 100, width: ((right - left) / whole) * 100 } : null;
}
