// SPDX-License-Identifier: AGPL-3.0-or-later
// Work that stands in the panel beside the page and isn't done yet, such as files on their way. Other panels may open over it and it comes back; it
// is left when the page goes, or when another panel takes its place.
import { useRouter } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useSidePanel } from "../../app/panel";

export interface Beside {
  /** One of its own panels is open. */
  isShown: boolean;
  /** Another panel opens over it, and its own comes back after that. */
  goesAside: boolean;
  /** Somebody goes away from it. */
  leave: () => void;
}

/** In the page: hears when somebody leaves it. */
export function useBeside(item: Beside | null): void {
  const router = useRouter();
  const { panel } = useSidePanel();
  /** The panel that stands in its place for a while. Null is no panel at all, and then it is left. */
  const aside = useRef<unknown>(undefined);
  useEffect(() => {
    if (!item || item.isShown) return;
    if (item.goesAside) {
      item.goesAside = false;
      aside.current = panel;
    } else if (panel !== aside.current) item.leave();
  }, [panel, item]);

  // Another page, or another patient. When the page is drawn anew at the same address nobody has left.
  const now = useRef(item);
  now.current = item;
  const path = useRef(router.history.location.pathname);
  useEffect(
    () => () => {
      if (router.history.location.pathname !== path.current) now.current?.leave();
    },
    [router],
  );
}

/** In each of its panels. */
export function useIsShown(item: Beside | undefined): void {
  useLayoutEffect(() => {
    if (!item) return;
    item.isShown = true;
    return () => {
      item.isShown = false;
    };
  }, [item]);
}
