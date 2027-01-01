// SPDX-License-Identifier: AGPL-3.0-or-later
// Draws what the person sees, for Export, Copy and Print: an image turned, flipped and cropped, with its brightness and filters, or a mount
// with its slots and texts. After the Windows app (ImageHelper.cs, CopyWithCropRotate; ControlImageDisplay.cs, DrawMount, DrawMountOne,
// DrawMountOneBigNumber).
import { ApiError } from "../../../api/client";
import { fromArgb } from "../../../ui/colors";
import { placement, shownSize, WHOLE } from "../../../ui/image-viewer/geometry";
import { type MountAnswer, type MountedDocument, type MountSlot, wordsOf } from "../answers";
import { paintDrawings } from "../drawing/paint";
import type { ShownDrawing } from "../drawing/shownHere";
import { lieInViewer, partsOf, placeInSlot, type Size } from "../layout";
import type { MountPicture } from "../MountLayout";
import { type Asking, LARGEST, loadSmaller, loadWhole } from "../pictures";
import { newSheet, readPicture, type Sheet } from "./canvas";

/** What shows, and what is to leave the program. */
export type Item =
  /** By itself. `mountNum`: of the mount that it belongs to. */
  | { is: "image"; document: MountedDocument; mountNum?: number | undefined }
  /** One of a mount, as its slot shows it. */
  | { is: "slot"; document: MountedDocument; slot: MountSlot; mount: MountAnswer }
  | { is: "mount"; mount: MountAnswer };

export interface Made {
  sheet: Sheet;
  /** What a person should know about it. */
  notes: string[];
}

/** So large a picture and no larger: paper needs less than a file. */
export interface How {
  longest?: number;
  /** An image by itself with each of its points. */
  isWhole?: boolean;
  /** Where the picture leaves something free, as one that is turned by a few degrees does. */
  ground?: string;
  asking?: Asking;
  /** What is drawn on it, in its pixels, or in those of the mount for one of its slots. Without it, it is left out. */
  drawn?: Drawn | undefined;
}
/** `size`: of the image as it was taken. */
export type Drawn = (size: Size) => readonly ShownDrawing[];

/** More of a mount no browser draws for sure. */
const LARGEST_SHEET = 8192;
/** And of an image in its full size: each browser of ours still draws so long a side, and so many points. */
const LONGEST_SIDE = 16_384;
const MOST_POINTS = 2 ** 26;
/** So many pictures of a mount are asked for at the same time. */
const AT_ONCE = 4;

/** `patNum`: nobody else's images are drawn. */
export async function asShown(item: Item, patNum: number, how: How = {}): Promise<Made> {
  if (item.is === "image") return imageAsShown(item.document, patNum, how);
  const { Mount } = item.mount;
  if (Mount.PatNum !== patNum) throw new NotTheirs();
  const back = fromArgb(Mount.ColorBack ?? 0) ?? "#000000";
  if (item.is === "mount") return mountAsShown(item.mount, patNum, back, how);
  const size = sizeOf(item.slot);
  const { Xpos = 0, Ypos = 0 } = item.slot;
  const sheet = sheetOf(size, back);
  const isThere = await drawInSlot(sheet, sheet.width / size.width, item.slot, { x: 0, y: 0 }, item.document, patNum);
  if (!isThere) throw new NotReadable();
  if (how.drawn) {
    const scale = sheet.width / size.width;
    sheet.pen.setTransform(scale, 0, 0, scale, -Xpos * scale, -Ypos * scale);
    paintDrawings(sheet.pen, how.drawn(size), sizeOf(Mount), scale);
  }
  return { sheet, notes: [] };
}

export class NotTheirs extends Error {
  override readonly message = "It isn't this patient's any more.";
}
export class NotReadable extends Error {
  override readonly message = "The image can't be read.";
}

/** It is this image's fault, and the others can still be drawn. */
export const isUnreadable = (error: unknown): boolean =>
  error instanceof NotReadable ||
  error instanceof NotTheirs ||
  (error instanceof ApiError && [404, 415, 422].includes(error.status));

const sizeOf = ({ Width = 0, Height = 0 }: { Width?: number; Height?: number }): Size => ({
  width: Math.max(1, Width),
  height: Math.max(1, Height),
});

