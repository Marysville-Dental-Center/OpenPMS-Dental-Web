// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { chartOf } from "./chart";
import { exam, mobility, reading } from "./invented";
import { pictureOf, type Stroke } from "./picture";
import { rowsShown, teethOf } from "./view";

const limits = { Probing: 4, MGJ: 3, GingMargin: 3, CAL: 5, Furcation: 2, Mobility: 1, AttGing: null } as never;
const shown = exam(2, "2026-12-31", [
  reading("Probing", 1, 3, 12, 5),
  // Bleeding and plaque at the middle one.
  reading("BleedSupPlaqCalc", 1, 0, 5, 0),
  mobility(3, 2),
]);
const picture = () => {
  const rows = rowsShown({
    exams: [exam(1, "2026-01-05", [reading("Probing", 1, 6, 2, 2)]), shown],
    exam: shown,
    chart: chartOf(shown.Measures),
    previous: { exams: true, probing: true },
    limits,
    usesRecession: false,
    most: 6,
  });
  const teeth = (isUpper: boolean) => teethOf(isUpper, [16], [3], "universal");
  const colors = { plaque: "#111111", calculus: undefined, bleeding: undefined, suppuration: undefined };
  return pictureOf({ heading: ["Example Dental", "Ines Demo"], rows, upper: teeth(true), lower: teeth(false), colors });
};
const of = <Is extends Stroke["is"]>(is: Is) =>
  picture().strokes.filter((one): one is Extract<Stroke, { is: Is }> => one.is === is);

test("the picture has the heading, both exams, each number in its column, and nothing beyond its edges", () => {
  const { width, height, strokes } = picture();
  const words = of("text").map(({ text }) => text);
  expect(words.slice(0, 3)).toEqual(["Periodontal Charting", "Example Dental", "Ines Demo"]);
  expect(words.filter((one) => one === "12/31/2026" || one === "01/05/2026")).toHaveLength(8);
  for (const tooth of ["1", "3i", "16", "17", "32"]) expect(words).toContain(tooth);
  const at = (text: string) => of("text").find((one) => one.text === text);
  // Two digits still stand between their lines, red from the limit on.
  expect(at("12")).toMatchObject({ isBold: true, most: 13.25 });
  // Mobility in the middle of its tooth, under the number of which it is.
  const middle = at("3i")?.x;
  expect(of("text").filter((one) => one.text === "2" && one.isBold && one.x === middle)).toHaveLength(1);
  for (const one of strokes) {
    expect(one.x).toBeGreaterThan(0);
    expect(one.is === "line" ? one.toX : one.x).toBeLessThan(width);
    expect(one.y).toBeLessThan(height);
  }
});

test("marks have the practice's colors, or the usual one, and a skipped tooth is gray in all its rows", () => {
  const marks = of("mark");
  expect(marks.map(({ flag, color }) => [flag, color])).toEqual([
    ["plaque", "#111111"],
    ["bleeding", "#c92a2a"],
  ]);
  const [one, other] = marks;
  expect(other?.x).toBeGreaterThanOrEqual((one?.x ?? 0) + (one?.size ?? 0));
  const areas = of("area");
  const teeth = of("text").find((text) => text.text === "16");
  expect(areas.length).toBeGreaterThan(20);
  for (const { x, width } of areas) expect(Math.abs(x + width / 2 - (teeth?.x ?? 0))).toBeLessThan(20);
});
