// SPDX-License-Identifier: AGPL-3.0-or-later
// Save to Images (FormPerio.GetPictureToSave): the chart as it shows, of one size whatever the window is, and with nothing of what one does just now.
// First it is laid out as lines, areas and words, then it is painted.
import type { Flag } from "./chart";
import type { Section } from "./places";
import { toothOf } from "./places";
import { colsOf, marksOf, type ShownRow, type ShownTooth } from "./view";

export interface Content {
  /** The practice or clinic, the patient with the birth date, and the day: each in a line of its own below the title. */
  heading: readonly string[];
  rows: Readonly<Record<Section, readonly ShownRow[]>>;
  upper: readonly ShownTooth[];
  lower: readonly ShownTooth[];
  colors: Readonly<Record<Flag, string | undefined>>;
}
export type Stroke =
  | { is: "area"; x: number; y: number; width: number; height: number; color: string }
  | { is: "line"; x: number; y: number; toX: number; toY: number; color: string; thick: number }
  | {
      is: "text";
      x: number;
      y: number;
      text: string;
      size: number;
      isBold: boolean;
      color: string;
      align: "center" | "right";
      most: number;
    }
  | { is: "mark"; flag: Flag; x: number; y: number; size: number; color: string };
export interface Picture {
  width: number;
  height: number;
  strokes: readonly Stroke[];
}

const black = "#000000";
const red = "#c81e1e";
const gray = "#6b7280";
const thin = "#c4c8cf";
const quiet = "#e3e5e9";
/** Where the practice has set none. */
const usual: Readonly<Record<Flag, string>> = {
  plaque: "#3b5bdb",
  calculus: "#2b8a3e",
  bleeding: "#c92a2a",
  suppuration: "#e67700",
};

/** In the units of the old picture, which is 750 wide. */
const wide = { all: 750, names: 82, col: 13.25, row: 15, probing: 19, teeth: 20, gap: 10 };
const left = (wide.all - wide.names - 48 * wide.col) / 2;
const colX = (col: number) => left + wide.names + (col - 1) * wide.col;
const right = colX(49);

export function pictureOf({ heading, rows, upper, lower, colors }: Content): Picture {
  const strokes: Stroke[] = [];
  const text = (words: string, x: number, y: number, more: Partial<Extract<Stroke, { is: "text" }>> = {}) =>
    void strokes.push({
      ...{ is: "text", text: words, x, y, size: 10, isBold: false, color: black, align: "center", most: wide.all - 40 },
      ...more,
    });
  const line = (x: number, y: number, toX: number, toY: number, isStrong = false) =>
    void strokes.push({ is: "line", x, y, toX, toY, color: isStrong ? black : thin, thick: isStrong ? 1.2 : 0.6 });

  let y = 50;
  text("Periodontal Charting", wide.all / 2, y, { size: 20 });
  y += 26;
  for (const words of heading) {
    text(words, wide.all / 2, y, { size: 14.5 });
    y += 19;
  }
  y += 8;

  const begin = y;
  const skipped = (teeth: readonly ShownTooth[]) =>
    new Set(teeth.filter((one) => one.isSkipped).map(({ tooth }) => tooth));
  const gone = { upper: skipped(upper), lower: skipped(lower) };
  const drawRow = (row: ShownRow) => {
    const height = row.kind === "Probing" ? wide.probing : wide.row;
    const isGone = row.section <= 1 ? gone.upper : gone.lower;
    const cols = colsOf(row.kind);
    const width = row.kind === "Mobility" ? 3 * wide.col : wide.col;
    text(row.name, left + wide.names - 4, y + height / 2, { align: "right", most: wide.names - 6 });
    cols.forEach((col, at) => {
      const cell = row.cells[at];
      const x = row.kind === "Mobility" ? colX(col - 1) : colX(col);
      if (isGone.has(toothOf({ section: row.section, kind: row.kind, col })))
        strokes.push({ is: "area", x, y, width, height, color: quiet });
      if (!cell) return;
      const marks = marksOf(cell.marks);
      const size = Math.min(4.5, (width - 1) / Math.max(1, marks.length));
      strokes.push(
        ...marks.map((flag, place) => ({
          ...{ is: "mark" as const, flag, size, y: y + 1, color: colors[flag] ?? usual[flag] },
          x: x + (width - marks.length * size) / 2 + place * size,
        })),
      );
      if (cell.text)
        text(cell.text, x + width / 2, y + height - 7, {
          size: cell.text.length > 1 && width === wide.col ? 9 : 11,
          isBold: cell.isRed && !cell.isOld,
          color: cell.isRed ? red : cell.isOld ? gray : black,
          most: width,
        });
    });
    y += height;
    line(left, y, right, y);
  };
  const drawTeeth = (teeth: readonly ShownTooth[]) => {
    line(left, y, right, y, true);
    teeth.forEach(({ name, isSkipped }, at) => {
      const x = colX(at * 3 + 1);
      if (isSkipped) strokes.push({ is: "area", x, y, width: 3 * wide.col, height: wide.teeth, color: quiet });
      text(name, x + 1.5 * wide.col, y + wide.teeth / 2, { size: 11.5, isBold: true, color: isSkipped ? gray : black });
    });
    y += wide.teeth;
    line(left, y, right, y, true);
  };
  const jaw = (first: Section, teeth: readonly ShownTooth[], second: Section, isUpper: boolean) => {
    const top = y;
    line(left, top, right, top, true);
    rows[first].forEach(drawRow);
    const middle = y;
    drawTeeth(teeth);
    rows[second].forEach(drawRow);
    line(left, y, right, y, true);
    for (let col = 1; col <= 49; col += 3) line(colX(col), top, colX(col), y, col === 1 || col === 25 || col === 49);
    line(left, top, left, y, true);
    for (const [side, from, to] of [
      [isUpper ? "F" : "L", top, middle],
      [isUpper ? "L" : "F", middle + wide.teeth, y],
    ] as const)
      text(side, left / 2, (from + to) / 2, { size: 18 });
  };
  jaw(0, upper, 1, true);
  y += wide.gap;
  jaw(2, lower, 3, false);
  // As high as the old one, and higher where many exams stand below each other.
  return { width: wide.all, height: Math.max(1000, Math.ceil(y + begin / 3)), strokes };
}

