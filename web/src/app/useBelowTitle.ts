// SPDX-License-Identifier: AGPL-3.0-or-later
// Where what comes up over a page may begin: below its title and the buttons beside it, so that it covers none of them.
import { type RefObject, useEffect } from "react";

/** What begins so far below the page's upper edge belongs to its first row, in pixels. */
const firstRow = 72;
const gap = 12;

export function bottomOfTitle(page: HTMLElement): number {
  const { top } = page.getBoundingClientRect();
  const all = [...page.querySelectorAll("h1:not(.only-read), button, a, input, select")].map((one) =>
    one.getBoundingClientRect(),
  );
  return Math.max(0, ...all.flatMap((one) => (one.height > 0 && one.top - top < firstRow ? one.bottom - top : [])));
}

/** Looked at only while something is there. The page may still be on its way then, so each change of it counts. */
export function useBelowTitle(page: RefObject<HTMLElement | null>, over: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const [below, above] = [page.current, over.current];
    if (!below || !above) return;
    let frame = 0;
    const look = () => {
      frame = 0;
      if (above.childElementCount === 0) inPage.disconnect();
      else above.style.setProperty("--over-top", `${Math.round(bottomOfTitle(below) + gap)}px`);
    };
    const later = () => {
      if (!frame) frame = requestAnimationFrame(look);
    };
    const inPage = new MutationObserver(later);
    const comes = new MutationObserver(() => {
      if (above.childElementCount > 0) inPage.observe(below, { childList: true, subtree: true });
      later();
    });
    comes.observe(above, { childList: true });
    window.addEventListener("resize", later);
    return () => {
      cancelAnimationFrame(frame);
      inPage.disconnect();
      comes.disconnect();
      window.removeEventListener("resize", later);
    };
  }, [page, over]);
}
