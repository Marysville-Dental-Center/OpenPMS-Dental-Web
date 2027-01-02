// SPDX-License-Identifier: AGPL-3.0-or-later
// Typing into the perio chart: what a key does to the exam that is shown, and where the cursor is afterwards (ContrPerio of the Windows app).
// Plain functions from one state to the next. Nothing here knows of a request; `changed` says what is to be saved.
import {
  advance,
  type Chosen,
  type Direction,
  pathDirection,
  type Sequence,
  sideways,
  upOrDown,
  type Way,
} from "./advance";
import {
  allTeeth,
  type Chart,
  type Flag,
  flags,
  marksAt,
  noChart,
  numberAt,
  type Reading,
  readingOf,
  withMarks,
  withNumber,
} from "./chart";
import {
  type Cell,
  cellOf,
  hasRow,
  isSame,
  type Kind,
  type Measured,
  middleCol,
  type ReadingKind,
  sites,
  takesNumbers,
  toothOf,
} from "./places";

export interface Options {
  readonly sequence: Sequence;
  /** Each number is entered three times, and a flag goes on to the next place. */
  readonly triplets: boolean;
  /** "Ging Marg +": what is typed in the rows of the margin is above the enamel. */
  readonly gingMargPlus: boolean;
}
export const usualOptions: Options = { sequence: "MaxFirst", triplets: false, gingMargPlus: false };

/** A kind of reading of a tooth, as one is saved: "Probing 3". */
export type Changed = `${Measured} ${number}`;

interface Before {
  readonly chart: Chart;
  readonly cells: readonly Cell[];
  readonly direction: Direction;
  readonly chosen: Chosen | null;
}

export interface Entering {
  readonly chart: Chart;
  /** Teeth that are skipped, 1 to 32. */
  readonly skipped: readonly number[];
  /** Where the next number goes. Several after dragging over them; none while teeth are selected. */
  readonly cells: readonly Cell[];
  /** Teeth whose numbers were clicked: to skip them, or to mark all their sites. */
  readonly teeth: readonly number[];
  readonly direction: Direction;
  readonly chosen: Chosen | null;
  /** The button 10 was pressed: the next number is 10 more. */
  readonly isTenDown: boolean;
  readonly options: Options;
  /** False: the exam is only looked at. */
  readonly canEdit: boolean;
  /** What isn't saved yet. */
  readonly changed: readonly Changed[];
  /** What Undo goes back to, the last one at the end. */
  readonly before: readonly Before[];
  /** It was begun another time, and goes on after its last number. */
  readonly isResumed?: boolean;
}

const wayOf = ({ options, direction, chosen, skipped }: Entering): Way => ({
  sequence: options.sequence,
  direction,
  chosen,
  skipped,
});

const firstCell: Cell = { section: 0, kind: "Probing", col: 1 };

/** An exam that is opened: the cursor stands at the first tooth that isn't skipped, and entry goes to the left. One that was begun goes on. */
export function opened(chart: Chart, skipped: readonly number[], options: Options, canEdit: boolean): Entering {
  let now: Entering = {
    chart,
    skipped,
    cells: [firstCell],
    teeth: [],
    direction: "Left",
    chosen: null,
    isTenDown: false,
    options,
    canEdit,
    changed: [],
    before: [],
  };
  if (allTeeth.every((tooth) => skipped.includes(tooth))) return now;
  // Three places are one side of a tooth; there are 64 sides.
  for (let side = 0; side < 64 && now.cells.some((cell) => skipped.includes(toothOf(cell))); side++)
    now = moved(moved(moved(now)));
  return afterLast(now);
}

/** An exam that was left halfway goes on after its last number: from the first tooth on, the next ones would take the place of those that are there. */
function afterLast(first: Entering): Entering {
  const hasNumber = ({ chart, cells: [cell] }: Entering) => cell !== undefined && numberAt(chart, cell) !== null;
  if (!hasNumber(first)) return first;
  let [last, now] = [first, first];
  // So many places there are.
  for (let place = 1; place < 192; place++) {
    now = moved(now);
    if (hasNumber(now)) last = now;
  }
  return isAtEnd(last) ? first : { ...moved(last), isResumed: true };
}

/** Where an exam begins that nobody has typed into. */
export function toFirst(now: Entering): Entering {
  const { cells, direction, chosen } = opened(noChart, now.skipped, now.options, now.canEdit);
  return { ...now, cells, direction, chosen, teeth: [], isTenDown: false };
}

