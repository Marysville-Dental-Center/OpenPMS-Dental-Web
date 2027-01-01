// SPDX-License-Identifier: AGPL-3.0-or-later
// What the panel Find a time and the book tell each other: the openings to mark, and which one is taken.
import { useEffect, useRef, useSyncExternalStore } from "react";
import type { Schemas } from "../../../api/types";

export type Opening = Schemas["AppointmentOpening"];
export interface Finding {
  /** The one that looks for a time. */
  AptNum: number;
  /** Its length in minutes. */
  length: number;
  openings: readonly Opening[];
  chosen: Opening | null;
}

let finding: Finding | null = null;
let taker: ((AptNum: number, opening: Opening) => void) | null = null;
const listeners = new Set<() => void>();
const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const tell = () => {
  for (const listener of listeners) listener();
};

export const useFinding = (): Finding | null => useSyncExternalStore(listen, () => finding);

/** For the panel: these stand in the book, as long as the panel is there. */
export function useMarks(next: Finding): void {
  const { AptNum, length, openings, chosen } = next;
  useEffect(() => {
    finding = { AptNum, length, openings, chosen };
    tell();
  }, [AptNum, length, openings, chosen]);
  useEffect(
    () => () => {
      finding = null;
      tell();
    },
    [],
  );
}

/** For the book: it puts the appointment there. */
export function useTakes(take: (AptNum: number, opening: Opening) => void): void {
  const last = useRef(take);
  last.current = take;
  useEffect(() => {
    taker = (AptNum, opening) => last.current(AptNum, opening);
    tell();
    return () => {
      taker = null;
      tell();
    };
  }, []);
}
/** Nothing where no book is on the page. */
export const useTake = (): typeof taker => useSyncExternalStore(listen, () => taker);
