// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef, useState } from "react";

/** Calls `done` after so many milliseconds, but not while the mouse or the keyboard is in the element that gets these handlers. */
export function useWhile(milliseconds: number | null, done: () => void) {
  const [isHeld, setHeld] = useState(false);
  const last = useRef(done);
  last.current = done;
  useEffect(() => {
    if (milliseconds === null || isHeld) return;
    const timer = setTimeout(() => last.current(), milliseconds);
    return () => clearTimeout(timer);
  }, [milliseconds, isHeld]);
  return {
    onPointerEnter: () => setHeld(true),
    onPointerLeave: () => setHeld(false),
    onFocus: () => setHeld(true),
    onBlur: () => setHeld(false),
  };
}
