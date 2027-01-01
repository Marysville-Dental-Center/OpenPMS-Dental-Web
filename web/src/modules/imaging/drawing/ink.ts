// SPDX-License-Identifier: AGPL-3.0-or-later
// How what is drawn looks, on the screen and on a sheet.
import { fromArgb } from "../../../ui/colors";
import { isClear } from "../changes/drawings";

/** So wide a line is, in pixels of the image, but never thinner than this on the screen or the sheet. */
export const WIDE = 2;
export const LEAST = 1.5;

/** A color with its density, as some findings let the image shine through. */
export const inkOf = (argb = 0) => ({
  color: fromArgb(argb) ?? "#000000",
  opacity: isClear(argb) ? 1 : (argb >>> 24) / 255,
});

export const AS_TAKEN = { turn: 0, flipped: false };
