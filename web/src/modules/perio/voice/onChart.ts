// SPDX-License-Identifier: AGPL-3.0-or-later
// Between the voice and the exam that is shown: what is asked about it, what is entered, and what somebody does to it by hand meanwhile.
import type { Schemas } from "../../../api/types";
import { pathDirection } from "../advance";
import { allReadings, type Flag, hasFlag, numberAt } from "../chart";
import { type Entering, type Told, told, wentTo, withOptions } from "../entering";
import { numberOf } from "../exams";
import { type Cell, cellOf, isSame, siteOf, takesNumbers, toothOf } from "../places";
import type { Keeper, Now } from "../saving";

export type Site = Schemas["SpeechPerioSite"];
export type Action = Schemas["SpeechPerioAction"];
export type Event = Schemas["SpeechPerioEvent"];
export type Body = Schemas["SpeechPerioRequest"];

export const cellAt = ({ Tooth, Surface, Row }: Site): Cell | null => cellOf(Row, Tooth, Surface);
const siteAt = (cell: Cell | undefined): Site | null =>
  cell && takesNumbers(cell) ? { Tooth: toothOf(cell), Surface: siteOf(cell), Row: cell.kind as Site["Row"] } : null;
const only = ({ cells }: Entering) => siteAt(cells.length === 1 ? cells[0] : undefined);

/** The exam as the chart shows it, saved or not. Null: there is none. */
export function shownNow({ exam, entering }: Now): Omit<Body, "Memory" | "Events" | "Phrase"> | null {
  if (!exam || !entering) return null;
  const { chart, skipped, options, chosen, cells } = entering;
  const [cell] = cells;
  return {
    PerioExamNum: numberOf(exam),
    Measures: allReadings(chart),
    SkippedTeeth: [...skipped],
    Cursor: only(entering),
    AdvanceSequence: options.sequence,
    IsTriplets: options.triplets,
    IsGingMargPlus: options.gingMargPlus,
    IsReversed:
      cell !== undefined &&
      chosen?.section === cell.section &&
      chosen.direction !== pathDirection(options.sequence, cell),
  };
}

const sameSide = (one: Site, other: Site) =>
  one.Tooth === other.Tooth && one.Surface.endsWith("B") === other.Surface.endsWith("B");
const text = (entering: Entering) => JSON.stringify(allReadings(entering.chart));
const numbers = (entering: Entering) =>
  JSON.stringify(allReadings(entering.chart).filter(({ SequenceType }) => SequenceType !== "BleedSupPlaqCalc"));

/** What somebody did by hand, as the API wants to hear it. Null: nothing that the voice has to know. */
export function eventOf(before: Entering, now: Entering): Event | null {
  const isChanged = before.chart !== now.chart && text(before) !== text(now);
  const isMoved =
    before.cells.length !== now.cells.length || now.cells.some((cell, at) => !isSame(cell, before.cells[at] ?? cell));
  const isOptional =
    JSON.stringify([before.options, before.skipped, before.teeth, before.chosen]) !==
    JSON.stringify([now.options, now.skipped, now.teeth, now.chosen]);
  const [from, to] = [only(before), only(now)];
  // A mark alone is no place that was chosen.
  if (isChanged && numbers(before) === numbers(now)) return { Kind: "OptionChanged" };
  if (isChanged && from && to) {
    const cell = cellAt(from);
    // A number was typed where the cursor was. One that was taken out is a move.
    const number = cell && numberAt(now.chart, cell);
    const isTyped = cell !== null && number !== null && number !== numberAt(before.chart, cell) && isMoved;
    if (isTyped) return { Kind: "ValueTyped", IsOnAnotherSide: !sameSide(from, to) };
  }
  if (isChanged || isMoved) return { Kind: to ? "PositionSet" : "OptionChanged" };
  return isOptional ? { Kind: "OptionChanged" } : null;
}

const flagOf = { Bleeding: "bleeding", Suppuration: "suppuration", Plaque: "plaque", Calculus: "calculus" } as const;
/** The numbers and marks among the actions; null when one names a place that the chart hasn't. */
function toldOf(actions: readonly Action[]): Told[] | null {
  const all: Told[] = [];
  for (const { Kind, Site, Value, Mark, IsOn = true } of actions) {
    if (Kind === "Skip" || Kind === "Command") continue;
    const cell = Site ? cellAt(Site) : null;
    if (!cell) return null;
    if (Kind === "Mark") {
      if (!Mark) return null;
      all.push({ cell, flag: flagOf[Mark], isOn: IsOn });
    } else if (Kind === "Clear") all.push({ cell, number: null });
    else if (Value === undefined) return null;
    else all.push({ cell, number: Value });
  }
  return all;
}
/** Whether the chart holds what was to be entered: the last word on each place counts. */
function holds({ chart }: Entering, all: readonly Told[]): boolean {
  const last = new Map<string, Told>();
  for (const one of all) last.set(JSON.stringify([one.cell, "flag" in one ? one.flag : ""]), one);
  return [...last.values()].every((one) =>
    "flag" in one ? hasFlag(chart, one.cell, one.flag as Flag) === one.isOn : numberAt(chart, one.cell) === one.number,
  );
}

/** Enters all of it or nothing. The places that were written, or null: the chart couldn't do it. */
export function enter(keeper: Keeper, actions: readonly Action[]): readonly Cell[] | null {
  const all = toldOf(actions);
  const { entering } = keeper.now;
  if (!all || !entering?.canEdit) return null;
  if (all.length > 0) keeper.do((now) => told(now, all));
  const { entering: now } = keeper.now;
  if (!now || !holds(now, all)) return null;
  const cells: Cell[] = [];
  for (const { cell } of all) if (!cells.some((one) => isSame(one, cell))) cells.push(cell);
  return cells;
}
/** False: there is no such place. */
export function go(keeper: Keeper, site: Site): boolean {
  const cell = cellAt(site);
  if (!cell) return false;
  keeper.do((now) => wentTo(now, cell));
  const at = keeper.now.entering?.cells;
  return at?.length === 1 && at[0] !== undefined && isSame(at[0], cell);
}
export const setTriplets = (keeper: Keeper, triplets: boolean) => keeper.do((now) => withOptions(now, { triplets }));
