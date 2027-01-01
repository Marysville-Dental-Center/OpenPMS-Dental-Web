// SPDX-License-Identifier: AGPL-3.0-or-later
// A new form has a number with its first save, and with it another address, so that loading the page anew doesn't begin another form. The page at
// that address takes over what the save has answered, and hands it over. It hangs on the memory of this sign-in, for that one moment.
import type { QueryClient } from "@tanstack/react-query";
import type { Opened } from "./draft";
import type { Family } from "./family";

export interface Handed {
  opened: Opened;
  family: Family | null;
}
const moments = new WeakMap<QueryClient, Handed>();
export const passOn = (memory: QueryClient, handed: Handed): void => void moments.set(memory, handed);
export function passedOn(memory: QueryClient, EFormNum: number): Handed | null {
  const handed = moments.get(memory);
  return handed?.opened.EFormNum === EFormNum ? handed : null;
}
export const forget = (memory: QueryClient): void => void moments.delete(memory);
