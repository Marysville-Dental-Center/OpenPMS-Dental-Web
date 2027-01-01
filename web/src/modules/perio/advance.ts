// SPDX-License-Identifier: AGPL-3.0-or-later
// Which place comes next while somebody types, and what the arrow keys reach. Step by step as the Windows app goes (ContrPerio, "Perio Advance"
// and ContrPerio.Direction), so that a hand that knows the one finds itself in the other.
//
// "Left" and "Right" are the patient's: toward the patient's left the cursor moves to the right on the screen.
import {
  allRows,
  type Cell,
  firstCol,
  hasRow,
  isFacial,
  isMeasured,
  type Kind,
  lastCol,
  middleCol,
  type Section,
  sectionOf,
  toothAt,
  toothOf,
} from "./places";

/** Maxillary First or Facials First. */
export type Sequence = "MaxFirst" | "FacialsFirst";
export type Direction = "Left" | "Right";

/** A direction that somebody chose with the buttons. It holds as long as entry stays in the section where it was chosen. */
export interface Chosen {
  readonly section: Section;
  readonly direction: Direction;
}
export interface Way {
  readonly sequence: Sequence;
  readonly direction: Direction;
  readonly chosen: Chosen | null;
  /** The teeth that are skipped, 1 to 32. */
  readonly skipped: readonly number[];
}

/** One side of one tooth on the path, and the direction in which its three places are gone through. */
interface Stop {
  readonly tooth: number;
  readonly isFacial: boolean;
  readonly direction: Direction;
}
const teeth = (from: number, to: number): number[] =>
  Array.from({ length: 16 }, (_, at) => (from < to ? from + at : from - at));
const stretch = (from: number, to: number, facial: boolean, direction: Direction): Stop[] =>
  teeth(from, to).map((tooth) => ({ tooth, isFacial: facial, direction }));

const paths: Readonly<Record<Sequence, readonly Stop[]>> = {
  MaxFirst: [
    ...stretch(1, 16, true, "Left"),
    ...stretch(16, 1, false, "Right"),
    ...stretch(32, 17, true, "Left"),
    ...stretch(17, 32, false, "Right"),
  ],
  FacialsFirst: [
    ...stretch(1, 16, true, "Left"),
    ...stretch(17, 32, true, "Right"),
    ...stretch(32, 17, false, "Left"),
    ...stretch(16, 1, false, "Right"),
  ],
};
const stopAt = (path: readonly Stop[], cell: Cell): number =>
  path.findIndex((stop) => stop.tooth === toothOf(cell) && stop.isFacial === isFacial(cell.section));

/** The direction in which the path goes through a place. */
export const pathDirection = (sequence: Sequence, cell: Cell): Direction =>
  paths[sequence][stopAt(paths[sequence], cell)]?.direction ?? "Left";

/** What stands beside the direction: whether entry goes along the path or against it. */
export const forwardOrReverse = (sequence: Sequence, cell: Cell, direction: Direction): "Forward" | "Reverse" =>
  pathDirection(sequence, cell) === direction ? "Forward" : "Reverse";

/** Where the cursor goes, and the direction afterwards. `cell` is null where it can't go on and stays. */
export interface Step {
  readonly cell: Cell | null;
  readonly direction: Direction;
}

/** What changes while the next place is looked for. */
interface Search {
  readonly start: Cell;
  readonly skipped: ReadonlySet<number>;
  /** Somebody typed on a tooth that is skipped: then entry goes on there. */
  readonly beganOnSkipped: boolean;
  /** The arrow keys never change the direction. */
  readonly setsDirection: boolean;
  direction: Direction;
  /** So many places of skipped teeth were passed on the way to the first column; from there it goes back to where it began. */
  passed: number;
  isPassing: boolean;
}

const hasLowerTeeth = (skipped: ReadonlySet<number>) => teeth(17, 32).some((tooth) => !skipped.has(tooth));

/** One place toward the patient's left. */
function toLeft({ section, kind, col }: Cell, search: Search): Cell | null {
  if (col !== lastCol) return { section, kind, col: col + 1 };
  const turn = (direction: Direction) => {
    if (search.setsDirection) search.direction = direction;
  };
  const other = ([1, 0, 3, 2] as const)[section];
  const isThere = hasRow(other, kind);
  if (section === 1 || section === 2) turn("Left");
  else if (isThere) turn("Right");
  let next: Cell | null = { section: other, kind, col };
  // Mobility and MGJ aren't there on all four sides.
  if (!isThere) next = section === 0 ? { section: 3, kind, col: 1 } : null;
  return section === 3 && !hasLowerTeeth(search.skipped) ? null : next;
}

/** One place toward the patient's right. */
function toRight({ section, kind, col }: Cell, search: Search): Cell | null {
  const { skipped, beganOnSkipped } = search;
  const turn = (direction: Direction) => {
    if (search.setsDirection) search.direction = direction;
  };
  search.isPassing = false;
  if (col === 1 && !beganOnSkipped) {
    const back = { section, kind, col: search.passed + 1 };
    if (section === 0) return skipped.has(1) && toothAt(section, search.start.col) === 1 ? back : null;
    if (section === 2) return skipped.has(32) ? back : null;
    if (section === 1) {
      turn("Left");
      return { section: 3, kind, col };
    }
    if (hasRow(1, kind)) {
      turn("Right");
      return { section: 1, kind, col };
    }
    return { section: 0, kind, col: kind === "Mobility" ? lastCol + 1 : lastCol };
  }
  if (section === 1 && col === 1) {
    turn("Left");
    return { section: 3, kind, col: 1 };
  }
  const isEndSkipped = section === 0 ? skipped.has(1) : section !== 1 && skipped.has(32);
  if (isEndSkipped) {
    search.isPassing = true;
    if (col === 1 || (section === 3 && !hasLowerTeeth(skipped))) return null;
  }
  return { section, kind, col: col - 1 };
}

