// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance History: the last two dates of each row. What one changed becomes what is sent.
import type { Operations, Schemas } from "../../../api/types";
import { type Day, shortDate } from "../../../ui/dates";

type Row = Schemas["ProcedureInsuranceHistoryRow"];
type Item = Operations["saveProcedureInsuranceHistory"]["Body"]["Items"][number];

export const places = ["Most Recent", "Previous"] as const;

export interface Typed {
  value: Day | null;
  /** What is written is no date yet. */
  isWrong?: boolean;
}
/** By the key of the row. */
export type Dates = Readonly<Record<string, readonly [Typed, Typed]>>;

export const rowKey = ({ CodeGroupNum, Quadrant }: Row): string => `${CodeGroupNum} ${Quadrant}`;

export const datesOf = (rows: readonly Row[]): Dates =>
  Object.fromEntries(
    rows.map((row) => [
      rowKey(row),
      [{ value: row.Dates[0]?.ProcDate ?? null }, { value: row.Dates[1]?.ProcDate ?? null }] as const,
    ]),
  );

/** Work that was done here is changed in the Chart. */
export const isDoneHere = (date: Row["Dates"][number] | undefined): boolean => date?.ProcStatus === "C";

export type Checked = { items: Item[] } | { fault: string; key: string };

export function changesOf(rows: readonly Row[], dates: Dates): Checked {
  const items: Item[] = [];
  for (const row of rows) {
    const key = rowKey(row);
    const typed = dates[key];
    if (!typed) continue;
    const fault = (text: string): Checked => ({ fault: `${row.Description}: ${text}`, key });
    const changes: Item[] = [];
    for (const [at, { value, isWrong }] of typed.entries()) {
      const before = row.Dates[at];
      if (isDoneHere(before)) continue;
      if (isWrong) return fault("Invalid date");
      if (value === (before?.ProcDate ?? null)) continue;
      if (value && (value < "1880" || value >= "2101")) return fault("Valid dates between 1880 and 2100");
      changes.push({
        CodeGroupNum: row.CodeGroupNum,
        Quadrant: row.Quadrant,
        ...(before && { ProcNum: before.ProcNum }),
        ProcDate: value,
      });
    }
    if (changes.length === 0) continue;
    const [first, second] = typed;
    if (first.value && first.value === second.value) return fault("the two dates can't be the same.");
    items.push(...changes);
  }
  return { items };
}

/** What both have changed, each to another day, with theirs. */
export const clashesOf = (rows: readonly Row[], mine: Dates, before: Dates, newer: Dates): readonly string[] =>
  rows.flatMap((row) =>
    places.flatMap((place, at) => {
      const of = (dates: Dates) => dates[rowKey(row)]?.[at]?.value ?? null;
      const theirs = of(newer);
      if (of(mine) === of(before) || theirs === of(before) || theirs === of(mine)) return [];
      return [`${row.Description}, ${place} (theirs: ${theirs ? shortDate(theirs) : "empty"})`];
    }),
  );
