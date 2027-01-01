// SPDX-License-Identifier: AGPL-3.0-or-later
// How much of the header has room. What stands in it differs from practice to practice and by the minute: a clinic's name, dictations, the numbers at the
// ways. So it is measured, and gives way in steps, always in the same order; what goes stands in a menu beside it.
import { createContext, type RefObject, use, useCallback, useEffect, useLayoutEffect, useState } from "react";

export const room = {
  /** All of it. */
  whole: 0,
  /** The program's name is gone, the dictations are a picture with their number, and a clinic's name is shorter. */
  less: 1,
  /** New is its picture alone, and the later ways stand behind More. */
  little: 2,
  /** As on a phone: the clinic and the dictations stand in the person's menu. */
  least: 3,
  /** Large letters in a window just wider than a tablet held upright: of the ways only two stand beside More, and the patient's name there is shorter. */
  fewest: 4,
} as const;
export type Room = (typeof room)[keyof typeof room];

const Here = createContext<Room>(room.whole);
export const RoomProvider = Here.Provider;
export const useRoom = (): Room => use(Here);

/** Below this the search shows too little of its words, in pixels. */
const searchNeeds = 150;

/** `atLeast`: what the window's width says already. `again`: when this changes, everything may have room anew. */
export function useMeasuredRoom(top: RefObject<HTMLElement | null>, atLeast: Room, again: unknown): Room {
  const [step, setStep] = useState<Room>(room.whole);
  const [seen, setSeen] = useState(again);
  if (!Object.is(seen, again)) {
    setSeen(again);
    setStep(room.whole);
  }
  const now = Math.max(step, atLeast) as Room;
  const measure = useCallback(() => {
    const row = top.current;
    // Without a size, as in a test or in a window that nobody sees, it says nothing.
    if (!row?.clientWidth) return;
    const search = row.querySelector("[data-search]")?.clientWidth ?? searchNeeds;
    const isFull = row.scrollWidth > row.clientWidth || search < searchNeeds;
    if (isFull && now < room.fewest) setStep((now + 1) as Room);
  }, [top, now]);
  // Before anything shows, step by step until it fits.
  useLayoutEffect(measure, [measure]);
  useEffect(() => {
    const row = top.current;
    if (!row || typeof ResizeObserver === "undefined") return;
    let width = row.clientWidth;
    const watch = new ResizeObserver(() => {
      const isSame = row.clientWidth === width;
      width = row.clientWidth;
      // Another width: from the beginning, unless it stands there already.
      if (isSame || now === atLeast) measure();
      else setStep(room.whole);
    });
    watch.observe(row);
    for (const part of row.children) watch.observe(part);
    return () => watch.disconnect();
  }, [top, measure, now, atLeast]);
  return now;
}
