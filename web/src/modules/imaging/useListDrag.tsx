// SPDX-License-Identifier: AGPL-3.0-or-later
// An image of the list or of the strip is dragged into the mount that is open. After the Windows app's ControlImages.MountDrop.cs.
import { type MouseEvent, type PointerEvent, type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { fileKindOf, type ImageRow, keyOf } from "./answers";
import styles from "./MountLayout.module.css";
import { STILL, type Target, targetAt } from "./useDragging";

/** What the open mount does with an image of the list. */
export interface Receiver {
  /** What will happen, or why it can't be. Null: there is no such place. */
  willDo: (row: ImageRow, to: Target) => { words: string; isBlocked: boolean } | null;
  put: (row: ImageRow, to: Target) => void;
}

/** What lies in a slot: an image, a photo or a scanned page, and no mount and no other file (MountRegroup.cs, GetDropRefusal). */
export const fitsInSlot = (row: ImageRow): boolean =>
  row.MountNum === undefined &&
  (row.ImgType === "Radiograph" || row.ImgType === "Photo" || row.ImgType === "Document") &&
  fileKindOf(row) === "picture";

export interface DragEvents {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  onPointerCancel: () => void;
  onClickCapture: (event: MouseEvent) => void;
}

/** `over`: for the mount, which shows where it would go. */
export function useListDrag(receiver: RefObject<Receiver | null>): {
  over: Target | undefined;
  isDragging: boolean;
  ghost: ReactNode;
  eventsOf: (row: ImageRow) => DragEvents;
} {
  const [drag, setDrag] = useState<{ row: ImageRow; over: Target | undefined; x: number; y: number } | null>(null);
  const now = useRef<{ pointer: number; row: ImageRow; x: number; y: number; is: "still" | "moving" | "no" }>(
    undefined,
  );
  const ghost = useRef<HTMLDivElement>(null);
  /** The click that the browser reports after a drag chooses nothing, or the mount would go. */
  const wasDragged = useRef(false);

  const isDragging = drag !== null;
  useEffect(() => {
    if (!isDragging) return;
    const stop = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (now.current) now.current.is = "no";
      setDrag(null);
    };
    window.addEventListener("keydown", stop, true);
    return () => window.removeEventListener("keydown", stop, true);
  }, [isDragging]);

  const eventsOf = (row: ImageRow) => ({
    onPointerDown(event: PointerEvent<HTMLElement>) {
      wasDragged.current = false;
      // A finger goes along the list. It has the slot's menu.
      if (event.button !== 0 || !event.isPrimary || event.pointerType === "touch") return;
      if (!receiver.current || !fitsInSlot(row)) return;
      now.current = { pointer: event.pointerId, row, x: event.clientX, y: event.clientY, is: "still" };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const one = now.current;
      const [x, y] = [event.clientX, event.clientY];
      if (one?.pointer !== event.pointerId || keyOf(one.row) !== keyOf(row) || one.is === "no") return;
      if (one.is === "still") {
        if (Math.hypot(x - one.x, y - one.y) <= STILL) return;
        one.is = "moving";
        wasDragged.current = true;
      }
      const over = targetAt({ x, y });
      // The page is drawn anew only when it comes over another place.
      if (ghost.current) Object.assign(ghost.current.style, { left: `${x}px`, top: `${y}px` });
      setDrag((before) => (before && before.over === over ? before : { row, over, x, y }));
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const one = now.current;
      if (one?.pointer !== event.pointerId) return;
      now.current = undefined;
      setDrag(null);
      const to = one.is === "moving" ? targetAt({ x: event.clientX, y: event.clientY }) : undefined;
      if (to !== undefined) receiver.current?.put(row, to);
    },
    onPointerCancel() {
      now.current = undefined;
      setDrag(null);
    },
    onClickCapture(event: MouseEvent) {
      if (!wasDragged.current) return;
      wasDragged.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  });
  const words = drag && drag.over !== undefined ? receiver.current?.willDo(drag.row, drag.over) : null;
  return {
    over: drag?.over,
    isDragging,
    eventsOf,
    ghost: drag && (
      <div ref={ghost} className={styles.ghost} style={{ left: drag.x, top: drag.y }}>
        <span>{drag.row.Description || "Image"}</span>
        {words && <span data-blocked={words.isBlocked}>{words.words}</span>}
      </div>
    ),
  };
}
