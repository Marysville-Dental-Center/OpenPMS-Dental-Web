// SPDX-License-Identifier: AGPL-3.0-or-later
// How large a text is that somebody wrote on an image: in points of 96 to the inch, which are measured in the pixels of the image, as in the
// Windows app (ControlImageDisplay.cs, DrawDrawing and MeasureTextDrawn).
import type { Orientation } from "../../../ui/image-viewer/geometry";
import { type Drawing, fontSizeOf, type TextBox, wordsOf } from "../changes/drawings";

/** What Windows means by "without serifs", or the nearest. */
export const FAMILY = 'Arial, "Liberation Sans", Helvetica, sans-serif';
/** Of the size of its letters: how high a line is, where its letters stand, and what is free beside them. */
const LINE = 1.15;
export const BASE = 0.905;
const BESIDE = 1 / 6;

export const pixelsOf = (drawing: Drawing): number => (fontSizeOf(drawing) * 96) / 72;

let pen: CanvasRenderingContext2D | null | undefined;
function widthOf(text: string, pixels: number): number {
  pen ??= document.createElement("canvas").getContext("2d");
  if (!pen) return 0.5 * pixels * text.length;
  // At a size of its own, as a browser rounds small ones.
  pen.font = `100px ${FAMILY}`;
  return (pen.measureText(text).width * pixels) / 100;
}

export interface Letters extends TextBox {
  text: string;
  pixels: number;
  beside: number;
}
/** `lie`: how the image lies on which it stands. The letters stay upright whatever that is. */
export function lettersOf(drawing: Drawing, lie?: Pick<Orientation, "turn" | "flipped">): Letters {
  const { text } = wordsOf(drawing);
  const pixels = pixelsOf(drawing);
  const beside = BESIDE * pixels;
  const size = { width: widthOf(text, pixels) + 2 * beside, height: LINE * pixels };
  return { ...size, text, pixels, beside, ...(lie && { lie }) };
}

/** Takes what is upright on the screen to the image, which is flipped and then turned. */
export const uprightOn = ({ turn, flipped }: Pick<Orientation, "turn" | "flipped">): string =>
  `${flipped ? "scale(-1 1) " : ""}rotate(${-turn})`;
