// SPDX-License-Identifier: AGPL-3.0-or-later
// A practice chooses colors of its own for statuses, providers, categories and rows. What stands on them must still be read.

type Rgb = readonly [number, number, number];

/** A color of a style sheet with six digits: the build writes #ffffff as #fff, and some colors by their name. */
export function sixDigits(color: string): string {
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(color);
  if (short)
    return `#${short
      .slice(1)
      .map((one) => one + one)
      .join("")}`;
  if (color.startsWith("#")) return color.slice(0, 7);
  const pen = document.createElement("canvas").getContext("2d");
  if (!pen) return color;
  pen.fillStyle = color;
  return String(pen.fillStyle);
}

function toRgb(color: string): Rgb {
  const number = Number.parseInt(color.slice(1), 16);
  return [(number >> 16) & 255, (number >> 8) & 255, number & 255];
}

const toHex = (rgb: Rgb): string => `#${rgb.map((one) => Math.trunc(one).toString(16).padStart(2, "0")).join("")}`;

/** A color as the API gives it, a whole number with or without the part that says how dense it is. 0 is "none chosen". */
export function fromArgb(argb: number): string | undefined {
  if (argb === 0) return undefined;
  return `#${(argb & 0xffffff).toString(16).padStart(6, "0")}`;
}

/** As the API gets it: with the part that says that it covers all. */
export const toArgb = (color: string): number => 0xff00_0000 | Number.parseInt(color.replace("#", ""), 16) | 0;

function luminance(color: string): number {
  const [r, g, b] = toRgb(color).map((one) => {
    const part = one / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  }) as unknown as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** From 1 (the same) to 21 (black on white), as WCAG counts it. */
export function contrast(one: string, other: string): number {
  const a = luminance(one);
  const b = luminance(other);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** Black or white, whichever is easier to read on this color. */
export function textOn(ground: string): "#000000" | "#ffffff" {
  return contrast(ground, "#000000") >= contrast(ground, "#ffffff") ? "#000000" : "#ffffff";
}

const average = (one: Rgb, other: Rgb): string =>
  toHex([(one[0] + other[0]) / 2, (one[1] + other[1]) / 2, (one[2] + other[2]) / 2]);

/** Half of each. */
export const mix = (one: string, other: string): string => average(toRgb(one), toRgb(other));

/** A color made lighter: 0.7 is seven parts of white in ten. */
export const mixWithWhite = (color: string, share: number): string =>
  toHex(toRgb(color).map((one) => Math.round((one * 10 + (255 - one) * (share * 10)) / 10)) as unknown as Rgb);

/**
 * A practice's color as a light ground: for the block of an appointment, the head of a group. The letters of the theme, the gray ones too,
 * can be read on it: a dark color is made lighter than others.
 */
export const tintOf = (color: string): string =>
  [0.82, 0.86, 0.9].map((share) => mixWithWhite(color, share)).find((one) => luminance(one) >= 0.7) ??
  mixWithWhite(color, 0.94);

/** The value of a color of tokens.css, for what is worked out with a color and not only painted. */
export const token = (name: `--${string}`): string =>
  sixDigits(getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#ffffff");

/**
 * The ground of a selected row that has a color of its own: half of each, as in the Windows app (GridOD.GetSelectedColor). A light blue
 * too near to the selection's own would not stand out, so that one is mixed with a darker blue.
 */
export function selectedColor(ground: string, selection: string): string {
  const row = toRgb(ground);
  const chosen = toRgb(selection);
  const [r, g, b] = row;
  if (r === 255 && g === 255 && b === 255) return selection;
  if (b > 200 && b > r && b > g) {
    const isNear = row.every((one, index) => Math.abs(one - (chosen[index] ?? 0)) < 20);
    return isNear ? average([Math.max(0, chosen[0] - 20), Math.max(0, chosen[1] - 20), chosen[2]], row) : selection;
  }
  return average(chosen, row);
}

const inks = new Map<string, string>();

/**
 * The practice's color for the letters of a row, darker where it couldn't be read on the row's ground or on a selected row. The Windows
 * app writes in the color as it is.
 */
export function readableInk(ink: string, ground: string = token("--surface-raised")): string {
  const key = `${ink} ${ground}`;
  const known = inks.get(key);
  if (known) return known;
  const grounds = [ground, selectedColor(ground, token("--accent-subtle"))];
  const isReadable = (one: string) => grounds.every((under) => contrast(one, under) >= 4.5);
  // On a dark ground the way leads to white.
  const sure = textOn(ground);
  let found = ink;
  if (!isReadable(ink)) {
    // Between black, which can be read, and the color, which can't: as near to the color as it goes.
    found = sure;
    let other = ink;
    for (let step = 0; step < 6; step++) {
      const between = mix(found, other);
      if (isReadable(between)) found = between;
      else other = between;
    }
  }
  inks.set(key, found);
  return found;
}
