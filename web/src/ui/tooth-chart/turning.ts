// SPDX-License-Identifier: AGPL-3.0-or-later
// Derived from the Windows program: which button and the wheel do what, OpenPmsDental/UI/ToothChartViewBar.cs and SparksToothChart/
// ToothChartWrapper.View.cs (see NOTICE). The two fingers are of this app.

import { dragged, type Look, movedBy, rested, zoomedAt, zoomStep } from "./look";
import type { Point } from "./view";

export interface Hand {
  /** How the chart is seen now. Null: it can't be turned here or now. */
  look: () => Look | null;
  /** While the hand moves. Null when it has ended without anything. */
  onMoving: (look: Look | null) => void;
  onEnd: (look: Look) => void;
  /** Two fingers are on the chart: what one of them has begun is no press on a tooth. */
  onTwoFingers: () => void;
}

/** So far apart or together, as a factor, two fingers mean the size; and so far together, in pixels, they mean the side. */
const spreads = 1.12;
const goes = 8;
/** The wheel has come to rest, in milliseconds. */
const wheelRests = 180;

/**
 * The right button held and moved tilts and turns, the wheel held moves the larger chart, the wheel turned makes it larger and smaller. Two
 * fingers that spread make it larger; that go together they tilt and turn it, or move it while it is larger. Gives back how to stop.
 */
export function turnByHand(element: HTMLElement, hand: Hand): () => void {
  const fingers = new Map<number, Point>();
  let begun: { look: Look; from: Point; way: "turn" | "move" } | null = null;
  let pinch: { look: Look; from: Point; apart: number; way: "turn" | "move" | "size" | null } | null = null;
  let now: Look | null = null;
  let wheel: ReturnType<typeof setTimeout> | undefined;

  const shareOf = ({ x, y }: Point): Point => {
    const box = element.getBoundingClientRect();
    return { x: (x - box.left) / (box.width || 1), y: (y - box.top) / (box.height || 1) };
  };
  const placeOf = (event: MouseEvent): Point => ({ x: event.clientX, y: event.clientY });
  const show = (look: Look) => {
    now = look;
    hand.onMoving(look);
  };
  const end = () => {
    const last = now;
    begun = null;
    pinch = null;
    now = null;
    clearTimeout(wheel);
    wheel = undefined;
    if (last) hand.onEnd(rested(last));
    else hand.onMoving(null);
  };
  const ofFingers = () => {
    const [a, b] = [...fingers.values()];
    if (!a || !b) return null;
    return { from: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, apart: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  };

  const down = (event: PointerEvent) => {
    const look = now ?? hand.look();
    if (!look) return;
    if (event.pointerType === "touch") {
      fingers.set(event.pointerId, placeOf(event));
      const both = fingers.size === 2 ? ofFingers() : null;
      if (!both) return;
      hand.onTwoFingers();
      pinch = { look, ...both, way: null };
      return;
    }
    if (event.button !== 2 && event.button !== 1) return;
    // Otherwise the held wheel would scroll the page by itself.
    event.preventDefault();
    element.setPointerCapture(event.pointerId);
    begun = { look, from: placeOf(event), way: event.button === 2 ? "turn" : "move" };
  };

  const move = (event: PointerEvent) => {
    if (begun) {
      const [from, to] = [shareOf(begun.from), shareOf(placeOf(event))];
      show(
        begun.way === "turn"
          ? dragged(begun.look, from, to)
          : movedBy(begun.look, { x: to.x - from.x, y: to.y - from.y }),
      );
      return;
    }
    if (!fingers.has(event.pointerId)) return;
    fingers.set(event.pointerId, placeOf(event));
    const both = ofFingers();
    if (!pinch || !both) return;
    const factor = both.apart / pinch.apart;
    if (!pinch.way) {
      const gone = Math.hypot(both.from.x - pinch.from.x, both.from.y - pinch.from.y);
      if (factor > spreads || factor < 1 / spreads) pinch.way = "size";
      else if (gone > goes) pinch.way = pinch.look.zoom > 1 ? "move" : "turn";
      else return;
    }
    const [from, to] = [shareOf(pinch.from), shareOf(both.from)];
    if (pinch.way === "turn") show(dragged(pinch.look, from, to));
    else {
      const larger = pinch.way === "size" ? zoomedAt(pinch.look, from, factor) : pinch.look;
      show(movedBy(larger, { x: to.x - from.x, y: to.y - from.y }));
    }
  };

  const up = (event: PointerEvent) => {
    const wasFinger = fingers.delete(event.pointerId);
    if (wasFinger ? pinch : begun) end();
  };

  const turnWheel = (event: WheelEvent) => {
    const look = now ?? hand.look();
    if (!look || begun || event.deltaY === 0) return;
    const notches = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaY / 100 : event.deltaY / 3;
    const larger = zoomedAt(look, shareOf(placeOf(event)), zoomStep ** -Math.min(Math.max(notches, -2), 2));
    // At the usual size the wheel goes on down the page.
    if (larger.zoom === look.zoom) return;
    event.preventDefault();
    show(larger);
    clearTimeout(wheel);
    wheel = setTimeout(end, wheelRests);
  };

  /** The browser would scroll or enlarge the page with two fingers. */
  const keep = (event: TouchEvent) => {
    if (event.touches.length > 1 && hand.look() && event.cancelable) event.preventDefault();
  };
  const noMenu = (event: Event) => {
    if (hand.look()) event.preventDefault();
  };

  element.addEventListener("pointerdown", down);
  element.addEventListener("pointermove", move);
  element.addEventListener("pointerup", up);
  element.addEventListener("pointercancel", up);
  element.addEventListener("wheel", turnWheel, { passive: false });
  element.addEventListener("touchstart", keep, { passive: false });
  element.addEventListener("touchmove", keep, { passive: false });
  element.addEventListener("contextmenu", noMenu);
  return () => {
    clearTimeout(wheel);
    element.removeEventListener("pointerdown", down);
    element.removeEventListener("pointermove", move);
    element.removeEventListener("pointerup", up);
    element.removeEventListener("pointercancel", up);
    element.removeEventListener("wheel", turnWheel);
    element.removeEventListener("touchstart", keep);
    element.removeEventListener("touchmove", keep);
    element.removeEventListener("contextmenu", noMenu);
  };
}
