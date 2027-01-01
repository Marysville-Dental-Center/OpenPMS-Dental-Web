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

function heightOf(name: "--row" | "--row-compact"): number {
  const row = getComputedStyle(document.documentElement).getPropertyValue(name);
  return Math.round((Number.parseFloat(row) || 1.5) * remInPixels());
}

/** The height of a row in pixels, as the density says; a list with small rows has those of the compact one. */
export const useRowHeight = (isCompact: boolean): number =>
  useSyncExternalStore(subscribe, () => heightOf(isCompact ? "--row-compact" : "--row"));

/** Made for fingers, by the density. */
export const useTouch = (): boolean =>
  useSyncExternalStore(subscribe, () => document.documentElement.dataset.density === "touch");
