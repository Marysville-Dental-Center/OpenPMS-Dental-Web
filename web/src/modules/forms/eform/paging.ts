// SPDX-License-Identifier: AGPL-3.0-or-later
// One page of a form at a time, for the staff and for a patient.
import { useEffect, useRef, useState } from "react";
import type { Fault, Page } from "./rules";

export function usePaging(pages: readonly Page[], prefix: string) {
  const [number, setNumber] = useState(1);
  const place = useRef<HTMLDivElement>(null);
  /** The field to which somebody is led, once its page is there. */
  const [wanted, setWanted] = useState<string | null>(null);
  // An answer can hide all of the page on which one is: then the nearest before it, or else the first.
  const at = Math.max(
    0,
    pages.findLastIndex((one) => one.number <= number),
  );
  const page = pages[at];
  useEffect(() => {
    if (wanted === null) return;
    setWanted(null);
    const field = document.getElementById(`${prefix}-${wanted}`);
    field?.scrollIntoView?.({ block: "center" });
    field?.querySelector<HTMLElement>("input, select, textarea, button")?.focus({ preventScroll: true });
  }, [wanted, prefix]);
  const go = (to: number) => {
    const next = pages[to];
    if (!next) return;
    setNumber(next.number);
    // Its beginning, also where the page before was long; and who hears the page is told.
    place.current?.scrollIntoView?.({ block: "start" });
    place.current?.focus({ preventScroll: true });
  };
  return {
    page,
    /** For the element around the page. */
    place,
    words: pages.length > 1 ? `Page ${at + 1} of ${pages.length}` : "",
    isFirst: at === 0,
    isLast: at >= pages.length - 1,
    back: () => go(at - 1),
    next: () => go(at + 1),
    lead: (fault: Fault) => {
      setNumber(fault.page);
      setWanted(fault.key);
    },
  };
}
