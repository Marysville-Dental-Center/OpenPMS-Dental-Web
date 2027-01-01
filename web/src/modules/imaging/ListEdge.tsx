// SPDX-License-Identifier: AGPL-3.0-or-later
// The edge between the list and the image: dragged, or moved with the arrow keys, it makes the list wider or narrower.
import { type KeyboardEvent, type PointerEvent, useEffect, useRef } from "react";
import styles from "./pages/images.module.css";

const LEAST = 160;
const MOST = 480;
/** As the page's style sheet has it, when nobody has chosen one. */
const USUAL = 264;
const STEP = 16;

export const withinWidth = (width: number): number => Math.round(Math.min(Math.max(width, LEAST), MOST));

export interface ListEdgeProps {
  /** The `id` of the list. */
  list: string;
  /** Null: as the page likes. */
  width: number | null;
  onWidth: (width: number) => void;
  /** It was let go, at this width. */
  onDone: (width: number) => void;
}

export function ListEdge({ list, width, onWidth, onDone }: ListEdgeProps) {
  const now = withinWidth(width ?? USUAL);
  const drag = useRef<{ x: number; from: number; to: number } | null>(null);
  const byKey = useRef<{ timer?: ReturnType<typeof setTimeout>; done?: () => void }>({});
  const finishKeys = () => {
    clearTimeout(byKey.current.timer);
    byKey.current.done?.();
    byKey.current = {};
  };
  const atEnd = useRef(finishKeys);
  atEnd.current = finishKeys;
  useEffect(() => () => atEnd.current(), []);

  const onKeyDown = (event: KeyboardEvent) => {
    const to = { ArrowLeft: now - STEP, ArrowRight: now + STEP, Home: LEAST, End: MOST }[event.key];
    if (to === undefined || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    const next = withinWidth(to);
    onWidth(next);
    clearTimeout(byKey.current.timer);
    byKey.current = { done: () => onDone(next), timer: setTimeout(finishKeys, 500) };
  };
  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, from: now, to: now };
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!drag.current) return;
    drag.current.to = withinWidth(drag.current.from + event.clientX - drag.current.x);
    onWidth(drag.current.to);
  };
  const onPointerUp = () => {
    const { current } = drag;
    drag.current = null;
    if (current && current.to !== current.from) onDone(current.to);
  };
  return (
    // biome-ignore lint/a11y/useSemanticElements: a line that can be moved is no <hr>
    <div
      role="separator"
      className={styles.edge}
      tabIndex={0}
      aria-label="Width of the list"
      aria-controls={list}
      aria-orientation="vertical"
      aria-valuemin={LEAST}
      aria-valuemax={MOST}
      aria-valuenow={now}
      onKeyDown={onKeyDown}
      onBlur={finishKeys}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    />
  );
}
