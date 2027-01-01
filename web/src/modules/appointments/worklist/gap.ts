// SPDX-License-Identifier: AGPL-3.0-or-later
// A time that became free, and who could come into it: the ASAP list, with its length and its day, to which the book goes back from there.
import type { Day } from "../../../ui/dates";

/** The address of those who would fit. */
export const whoCould = (minutes: number, day: Day): string =>
  `/appointments/worklist?list=asap&fits=${minutes}&on=${day}`;

export interface Gap {
  minutes: number;
  onWho: () => void;
}

/** What a broken appointment leaves free, and only such a one. */
export function gapOf(
  one: { AptStatus?: string | null; AptDateTime?: string | null; Pattern?: string | null },
  go: (to: string) => void,
): Gap | undefined {
  const minutes = (one.Pattern?.length ?? 0) * 5;
  const day = one.AptDateTime?.slice(0, 10);
  if (one.AptStatus !== "Broken" || !day || minutes === 0) return undefined;
  return { minutes, onWho: () => go(whoCould(minutes, day)) };
}
