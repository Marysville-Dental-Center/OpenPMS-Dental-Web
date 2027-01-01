// SPDX-License-Identifier: AGPL-3.0-or-later
// What is drawn: the rows of the chart from top to bottom with every number, its look and its marks. Worked out from the exam that is being typed and
// the earlier ones, so that the drawing itself knows no rule.
import { shortDate } from "../../ui/dates";
import type { Numbering } from "../../ui/tooth-chart/teeth";
import { type Chart, type Flag, flags, gingMarginTerm, marksAt, numberAt, numberText } from "./chart";
import { type Exam, grayOf, numberOf, type Previous, type ProbingRow, probingRows } from "./exams";
import {
  type Cell,
  type GingMarginTerm,
  isMeasured,
  type Kind,
  lastCol,
  rowName,
  rowsOf,
  type Section,
  sections,
  toothAt,
  toothName,
} from "./places";
import { isRed, type Limits } from "./red";

export interface ShownCell {
  readonly text: string;
  readonly isRed: boolean;
  /** Of an earlier exam. */
  readonly isOld: boolean;
  /** As they are saved, added up. */
  readonly marks: number;
}
export interface ShownRow {
  readonly key: string;
  readonly section: Section;
  readonly kind: Kind;
  /** The date of an exam, or what the row is. */
  readonly name: string;
  /** Takes what is typed. */
  readonly isOpen: boolean;
  /** Of the exam that is shown; an earlier one's row of probing isn't. */
  readonly isShown: boolean;
  /** One for each of the 48 columns; of mobility one for each of the 16 teeth. */
  readonly cells: readonly ShownCell[];
  /** Everything above in one text: the row is drawn again only when it is another one. */
  readonly print: string;
}
export interface ShownTooth {
  readonly tooth: number;
  readonly name: string;
  readonly isSkipped: boolean;
}

const cols = Array.from({ length: lastCol }, (_, at) => at + 1);
const middles = cols.filter((col) => col % 3 === 2);
export const colsOf = (kind: Kind): readonly number[] => (kind === "Mobility" ? middles : cols);

interface Shown {
  readonly exams: readonly Exam[];
  readonly exam: Exam;
  /** As it stands now, with what isn't saved yet. */
  readonly chart: Chart;
  readonly previous: Previous;
  readonly limits: Limits;
  readonly usesRecession: boolean;
  /** Rows of probing on each side at most. */
  readonly most: number;
}

/** The teeth of a jaw from left to right, 1 to 16 or 32 to 17. */
export const teethOf = (
  isUpper: boolean,
  skipped: readonly number[],
  implants: readonly number[],
  numbering: Numbering,
): ShownTooth[] =>
  middles.map((col) => {
    const tooth = toothAt(isUpper ? 0 : 3, col);
    return {
      tooth,
      name: toothName(tooth, numbering, implants.includes(tooth)),
      isSkipped: skipped.includes(tooth),
    };
  });

/** All rows by section, each from top to bottom. */
export function rowsShown({
  exams,
  exam,
  chart,
  previous,
  limits,
  usesRecession,
  most,
}: Shown): Readonly<Record<Section, readonly ShownRow[]>> {
  const gray = grayOf(exams, exam, previous);
  const term = gingMarginTerm(chart, usesRecession);
  const probing = probingRows(exams, exam, previous, most);

  const cellAt = (cell: Cell, own: Chart, other: Chart | null, withMarks: boolean): ShownCell => {
    const now = numberAt(own, cell);
    const number = now ?? (other && isMeasured(cell.kind) ? numberAt(other, cell) : null);
    return {
      text: numberText(cell.kind, number),
      isRed: isRed(cell.kind, number, limits),
      isOld: now === null && number !== null,
      marks: withMarks ? marksAt(own, cell) : 0,
    };
  };
  const row = (
    section: Section,
    kind: Kind,
    name: string,
    key: string,
    of: ProbingRow["chart"] | "other",
  ): ShownRow => {
    const isShown = of === null || of === "other";
    const own = of === null || of === "other" ? chart : of;
    const cells = colsOf(kind).map((col) => {
      const cell = cellAt({ section, kind, col }, own, of === "other" ? gray : null, kind === "Probing");
      return isShown ? cell : { ...cell, isOld: true };
    });
    const print = [
      name,
      ...cells.map(({ text, isRed, isOld, marks }) => `${text}${isRed ? "r" : ""}${isOld ? "o" : ""}${marks}`),
    ].join();
    return {
      key: `${section} ${kind} ${key}`,
      section,
      kind,
      name,
      isOpen: isShown && isMeasured(kind),
      isShown,
      cells,
      print,
    };
  };
  const all = sections.map((section) => {
    const isUp = section === 0 || section === 2;
    const rows = rowsOf(section).flatMap((kind) => {
      if (kind !== "Probing") return [row(section, kind, rowName(kind, term), "", "other")];
      const outward = probing.map((one) =>
        row(section, "Probing", shortDate(one.exam.ExamDate), String(numberOf(one.exam)), one.chart),
      );
      return isUp ? outward.toReversed() : outward;
    });
    return [section, rows] as const;
  });
  return Object.fromEntries(all) as unknown as Record<Section, ShownRow[]>;
}

/** The marks of a place by name, in the order in which they stand above a number. */
export const markOrder: readonly Flag[] = ["plaque", "calculus", "bleeding", "suppuration"];
export const markNames: Readonly<Record<Flag, { name: string; keys: string }>> = {
  plaque: { name: "Plaque", keys: "P" },
  calculus: { name: "Calculus", keys: "C" },
  bleeding: { name: "Bleeding", keys: "B" },
  suppuration: { name: "Suppuration", keys: "S" },
};
export const marksOf = (marks: number): readonly Flag[] => markOrder.filter((flag) => (marks & flags[flag]) !== 0);

/** What somebody hears of the place where the cursor is. */
export const cellWords = ({ text, isRed: red, isOld, marks }: ShownCell, name: string): string =>
  [
    name,
    text ? `${text}${isOld ? " in an earlier exam" : ""}${red ? ", red" : ""}` : "empty",
    ...marksOf(marks).map((flag) => markNames[flag].name.toLowerCase()),
  ].join(", ");

export const termOf = (chart: Chart, usesRecession: boolean): GingMarginTerm => gingMarginTerm(chart, usesRecession);

// ---- How much has room --------------------------------------------------------------------------------------------------------------

/** Rows that are always there: 20 with names, the tooth numbers twice, and a gap between the jaws. */
const fixedRows = 23.2;
const least = 15;
const largest = 27;
/** Where the page is scrolled and the chart has no height of its own. Fingers need more. */
const scrolled = { mouse: 17, touch: 20 };
/**
 * How many exams stand beside each other, and how high a row is, so that the chart fills its place without being scrolled where it can.
 * `height` is 0 where the chart may be as high as it likes.
 */
export function roomFor(height: number, exams: number, isTouch = false): { most: number; row: number } {
  if (height <= 0) return { most: 3, row: isTouch ? scrolled.touch : scrolled.mouse };
  const room = Math.floor((height / least - fixedRows) / 4);
  // Two earlier ones are always there.
  const most = Math.min(6, Math.max(3, room));
  const shown = Math.min(most, Math.max(1, exams));
  const row = Math.floor((height / (fixedRows + 4 * shown)) * 4) / 4;
  return { most, row: Math.min(largest, Math.max(least, row)) };
}
