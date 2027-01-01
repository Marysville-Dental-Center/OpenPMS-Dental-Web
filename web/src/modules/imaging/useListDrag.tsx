// SPDX-License-Identifier: AGPL-3.0-or-later
// An item of the list or of the strip is dragged into the mount that is open, or to another category of the list. After the Windows app
// (ControlImages.MountDrop.cs; ImageSelector.xaml.cs and ControlImages.cs, imageSelector_DraggedToCategory).
import { type MouseEvent, type PointerEvent, type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { fileKindOf, type ImageRow } from "./answers";
import type { FreeSlot } from "./changes/mounts";
import styles from "./MountLayout.module.css";
import { STILL, type Target, targetAt } from "./useDragging";

/** What the open mount does with an image of the list. */
export interface Receiver {
  /** What will happen, or why it can't be. Null: there is no such place. */
  willDo: (row: ImageRow, to: Target) => { words: string; isBlocked: boolean } | null;
  put: (row: ImageRow, to: Target) => void;
  /** Where files go that are brought in: the free slots, from that one on, or from the chosen one. */
  free: (from?: Target) => MountPlace;
  choose: (slot: number) => void;
}

/** A mount as the goal of files. */
export interface MountPlace {
  mountNum: number;
  name: string;
  category: number;
  slots: readonly FreeSlot[];
  /** The first of them is the one that somebody has chosen. */
  isChosen: boolean;
}

/** What lies in a slot: an image, a photo or a scanned page, and no mount and no other file (MountRegroup.cs, GetDropRefusal). */
export const fitsInSlot = (row: ImageRow): boolean =>
  row.MountNum === undefined &&
  (row.ImgType === "Radiograph" || row.ImgType === "Photo" || row.ImgType === "Document") &&
  fileKindOf(row) === "picture";

export interface DragEvents {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onClickCapture: (event: MouseEvent) => void;
}

/** What the list does with an item that is dropped on a category. */
export interface Filing {
  /** As `Receiver`. Null: nothing would change. */
  willFile: (row: ImageRow, category: number) => { words: string; isBlocked: boolean } | null;
  file: (row: ImageRow, category: number) => void;
}

/** A line of the list, by the category to which it belongs. */
export const categoryAt = (number: number) => ({ "data-category": number });

/** A place in the mount, or a category. */
type Goal = { slot: Target } | { category: number };
function goalAt(x: number, y: number): Goal | undefined {
  const slot = targetAt({ x, y });
  if (slot !== undefined) return { slot };
  const line = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-category]");
  return line ? { category: Number(line.dataset.category) } : undefined;
}
/** So near the upper or lower edge of the list it goes along, in CSS pixels, and so far each time. */
const EDGE = 28;
const STEP = 8;
function scrollAt(x: number, y: number) {
  const list = document.elementFromPoint(x, y)?.closest("[role=tree]");
  if (!list) return;
  const { top, bottom } = list.getBoundingClientRect();
  if (y - top < EDGE) list.scrollTop -= STEP;
  else if (bottom - y < EDGE) list.scrollTop += STEP;
}
const isSame = (one: Goal | undefined, other: Goal | undefined) => JSON.stringify(one) === JSON.stringify(other);

/** `over`: for the mount, which shows where it would go. `category`: for the list. `isIncoming`: the mount could take it. */
export function useListDrag(
  receiver: RefObject<Receiver | null>,
  filing: Filing,
): {
  over: Target | undefined;
  category: number | undefined;
  isIncoming: boolean;
  ghost: ReactNode;
  eventsOf: (row: ImageRow) => DragEvents;
} {
  const [drag, setDrag] = useState<{ row: ImageRow; over: Goal | undefined; x: number; y: number } | null>(null);
  const ghost = useRef<HTMLDivElement>(null);
  /** The click that the browser reports after a drag chooses nothing, or the mount would go. */
  const wasDragged = useRef(false);
  const end = useRef(() => {});
  const latest = useRef(filing);
  latest.current = filing;
  useEffect(() => () => end.current(), []);

  const willDo = (row: ImageRow, goal: Goal | undefined) => {
    if (!goal) return null;
    if ("category" in goal) return latest.current.willFile(row, goal.category);
    return fitsInSlot(row) ? (receiver.current?.willDo(row, goal.slot) ?? null) : null;
  };

  /** The window hears the rest: the list takes a line away that is scrolled out of view, also while it is dragged. */
  const begin = (row: ImageRow, pointer: number, from: { x: number; y: number }) => {
    end.current();
    const heard = new AbortController();
    const options = { capture: true, signal: heard.signal };
    let isMoving = false;
    const at = { ...from };
    const show = () => {
      const over = goalAt(at.x, at.y);
      // The page is drawn anew only when it comes over another place.
      if (ghost.current) Object.assign(ghost.current.style, { left: `${at.x}px`, top: `${at.y}px` });
      setDrag((before) => (before && isSame(before.over, over) ? before : { row, over, ...at }));
    };
    const along = setInterval(() => {
      if (!isMoving) return;
      scrollAt(at.x, at.y);
      show();
    }, 20);
    end.current = () => {
      heard.abort();
      clearInterval(along);
      setDrag(null);
    };
    const move = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== pointer) return;
      const [x, y] = [event.clientX, event.clientY];
      if (!isMoving) {
        if (Math.hypot(x - from.x, y - from.y) <= STILL) return;
        isMoving = true;
        wasDragged.current = true;
      }
      Object.assign(at, { x, y });
      show();
    };
    const up = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== pointer) return;
      end.current();
      const goal = isMoving ? goalAt(event.clientX, event.clientY) : undefined;
      if (!goal || !willDo(row, goal)) return;
      if ("category" in goal) latest.current.file(row, goal.category);
      else receiver.current?.put(row, goal.slot);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !isMoving) return;
      event.preventDefault();
      event.stopPropagation();
      end.current();
    };
    window.addEventListener("pointermove", move, options);
    window.addEventListener("pointerup", up, options);
    window.addEventListener("pointercancel", (event) => event.pointerId === pointer && end.current(), options);
    window.addEventListener("keydown", key, options);
  };

  const eventsOf = (row: ImageRow) => ({
    onPointerDown(event: PointerEvent<HTMLElement>) {
      wasDragged.current = false;
      // A finger goes along the list. It has the slot's menu, and "Info" for the category. With Ctrl or Shift one chooses several.
      if (event.button !== 0 || !event.isPrimary || event.pointerType === "touch") return;
      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      begin(row, event.pointerId, { x: event.clientX, y: event.clientY });
    },
    onClickCapture(event: MouseEvent) {
      if (!wasDragged.current) return;
      wasDragged.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  });
  const words = drag && willDo(drag.row, drag.over);
  const isIncoming = drag !== null && fitsInSlot(drag.row);
  return {
    over: isIncoming && drag.over && "slot" in drag.over ? drag.over.slot : undefined,
    category: words && drag?.over && "category" in drag.over ? drag.over.category : undefined,
    isIncoming,
    eventsOf,
    ghost: drag && (
      <div ref={ghost} className={styles.ghost} style={{ left: drag.x, top: drag.y }}>
        <span>{drag.row.Description || "Image"}</span>
        {words && <span data-blocked={words.isBlocked}>{words.words}</span>}
      </div>
    ),
  };
}
