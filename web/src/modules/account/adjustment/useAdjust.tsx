// SPDX-License-Identifier: AGPL-3.0-or-later
// Adjustment on the page Account: for what is selected, or else for the patient.
import { useCallback } from "react";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { blockedText } from "../../../ui/Button";
import { later } from "../actions";
import type { Entry } from "../entry-words";
import { NewAdjustment } from "./Adjustment";

/** One procedure: an adjustment on it. Nothing: one of the patient. Several are one discount on all of them, which isn't here yet. */
export function useAdjust(PatNum: number): (entries: readonly Entry[]) => void {
  const tell = useTell();
  const { open, close } = useSidePanel();
  const { missing } = useRights();
  return useCallback(
    (entries) => {
      const procedures = entries.flatMap((one) =>
        one.Procedure ? [{ ...one.Procedure, PatNum: one.PatNum, day: one.Date }] : [],
      );
      if (procedures.length < entries.length) return tell({ kind: "info", text: "You can only select procedures." });
      if (procedures.length > 1) return tell({ kind: "info", text: `Add Multiple: ${later}` });
      const [one] = procedures;
      const why = one && blockedText(missing("ProcCompleteAddAdj", { day: one.day ?? undefined }));
      if (why) return tell({ kind: "info", text: `Adjustment: ${why}` });
      const given = { PatNum: one?.PatNum ?? PatNum, asksSource: true, ...(one && { ProcNum: one.ProcNum }) };
      const name = `adjustment ${JSON.stringify(given)}`;
      void open(<NewAdjustment given={given} onClose={close} />, { name });
    },
    [PatNum, tell, open, close, missing],
  );
}