/** The same exam with what somebody else has saved in it, while nothing of one's own waits. The cursor stays. */
export const renewed = (now: Entering, chart: Chart, skipped: readonly number[], canEdit: boolean): Entering => ({
  ...now,
  chart,
  skipped,
  canEdit,
  changed: [],
  before: [],
});

/** The cursor goes on, or back. Not with several places selected. */
function moved(now: Entering, isBack = false): Entering {
  const [cell] = now.cells;
  if (!cell || now.cells.length > 1) return now;
  const step = advance(cell, wayOf(now), { isBack });
  const next = step.cell ?? cell;
  return {
    ...now,
    cells: [next],
    direction: step.direction,
    chosen: next.section === cell.section ? now.chosen : null,
  };
}
const timesOf = ({ options }: Entering) => (options.triplets ? 3 : 1);

const atMost = 500;
/** Writes down what Undo goes back to, if something in the chart is another one now. */
function noted(now: Entering, next: Entering): Entering {
  if (next.chart === now.chart) return next;
  const { chart, cells, direction, chosen } = now;
  return { ...next, before: [...now.before, { chart, cells, direction, chosen }].slice(-atMost) };
}

const nameOf = (cell: Cell): Changed => `${cell.kind as Measured} ${toothOf(cell)}`;
export const together = (one: readonly Changed[], other: readonly Changed[]): readonly Changed[] => [
  ...new Set([...one, ...other]),
];

function written(now: Entering, cells: readonly Cell[], number: number | null): Entering {
  const chart = cells.reduce((chart, cell) => withNumber(chart, cell, number), now.chart);
  return chart === now.chart ? now : { ...now, chart, changed: together(now.changed, cells.map(nameOf)) };
}

// ---- Numbers ------------------------------------------------------------------------------------------------------------------------

export interface Digit {
  readonly digit: number;
  /** With Ctrl: 10 more; in the rows of the margin above the enamel. */
  readonly withControl?: boolean;
}

/** What is saved for a key: 0 to 19, and 101 to 109 for a margin above the enamel. */
function numberOf({ digit, withControl }: Digit, kind: Kind, { isTenDown, options }: Entering): number {
  if (kind === "GingMargin" && (withControl || options.gingMargPlus)) return digit === 0 ? 0 : 100 + digit;
  return withControl || isTenDown ? 10 + digit : digit;
}

export function typed(now: Entering, key: Digit): Entering {
  const [cell] = now.cells;
  if (!now.canEdit || !cell) return now;
  const number = numberOf(key, cell.kind, now);
  let next: Entering = { ...now, isTenDown: false };
  for (let times = timesOf(now); times > 0; times--) next = moved(written(next, next.cells, number));
  return noted(now, next);
}

/** The last place has its number, and the cursor can't go on: another number would take the place of that one. */
export function isAtEnd(now: Entering): boolean {
  const [cell] = now.cells;
  if (!cell || now.cells.length > 1 || numberAt(now.chart, cell) === null) return false;
  const next = advance(cell, wayOf(now)).cell;
  return next === null || isSame(next, cell);
}

/** The numbers at the three places before the cursor, as they were said; at the end of everything with the last one. */
export function numbersBefore(now: Entering): readonly number[] {
  const [first] = now.cells;
  if (!first || now.cells.length > 1) return [];
  const found: number[] = [];
  let cell: Cell | null = isAtEnd(now) ? first : advance(first, wayOf(now), { isBack: true }).cell;
  while (cell && found.length < 3) {
    const number = numberAt(now.chart, cell);
    if (number === null) break;
    found.unshift(number);
    const before: Cell | null = advance(cell, wayOf(now), { isBack: true }).cell;
    cell = before && !isSame(before, cell) ? before : null;
  }
  return found;
}

export const tenPressed = (now: Entering): Entering => (now.canEdit ? { ...now, isTenDown: true } : now);

/** The key Delete: the numbers go, the marks stay. */
export const cleared = (now: Entering): Entering => (now.canEdit ? noted(now, written(now, now.cells, null)) : now);

/** Backspace: to the place before, whose number goes. */
export function wentBack(now: Entering): Entering {
  if (!now.canEdit || now.cells.length === 0) return now;
  let next = now;
  for (let times = timesOf(now); times > 0; times--) {
    next = moved(next, true);
    next = written(next, next.cells, null);
  }
  return noted(now, next);
}

