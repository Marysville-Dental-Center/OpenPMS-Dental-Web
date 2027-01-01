// SPDX-License-Identifier: AGPL-3.0-or-later
// The places of the perio chart: four sections, the kinds of rows in each, and 48 columns, three for a tooth. Which tooth, side and site each is
// (ContrPerio of the Windows app). Teeth are 1 to 32 here, as they are stored; how the practice writes them is another matter.
import type { Schemas } from "../../api/types";
import { type Numbering, toothLabel, toothOfNumber } from "../../ui/tooth-chart/teeth";

/** From top to bottom: upper facial, upper lingual, lower lingual, lower facial. */
export type Section = 0 | 1 | 2 | 3;
export const sections: readonly Section[] = [0, 1, 2, 3];

/** What is measured. "CAL" and "AttGing" are worked out from the others and never saved. */
export type Kind = "Mobility" | "Furcation" | "CAL" | "GingMargin" | "AttGing" | "MGJ" | "Probing";
export type Measured = Exclude<Kind, "CAL" | "AttGing">;
export const isMeasured = (kind: Kind): kind is Measured => kind !== "CAL" && kind !== "AttGing";

/** The rows of each section, from the row of tooth numbers outward. The palate has no MGJ; mobility belongs to the tooth and stands once. */
const outward: readonly (readonly Kind[])[] = [
  ["Mobility", "Furcation", "CAL", "GingMargin", "AttGing", "MGJ", "Probing"],
  ["Furcation", "CAL", "GingMargin", "Probing"],
  ["Furcation", "CAL", "GingMargin", "AttGing", "MGJ", "Probing"],
  ["Mobility", "Furcation", "CAL", "GingMargin", "AttGing", "MGJ", "Probing"],
];
const isUpward = (section: Section) => section === 0 || section === 2;

/** The rows of a section as they stand on the screen, from top to bottom. */
export const rowsOf = (section: Section): readonly Kind[] =>
  isUpward(section) ? (outward[section] ?? []).toReversed() : (outward[section] ?? []);
export const hasRow = (section: Section, kind: Kind): boolean => outward[section]?.includes(kind) ?? false;

export interface Row {
  readonly section: Section;
  readonly kind: Kind;
}
/** All rows from top to bottom, without the tooth numbers and without those of earlier exams. */
export const allRows: readonly Row[] = sections.flatMap((section) =>
  rowsOf(section).map((kind) => ({ section, kind })),
);

/** One place of the exam that is shown. `col` is 1 to 48 from the left of the screen. */
export interface Cell extends Row {
  readonly col: number;
}
export const lastCol = 48;
export const isSame = (one: Cell, other: Cell): boolean =>
  one.section === other.section && one.kind === other.kind && one.col === other.col;

/** The tooth at a column, 1 to 32. */
export function toothAt(section: Section, col: number): number {
  const fromLeft = Math.ceil(col / 3);
  return section >= 2 ? 33 - fromLeft : fromLeft;
}
export const toothOf = (cell: Cell): number => toothAt(cell.section, cell.col);
export const isFacial = (section: Section): boolean => section === 0 || section === 3;
export const sectionOf = (tooth: number, facial: boolean): Section => (tooth <= 16 ? (facial ? 0 : 1) : facial ? 3 : 2);
/** The left one of a tooth's three columns. */
export const firstCol = (tooth: number): number => (tooth <= 16 ? tooth : 33 - tooth) * 3 - 2;
/** The middle one; mobility stands there. */
export const middleCol = (col: number): number => Math.ceil(col / 3) * 3 - 1;

/** Mesial, middle or distal, facial (B) or lingual (L), by the names of the API. */
export const sites = ["MB", "B", "DB", "ML", "L", "DL"] as const;
export type Site = (typeof sites)[number];

/** The patient's right: there the distal site is the left one on the screen. */
const isRight = (tooth: number) => tooth <= 8 || tooth >= 25;

export function siteOf(cell: Cell): Site {
  const at = (cell.col - 1) % 3;
  const side = isFacial(cell.section) ? "B" : "L";
  if (at === 1) return side;
  return `${isRight(toothOf(cell)) === (at === 0) ? "D" : "M"}${side}`;
}

/** Where a site of a tooth is; none where the side has no such row. */
export function cellOf(kind: Kind, tooth: number, site: Site): Cell | null {
  const section = sectionOf(tooth, site.endsWith("B"));
  if (!hasRow(section, kind)) return null;
  const at = site.length === 1 ? 1 : isRight(tooth) === site.startsWith("D") ? 0 : 2;
  return { section, kind, col: firstCol(tooth) + at };
}

/** A place that takes a number: not what is worked out, and of mobility only the middle one. */
export const takesNumbers = ({ kind, col }: Cell): boolean =>
  isMeasured(kind) && (kind !== "Mobility" || col === middleCol(col));

// ---- In words -----------------------------------------------------------------------------------------------------------------------

const rowNames: Readonly<Record<Exclude<Kind, "GingMargin" | "Probing">, string>> = {
  Mobility: "Mobility",
  Furcation: "Furc",
  CAL: "auto CAL",
  AttGing: "auto Att Ging",
  MGJ: "MGJ",
};
export type GingMarginTerm = "Ging Marg" | "Recession";
/** What stands at the left of a row. The rows of probing have the date of their exam there. */
export const rowName = (kind: Exclude<Kind, "Probing">, term: GingMarginTerm): string =>
  kind === "GingMargin" ? term : rowNames[kind];

/** A tooth as the practice writes it. With `isImplant` the mark that the old chart has. */
export const toothName = (tooth: number, numbering: Numbering, isImplant = false): string =>
  `${toothLabel(toothOfNumber(tooth), numbering)}${isImplant ? "i" : ""}`;

const siteNames: Readonly<Record<string, string>> = { M: "mesial", D: "distal" };
const kindNames: Readonly<Record<Kind, string>> = {
  Mobility: "Mobility",
  Furcation: "Furcation",
  CAL: "CAL",
  GingMargin: "Gingival margin",
  AttGing: "Attached gingiva",
  MGJ: "MGJ",
  Probing: "Probing",
};

/** "Tooth 25, facial", for the line beside the title. */
export const placeName = (cell: Cell, numbering: Numbering): string =>
  `Tooth ${toothName(toothOf(cell), numbering)}, ${isFacial(cell.section) ? "facial" : "lingual"}`;

/** "Probing, tooth 25, facial, mesial", for who doesn't see the grid. */
export function cellName(cell: Cell, numbering: Numbering, term: GingMarginTerm): string {
  const kind = cell.kind === "GingMargin" && term === "Recession" ? "Recession" : kindNames[cell.kind];
  const tooth = `tooth ${toothName(toothOf(cell), numbering)}`;
  if (cell.kind === "Mobility") return `${kind}, ${tooth}`;
  const site = siteNames[siteOf(cell).length === 1 ? "" : siteOf(cell).slice(0, 1)] ?? "middle";
  return `${kind}, ${tooth}, ${isFacial(cell.section) ? "facial" : "lingual"}, ${site}`;
}

/** What a reading is saved as. The flags at the sites go as a kind of their own. */
export type ReadingKind = Schemas["PerioReadingKind"];
