// SPDX-License-Identifier: AGPL-3.0-or-later
// The numbers and marks of one exam, by their places, and the way from the API's readings to them and back. What the chart works out itself (auto
// CAL, auto Att Ging) is worked out here each time and never saved.
import type { Schemas } from "../../api/types";
import {
  type Cell,
  cellOf,
  type GingMarginTerm,
  hasRow,
  isMeasured,
  type Kind,
  lastCol,
  type Measured,
  type ReadingKind,
  type Section,
  type Site,
  sections,
  sites,
} from "./places";

export type Reading = Schemas["PerioReading"];

/** The marks at a site of probing, added up in one number. */
export const flags = { bleeding: 1, suppuration: 2, plaque: 4, calculus: 8 } as const;
export type Flag = keyof typeof flags;

type Numbers = readonly (number | null)[];
export interface Chart {
  /** By section and kind, as they are saved: a margin above the enamel is 100 and the millimeters. */
  readonly numbers: Readonly<Partial<Record<`${Section} ${Measured}`, Numbers>>>;
  /** By section: the marks of each site. */
  readonly marks: Readonly<Partial<Record<Section, readonly number[]>>>;
}
export const noChart: Chart = { numbers: {}, marks: {} };

const readCell = (chart: Chart, section: Section, kind: Measured, col: number): number | null =>
  chart.numbers[`${section} ${kind}`]?.[col] ?? null;

/** 102 is 2 mm above the enamel: -2 for sums and limits. */
export const signed = (number: number): number => (number > 100 ? 100 - number : number);

/** What stands at a place, as it is saved; of the rows that are worked out what comes of the others. */
export function numberAt(chart: Chart, { section, kind, col }: Cell): number | null {
  if (isMeasured(kind)) return readCell(chart, section, kind, col);
  const probing = readCell(chart, section, "Probing", col);
  const other = readCell(chart, section, kind === "CAL" ? "GingMargin" : "MGJ", col);
  if (probing === null || other === null || !hasRow(section, kind)) return null;
  return kind === "CAL" ? signed(other) + probing : other - probing;
}
export const marksAt = (chart: Chart, { section, col }: Cell): number => chart.marks[section]?.[col] ?? 0;
export const hasFlag = (chart: Chart, cell: Cell, flag: Flag): boolean => (marksAt(chart, cell) & flags[flag]) !== 0;

/** As it is shown: a margin above the enamel has a plus. */
export function numberText(kind: Kind, number: number | null): string {
  if (number === null) return "";
  const text = String(signed(number));
  return kind === "GingMargin" ? text.replace("-", "+") : text;
}

function changedAt<T>(row: readonly T[] | undefined, none: T, col: number, value: T): readonly T[] {
  const next = row ? [...row] : Array.from({ length: lastCol + 1 }, () => none);
  next[col] = value;
  return next;
}
export function withNumber(chart: Chart, { section, kind, col }: Cell, number: number | null): Chart {
  if (!isMeasured(kind) || readCell(chart, section, kind, col) === number) return chart;
  const name = `${section} ${kind}` as const;
  return { ...chart, numbers: { ...chart.numbers, [name]: changedAt(chart.numbers[name], null, col, number) } };
}
export function withMarks(chart: Chart, { section, col }: Cell, marks: number): Chart {
  if ((chart.marks[section]?.[col] ?? 0) === marks) return chart;
  return { ...chart, marks: { ...chart.marks, [section]: changedAt(chart.marks[section], 0, col, marks) } };
}

const fields = {
  MB: "MBvalue",
  B: "Bvalue",
  DB: "DBvalue",
  ML: "MLvalue",
  L: "Lvalue",
  DL: "DLvalue",
} as const satisfies Record<Site, keyof Reading>;
/** What a reading says of a site; nothing where it wasn't measured. */
export function siteValue(reading: Reading, site: Site): number | null {
  const value = reading[fields[site]] ?? -1;
  return value < 0 ? null : value;
}
const toothValueOf = ({ ToothValue = -1 }: Reading): number | null => (ToothValue < 0 ? null : ToothValue);

