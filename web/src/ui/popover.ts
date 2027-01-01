// SPDX-License-Identifier: AGPL-3.0-or-later
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

export interface Point {
  x: number;
  y: number;
}

/**
 * Puts a box over everything else, below the thing it belongs to or at a point, and turned around where the window ends.
 * It closes when one clicks elsewhere. The element gets `popover="manual"`; Escape is the matter of what is in the box.
 */
export function usePopover(
  at: RefObject<HTMLElement | null> | Point,
  /** Gets what was clicked, or nothing when the window changed its size. */
  close: (target?: Node) => void,
): RefObject<HTMLDivElement | null> {
  const box = useRef<HTMLDivElement>(null);
  const last = useRef({ at, close });
  last.current = { at, close };

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    element.showPopover?.();
    const from = last.current.at;
    const anchor = "x" in from ? new DOMRect(from.x, from.y, 0, 0) : from.current?.getBoundingClientRect();
    if (!anchor) return;
    const { width, height } = element.getBoundingClientRect();
    const below = anchor.bottom + 2;
    const top = below + height > window.innerHeight && anchor.top > height ? anchor.top - height - 2 : below;
    element.style.top = `${Math.max(4, Math.min(top, window.innerHeight - height - 4))}px`;
    element.style.left = `${Math.max(4, Math.min(anchor.left, window.innerWidth - width - 4))}px`;
  }, []);

  useEffect(() => {
    const away = (event: Event) => {
      const target = event.target as Node;
      const from = last.current.at;
      const isAnchor = !("x" in from) && from.current?.contains(target);
      if (!box.current?.contains(target) && !isAnchor) last.current.close(target);
    };
    const closeNow = () => last.current.close();
    document.addEventListener("pointerdown", away, true);
    window.addEventListener("resize", closeNow);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      window.removeEventListener("resize", closeNow);
    };
  }, []);
  return box;
}
