// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { facialY, xOf } from "../../../ui/tooth-chart/teeth";
import { testModels } from "../../../ui/tooth-chart/testModels";
import { chartOf } from "../chart";
import { mobility, reading } from "../invented";
import { type Drawn, flatOf, graphicalScene, shownMm, viewFor } from "./scene";

const colors = {
  bleeding: "#f01414",
  suppuration: "#ffa000",
  probing: "#008000",
  probingRed: "#ff0000",
  margin: "#800080",
  cal: "#0000cd",
  mgj: "#ff8c00",
  furcation: "#000000",
  furcationRed: "#8b0000",
};
const limits = { Probing: 4, MGJ: 2, GingMargin: 2, CAL: 6, Furcation: 2, Mobility: 1, AttGing: null };
const drawnOf = (measures: Parameters<typeof chartOf>[0], more: Partial<Drawn> = {}): Drawn => ({
  ...{ chart: chartOf(measures), skipped: [], implants: [], crowns: [], limits },
  ...{ usesRecession: true, numbering: "universal", colors },
  ...more,
});
/** Ten pixels are a mm. */
const view = viewFor(shownMm.width * 10, shownMm.height * 10, 1);
const items = (drawn: Drawn, begins: string) => flatOf(drawn, view).filter(({ what }) => what.startsWith(begins));
const hex = ({ r, g, b }: { r: number; g: number; b: number }) =>
  `#${[r, g, b].map((one) => one.toString(16).padStart(2, "0")).join("")}`;
/** Left, right, and how far up and down it goes, in mm from the middle of the picture. */
const boxOf = (item: ReturnType<typeof flatOf>[number] | undefined) => {
  if (item?.kind !== "shape") throw new Error("no shape");
  const points = item.polygons.flat();
  const across = points.map(({ x }) => x / 10 - shownMm.width / 2);
  const up = points.map(({ y }) => shownMm.height / 2 - y / 10);
  return { left: Math.min(...across), right: Math.max(...across), low: Math.min(...up), high: Math.max(...up) };
};
const lineOf = (drawn: Drawn, name: string) => boxOf(items(drawn, `0 mm of ${name}`)[0]).low + 0.15;

test("each tooth stands in two rows, a skipped one in none, and an implant shows with its crown or without", () => {
  const { solid } = graphicalScene(drawnOf([], { skipped: [4, 8], implants: [8, 19], crowns: [19] }), view, testModels);
  const rows = new Map<string, Set<number>>();
  for (const { tooth, matrix, what } of solid) {
    const name = `${what.startsWith("implant") ? "implant " : ""}${tooth}`;
    rows.set(name, (rows.get(name) ?? new Set()).add(Math.round(matrix.ty)));
    expect(matrix.tx).toBeCloseTo(xOf(tooth ?? "1"));
  }
  expect(rows.has("4")).toBe(false);
  expect(rows.has("8")).toBe(false);
  expect(rows.get("implant 8")?.size).toBe(2);
  expect(rows.get("implant 19")?.size).toBe(2);
  expect(rows.get("19")?.size).toBe(2);
  // Front teeth stand on the same line as the others here, unlike in the tooth chart.
  expect(facialY("9")).not.toBe(facialY("3"));
  expect(rows.get("9")).toEqual(rows.get("3"));
  expect(rows.size).toBe(32);
});

test("a bar goes from the margin to the bottom of the pocket, red from the limit on, toward the root in each jaw", () => {
  const drawn = drawnOf([
    reading("Probing", 3, -1, 5, 3),
    reading("GingMargin", 3, -1, 2, 102),
    reading("Probing", 30, -1, 5),
    reading("GingMargin", 30, -1, 2),
  ]);
  const bars = items(drawn, "probing of 3, upper facial");
  expect(bars.map(({ color }) => hex(color))).toEqual([colors.probing, colors.probingRed]);
  const above = lineOf(drawn, "upper facial");
  expect(boxOf(bars[1]).low - above).toBeCloseTo(2, 0);
  expect(boxOf(bars[1]).high - above).toBeCloseTo(7, 0);
  // Grown over the enamel.
  expect(boxOf(bars[0]).low - above).toBeCloseTo(-2, 0);
  const below = lineOf(drawn, "lower facial");
  expect(below - boxOf(items(drawn, "probing of 30, lower facial")[0]).low).toBeCloseTo(7, 0);
});

test("a line goes through sites beside each other, and ends where none was measured or a tooth is skipped", () => {
  const all = [2, 3, 4, 5, 6].map((tooth) => reading("GingMargin", tooth, 1, 1, 1));
  expect(items(drawnOf(all), "margin of upper facial")).toHaveLength(1);
  expect(items(drawnOf(all, { skipped: [4] }), "margin of upper facial")).toHaveLength(2);
  // An implant in its place carries the line on.
  expect(items(drawnOf(all, { skipped: [4], implants: [4] }), "margin of upper facial")).toHaveLength(1);
  expect(items(drawnOf([reading("GingMargin", 3, -1, 1)]), "margin of")).toHaveLength(0);
  // The palate has no junction, whatever the margin is.
  const junction = drawnOf([reading("MGJ", 3, 7, 7, 7), reading("GingMargin", 3, 2, 2, 2, 2, 2, 2)]);
  expect(items(junction, "MGJ of").map(({ what }) => what)).toEqual(["MGJ of upper facial"]);
  expect(boxOf(items(junction, "MGJ of")[0]).high - lineOf(junction, "upper facial")).toBeCloseTo(9.25, 1);
});

test("furcations, mobility and marks: by their grade, their limit and their own colors, beside each other where a site has both", () => {
  const drawn = drawnOf([
    reading("Furcation", 3, 1, 2, 3),
    mobility(6, 0),
    mobility(7, 2),
    reading("BleedSupPlaqCalc", 3, 1, 3, 4),
  ]);
  const grades = items(drawn, "furcation").map(({ what, color }) => [
    what.slice(0, 11),
    hex(color),
    what.endsWith("filled"),
  ]);
  expect(grades).toEqual([
    ["furcation 3", colors.furcationRed, false],
    ["furcation 3", colors.furcationRed, true],
    ["furcation 2", colors.furcationRed, false],
    ["furcation 1", colors.furcation, false],
  ]);
  expect(items(drawn, "mobility of").map((one) => [one.what, hex(one.color)])).toEqual([
    ["mobility of 6", "#000000"],
    ["mobility of 7", "#ff0000"],
  ]);
  const [both, alone] = items(drawn, "bleeding of 3");
  const [ring] = items(drawn, "suppuration of 3");
  expect(boxOf(both).right).toBeLessThanOrEqual(boxOf(ring).left + 0.1);
  expect(alone && ring && [hex(alone.color), hex(ring.color)]).toEqual([colors.bleeding, colors.suppuration]);
  // Plaque and calculus aren't on it, as in the old window.
  expect(items(drawn, "bleeding of 3").length + items(drawn, "suppuration of 3").length).toBe(3);
});

test("the words below say Recession where the practice does, unless a margin lies above the enamel", () => {
  const words = (drawn: Drawn) => items(drawn, "legend ").flatMap((one) => (one.kind === "text" ? [one.text] : []));
  expect(words(drawnOf([]))).toContain("Recession");
  expect(words(drawnOf([reading("GingMargin", 3, 102)]))).toContain("Gingival Margin");
  expect(words(drawnOf([], { usesRecession: false }))).toContain("Gingival Margin");
  for (const one of flatOf(drawnOf([]), view))
    if (one.kind === "text") expect(one.x + one.width).toBeLessThan(shownMm.width * 10);
});
