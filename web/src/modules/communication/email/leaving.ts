// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef } from "react";

/**
 * Closes the panel, once, and only while it is there: an answer may come when somebody has left it, and by then another panel can be open in its
 * place. `isHere` says whether what became of it can still be said in the panel.
 */
export function useLeaving(onClose: () => void): { close: () => void; isHere: () => boolean } {
  const state = useRef<"here" | "closed" | "gone">("here");
  useEffect(() => {
    state.current = "here";
    return () => {
      state.current = "gone";
    };
  }, []);
  return {
    close: () => {
      if (state.current !== "here") return;
      state.current = "closed";
      onClose();
    },
    isHere: () => state.current === "here",
  };
}