/** More steps than there are places: then there is nowhere to go. */
const most = 400;

/** Maxillary First: along the row, then over to the next section, past the teeth that are skipped. */
function alongRows(start: Cell, way: Way, isBack: boolean, search: Search): Cell | null {
  let cell = start;
  for (let count = 0; count <= most; count++) {
    const isRight = (search.direction === "Left") === isBack;
    const next = isRight ? toRight(cell, search) : toLeft(cell, search);
    if (!next) return null;
    if (isRight && search.isPassing) search.passed += 1;
    cell = next;
    if (cell.kind === "Mobility") {
      const isOnSkipped = search.skipped.has(toothOf(cell)) && !search.beganOnSkipped;
      if (cell.col === middleCol(cell.col) && !isOnSkipped) return cell;
    } else if (search.beganOnSkipped || !way.skipped.includes(toothOf(cell))) return cell;
  }
  return null;
}

/** The first place of a tooth's side on the path; `isBack`: the last one. */
function entryOf({ tooth, isFacial: facial, direction }: Stop, kind: Kind, isBack: boolean): Cell {
  const isFromLeft = (direction === "Left") !== isBack;
  const at = kind === "Mobility" ? 1 : isFromLeft ? 0 : 2;
  return { section: sectionOf(tooth, facial), kind, col: firstCol(tooth) + at };
}

/** The next stop, or the one before, that has such a row and isn't skipped. */
function neighbor(path: readonly Stop[], at: number, kind: Kind, isBack: boolean, skipped: ReadonlySet<number>) {
  for (let next = at + (isBack ? -1 : 1); ; next += isBack ? -1 : 1) {
    const stop = path[next];
    if (!stop) return undefined;
    const hasNone = !stop.isFacial && (kind === "Mobility" || (kind === "MGJ" && stop.tooth <= 16));
    if (!hasNone && !skipped.has(stop.tooth)) return stop;
  }
}

/** Facials First: tooth after tooth by the path; within a tooth by the direction. */
function alongPath(start: Cell, way: Way, isBack: boolean, search: Search): Cell | null {
  const path = paths.FacialsFirst;
  const at = stopAt(path, start);
  const stop = path[at];
  if (!stop) return start;
  const isChosen =
    search.setsDirection && way.chosen?.section === start.section && way.chosen.direction === search.direction;
  const forward = isChosen ? search.direction : stop.direction;
  const isAgainst = (forward !== stop.direction) !== isBack;
  const isLeft = (stop.direction === "Left") !== isAgainst;
  // Here the path sets the direction, not the crossing from section to section.
  const inRow: Search = { ...search, setsDirection: false };
  const near = isLeft ? toLeft(start, inRow) : toRight(start, inRow);
  if (!near) return null;
  if (search.setsDirection) search.direction = forward;
  const before = neighbor(path, at, start.kind, true, search.skipped);
  const isAtEdge = start.col === 1 && near.col === 1 && !stop.isFacial && before !== undefined;
  const isSameTooth = toothOf(near) === stop.tooth && isFacial(near.section) === stop.isFacial;
  if (isSameTooth && !isAtEdge && start.kind !== "Mobility") return near;
  const next = isAgainst ? before : neighbor(path, at, start.kind, false, search.skipped);
  return next ? entryOf(next, start.kind, isAgainst) : start;
}

/**
 * The place after this one, or before it (`isBack`, as Backspace does). `setsDirection` is false for the arrow keys. At the end of everything,
 * and where only skipped teeth would follow, `cell` is null or the same place.
 */
export function advance(start: Cell, way: Way, { isBack = false, setsDirection = true } = {}): Step {
  const skipped = new Set(way.skipped);
  const search: Search = {
    start,
    skipped,
    beganOnSkipped: skipped.has(toothOf(start)),
    setsDirection,
    direction: way.direction,
    passed: 0,
    isPassing: false,
  };
  const go = way.sequence === "FacialsFirst" ? alongPath : alongRows;
  const cell = go(start, way, isBack, search);
  if (cell && setsDirection && way.sequence === "FacialsFirst" && cell.section !== start.section)
    return { cell, direction: pathDirection(way.sequence, cell) };
  return { cell, direction: search.direction };
}

/** Left and right arrow: one place to that side on the screen, over the edge into the next section. The direction stays. */
export function sideways(start: Cell, way: Way, side: "left" | "right"): Cell | null {
  const goesRight = way.sequence === "FacialsFirst" ? isForwardRight(start.section) : way.direction === "Left";
  return advance(start, way, { isBack: goesRight !== (side === "right"), setsDirection: false }).cell;
}
const isForwardRight = (section: Section) => section === 0 || section === 2;

/** Up and down arrow: the next row on the screen that takes numbers. Mobility has one place for a tooth, its middle. */
export function upOrDown(start: Cell, side: "up" | "down"): Cell {
  const at = allRows.findIndex((row) => row.section === start.section && row.kind === start.kind);
  const rows = side === "down" ? allRows.slice(at + 1) : allRows.slice(0, at).toReversed();
  const row = rows.find(({ kind }) => isMeasured(kind));
  if (!row) return start;
  return { ...row, col: row.kind === "Mobility" ? middleCol(start.col) : start.col };
}
