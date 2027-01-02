// SPDX-License-Identifier: AGPL-3.0-or-later
// A panel that opens beside the page makes it narrower, and what stands above the notes then higher. The notes stay where one was reading them.
import { type RefObject, useEffect, useRef, useState } from "react";
import { usualLetters } from "../../ui/grid/arrange";

export function useStays(): RefObject<HTMLElement | null> {
  const part = useRef<HTMLElement>(null);
  useEffect(() => {
    const own = part.current;
    const scroller = own?.parentElement;
    if (!own || !scroller) return;
    const placeNow = () => own.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    let place = placeNow();
    let width = scroller.clientWidth;
    const look = () => {
      // The page scrolls by itself when it gets lower; that is no step of the person.
      if (scroller.clientWidth === width) place = placeNow();
    };
    const observer = new ResizeObserver(() => {
      if (scroller.clientWidth === width) return;
      width = scroller.clientWidth;
      // At its top the page stays there: what stands above the notes then, the patient's alerts too, is seen whole.
      const isRead = scroller.scrollTop > 0 && place < scroller.clientHeight / 2;
      if (isRead) scroller.scrollTop += placeNow() - place;
      else place = placeNow();
    });
    observer.observe(scroller);
    scroller.addEventListener("scroll", look, { passive: true });
    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", look);
    };
  }, []);
  return part;
}

/** In pixels at the usual text size: below it the views don't stand beside dates, boxes and search. */
const wide = 1120;

/** Whether a part of the page has little width, in a small window or beside a panel. */
export function useNarrow(part: RefObject<HTMLElement | null>): boolean {
  const [isNarrow, setNarrow] = useState(false);
  useEffect(() => {
    const own = part.current;
    if (!own) return;
    const observer = new ResizeObserver(() => {
      const letters = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
      setNarrow(own.clientWidth > 0 && own.clientWidth < wide * letters);
    });
    observer.observe(own);
    return () => observer.disconnect();
  }, [part]);
  return isNarrow;
}

/** How wide the list in a part of the page is, in pixels at the usual text size of a list. 0: not known yet. In steps, so that a few pixels draw nothing anew. */
export function useListWidth(part: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const own = part.current;
    if (!own) return;
    const observer = new ResizeObserver(() => {
      if (own.clientWidth === 0) return;
      const list = own.querySelector("[role=treegrid]") ?? own;
      const letters = Number.parseFloat(getComputedStyle(list).fontSize) || usualLetters;
      setWidth(Math.floor((own.clientWidth * usualLetters) / letters / 8) * 8);
    });
    observer.observe(own);
    return () => observer.disconnect();
  }, [part]);
  return width;
}
