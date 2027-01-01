// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether this browser is in a patient's hands just now. Every tab of it knows, and it outlives a reload: a mark that says nothing about
// anybody. Only a sign-in takes it away.
import { useSyncExternalStore } from "react";

const mark = "openpms-in-hand";
const listeners = new Set<() => void>();
/** How many parts of this tab show what the patient sees. */
let holders = 0;
/** How many of them have asked the web server whether they may. */
let askers = 0;

const changed = () => {
  for (const listener of [...listeners]) listener();
};
const onStorage = ({ key }: StorageEvent) => {
  // `null`: all of it was thrown away.
  if (key === mark || key === null) changed();
};

function listen(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

export const isInHand = (): boolean => localStorage.getItem(mark) !== null;

/** `here`: this tab shows it. `elsewhere`: another one does, or this one did before it was loaded anew. Then it is covered.
 * `asking`: this tab hands it over just now, and still shows the staff's page. */
export type Hand = "here" | "elsewhere" | "asking" | null;
const now = (): Hand => (isInHand() ? (holders > 0 ? "here" : "elsewhere") : askers > 0 ? "asking" : null);
export const useHand = (): Hand => useSyncExternalStore(listen, now);

/** The web server is asked to hold the session for a patient. Gives back what says that this is over. */
export function asking(): () => void {
  askers += 1;
  changed();
  return () => {
    askers -= 1;
    changed();
  };
}

/** The web server says that a patient has it, whatever this browser still knows. */
export function noteInHand(): void {
  if (isInHand()) return;
  localStorage.setItem(mark, "1");
  changed();
}

/** From now on a patient has it. Gives back what says that this tab shows it no more; the mark stays. */
export function take(): () => void {
  holders += 1;
  localStorage.setItem(mark, "1");
  changed();
  let isHolding = true;
  return () => {
    if (!isHolding) return;
    isHolding = false;
    holders -= 1;
    changed();
  };
}

/** Somebody of the staff has signed in. */
export function backWithStaff(): void {
  if (!isInHand()) return;
  localStorage.removeItem(mark);
  changed();
}
