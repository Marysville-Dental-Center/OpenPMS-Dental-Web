// SPDX-License-Identifier: AGPL-3.0-or-later
// Takes things away, step by step, until what is left fits into its box. For what may not be cut off: nobody sees that a word is missing.
import { type RefObject, useLayoutEffect, useRef, useState } from "react";

/** `what`: with something else in the box, or another size of it, one begins again with all. */
export function useRoom(last: number, what: string): { step: number; box: RefObject<HTMLDivElement | null> } {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState("");
  const name = `${what} ${size}`;
  const [found, setFound] = useState({ name, step: 0 });
  const step = found.name === name ? found.step : 0;
  useLayoutEffect(() => {
    const element = box.current;
    if (!element || step >= last) return;
    const isOver = element.scrollHeight > element.clientHeight + 1 || element.scrollWidth > element.clientWidth + 1;
    if (isOver) setFound({ name, step: step + 1 });
  }, [name, step, last]);
  useLayoutEffect(() => {
    // The box around it: its own size changes with what is taken away.
    const around = box.current?.parentElement?.parentElement;
    if (!around) return;
    const observer = new ResizeObserver(() => setSize(`${around.clientWidth} ${around.clientHeight}`));
    observer.observe(around);
    return () => observer.disconnect();
  }, []);
  return { step, box };
}