// ---- Marks --------------------------------------------------------------------------------------------------------------------------

function toggled(now: Entering, cells: readonly Cell[], flag: Flag): Entering {
  const probing = cells.filter(({ kind }) => kind === "Probing");
  if (probing.length === 0) return now;
  const chart = probing.reduce((chart, cell) => withMarks(chart, cell, marksAt(chart, cell) ^ flags[flag]), now.chart);
  return { ...now, chart, changed: together(now.changed, probing.map(nameOf)) };
}

const isEmptyAt = (now: Entering, cell: Cell) => numberAt(now.chart, cell) === null;

/**
 * Bleeding, suppuration, plaque, calculus: on, and off again. It belongs to the number that was typed last, so at an empty place it goes to the
 * one before, and the cursor stays. With nothing there either, and on a skipped tooth, it goes where the cursor is.
 */
function flaggedOnce(now: Entering, flag: Flag): Entering {
  const [cell] = now.cells;
  if (!cell) return now;
  if (now.options.triplets) return moved(toggled(now, now.cells, flag));
  if (now.cells.length > 1 || !isEmptyAt(now, cell) || now.skipped.includes(toothOf(cell)))
    return toggled(now, now.cells, flag);
  const before = advance(cell, wayOf(now), { isBack: true }).cell;
  return toggled(now, [before && !isEmptyAt(now, before) ? before : cell], flag);
}

/** All six sites of the selected teeth: on, unless all have it; then off. Skipped teeth are left out. */
function flaggedTeeth(now: Entering, flag: Flag): Entering {
  const cells = now.teeth
    .filter((tooth) => !now.skipped.includes(tooth))
    .flatMap((tooth) => sites.flatMap((site) => cellOf("Probing", tooth, site) ?? []));
  const isOn = (cell: Cell) => (marksAt(now.chart, cell) & flags[flag]) !== 0;
  const isEverywhere = cells.every(isOn);
  const toChange = cells.filter((cell) => isOn(cell) === isEverywhere);
  return toggled(now, toChange, flag);
}

export function flagged(now: Entering, flag: Flag): Entering {
  if (!now.canEdit) return now;
  if (now.cells.length === 0) return noted(now, flaggedTeeth(now, flag));
  let next: Entering = { ...now, isTenDown: false };
  for (let times = timesOf(now); times > 0; times--) next = flaggedOnce(next, flag);
  return noted(now, next);
}

// ---- Where the cursor is ------------------------------------------------------------------------------------------------------------

/** The letters J, G, F, M and the point: another row at the same tooth and side, where there is one. */
export function wentToRow(now: Entering, kind: Measured): Entering {
  const [cell] = now.cells;
  if (!now.canEdit || !cell || now.cells.length > 1 || !hasRow(cell.section, kind)) return now;
  return { ...now, cells: [{ ...cell, kind, col: kind === "Mobility" ? middleCol(cell.col) : cell.col }] };
}

export type Side = "left" | "right" | "up" | "down";
export function wentAside(now: Entering, side: Side): Entering {
  const [cell] = now.cells;
  if (!now.canEdit || !cell || now.cells.length > 1) return now;
  if (side === "up" || side === "down") return { ...now, cells: [upOrDown(cell, side)] };
  let next = now;
  for (let times = timesOf(now); times > 0; times--) {
    const [from = cell] = next.cells;
    const to = sideways(from, wayOf(next), side) ?? from;
    next = { ...next, cells: [to], chosen: to.section === from.section ? next.chosen : null };
  }
  return next;
}

/** A click. The direction is then the one of Maxillary First in that section. */
export function clicked(now: Entering, at: Cell): Entering {
  const cell = at.kind === "Mobility" ? { ...at, col: middleCol(at.col) } : at;
  if (!now.canEdit) return now;
  if (!takesNumbers(cell)) return { ...now, cells: [], teeth: [] };
  const direction = cell.section === 0 || cell.section === 3 ? "Left" : "Right";
  return { ...now, cells: [cell], teeth: [], direction };
}

/** While the mouse is dragged: one more place, if it is in the same kind of row as the first one and its tooth isn't skipped. */
export function dragged(now: Entering, cell: Cell): Entering {
  const [first] = now.cells;
  const isFitting = takesNumbers(cell) && (!first || first.kind === cell.kind) && !now.skipped.includes(toothOf(cell));
  if (!now.canEdit || !isFitting || now.cells.some((one) => isSame(one, cell))) return now;
  return { ...now, cells: [...now.cells, cell], teeth: [] };
}

