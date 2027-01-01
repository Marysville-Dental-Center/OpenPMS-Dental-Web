// SPDX-License-Identifier: AGPL-3.0-or-later
// A color between the API, which has a whole number with its density, and the browser's own field, which has #rrggbb.
import { fromArgb } from "../../ui/colors";

/** Nothing chosen shows as white in the field. */
export const toField = (argb: number): string => fromArgb(argb) ?? "#ffffff";

/** As the Windows app writes it: dense, and so below zero. */
export const fromField = (color: string): number => Number.parseInt(color.slice(1), 16) - 0x1000000;
