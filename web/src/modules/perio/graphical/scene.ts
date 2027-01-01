// SPDX-License-Identifier: AGPL-3.0-or-later AND GPL-2.0-or-later
// Derived from Open Dental and the Windows program: the perio part of SparksToothChart/Wpf3D/ToothSceneBuilder.cs, and GetXShiftPerioSite,
// GetProbingLine, GetHorizontalLines, GetBleedingOrSuppuration of SparksToothChart/ToothChartData.cs (see NOTICE).
// The exam as a drawing: each jaw from the cheek and from the tongue, and on the teeth what was measured, in mm.
import { arrangeTeeth, type Rgb, readColor } from "../../../ui/tooth-chart/arrange";
import type { ChartContent, Color } from "../../../ui/tooth-chart/content";
import { type FlatItem, linesItem, shapeItem, stripItem } from "../../../ui/tooth-chart/flat";
import { chartFont, figureHeight, textWidth } from "../../../ui/tooth-chart/font";
import { normalLook } from "../../../ui/tooth-chart/look";
import { inOrder, shift, unmoved } from "../../../ui/tooth-chart/matrix";
import type { Models } from "../../../ui/tooth-chart/models";
import { buildScene, type Scene, type SolidItem } from "../../../ui/tooth-chart/scene";
import { facialY, type Numbering, toothLabel, toothOfNumber, widthOf, xOf } from "../../../ui/tooth-chart/teeth";
import { toPixels, type View } from "../../../ui/tooth-chart/view";
import { type Chart, type Flag, hasFlag, numberAt, signed } from "../chart";
import { type Kind, type Section, sections, toothAt } from "../places";
import type { Limits } from "../red";

/** How much is shown, in mm. */
export const shownMm = { width: 131, height: 143 } as const;
/** Between the jaws. Above it the highest root has 63 mm. */
const middleY = shownMm.height / 2 - 64;
/** Where the line of the enamel is in each row, from the cheek above to the cheek below. */
const rowY: Readonly<Record<Section, number>> = { 0: middleY + 45, 1: middleY + 12, 2: middleY - 12, 3: middleY - 45 };

export interface GraphicalColors {
  readonly bleeding: string;
  readonly suppuration: string;
  readonly probing: string;
  readonly probingRed: string;
  readonly margin: string;
  readonly cal: string;
  readonly mgj: string;
  readonly furcation: string;
  readonly furcationRed: string;
}
export interface Drawn {
  readonly chart: Chart;
  /** As if they weren't there, unless an implant stands in their place. */
  readonly skipped: readonly number[];
  readonly implants: readonly number[];
  /** Of those with an implant the ones that have a crown on it. */
  readonly crowns: readonly number[];
  readonly limits: Limits;
  readonly usesRecession: boolean;
  readonly numbering: Numbering;
  readonly colors: GraphicalColors;
}

const black: Rgb = { r: 0, g: 0, b: 0 };
const gray: Rgb = { r: 128, g: 128, b: 128 };
const red: Rgb = { r: 255, g: 0, b: 0 };
const rgb = (color: string) => readColor(color as Color);
const darker = ({ r, g, b }: Rgb): Rgb => ({
  r: Math.floor(r * 0.6),
  g: Math.floor(g * 0.6),
  b: Math.floor(b * 0.6),
});

/** A view of `width` to `height` pixels in which all of it has room, in the middle. */
export function viewFor(width: number, height: number, density: number): View {
  const scale = Math.min(width / shownMm.width, height / shownMm.height);
  return {
    width,
    height,
    scale,
    ratio: scale / 3.15,
    whole: { x: 0, y: 0, width, height },
    left: 0,
    top: 0,
    density,
  };
}

const isUpper = (section: Section) => section <= 1;
const isStanding = ({ skipped, implants }: Drawn, tooth: number) =>
  !skipped.includes(tooth) || implants.includes(tooth);

// ---- The teeth ------------------------------------------------------------------------------------------------------------------------

/** What the shared tooth chart has to know: nothing of the patient's other work is on them, as in the old window. */
export function contentOf({ skipped, implants, crowns }: Drawn): ChartContent {
  return {
    teeth: [...new Set([...skipped, ...implants])].map((tooth) => ({ kind: "missing", tooth: toothOfNumber(tooth) })),
    treatments: implants.flatMap((number) => {
      const tooth = toothOfNumber(number);
      const implant = { kind: "implant", tooth, color: "#dcdcdc" } as const;
      return crowns.includes(number) ? [implant, { kind: "crown", tooth, color: "#f5f5f5" } as const] : [implant];
    }),
  };
}