/** A click on a tooth's number selects it, and again takes it out. */
export function toothClicked(now: Entering, tooth: number): Entering {
  if (!now.canEdit) return now;
  const teeth = now.teeth.includes(tooth) ? now.teeth.filter((one) => one !== tooth) : [...now.teeth, tooth];
  return { ...now, teeth, cells: [] };
}

/** The buttons Left and Right. */
export function directionChosen(now: Entering, direction: Direction): Entering {
  const [cell] = now.cells;
  return { ...now, direction, chosen: cell ? { section: cell.section, direction } : null };
}
export const withOptions = (now: Entering, options: Partial<Options>): Entering => ({
  ...now,
  options: { ...now.options, ...options },
});

// ---- By voice ------------------------------------------------------------------------------------------------------------------------

/** A number at a place, or none; or a mark there, on or off. */
export type Told =
  | { readonly cell: Cell; readonly number: number | null }
  | { readonly cell: Cell; readonly flag: Flag; readonly isOn: boolean };

/** What was said, each at the place it names, wherever the cursor is. It stays there. All of it is one step for Undo. */
export function told(now: Entering, all: readonly Told[]): Entering {
  if (!now.canEdit) return now;
  const next = all.reduce<Entering>((next, one) => {
    if ("number" in one) return written(next, [one.cell], one.number);
    const isOn = (marksAt(next.chart, one.cell) & flags[one.flag]) !== 0;
    return isOn === one.isOn ? next : toggled(next, [one.cell], one.flag);
  }, now);
  return noted(now, { ...next, isTenDown: false });
}
/** To a place, with the direction of the path there. */
export const wentTo = (now: Entering, cell: Cell): Entering =>
  now.canEdit
    ? { ...now, cells: [cell], teeth: [], chosen: null, direction: pathDirection(now.options.sequence, cell) }
    : now;

// ---- Undo ---------------------------------------------------------------------------------------------------------------------------

const measured: readonly Measured[] = ["Mobility", "Furcation", "GingMargin", "MGJ", "Probing"];
const savedAs = (kind: Measured): readonly ReadingKind[] =>
  kind === "Probing" ? ["Probing", "BleedSupPlaqCalc"] : [kind];

/** What differs between two charts, by kind and tooth. */
function differences(one: Chart, other: Chart): readonly Changed[] {
  const text = (chart: Chart, kind: Measured, tooth: number) =>
    JSON.stringify(savedAs(kind).map((name) => readingOf(chart, name, tooth)));
  return measured.flatMap((kind) =>
    allTeeth
      .filter((tooth) => text(one, kind, tooth) !== text(other, kind, tooth))
      .map((tooth): Changed => `${kind} ${tooth}`),
  );
}

/** Back to before the last number or mark. What was saved meanwhile is saved again as it was. */
export function undone(now: Entering): Entering {
  const last = now.before.at(-1);
  if (!now.canEdit || !last) return now;
  return {
    ...now,
    ...last,
    teeth: [],
    isTenDown: false,
    changed: together(now.changed, differences(now.chart, last.chart)),
    before: now.before.slice(0, -1),
  };
}

// ---- Skipped teeth ------------------------------------------------------------------------------------------------------------------

/** What SkipTeeth asks for: the selected teeth are skipped, and those that were aren't any more. */
export function skipsAsked({ skipped, teeth }: Pick<Entering, "skipped" | "teeth">): number[] {
  const kept = skipped.filter((tooth) => !teeth.includes(tooth));
  return [...kept, ...teeth.filter((tooth) => !skipped.includes(tooth))].toSorted((one, other) => one - other);
}
export const withSkips = (now: Entering, skipped: readonly number[]): Entering => ({ ...now, skipped, teeth: [] });

// ---- What is saved ------------------------------------------------------------------------------------------------------------------

/** The readings that changed, whole: all sites of the kind and tooth as they stand now. The marks go with probing. */
export function changedReadings(chart: Chart, changed: readonly Changed[]): Reading[] {
  return changed.flatMap((name) => {
    const [kind, tooth] = name.split(" ") as [Measured, string];
    return savedAs(kind).map((one) => readingOf(chart, one, Number(tooth)));
  });
}
