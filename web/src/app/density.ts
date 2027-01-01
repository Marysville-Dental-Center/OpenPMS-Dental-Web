// SPDX-License-Identifier: AGPL-3.0-or-later
// How large rows and letters are on this computer. One of the two things the browser keeps: it says nothing about anybody.
import { useSyncExternalStore } from "react";

export type Density = "comfortable" | "compact" | "touch";
const key = "openpms-density";
const listeners = new Set<() => void>();

function read(): Density {
  const kept = localStorage.getItem(key);
  if (kept === "comfortable" || kept === "compact" || kept === "touch") return kept;
  return window.matchMedia?.("(pointer: coarse)").matches ? "touch" : "comfortable";
}

/** Before the first drawing, so that nothing jumps. */
export const applyDensity = (): void => {
  document.documentElement.dataset.density = read();
};

export function setDensity(density: Density): void {
  localStorage.setItem(key, density);
  applyDensity();
  for (const listener of listeners) listener();
}

export const useDensity = (): Density =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, read);
