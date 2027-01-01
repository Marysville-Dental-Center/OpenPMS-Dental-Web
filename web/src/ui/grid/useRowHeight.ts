// SPDX-License-Identifier: AGPL-3.0-or-later
import { useSyncExternalStore } from "react";

/** One rem in pixels: 16, or what somebody has set in the browser. */
export function remInPixels(): number {
  return Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

function subscribe(listener: () => void): () => void {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-density", "style"] });
  window.addEventListener("resize", listener);
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", listener);
  };
}

function rowHeight(): number {
  const row = getComputedStyle(document.documentElement).getPropertyValue("--row");
  return Math.round((Number.parseFloat(row) || 1.5) * remInPixels());
}

/** The height of a row in pixels, as the density says. */
export const useRowHeight = (): number => useSyncExternalStore(subscribe, rowHeight);