/** The places that a reading speaks of, with what it says there. A side without such a row is left out. */
export function placesOf(reading: Reading): readonly { cell: Cell; value: number | null }[] {
  const { SequenceType, IntTooth } = reading;
  if (SequenceType === "Mobility") {
    const cell = cellOf("Mobility", IntTooth, "B");
    return cell ? [{ cell, value: toothValueOf(reading) }] : [];
  }
  const kind = SequenceType === "BleedSupPlaqCalc" ? "Probing" : SequenceType;
  return sites.flatMap((site) => {
    const cell = cellOf(kind, IntTooth, site);
    return cell ? [{ cell, value: siteValue(reading, site) }] : [];
  });
}

/** The chart of an exam as it is saved. */
export function chartOf(readings: readonly Reading[]): Chart {
  let chart = noChart;
  for (const reading of readings)
    for (const { cell, value } of placesOf(reading))
      chart =
        reading.SequenceType === "BleedSupPlaqCalc"
          ? withMarks(chart, cell, value ?? 0)
          : withNumber(chart, cell, value);
  return chart;
}

/** What is saved for one tooth and kind: everything that stands there, with -1 for what is empty. */
export function readingOf(chart: Chart, kind: ReadingKind, tooth: number): Reading {
  const reading: Reading = { SequenceType: kind, IntTooth: tooth, ToothValue: -1 };
  for (const site of sites) {
    if (kind === "Mobility") {
      reading[fields[site]] = -1;
      continue;
    }
    const cell = cellOf(kind === "BleedSupPlaqCalc" ? "Probing" : kind, tooth, site);
    const value = cell && (kind === "BleedSupPlaqCalc" ? marksAt(chart, cell) : numberAt(chart, cell));
    reading[fields[site]] = value ?? (kind === "BleedSupPlaqCalc" ? 0 : -1);
  }
  const mobility = kind === "Mobility" ? cellOf(kind, tooth, "B") : null;
  if (mobility) reading.ToothValue = numberAt(chart, mobility) ?? -1;
  return reading;
}

const readingKinds: readonly ReadingKind[] = [
  "Mobility",
  "Furcation",
  "GingMargin",
  "MGJ",
  "Probing",
  "BleedSupPlaqCalc",
];
export const allTeeth: readonly number[] = Array.from({ length: 32 }, (_, at) => at + 1);

const isEmpty = (reading: Reading): boolean => {
  const none = reading.SequenceType === "BleedSupPlaqCalc" ? 0 : -1;
  return (reading.ToothValue ?? -1) < 0 && sites.every((site) => (reading[fields[site]] ?? -1) <= none);
};
/** Everything that stands in the chart, for an exam that is saved as a new one. */
export const allReadings = (chart: Chart): Reading[] =>
  readingKinds.flatMap((kind) => allTeeth.map((tooth) => readingOf(chart, kind, tooth))).filter((one) => !isEmpty(one));

/** How many numbers it has; marks aren't counted. */
export const countNumbers = (chart: Chart): number =>
  allReadings(chart)
    .filter(({ SequenceType }) => SequenceType !== "BleedSupPlaqCalc")
    .reduce(
      (sum, one) =>
        sum + Number((one.ToothValue ?? -1) >= 0) + sites.filter((site) => (one[fields[site]] ?? -1) >= 0).length,
      0,
    );

const textOf = (chart: Chart, { SequenceType, IntTooth }: Reading): string =>
  JSON.stringify(readingOf(chart, SequenceType, IntTooth));
/** Whether an exam has these readings, each with just these numbers. No row and a row of nothing are the same. */
export function hasReadings(stored: readonly Reading[], sent: readonly Reading[]): boolean {
  const [own, other] = [chartOf(stored), chartOf(sent)];
  return sent.every((reading) => textOf(own, reading) === textOf(other, reading));
}

/**
 * What the rows of the margin are called. Recession, where the practice wants it so and no margin of this exam is above the enamel; otherwise
 * Ging Marg. What is saved is the same.
 */
export function gingMarginTerm(chart: Chart, usesRecession: boolean): GingMarginTerm {
  const isAbove = sections.some((section) =>
    chart.numbers[`${section} GingMargin`]?.some((number) => number !== null && number > 100),
  );
  return usesRecession && !isAbove ? "Recession" : "Ging Marg";
}
