// SPDX-License-Identifier: AGPL-3.0-or-later
import { contrast, mix, token } from "../../ui/colors";

/**
 * The practice's color for the letters of a row, darker where it couldn't be read on white or on a selected row. The Windows app writes
 * in the color as it is.
 */
export function readableInk(color: string): string {
  const grounds = [token("--surface-raised"), token("--accent-subtle")];
  const isReadable = (ink: string) => grounds.every((ground) => contrast(ink, ground) >= 4.5);
  if (isReadable(color)) return color;
  // Between black, which can be read, and the color, which can't: as near to the color as it goes.
  let dark = "#000000";
  let light = color;
  for (let step = 0; step < 6; step++) {
    const between = mix(dark, light);
    if (isReadable(between)) dark = between;
    else light = between;
  }
  return dark;
}
