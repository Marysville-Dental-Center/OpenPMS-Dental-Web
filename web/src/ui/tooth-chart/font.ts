// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * The letters on the chart: the app's own font, Figtree. Where each text stands is reckoned from its measures (half bold), without a
 * browser; the drawing then fits what the browser draws to `textWidth`, also while the font isn't there yet.
 */
export type ChartFont = {
  /** From the top of the line to its foot, in pixels. */
  readonly height: number;
  /** From the top of the line to the line the letters stand on. */
  readonly ascent: number;
  /** The size that a browser calls the font size. */
  readonly size: number;
  /** Letters are narrowed to this part where there is little room. */
  readonly across: number;
};

export const fontWeight = 600;
export const fontFamily = 'Figtree, "Segoe UI", system-ui, sans-serif';

/** As parts of the font size. A line here ends where the letters do, so that what stands in it is in its middle. */
const ascentPart = 0.9;
const descentPart = 0.22;
/** How high a number is. */
export const figureHeight = 0.71;

export function chartFont(size: number, across = 1): ChartFont {
  return { height: (ascentPart + descentPart) * size, ascent: ascentPart * size, size, across };
}

/** Figtree's widths from the space to the tilde, in thousandths of the font size. */
const widths = [
  241, 307, 376, 630, 558, 802, 646, 227, 370, 370, 485, 629, 245, 411, 232, 415, 645, 419, 571, 551, 628, 578, 574,
  548, 613, 574, 282, 287, 629, 629, 629, 509, 991, 699, 612, 723, 695, 590, 550, 750, 750, 282, 537, 644, 530, 853,
  774, 783, 594, 785, 637, 610, 572, 705, 711, 975, 653, 630, 635, 336, 415, 336, 569, 436, 247, 524, 592, 544, 591,
  551, 384, 596, 565, 250, 282, 517, 236, 864, 564, 581, 597, 586, 363, 466, 393, 564, 542, 815, 512, 556, 483, 391,
  257, 391, 628,
];

export function textWidth(font: ChartFont, text: string): number {
  let sum = 0;
  for (const letter of text) sum += ((widths[letter.charCodeAt(0) - 32] ?? 600) / 1000) * font.size * font.across;
  return sum;
}