/** The teeth of the shared chart, moved into the four rows. */
function teethOf(drawn: Drawn, view: View, models: Models): SolidItem[] {
  const content = contentOf(drawn);
  const teeth = arrangeTeeth(content);
  const seen = (isFromTongue: boolean) => {
    const angle = { ...normalLook, isFromTongue };
    return buildScene({ content, teeth, view, selected: new Set(), focused: null, angle }, models, null).solid;
  };
  const moved = (items: readonly SolidItem[], isFromTongue: boolean) =>
    items.flatMap((item): SolidItem[] => {
      if (!item.tooth || item.what.endsWith(" occlusal")) return [];
      const row = Number(item.tooth) <= 16 ? (isFromTongue ? 1 : 0) : isFromTongue ? 2 : 3;
      return [{ ...item, matrix: inOrder(item.matrix, shift(0, rowY[row] - facialY(item.tooth), 0)) }];
    });
  return [...moved(seen(false), false), ...moved(seen(true), true)];
}

// ---- What was measured ----------------------------------------------------------------------------------------------------------------

/** By how much of the tooth's width its outer sites stand beside its middle. */
function reach(tooth: number): number {
  if ([1, 2, 15, 16].includes(tooth)) return 0.32;
  if ([17, 18, 31, 32].includes(tooth)) return 0.35;
  if ([3, 14].includes(tooth)) return 0.38;
  if ([19, 30].includes(tooth)) return 0.37;
  return 0.28;
}
const besides = ({ implants }: Drawn, tooth: number) =>
  implants.includes(tooth) ? 2 : reach(tooth) * widthOf(toothOfNumber(tooth));

interface Place {
  section: Section;
  col: number;
  tooth: number;
  x: number;
}
const placesOf = (drawn: Drawn, section: Section): Place[] =>
  Array.from({ length: 48 }, (_, at) => {
    const tooth = toothAt(section, at + 1);
    return { section, col: at + 1, tooth, x: xOf(toothOfNumber(tooth)) + ((at % 3) - 1) * besides(drawn, tooth) };
  });
const valueAt = ({ chart }: Drawn, { section, col }: Place, kind: Kind) => numberAt(chart, { section, kind, col });

interface Pen {
  readonly view: View;
  readonly items: FlatItem[];
  text(text: string, x: number, y: number, size: number, color: Rgb, align: "left" | "middle", what: string): void;
  area(polygons: readonly (readonly (readonly [number, number])[])[], color: Rgb, what: string): void;
}
function penOf(view: View): Pen {
  const items: FlatItem[] = [];
  return {
    view,
    items,
    // `y` is the middle of its figures.
    text: (text, x, y, size, color, align, what) => {
      const font = chartFont(size * view.scale);
      const width = textWidth(font, text);
      const at = toPixels(view, unmoved, x, y, 0);
      const left = align === "left" ? at.x : at.x - width / 2;
      const top = at.y - font.ascent + (figureHeight * font.size) / 2;
      items.push({ kind: "text", what, color, text, font, x: left, y: top, width });
    },
    area: (polygons, color, what) => {
      const points = polygons.map((one) => one.map(([x, y]) => toPixels(view, unmoved, x, y, 0)));
      items.push(...shapeItem(points, color, what));
    },
  };
}
const box = (left: number, from: number, width: number, to: number) =>
  [
    [left, from],
    [left + width, from],
    [left + width, to],
    [left, to],
  ] as const;

const circle = (radius: number, steps = 20) =>
  Array.from({ length: steps }, (_, at) => {
    const angle = (2 * Math.PI * at) / steps;
    return [0.5 + radius * Math.cos(angle), 0.5 + radius * Math.sin(angle)] as const;
  });
/** PerioMarkShapes, in a box from 0 to 1: a drop, and a ring. `inset`: so much thinner on every side, within a darker edge. */
function shapesOf(flag: "bleeding" | "suppuration", inset: number): (readonly (readonly [number, number])[])[] {
  if (flag === "suppuration") {
    const [outer, inner] = [circle(0.5 - inset), circle(0.17 + inset)];
    return outer.map((one, at) => {
      const next = (at + 1) % outer.length;
      return [one, outer[next] ?? one, inner[next] ?? one, inner[at] ?? one];
    });
  }
  const high = 0.34;
  const side = Math.asin(high / (1 - high));
  const round = Array.from({ length: 21 }, (_, at) => {
    const angle = -side + ((Math.PI + 2 * side) * at) / 20;
    return [0.5 + 0.5 * Math.cos(angle), 1 - high + high * Math.sin(angle)] as const;
  });
  const scale = 1 - 2 * inset;
  return [
    [[0.5, 0] as const, ...round].map(
      ([x, y]) => [0.5 + (x - 0.5) * scale, 1 - high + (y - (1 - high)) * scale] as const,
    ),
  ];
}
/** `up`: 1 where the roots are above, -1 where the mark stands on its head. */
function drawMark(
  pen: Pen,
  flag: "bleeding" | "suppuration",
  [x, y]: readonly [number, number],
  wide: number,
  up: 1 | -1,
  color: string,
  what: string,
): void {
  const width = flag === "suppuration" ? wide * 1.15 : wide;
  const height = flag === "suppuration" ? width : 2;
  const top = 0.95 - (2 - height) / 2;
  for (const inset of [0, 0.07]) {
    const polygons = shapesOf(flag, inset).map((one) =>
      one.map(([across, down]) => [x + (across - 0.5) * width, y + up * (top - down * height)] as const),
    );
    pen.area(polygons, inset ? rgb(color) : darker(rgb(color)), inset ? what : `edge of ${what}`);
  }
}

