// SPDX-License-Identifier: AGPL-3.0-or-later
// Which numbers are red, on how many teeth, and how many sites have a mark: shown beside the chart, saved nowhere.
import { type Chart, type Flag, hasFlag, numberAt, signed } from "./chart";
import { type Kind, lastCol, type Section, sections, toothAt } from "./places";

/** From this number on a number is red; of MGJ and auto Att Ging, down from it. `null`: never. */
export type Limits = Readonly<Record<Kind, number | null>>;
/** In the order of the old window. */
export const limitKinds = ["Probing", "MGJ", "GingMargin", "CAL", "Furcation", "Mobility", "AttGing"] as const;
export const isDownward = (kind: Kind): boolean => kind === "MGJ" || kind === "AttGing";

export function isRed(kind: Kind, number: number | null, limits: Limits): boolean {
  const limit = limits[kind];
  if (number === null || limit === null) return false;
  return isDownward(kind) ? signed(number) <= limit : signed(number) >= limit;
}

const cols = Array.from({ length: lastCol }, (_, at) => at + 1);
const everySite = <T>(pick: (section: Section, col: number) => T): T[] =>
  sections.flatMap((section) => cols.map((col) => pick(section, col)));

/** Count Teeth: the teeth with a red number of this kind, in the order in which the chart is read. */
export function redTeeth(chart: Chart, kind: Kind, limits: Limits): readonly number[] {
  const found = everySite((section, col) =>
    isRed(kind, numberAt(chart, { section, kind, col }), limits) ? toothAt(section, col) : 0,
  );
  return [...new Set(found.filter(Boolean))];
}

/** How many sites the index counts by: six on each tooth that isn't skipped. */
export const sitesOf = (skipped: readonly number[]): number => (32 - new Set(skipped).size) * 6;

/** Calc Index %: on how many of a hundred sites the mark is, rounded down. `null` when every tooth is skipped and something is marked. */
export function indexOf(chart: Chart, skipped: readonly number[], flag: Flag): number | null {
  const marked = everySite((section, col) => hasFlag(chart, { section, kind: "Probing", col }, flag)).filter(Boolean);
  if (marked.length === 0) return 0;
  const all = sitesOf(skipped);
  return all === 0 ? null : Math.floor((100 * marked.length) / all);
}

export interface Comparison {
  /** Sites that are deeper than in the exam before. */
  readonly deeper: number;
  readonly lessDeep: number;
  /** Sites at the limit for probing or above it, in this exam. */
  readonly red: number;
}
/** How an exam stands against the one before. Only sites that were measured both times are deeper or less deep. */
export function compared(chart: Chart, before: Chart, limits: Limits): Comparison {
  const pairs = everySite((section, col) => {
    const cell = { section, kind: "Probing", col } as const;
    return { now: numberAt(chart, cell), last: numberAt(before, cell) };
  });
  const both = pairs.flatMap(({ now, last }) => (now === null || last === null ? [] : [now - last]));
  return {
    deeper: both.filter((more) => more > 0).length,
    lessDeep: both.filter((more) => more < 0).length,
    red: pairs.filter(({ now }) => isRed("Probing", now, limits)).length,
  };
}

// ---- Changing a limit ---------------------------------------------------------------------------------------------------------------

const mostForAttGing = 20;
/** The arrows beside a limit. Nothing goes below 0; auto Att Ging has no limit below that, and then nothing is red there. */
export function nextLimit(kind: Kind, limit: number | null, isUp: boolean): number | null {
  if (kind !== "AttGing") return Math.max(0, (limit ?? 0) + (isUp ? 1 : -1));
  if (isUp) return limit === null ? 0 : Math.min(mostForAttGing, Math.max(0, limit + 1));
  return limit === null || limit <= 0 ? null : Math.min(mostForAttGing, limit - 1);
}
