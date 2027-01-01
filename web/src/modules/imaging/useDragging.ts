// SPDX-License-Identifier: AGPL-3.0-or-later
// Mouse, pen or finger on an image of a mount: it is dragged to another place, or moved within its slot. After the Windows app
// (ControlImageDisplay.cs, panelMain_MouseDown and panelMain_MouseUp).
import { type PointerEvent, type RefObject, useEffect, useRef, useState } from "react";
import type { Point } from "../../ui/image-viewer/geometry";

/** Movement that is still a click or a tap, in CSS pixels. */
export const STILL = 5;

/** Where an image can be dropped: a slot, or null for the unmounted images. An element says it with `data-drop`. */
export type Target = number | null;
export const dropAt = (target: Target) => ({ "data-drop": target ?? "" });

/** What is at a point of the window. Undefined: no such place. */
export function targetAt({ x, y }: Point, around: Element = document.body): Target | undefined {
  const element = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop]");
  if (!element || !around.contains(element)) return undefined;
  return element.dataset.drop ? Number(element.dataset.drop) : null;
}

export interface Drag {
  docNum: number;
  /** Of the pointer, in the window. */
  at: Point;
  over: Target | undefined;
  /** What moves along: the picture as it lies in its slot, and how large it is there. */
  picture: Node | null;
  size: { width: number; height: number };
}

export interface Dragging {
  /** Moves the image in its slot, and doesn't take it out. */
  isAdjusting: boolean;
  /** Why this image stays where it is. */
  whyNot: (docNum: number) => string | undefined;
  onBlocked: (why: string) => void;
  onDrop: (docNum: number, to: Target) => void;
  /** So much further to the right and down, in the mount's pixels. */
  onAdjust: (docNum: number, by: Point) => void;
  onAdjusted: () => void;
}

export function useDragging(around: RefObject<HTMLElement | null>, dragging: Dragging | undefined) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const now = useRef<{ pointer: number; docNum: number; from: Point; last: Point; is: "still" | "moving" | "no" }>(
    undefined,
  );
  /** The click that the browser reports after a drag chooses nothing. */
  const isClick = useRef(true);

  useEffect(() => {
    if (!drag) return;
    const stop = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (now.current) now.current.is = "no";
      setDrag(null);
    };
    window.addEventListener("keydown", stop, true);
    return () => window.removeEventListener("keydown", stop, true);
  }, [drag]);

  const placeAt = (at: Point) => (around.current ? targetAt(at, around.current) : undefined);

  /** `slotWidth`: in the mount's pixels, for an image in a slot. */
  const eventsOf = (docNum: number, slotWidth: number | null) => ({
    onPointerDown(event: PointerEvent<HTMLElement>) {
      isClick.current = true;
      if (!dragging || event.button !== 0 || !event.isPrimary) return;
      const at = { x: event.clientX, y: event.clientY };
      now.current = { pointer: event.pointerId, docNum, from: at, last: at, is: "still" };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const one = now.current;
      if (!dragging || one?.pointer !== event.pointerId || one.docNum !== docNum || one.is === "no") return;
      const at = { x: event.clientX, y: event.clientY };
      const element = event.currentTarget;
      const isAdjusting = dragging.isAdjusting && slotWidth !== null;
      if (one.is === "still") {
        if (Math.hypot(at.x - one.from.x, at.y - one.from.y) <= STILL) return;
        isClick.current = false;
        const why = dragging.whyNot(docNum);
        one.is = why === undefined ? "moving" : "no";
        if (why !== undefined) return dragging.onBlocked(why);
      }
      const box = element.getBoundingClientRect();
      if (isAdjusting) {
        const scale = box.width > 0 ? slotWidth / box.width : 1;
        dragging.onAdjust(docNum, { x: (at.x - one.last.x) * scale, y: (at.y - one.last.y) * scale });
        one.last = at;
        return;
      }
      setDrag((before) => ({
        docNum,
        at,
        over: placeAt(at),
        picture: before?.picture ?? element.querySelector("svg")?.cloneNode(true) ?? null,
        size: before?.size ?? { width: box.width, height: box.height },
      }));
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const one = now.current;
      if (one?.pointer !== event.pointerId) return;
      now.current = undefined;
      setDrag(null);
      if (!dragging || one.is !== "moving") return;
      if (dragging.isAdjusting && slotWidth !== null) return dragging.onAdjusted();
      const to = placeAt({ x: event.clientX, y: event.clientY });
      if (to !== undefined) dragging.onDrop(docNum, to);
    },
    onPointerCancel() {
      const wasMoving = now.current?.is === "moving";
      now.current = undefined;
      setDrag(null);
      // What moved within its slot is where it shows.
      if (wasMoving && dragging?.isAdjusting && slotWidth !== null) dragging.onAdjusted();
    },
  });
  return { drag, eventsOf, isClick };
}