function sheetOf(size: Size, ground: string, longest = LARGEST_SHEET): Sheet {
  const scale = Math.min(1, longest / Math.max(size.width, size.height));
  const sheet = newSheet(Math.max(1, Math.round(size.width * scale)), Math.max(1, Math.round(size.height * scale)));
  sheet.pen.fillStyle = ground;
  sheet.pen.fillRect(0, 0, sheet.width, sheet.height);
  return sheet;
}

async function imageAsShown(
  document: MountedDocument,
  patNum: number,
  { longest = LARGEST, isWhole = false, ground = "#000000", asking = {}, drawn }: How,
): Promise<Made> {
  if (document.PatNum !== patNum) throw new NotTheirs();
  const loading = isWhole
    ? loadWhole(document.DocNum ?? 0, asking)
    : loadSmaller(document.DocNum ?? 0, asking, { longest });
  const { file, width, height } = await loading;
  const bitmap = await readPicture(file).catch(() => {
    throw new NotReadable();
  });
  const picture = { width: width ?? bitmap.width, height: height ?? bitmap.height };
  const lie = lieInViewer(document, picture);
  const shown = shownSize(picture, lie);
  const scale = Math.min(1, bitmap.width / picture.width, isWhole ? fitting(shown) : 1);
  const size = { width: shown.width * scale, height: shown.height * scale };
  const sheet = sheetOf(size, ground, isWhole ? LONGEST_SIDE : LARGEST_SHEET);
  const { a, b, c, d, e, f } = placement(sheet, picture, lie, WHOLE);
  sheet.pen.setTransform(a, b, c, d, e, f);
  sheet.pen.drawImage(bitmap, 0, 0, picture.width, picture.height);
  if (drawn) paintDrawings(sheet.pen, drawn(picture), picture, scale, lie);
  bitmap.close();
  const isSmaller = (isWhole || longest >= LARGEST) && scale < 1;
  const now = isWhole ? Math.max(sheet.width, sheet.height) : LARGEST;
  return { sheet, notes: isSmaller ? [`It was made smaller, to ${now} pixels on its longer side.`] : [] };
}

/** How much smaller an image has to be for the browser to draw it: 1 for nearly all. */
export const fitting = ({ width, height }: Size): number =>
  Math.min(1, LONGEST_SIDE / Math.max(width, height), Math.sqrt(MOST_POINTS / (width * height)));

async function mountAsShown(
  mount: MountAnswer,
  patNum: number,
  back: string,
  { longest, asking, drawn }: How,
): Promise<Made> {
  const { Mount } = mount;
  const sheet = sheetOf(sizeOf(Mount), back, longest);
  const { pen } = sheet;
  const scale = sheet.width / Math.max(1, Mount.Width ?? 0);
  const { places, texts } = partsOf(mount);
  const notes: string[] = [];
  for (const text of texts) drawText(pen, scale, text, mount);
  await inLots(places, AT_ONCE, async ({ slot, document }) => {
    const at = { x: slot.Xpos ?? 0, y: slot.Ypos ?? 0 };
    if (!document) return drawNumber(pen, scale, slot);
    if (document.PatNum !== patNum) notes.push(`Slot ${slot.ItemOrder} stays empty: its image isn't this patient's.`);
    else if (!(await drawInSlot(sheet, scale, slot, at, document, patNum, asking)))
      notes.push(`Slot ${slot.ItemOrder} stays empty: its image can't be read.`);
  });
  pen.strokeStyle = OUTLINE;
  pen.lineWidth = 1;
  for (const { slot } of places) {
    const { width, height } = sizeOf(slot);
    pen.strokeRect((slot.Xpos ?? 0) * scale, (slot.Ypos ?? 0) * scale, width * scale, height * scale);
  }
  if (drawn) {
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    paintDrawings(pen, drawn(sizeOf(Mount)), sizeOf(Mount), scale);
  }
  return { sheet, notes };
}
/** ControlImageDisplay.cs, DrawMount: ColorOD.Gray(100), and the gray of the numbers. */
const OUTLINE = "#646464";
const NUMBER = "#808080";

