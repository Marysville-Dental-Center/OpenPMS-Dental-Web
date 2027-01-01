// SPDX-License-Identifier: AGPL-3.0-or-later
import { type ReactNode, type RefObject, useEffect, useRef } from "react";
import styles from "./Hint.module.css";
import { usePopover } from "./popover";

/**
 * More about one thing, below it: what has no room there. The page opens it when the mouse rests, on a tap, or from a menu; nothing may be
 * only here that one needs in order to work. Any key and a click elsewhere close it.
 */
export function Hint({
  at,
  isAsked,
  onEnter,
  onLeave,
  onClose,
  children,
}: {
  at: RefObject<HTMLElement | null>;
  /** Somebody opened it on purpose. Then Escape closes this and nothing else. */
  isAsked?: boolean;
  /** The mouse may go into it, to read on or to select text. */
  onEnter?: () => void;
  onLeave?: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const box = usePopover(at, onClose);
  const last = useRef({ isAsked, onClose });
  last.current = { isAsked, onClose };
  useEffect(() => {
    const close = (event: Event) => {
      if (event.type === "scroll" && box.current?.contains(event.target as Node)) return;
      if (last.current.isAsked && (event as KeyboardEvent).key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
      }
      last.current.onClose();
    };
    for (const name of ["keydown", "scroll"]) window.addEventListener(name, close, true);
    return () => {
      for (const name of ["keydown", "scroll"]) window.removeEventListener(name, close, true);
    };
  }, [box]);
  return (
    <div
      ref={box}
      popover="manual"
      role="status"
      className={styles.hint}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
    >
      {children}
    </div>
  );
}