/** An open V, a triangle, a filled one. Its point is at `x`, `y`; `up`: 1 when it opens upward, toward the root. */
function drawFurcation(pen: Pen, grade: number, x: number, y: number, up: 1 | -1, color: string, what: string): void {
  const ink = rgb(color);
  const high = y + up * Math.sqrt(3);
  const [right, point, left] = [
    { x: x + 1, y: high, z: 0 },
    { x, y, z: 0 },
    { x: x - 1, y: high, z: 0 },
  ];
  const line = grade === 1 ? [right, point, left] : [right, point, left, right];
  pen.items.push(...stripItem(pen.view, unmoved, line, 0.38, ink, what, grade !== 1));
  if (grade === 3) pen.area([line.slice(0, 3).map((one) => [one.x, one.y] as const)], ink, `${what}, filled`);
}
const furcationColor = ({ limits, colors }: Drawn, grade: number) =>
  grade >= (limits.Furcation ?? 1) ? colors.furcationRed : colors.furcation;

/** Lines through all sites that were measured beside each other. One alone is no line. */
function linesOf(
  drawn: Drawn,
  places: readonly Place[],
  depth: (place: Place) => number | null,
  up: 1 | -1,
  zero: number,
) {
  const lines: { x: number; y: number; z: number }[][] = [];
  let line: (typeof lines)[number] = [];
  for (const place of [...places, null]) {
    const value = place && isStanding(drawn, place.tooth) ? depth(place) : null;
    if (place && value !== null) line.push({ x: place.x, y: zero + up * value, z: 0 });
    else {
      if (line.length > 1) lines.push(line);
      line = [];
    }
  }
  return lines;
}

const names = ["upper facial", "upper lingual", "lower lingual", "lower facial"] as const;

function drawRow(pen: Pen, drawn: Drawn, section: Section): void {
  const { chart, colors, limits } = drawn;
  const up = isUpper(section) ? 1 : -1;
  const zero = rowY[section];
  const places = placesOf(drawn, section);
  const name = names[section];
  for (const mm of [0, 3, 6, 9]) {
    const y = zero + up * mm;
    const ends = [{ x: -65, y, z: 0 } as const, { x: 65, y, z: 0 } as const] as const;
    const width = Math.max(mm ? 0.16 : 0.3, 1 / pen.view.scale);
    pen.items.push(...linesItem(pen.view, unmoved, [ends], width, mm ? gray : black, `${mm} mm of ${name}`));
  }
  const marginAt = (place: Place) => signed(valueAt(drawn, place, "GingMargin") ?? 0);
  for (const place of places) {
    const { tooth, x, col } = place;
    const at = `${tooth}, ${name}, site ${((col - 1) % 3) + 1}`;
    const isMiddle = col % 3 === 2;
    const mobility = isMiddle ? valueAt(drawn, place, "Mobility") : null;
    if (mobility !== null) {
      const isRed = mobility >= (limits.Mobility ?? 1);
      pen.text(String(mobility), x, zero - up * 4, 3.2, isRed ? red : black, "middle", `mobility of ${tooth}`);
    }
    const grade = valueAt(drawn, place, "Furcation") ?? 0;
    if (grade >= 1 && grade <= 3)
      drawFurcation(pen, grade, x, zero + up * 9.5, up, furcationColor(drawn, grade), `furcation ${grade} of ${at}`);
    if (!isStanding(drawn, tooth)) continue;
    const depth = valueAt(drawn, place, "Probing") ?? 0;
    if (depth > 0) {
      const color = depth >= (limits.Probing ?? 0) ? colors.probingRed : colors.probing;
      const from = zero + up * marginAt(place);
      pen.area([box(x - 0.3, from, 0.6, from + up * depth)], rgb(color), `probing of ${at}`);
    }
    const marks = (["bleeding", "suppuration"] as const).filter((flag: Flag) =>
      hasFlag(chart, { section, kind: "Probing", col }, flag),
    );
    const site = besides(drawn, tooth);
    const wide = marks.length > 1 ? Math.min(1.2, site * 0.48) : Math.min(1.3, site * 0.9);
    marks.forEach((flag, index) => {
      const beside = marks.length > 1 ? (index ? 1 : -1) * wide * 0.52 : 0;
      drawMark(pen, flag, [x + beside, zero - up * 1.5], wide, up, colors[flag], `${flag} of ${at}`);
    });
  }
  const line = (what: string, color: string, depth: (place: Place) => number | null) => {
    for (const points of linesOf(drawn, places, depth, up, zero))
      pen.items.push(...stripItem(pen.view, unmoved, points, 0.4, rgb(color), `${what} of ${name}`, true));
  };
  line("margin", colors.margin, (place) => {
    const margin = valueAt(drawn, place, "GingMargin");
    return margin === null ? null : signed(margin);
  });
  line("CAL", colors.cal, (place) => {
    const loss = valueAt(drawn, place, "CAL");
    // No attachment is gained.
    return loss === null ? null : Math.max(0, loss);
  });
  // It is measured from the margin.
  line("MGJ", colors.mgj, (place) => {
    const junction = valueAt(drawn, place, "MGJ");
    return junction === null ? null : junction + marginAt(place);
  });
}

