// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

/**
 * After what one did oneself: the list and the open prescription are read again at once, and don't wait for the event that tells it. When the
 * event came first, its read is joined, so that there is one.
 */
export function useReadAgain(): () => void {
  const memory = useQueryClient();
  return useCallback(() => {
    for (const name of ["listRxPats", "getRxPatEdit"])
      void memory.invalidateQueries({ queryKey: [name] }, { cancelRefetch: false });
  }, [memory]);
}
