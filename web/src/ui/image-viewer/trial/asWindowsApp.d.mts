// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Filters } from "../filters";

export function mathRound(value: number): number;
export function asWindowsFilters(
  samples: Uint8Array | Uint16Array,
  form: { width: number; height: number; bits: number; isDicom: boolean },
  filters: Filters,
  windowOf: (sample: number) => number,
): Uint8Array;
