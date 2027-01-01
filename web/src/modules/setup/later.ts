// SPDX-License-Identifier: AGPL-3.0-or-later
// What a page can be used without: it comes after the page, and is there for all that ask for it later.
import { useEffect, useState } from "react";

export interface Later<Thing extends object> {
  load: () => Promise<Thing>;
  /** Until it is there, and when it doesn't come. */
  now: Thing;
  isHere?: boolean;
}

export function useLater<Thing extends object>(later: Later<Thing>, isOn = true): Thing {
  const [now, setNow] = useState(later.now);
  useEffect(() => {
    if (!isOn || later.isHere) return setNow(later.now);
    let isOpen = true;
    const come = (thing: Thing) => {
      Object.assign(later, { now: thing, isHere: true });
      if (isOpen) setNow(thing);
    };
    later.load().then(come, () => {});
    return () => {
      isOpen = false;
    };
  }, [later, isOn]);
  return now;
}
