// SPDX-License-Identifier: AGPL-3.0-or-later
import { useLocation } from "@tanstack/react-router";
import { type RefObject, useLayoutEffect, useRef } from "react";

/** Back and Forward show a page where one left it; another page begins at its top. Kept in memory, as long as the window is open. */
export function useScroll(page: RefObject<HTMLElement | null>): void {
  const key = useLocation({ select: (location) => location.state.__TSR_key ?? location.href });
  const places = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const element = page.current;
    if (!element) return;
    const wanted = places.current.get(key) ?? 0;
    element.scrollTop = wanted;
    // What is read from the server makes the page longer a little later. Until somebody scrolls, it goes along.
    let isWaiting = element.scrollTop < wanted;
    const observer = new ResizeObserver(() => {
      if (isWaiting) element.scrollTop = wanted;
      if (element.scrollTop >= wanted) isWaiting = false;
    });
    if (isWaiting) for (const child of element.children) observer.observe(child);
    const scrolled = () => {
      if (!isWaiting) places.current.set(key, element.scrollTop);
    };
    const taken = () => {
      isWaiting = false;
    };
    element.addEventListener("scroll", scrolled, { passive: true });
    element.addEventListener("wheel", taken, { passive: true });
    element.addEventListener("pointerdown", taken);
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", scrolled);
      element.removeEventListener("wheel", taken);
      element.removeEventListener("pointerdown", taken);
    };
  }, [key, page]);
}