/** False: there is no picture of it. Everything else that goes wrong is thrown, as it isn't this image's fault. */
async function drawInSlot(
  { pen }: Sheet,
  scale: number,
  slot: MountSlot,
  at: { x: number; y: number },
  document: MountedDocument,
  patNum: number,
  asking?: Asking,
): Promise<boolean> {
  if (document.PatNum !== patNum) throw new NotTheirs();
  const size = sizeOf(slot);
  const picture = await pictureFor(document, size, scale, asking);
  if (!picture) return false;
  const bitmap = await readPicture(picture.file).catch(() => null);
  if (!bitmap) return false;
  pen.save();
  pen.scale(scale, scale);
  pen.translate(at.x, at.y);
  pen.beginPath();
  pen.rect(0, 0, size.width, size.height);
  pen.clip();
  pen.transform(...placeInSlot(size, picture, document));
  pen.drawImage(bitmap, 0, 0, picture.width, picture.height);
  pen.restore();
  bitmap.close();
  return true;
}

/** As large as the slot needs it. Of a strongly cropped one that shows only from its first picture, so it comes a second time then. */
async function pictureFor(
  document: MountedDocument,
  slot: Size,
  scale: number,
  asking: Asking = {},
): Promise<MountPicture | null> {
  const load = (longest: number) => loadSmaller(document.DocNum ?? 0, asking, { longest });
  try {
    const first = Math.min(LARGEST, Math.ceil(Math.max(slot.width, slot.height) * scale));
    const picture = await load(first);
    const [a, b] = placeInSlot(slot, picture, document);
    const side = Math.max(picture.width, picture.height);
    const needed = Math.min(LARGEST, side, Math.ceil(Math.hypot(a, b) * scale * side));
    return needed > first * 1.1 ? await load(needed) : picture;
  } catch (error) {
    if (isUnreadable(error)) return null;
    throw error;
  }
}

const pixelsOf = (points: number) => (points * 96) / 72;
const fontOf = (pixels: number) => `${pixels}px ${getComputedStyle(document.body).fontFamily || "sans-serif"}`;

function drawText(pen: CanvasRenderingContext2D, scale: number, slot: MountSlot, { Mount }: MountAnswer) {
  const { width, height } = sizeOf(slot);
  const ground = Mount.ColorTextBack ?? 0;
  pen.save();
  pen.scale(scale, scale);
  pen.translate(slot.Xpos ?? 0, slot.Ypos ?? 0);
  pen.beginPath();
  pen.rect(0, 0, width, height);
  pen.clip();
  if (ground >>> 24 !== 0) {
    pen.fillStyle = fromArgb(ground) ?? "#000000";
    pen.fillRect(0, 0, width, height);
  }
  const size = pixelsOf(slot.FontSize ?? 0);
  pen.font = fontOf(size);
  pen.textBaseline = "middle";
  pen.fillStyle = fromArgb(Mount.ColorFore ?? 0) ?? "#ffffff";
  // The same distance between the lines as on the page (MountLayout.module.css).
  const lines = linesOf(wordsOf(slot), width, (text) => pen.measureText(text).width);
  for (const [at, line] of lines.entries()) pen.fillText(line, 0, (at + 0.5) * size * 1.2);
  pen.restore();
}

/** Breaks a text where the page does: between words, and where somebody has pressed Enter. */
export function linesOf(text: string, width: number, measure: (text: string) => number): string[] {
  return text.split(/\r\n|\r|\n/).flatMap((paragraph) => {
    const lines = [""];
    for (const word of paragraph.match(/\s*\S+|\s+$/g) ?? []) {
      const longer = `${lines.at(-1)}${word}`;
      if (lines.at(-1) && measure(longer.trimEnd()) > width) lines.push(word.trimStart());
      else lines[lines.length - 1] = longer;
    }
    return lines;
  });
}

function drawNumber(pen: CanvasRenderingContext2D, scale: number, slot: MountSlot) {
  const { width, height } = sizeOf(slot);
  pen.save();
  pen.scale(scale, scale);
  pen.font = fontOf(pixelsOf((Math.min(width, height) / 15) * (96 / 72)));
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillStyle = NUMBER;
  pen.fillText(String(slot.ItemOrder), (slot.Xpos ?? 0) + width / 2, (slot.Ypos ?? 0) + height / 2);
  pen.restore();
}

/** All of them, so many at the same time. Ends at the first that fails. */
export async function inLots<T>(all: readonly T[], atOnce: number, does: (one: T) => Promise<void>): Promise<void> {
  const left = [...all];
  const go = async () => {
    for (let one = left.shift(); one !== undefined; one = left.shift()) await does(one);
  };
  try {
    await Promise.all(Array.from({ length: atOnce }, go));
  } finally {
    left.length = 0;
  }
}
