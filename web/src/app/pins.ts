// SPDX-License-Identifier: AGPL-3.0-or-later
// What is on the pinboard of the appointment book, which any page may put something on with `pin`, and go to /appointments/book: numbers of appointments, for as long as this window is open, like in the Windows app. Nothing of it is kept in
// the browser.
import { useSyncExternalStore } from "react";

let pins: readonly number[] = [];
const listeners = new Set<() => void>();

function set(next: readonly number[]): void {
  pins = next;
  for (const listener of listeners) listener();
}

const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const usePins = (): readonly number[] => useSyncExternalStore(listen, () => pins);
/** The newest stands first. */
export const pin = (AptNum: number): void => set([AptNum, ...pins.filter((one) => one !== AptNum)]);
export const unpin = (AptNum: number): void => {
  if (pins.includes(AptNum)) set(pins.filter((one) => one !== AptNum));
};
