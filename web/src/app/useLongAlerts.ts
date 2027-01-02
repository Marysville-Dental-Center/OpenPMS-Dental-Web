// SPDX-License-Identifier: AGPL-3.0-or-later
// Alerts that take more than a third of the screen, as long ones do on a phone. They stand there whole as the page opens. Once it is scrolled, each
// keeps its first line, or the page would have no room to be read in; at its top they are whole again. A panel begins below them.
import { type RefObject, useCallback, useEffect, useState } from "react";

/** The foot of the alerts, in pixels from the top of the window: for a panel that lies over the page (Shell.module.css). */
const end = "--alerts-end";

export function useLongAlerts(box: RefObject<HTMLDivElement | null>, isAny: boolean) {
  const [isFolded, setFolded] = useState(false);
  useEffect(() => {
    const element = box.current;
    if (!element || !isAny) return;
    const look = (target: EventTarget | null) => {
      // What scrolls is the page with its title: the main part itself, or what a page has in its place. A list in it doesn't count.
      if (!(target instanceof HTMLElement) || !target.querySelector("h1") || !target.closest("main")) return;
      const height = element.scrollHeight;
      const isLong = height > window.innerHeight / 3;
      // Folded, the page is higher by what they gave up: it has to be long enough to be scrolled then too, or both would go to and fro.
      const isFar = target.scrollHeight - target.clientHeight > height + 40;
      setFolded((was) => (was ? target.scrollTop > 0 : isLong && isFar && target.scrollTop > 8));
    };
    // The header of a page that is scrolled is another one: that one begins as this one was.
    look(document.querySelector("main"));
    const onScroll = ({ target }: Event) => look(target);
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    const tell = () =>
      document.documentElement.style.setProperty(end, `${Math.ceil(element.getBoundingClientRect().bottom)}px`);
    tell();
    const observer = new ResizeObserver(tell);
    observer.observe(element);
    window.addEventListener("resize", tell);
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      observer.disconnect();
      window.removeEventListener("resize", tell);
      document.documentElement.style.removeProperty(end);
    };
  }, [box, isAny]);
  return { isFolded: isFolded && isAny, unfold: useCallback(() => setFolded(false), []) };
}
