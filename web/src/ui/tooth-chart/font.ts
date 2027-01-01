// SPDX-License-Identifier: AGPL-3.0-or-later
// Derived from the Windows program: the fonts in SparksToothChart/Wpf3D/ToothSceneBuilder.cs, ToothScene.cs (see NOTICE).

/**
 * The letters on the chart. The Windows program asks Windows for Arial of a certain height of the line and a certain mean width, and places
 * text by the sizes it gets. Here the same sizes are reckoned from Arial's own measures, so that the places come out the same on every
 * computer; the drawing then fits what the browser draws to `textWidth`. Windows rounds each letter to whole pixels, and so does this.
 */
export type ChartFont = {
  /** From the top of the line to its foot, in pixels. */
  readonly height: number;
  /** From the top of the line to the line the letters stand on. */
  readonly ascent: number;
  /** The size that a browser calls the font size. */
  readonly size: number;
  /** The same for the width: letters are narrowed or widened by `across / size`. */
  readonly across: number;
};

export const fontFamily = 'Arial, "Liberation Sans", Helvetica, sans-serif';

/** Of Arial, as parts of the font size: the heights above and below the line, and the mean width of a letter. */
const ascentPart = 0.905;
const descentPart = 0.212;
const meanWidthPart = 0.4414;

/** `meanWidth` 0 leaves the letters as wide as they are. */
export function chartFont(height: number, meanWidth: number): ChartFont {
  // The largest size whose line isn't higher than asked for.
  let size = Math.max(1, Math.floor(height));
  while (size > 1 && lineHeight(size) > height) size--;
  return {
    height: lineHeight(size),
    ascent: Math.round(ascentPart * size),
    size,
    across: meanWidth > 0 ? meanWidth / meanWidthPart : size,
  };
}

function lineHeight(size: number): number {
  return Math.round(ascentPart * size) + Math.round(descentPart * size);
}

/** Arial's widths from the space to the tilde, in thousandths of the font size. */
const widths = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833,
  722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556,
  556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334,
  260, 334, 584,
];

export function textWidth(font: ChartFont, text: string): number {
  let sum = 0;
  for (const letter of text) {
    sum += Math.round(((widths[letter.charCodeAt(0) - 32] ?? 556) / 1000) * font.across);
  }
  return sum;
}
