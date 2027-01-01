// SPDX-License-Identifier: AGPL-3.0-or-later
// Where the word about what was just done stands, so that it lies over no button one needs: over the page and not over an open panel, and above
// whatever has buttons at the foot. Such a foot says so with `data-foot`.
import { type RefObject, useLayoutEffect } from "react";

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
/** In pixels. */
const edge = 16;
const usual = 24;
const widest = 576;
/** Less room than this beside a panel is none. */
const least = 320;

export function placeFor(
  { width, height }: { width: number; height: number },
  own: { width: number; height: number },
  panel: Box | null,
  feet: readonly Box[],
): { middle: number; most: number; bottom: number } {
  const isBeside = panel !== null && panel.left >= least;
  const room = isBeside ? panel.left : width;
  const most = Math.min(widest, room - 2 * edge);
  const middle = room / 2;
  const wide = Math.min(most, own.width || most);
  const [left, right] = [middle - wide / 2, middle + wide / 2];
  let bottom = usual;
  // From the lowest up: above one it may meet the next.
  for (const foot of feet.toSorted((one, other) => other.bottom - one.bottom)) {
    const isHere = foot.left < right && foot.right > left && foot.bottom > foot.top;
    const top = height - bottom - own.height;
    if (isHere && foot.top < height - bottom && foot.bottom > top) bottom = height - foot.top + edge / 2;
  }
  // A foot as high as the window leaves no place above it.
  return { middle, most, bottom: bottom + own.height > height ? usual : bottom };
}

export function useNoticePlace(place: RefObject<HTMLElement | null>, isShown: boolean): void {
  useLayoutEffect(() => {
    const element = place.current;
    if (!element || !isShown) return;
    let frame = 0;
    const put = () => {
      frame = 0;
      const panel = [...document.querySelectorAll("[data-panel]")].at(-1)?.getBoundingClientRect() ?? null;
      const feet = [...document.querySelectorAll("[data-foot]")].map((one) => one.getBoundingClientRect());
      const own = element.getBoundingClientRect();
      const { middle, most, bottom } = placeFor(
        { width: window.innerWidth, height: window.innerHeight },
        own,
        panel?.width ? panel : null,
        feet,
      );
      element.style.left = `${middle}px`;
      element.style.maxWidth = `${most}px`;
      element.style.bottom = `${bottom}px`;
    };
    const soon = () => {
      frame ||= requestAnimationFrame(put);
    };
    put();
    // A panel opens or closes, a bar comes up, a line of buttons breaks.
    const changes = new MutationObserver(soon);
    changes.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", soon);
    return () => {
      cancelAnimationFrame(frame);
      changes.disconnect();
      window.removeEventListener("resize", soon);
    };
  }, [place, isShown]);
}
