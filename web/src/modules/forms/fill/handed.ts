// SPDX-License-Identifier: AGPL-3.0-or-later
// A new sheet has a number with its first save, and with it another address, so that loading the page anew doesn't begin another sheet. The
// page at that address takes over what the save has answered. It hangs on the memory of this sign-in, for that one moment.
import type { QueryClient } from "@tanstack/react-query";
import type { Opened } from "./draft";
import type { Output } from "./useOutput";

/** For what it was saved a moment ago, when that is still to be done. "leave": it goes once the copies are filed. */
export type Next = "hand" | "leave" | Output | null;
export interface Handed {
  opened: Opened;
  next: Next;
  /** The save has changed it: where its layout wants that, a copy goes to the patient's images. */
  isCopyDue: boolean;
}

const moments = new WeakMap<QueryClient, Handed>();
export const handOver = (memory: QueryClient, handed: Handed): void => void moments.set(memory, handed);
export function handedOver(memory: QueryClient, SheetNum: number): Handed | null {
  const handed = moments.get(memory);
  return handed?.opened.SheetNum === SheetNum ? handed : null;
}
export const forget = (memory: QueryClient): void => void moments.delete(memory);
