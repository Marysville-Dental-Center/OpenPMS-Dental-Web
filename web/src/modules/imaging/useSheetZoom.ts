// SPDX-License-Identifier: AGPL-3.0-or-later
// A whole mount larger than the view, and moved in it: the wheel and the zoom slider of the Windows app (ControlImageDisplay.cs,
// panelMain_MouseWheel, panelMain_MouseMove and SetZoomSliderToFit). The view scrolls, so a finger and the scroll bars move it too.
import { type PointerEvent, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { between, type Point, type Size, ZOOM_STEP } from "../../ui/image-viewer/geometry";
import { type ScreenSize, watchSize } from "../../ui/image-viewer/onScreen";
import { STILL } from "./useDragging";

/** So many times as large as it fits. */
const MOST = 16;

interface Given {
  view: RefObject<HTMLElement | null>;
  sheet: RefObject<HTMLElement | null>;
  size: Size;
  /** So many times as large as it fits while one slot shows alone. Null: none does. */
  alone: ((view: Size) => number) | null;
  /** One slot shows alone no more. */
  onLeaveOne: () => void;
  /** What the pointer does is something else: drawing, or moving an image in its slot. */
  isBusy: boolean;
  /** In Adjust the wheel does nothing, as in the Windows app. */
  isAdjusting: boolean;
  /** The click that the browser reports after a drag chooses nothing. */
  isClick: RefObject<boolean>;
}

export function useSheetZoom({ view, sheet, size, alone, onLeaveOne, isBusy, isAdjusting, isClick }: Given) {
  const [zoom, setZoom] = useState(1);
  const [room, setRoom] = useState<ScreenSize>({ width: 0, height: 0, ratio: 1 });
  useEffect(() => (view.current ? watchSize(view.current, setRoom) : undefined), [view]);

  /** Pixels of the screen for one of the mount, when all of it shows. */
  const fit = Math.min(room.width / size.width, room.height / size.height) || 1;
  const times = alone ? alone(room) : zoom;
  const isOne = alone !== null;
  useEffect(() => {
    if (isOne) setZoom(1);
  }, [isOne]);

  // What was below the pointer, or in the middle, stays there. While the mount is narrower than the view it can't yet, so the place is kept
  // until the pointer, or the mount, is moved.
  const hold = useRef<{ x: number; y: number; at: Point; isNew: boolean; left?: number; top?: number } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once the sheet has its new size
  useLayoutEffect(() => {
    const [box, held] = [sheet.current?.getBoundingClientRect(), hold.current];
    if (!box || !held?.isNew) return;
    held.isNew = false;
    view.current?.scrollBy?.(box.left + held.x * box.width - held.at.x, box.top + held.y * box.height - held.at.y);
    Object.assign(held, { left: view.current?.scrollLeft, top: view.current?.scrollTop });
  }, [zoom, isOne]);

  const zoomBy = (factor: number, at?: Point) => {
    const [box, around] = [sheet.current?.getBoundingClientRect(), view.current?.getBoundingClientRect()];
    if (box?.width && around) {
      const point = at ?? { x: around.left + around.width / 2, y: around.top + around.height / 2 };
      const { x, y, at: last, left, top } = hold.current ?? {};
      // Not once it was scrolled with a finger, the bars or the keys.
      const isStill = left === view.current?.scrollLeft && top === view.current?.scrollTop;
      const isSame = isStill && last?.x === point.x && last.y === point.y;
      hold.current = {
        x: isSame && x !== undefined ? x : (point.x - box.left) / box.width,
        y: isSame && y !== undefined ? y : (point.y - box.top) / box.height,
        at: point,
        isNew: true,
      };
    }
    // Not smaller than it fits, unless each of its points has one of the screen then.
    setZoom(between(Math.min(1, 1 / fit), times * factor, Math.max(MOST, 1 / fit)));
    if (isOne) onLeaveOne();
  };
  const showWhole = () => {
    hold.current = null;
    setZoom(1);
    if (isOne) onLeaveOne();
  };

  const wheel = useRef<(event: WheelEvent) => void>(() => {});
  useEffect(() => {
    wheel.current = (event) => {
      if (isAdjusting) return;
      event.preventDefault();
      if (event.deltaY !== 0)
        zoomBy(event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP, { x: event.clientX, y: event.clientY });
    };
  });
  useEffect(() => {
    const element = view.current;
    // React listens to the wheel passively, and then the page would scroll along.
    const listen = (event: WheelEvent) => wheel.current(event);
    element?.addEventListener("wheel", listen, { passive: false });
    return () => element?.removeEventListener("wheel", listen);
  }, [view]);

  // ---- Dragging it with the mouse or a pen. A finger scrolls by itself ------------------------------------------------------------------

  const isLarger = !isOne && zoom > 1;
  /** Then a drag moves the mount, and no image to another slot. */
  const canPan = isLarger && !isBusy && !isAdjusting;
  const drag = useRef<{ pointer: number; from: Point; last: Point; isMoving: boolean } | null>(null);
  const events = canPan && {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      isClick.current = true;
      if (event.button !== 0 || event.pointerType === "touch" || event.target === event.currentTarget) return;
      const at = { x: event.clientX, y: event.clientY };
      drag.current = { pointer: event.pointerId, from: at, last: at, isMoving: false };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const one = drag.current;
      if (one?.pointer !== event.pointerId) return;
      const at = { x: event.clientX, y: event.clientY };
      if (!one.isMoving) {
        if (Math.hypot(at.x - one.from.x, at.y - one.from.y) <= STILL) return;
        one.isMoving = true;
        hold.current = null;
        isClick.current = false;
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      view.current?.scrollBy?.(one.last.x - at.x, one.last.y - at.y);
      one.last = at;
    },
    onPointerUp: () => {
      drag.current = null;
    },
    onPointerCancel: () => {
      drag.current = null;
    },
  };

  const scale = fit * times;
  return {
    /** For the buttons below the mount. */
    forPill: { matrix: { scale }, percent: Math.round(100 * scale), zoomBy, showWhole },
    zoom: isOne ? 1 : zoom,
    isLarger,
    canPan,
    events,
    /** How wide a length of the mount is on the screen, in its pixels. */
    onScreen: (length: number) => length * scale,
  };
}
