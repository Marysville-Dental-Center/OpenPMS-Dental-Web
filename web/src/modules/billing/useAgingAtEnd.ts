// SPDX-License-Identifier: AGPL-3.0-or-later
// Where the practice has it so, the balances by age are made new for the patients of the payments entered here, once, when one leaves.
import { useCallback, useEffect, useRef } from "react";
import { ask } from "../../api/client";

/** `isOn`: the preference AgingCalculateOnBatchClaimReceipt. Call what it gives back with the patients whose payments were changed. */
export function useAgingAtEnd(isOn: boolean): (PatNums: readonly number[]) => void {
  const changed = useRef(new Set<number>());
  useEffect(
    () => () => {
      const PatNums = [...changed.current];
      changed.current = new Set();
      // Nobody is there any more to tell. What fails here is made good by the next run of the aging.
      if (isOn && PatNums.length > 0) ask("updateFamiliesAging", { Body: { PatNums } }).catch(() => {});
    },
    [isOn],
  );
  return useCallback((PatNums) => {
    for (const num of PatNums) changed.current.add(num);
  }, []);
}
