// SPDX-License-Identifier: AGPL-3.0-or-later
// Adjustment on the page Account: for what is selected, or else for the patient. Several, or Add Multiple, open the list of several.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { blockedText } from "../../../ui/Button";
import { screensOf } from "../claims/saves";
import type { Entry } from "../entry-words";
import { NewAdjustment } from "./Adjustment";
import { ManyAdjustments } from "./ManyAdjustments";

/** One procedure: an adjustment on it. Nothing: one of the patient. Several, or `isMany`: the list of several. */
export function useAdjust(
  PatNum: number,
  who: string,
): (entries: readonly Entry[], how?: { isMany?: boolean }) => void {
  const memory = useQueryClient();
  const tell = useTell();
  const { open, close } = useSidePanel();
  const { missing } = useRights();
  return useCallback(
    (entries, { isMany = false } = {}) => {
      const procedures = entries.flatMap((one) =>
        one.Procedure ? [{ ...one.Procedure, PatNum: one.PatNum, day: one.Date }] : [],
      );
      if (procedures.length < entries.length) return tell({ kind: "info", text: "You can only select procedures." });
      if (procedures.length > 1 || isMany) {
        const ProcNums = [...new Set(procedures.map((one) => one.ProcNum))];
        const screens = () => screensOf(memory, "getAccountModule");
        void open(<ManyAdjustments {...{ PatNum, who, ProcNums, screens }} onClose={close} />, {
          name: `adjustments ${PatNum} ${ProcNums.join(",")}`,
        });
        return;
      }
      const [one] = procedures;
      const why = one && blockedText(missing("ProcCompleteAddAdj", { day: one.day ?? undefined }));
      if (why) return tell({ kind: "info", text: `Adjustment: ${why}` });
      const given = { PatNum: one?.PatNum ?? PatNum, asksSource: true, ...(one && { ProcNum: one.ProcNum }) };
      const name = `adjustment ${JSON.stringify(given)}`;
      void open(<NewAdjustment given={given} onClose={close} />, { name });
    },
    [PatNum, who, tell, open, close, missing, memory],
  );
}
