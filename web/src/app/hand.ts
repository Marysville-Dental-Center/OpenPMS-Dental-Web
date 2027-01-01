// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether this browser is in a patient's hands just now. Every tab of it knows, and it outlives a reload: a mark that says nothing about
// anybody. Only a sign-in takes it away.
import { useSyncExternalStore } from "react";

const mark = "openpms-in-hand";
const listeners = new Set<() => void>();
/** How many parts of this tab show what the patient sees. */
let holders = 0;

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

/** `here`: this tab shows it. `elsewhere`: another one does, or this one did before it was loaded anew. Then it is covered. */
export type Hand = "here" | "elsewhere" | null;
const now = (): Hand => (!isInHand() ? null : holders > 0 ? "here" : "elsewhere");
export const useHand = (): Hand => useSyncExternalStore(listen, now);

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
