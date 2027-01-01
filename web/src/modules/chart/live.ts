// SPDX-License-Identifier: AGPL-3.0-or-later
// What the page shows right now, for the panel beside it: the panel stays as it is opened, and what a colleague changes must show in it too.
import { useSyncExternalStore } from "react";
import type { Fact } from "./info";
import type { Lists } from "./lists";
import type { Printable } from "./paper/body";
import type { Line } from "./rows";

export interface Now {
  PatNum: number;
  lines: ReadonlyMap<string, Line>;
  lists: Lists;
  treatment: string;
  /** The version of the patient's notes, of which that is one. */
  noteETag: string | undefined;
  /** The list as it stands now, for the paper. */
  printable: Printable;
  /** Of Patient Info. Null where the practice hides clinical data. */
  facts: readonly Fact[] | null;
}

export class Live {
  #now: Now;
  readonly #listeners = new Set<() => void>();
  constructor(now: Now) {
    this.#now = now;
  }
  readonly get = (): Now => this.#now;
  set(now: Now): void {
    this.#now = now;
    for (const tell of this.#listeners) tell();
  }
  readonly subscribe = (tell: () => void): (() => void) => {
    this.#listeners.add(tell);
    return () => this.#listeners.delete(tell);
  };
}

export const useNow = (live: Live): Now => useSyncExternalStore(live.subscribe, live.get);