function drawNumbers(pen: Pen, { numbering }: Drawn): void {
  const ends = [{ x: -65, y: middleY, z: 0 } as const, { x: 65, y: middleY, z: 0 } as const] as const;
  pen.items.push(...linesItem(pen.view, unmoved, [ends], 0.5, black, "between the jaws"));
  for (let number = 1; number <= 32; number++) {
    const tooth = toothOfNumber(number);
    const y = middleY + (number <= 16 ? 1 : -1) * 31;
    pen.text(toothLabel(tooth, numbering), xOf(tooth), y, 3.4, black, "middle", `number ${number}`);
  }
}

/** Above the enamel, as on the page: then it is no recession that is shown. */
const hasMarginAbove = ({ chart }: Drawn) =>
  sections.some((section) =>
    Array.from({ length: 48 }, (_, at) => numberAt(chart, { section, kind: "GingMargin", col: at + 1 })).some(
      (margin) => margin !== null && margin > 100,
    ),
  );
export const marginWords = (drawn: Drawn) =>
  drawn.usesRecession && !hasMarginAbove(drawn) ? "Recession" : "Gingival Margin";

function drawLegend(pen: Pen, drawn: Drawn): void {
  const { colors } = drawn;
  const first = middleY - 65.5;
  const say = (text: string, x: number, line: number) =>
    pen.text(text, x, first - line * 4, 2.7, black, "left", `legend ${text}`);
  const at = (line: number) => first - line * 4;
  // Seen in its color in a small picture as well.
  const thick = Math.max(0.5, 2 / pen.view.scale);
  say("Bleeding", -60, 0);
  drawMark(pen, "bleeding", [-41, at(0)], 1.3, 1, colors.bleeding, "legend of bleeding");
  say("Suppuration", -60, 1);
  drawMark(pen, "suppuration", [-41, at(1)], 1.3, 1, colors.suppuration, "legend of suppuration");
  say("Probing", -60, 2);
  pen.area([box(-41.6, at(2) - 1.5, 0.6, at(2) + 1.5)], rgb(colors.probing), "legend of probing");
  pen.area([box(-40.4, at(2) - 1.5, 0.6, at(2) + 1.5)], rgb(colors.probingRed), "legend of probing, red");
  const lines = [
    [marginWords(drawn), colors.margin],
    ["Clinical Attachment Level", colors.cal],
    ["Mucogingival Junction", colors.mgj],
  ] as const;
  lines.forEach(([text, color], line) => {
    say(text, -27, line);
    pen.area([box(10, at(line) - thick / 2, 15, at(line) + thick / 2)], rgb(color), `legend of ${text}`);
  });
  for (const grade of [1, 2, 3]) {
    say(`Furcation ${grade}`, 36, grade - 1);
    drawFurcation(
      pen,
      grade,
      55,
      at(grade - 1) + 0.85,
      -1,
      furcationColor(drawn, grade),
      `legend of furcation ${grade}`,
    );
  }
}

/** Lines, bars, marks and words, from the first to what lies over all. */
export function flatOf(drawn: Drawn, view: View): readonly FlatItem[] {
  const pen = penOf(view);
  for (const section of sections) drawRow(pen, drawn, section);
  drawNumbers(pen, drawn);
  drawLegend(pen, drawn);
  return pen.items;
}

export function graphicalScene(drawn: Drawn, view: View, models: Models): Scene {
  return {
    view,
    background: { r: 255, g: 255, b: 255 },
    pale: [],
    solid: teethOf(drawn, view, models),
    canals: [],
    posts: [],
    under: [],
    flat: flatOf(drawn, view),
    rebuilt: [],
    // Each scene is drawn as a whole.
    hasNewSolid: true,
    parts: new Map(),
    solidKey: "",
  };
}
