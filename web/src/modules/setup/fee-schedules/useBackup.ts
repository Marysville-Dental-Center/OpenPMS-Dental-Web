// SPDX-License-Identifier: AGPL-3.0-or-later
// Before a step that is hard to take back: when the last good backup was, and going on without one is entered in the audit trail
// (BackupBefore.cs).
import { useCallback } from "react";
import { ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import { useSaid } from "../asking";

const when = (at: string) => new Date(at).toLocaleString("en-US", { dateStyle: "short", timeStyle: "short" });

/** `if (await before("HideUnusedFeeSchedules", "Hide them?")) …` */
export function useBackupBefore(): (
  step: Schemas["SystemStepWithoutBackup"]["Step"],
  question: { title: string; text: string; yes: string },
) => Promise<boolean> {
  const ask = useAsk();
  const said = useSaid();
  const { save } = useSave("logStepWithoutBackup");
  return useCallback(
    async (Step, { title, text, yes }) => {
      let status: Schemas["SystemBackupStatus"];
      try {
        status = (await read("getBackupStatus", {}, {})).data;
      } catch (error) {
        return said({ ok: false, error });
      }
      const last = status.LastGoodAt ? `Last good backup: ${when(status.LastGoodAt)}.` : "No good backup is known.";
      if (status.IsRecentEnough)
        return ask({ title, text: `${text} ${last} What was entered since then is not in it.`, yes, isCareful: true });
      const without = "It is not recent. Go on without a new one? That is entered in the audit trail.";
      if (!(await ask({ title, text: `${text} ${last} ${without}`, yes, isDanger: true }))) return false;
      return said(await save({ Body: { Step } }));
    },
    [ask, said, save],
  );
}