/** So many dots for one of its units: it can be read on a claim, printed over a page. */
const sharp = 2;

export class NoPicture extends Error {}

export async function pngOf({ width, height, strokes }: Picture): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width * sharp;
  canvas.height = height * sharp;
  const pen = canvas.getContext("2d");
  if (!pen) throw new NoPicture("This browser can't draw the picture.");
  pen.scale(sharp, sharp);
  pen.fillStyle = "#ffffff";
  pen.fillRect(0, 0, width, height);
  // Areas lie below the lines, and the words on top.
  const order = { area: 0, line: 1, mark: 2, text: 3 } as const;
  for (const one of strokes.toSorted((a, b) => order[a.is] - order[b.is])) {
    pen.fillStyle = one.color;
    if (one.is === "area") pen.fillRect(one.x, one.y, one.width, one.height);
    else if (one.is === "line") {
      pen.strokeStyle = one.color;
      pen.lineWidth = one.thick;
      pen.beginPath();
      pen.moveTo(one.x, one.y);
      pen.lineTo(one.toX, one.toY);
      pen.stroke();
    } else if (one.is === "text") {
      pen.font = `${one.isBold ? "bold " : ""}${one.size}px Arial, "Liberation Sans", sans-serif`;
      pen.textAlign = one.align;
      pen.textBaseline = "middle";
      pen.fillText(one.text, one.x, one.y, one.most);
    } else drawMark(pen, one);
  }
  const picture = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!picture) throw new NoPicture("This browser can't draw the picture.");
  return picture;
}

/** Each has a shape of its own, as on the page and on paper: a block, two blocks, a drop, a ring. */
function drawMark(pen: CanvasRenderingContext2D, { flag, x, y, size, color }: Extract<Stroke, { is: "mark" }>): void {
  const s = size * 0.9;
  if (flag === "plaque") pen.fillRect(x, y, s, s);
  else if (flag === "calculus") {
    pen.fillRect(x, y, s, s * 0.38);
    pen.fillRect(x, y + s * 0.62, s, s * 0.38);
  } else if (flag === "bleeding") {
    pen.beginPath();
    pen.moveTo(x + s / 2, y);
    pen.lineTo(x + s * 0.93, y + s * 0.55);
    pen.arc(x + s / 2, y + s * 0.62, s * 0.38 + s * 0.05, 0, Math.PI);
    pen.closePath();
    pen.fill();
  } else {
    pen.strokeStyle = color;
    pen.lineWidth = s * 0.28;
    pen.beginPath();
    pen.arc(x + s / 2, y + s / 2, s * 0.36, 0, 2 * Math.PI);
    pen.stroke();
  }
}
