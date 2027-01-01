// SPDX-License-Identifier: AGPL-3.0-or-later
// The pages of a scan, as somebody puts them in order before they are filed (docs/pages/scan.md).
import type { Filing, ScanColor, ScanSource } from "../../../api/scans";

export type Turn = 0 | 90 | 180 | 270;
export interface ScannedPage {
  /** Counted from 1, as they came from the scanner. */
  number: number;
  /** In degrees to the right. */
  turned: Turn;
  /** It won't be filed. */
  isOut: boolean;
}
export type Kind = Filing["ImgType"];

/** Those that are there, and the new ones behind them. */
export const withNew = (pages: readonly ScannedPage[], count: number): readonly ScannedPage[] =>
  count <= pages.length
    ? pages
    : [
        ...pages,
        ...Array.from({ length: count - pages.length }, (_, at) => ({
          number: pages.length + at + 1,
          turned: 0 as const,
          isOut: false,
        })),
      ];

export const turn = (pages: readonly ScannedPage[], number: number): readonly ScannedPage[] =>
  pages.map((one) => (one.number === number ? { ...one, turned: ((one.turned + 90) % 360) as Turn } : one));

export const leaveOut = (pages: readonly ScannedPage[], number: number): readonly ScannedPage[] =>
  pages.map((one) => (one.number === number ? { ...one, isOut: !one.isOut } : one));

/** One place up (-1) or down (1). */
export function move(pages: readonly ScannedPage[], number: number, by: -1 | 1): readonly ScannedPage[] {
  const from = pages.findIndex((one) => one.number === number);
  const [one, other] = [pages[from], pages[from + by]];
  if (!one || !other) return pages;
  const next = [...pages];
  next[from] = other;
  next[from + by] = one;
  return next;
}

export const toFile = (pages: readonly ScannedPage[]): Filing["Pages"] =>
  pages.filter(({ isOut }) => !isOut).map(({ number, turned }) => ({ Number: number, Turned: turned }));

export const pagesWords = (count: number): string => (count === 1 ? "1 page" : `${count} pages`);

/** Why these can't be filed as that. */
export function whyNot(kind: Kind, count: number): string | undefined {
  if (count === 0) return "Every page is left out.";
  return kind !== "Document" && count > 1
    ? `A ${kind.toLowerCase()} is one page. Leave the others out, or file them as a document.`
    : undefined;
}

// ---- What the scanner can do --------------------------------------------------------------------------------------------------------------

export interface Settings {
  /** Which of the scanner's ways, by its place. */
  source: number;
  color: ScanColor;
  resolution: number;
}

export const sourceWords = ({ Source, IsBothSides }: ScanSource): string =>
  Source === "Glass" ? "Glass" : IsBothSides ? "Feeder, both sides" : "Feeder, one side";

const closest = (all: readonly number[], wanted: number): number =>
  all.reduce((best, one) => (Math.abs(one - wanted) < Math.abs(best - wanted) ? one : best), all[0] ?? wanted);

/** The same settings where the scanner has them, else what comes closest. At first: the feeder, gray, 200 dots per inch. */
export function fitting(sources: readonly ScanSource[], wanted: Partial<Settings> = {}): Settings | undefined {
  const feeder = sources.findIndex(({ Source, IsBothSides }) => Source === "Feeder" && !IsBothSides);
  const source = wanted.source !== undefined && sources[wanted.source] ? wanted.source : Math.max(feeder, 0);
  const colors = sources[source]?.Colors ?? [];
  const color = colors.find(({ Color }) => Color === (wanted.color ?? "Gray")) ?? colors[0];
  return color && { source, color: color.Color, resolution: closest(color.Resolutions, wanted.resolution ?? 200) };
}
