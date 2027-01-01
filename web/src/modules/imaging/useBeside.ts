// SPDX-License-Identifier: AGPL-3.0-or-later
// Work that stands in the panel beside the page and isn't done yet, such as files on their way. Other panels may open over it, and it stays below
// them; it is left when the page goes, or when another panel takes its place.
import { useRouter } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useSidePanel } from "../../app/panel";

export interface Beside {
  /** How many of its own panels are open. One that lies below another is. */
  panels: number;
  /** Somebody goes away from it. */
  leave: () => void;
}

/** In the page: hears when somebody leaves it. */
export function useBeside(item: Beside | null): void {
  const router = useRouter();
  const { panel } = useSidePanel();
  // biome-ignore lint/correctness/useExhaustiveDependencies: whenever another panel is there, or none
  useEffect(() => {
    if (item?.panels === 0) item.leave();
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
    item.panels += 1;
    return () => {
      item.panels -= 1;
    };
  }, [item]);
}
