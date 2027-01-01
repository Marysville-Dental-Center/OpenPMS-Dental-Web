// SPDX-License-Identifier: AGPL-3.0-or-later
// What saves by itself when one leaves it can't do so when the browser closes: no answer would be heard any more.
import { useEffect, useRef } from "react";

/** While something typed isn't saved the browser asks before it closes the page, and it goes out meanwhile. */
export function useClosing(isWaiting: () => boolean, save: () => void): void {
  const now = useRef({ isWaiting, save });
  now.current = { isWaiting, save };
  useEffect(() => {
    const onClosing = (event: BeforeUnloadEvent) => {
      if (!now.current.isWaiting()) return;
      event.preventDefault();
      now.current.save();
    };
    window.addEventListener("beforeunload", onClosing);
    return () => window.removeEventListener("beforeunload", onClosing);
  }, []);
}
