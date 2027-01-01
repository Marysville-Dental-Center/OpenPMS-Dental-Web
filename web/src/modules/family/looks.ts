// SPDX-License-Identifier: AGPL-3.0-or-later
// How a value stands on the page beside its words. What it means is in the words too; a practice's own color is only a dot before them.
import { fromArgb } from "../../ui/colors";

export interface ValueLook {
  isBold?: boolean;
  /** One must see it: a note about the patient, somebody who died, a day that is over. */
  isAlert?: boolean;
  /** From a field that the practice has renamed or hidden. */
  isOld?: boolean;
  /** The practice's own, as #rrggbb. */
  color?: string;
  /** A group of rows ends here. */
  isLast?: boolean;
}

/** The color that the practice has chosen; nothing where it has none. */
export const own = (argb: number): ValueLook | undefined => {
  const color = fromArgb(argb);
  return color ? { color } : undefined;
};
