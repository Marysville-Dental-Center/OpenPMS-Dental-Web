// SPDX-License-Identifier: AGPL-3.0-or-later
// Before a step that can't be taken back: when the last good backup was. Who goes on without a recent one is entered in the audit trail
// (BackupBefore.cs).
import { useCallback } from "react";
import { ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useInPractice } from "../../../app/clock";
import { type Saved, useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import { momentText } from "../audit/columns";

/** `yes`: go on. `no`: somebody said no. Or what went wrong, so that nothing may begin. */
export type Decided = { is: "yes" } | { is: "no" } | { is: "failed"; error: unknown };

export function useBackupBefore(): (
  /** Nothing for a step that the audit trail has no words for: then it is only said when the last backup was. */
  Step: Schemas["SystemStepWithoutBackup"]["Step"] | null,
  question: { title: string; text: string; yes: string },
) => Promise<Decided> {
  const ask = useAsk();
  const inPractice = useInPractice();
  const { save } = useSave("logStepWithoutBackup");
  return useCallback(
    async (Step, { title, text, yes }) => {
      let status: Schemas["SystemBackupStatus"];
      try {
        status = (await read("getBackupStatus", {})).data;
      } catch (error) {
        return { is: "failed", error };
      }
      const { IsRecentEnough, LastGoodAt } = status;
      const last = LastGoodAt ? `Last good backup: ${momentText(LastGoodAt, inPractice)}.` : "No good backup is known.";
      const more = IsRecentEnough
        ? "What was entered since then is not in it."
        : Step
          ? "It is not recent. Going on without a new one is entered in the audit trail."
          : "It is not recent: make a new one first.";
      if (!(await ask({ title, text: `${text} ${last} ${more}`, yes, isDanger: true }))) return { is: "no" };
      if (IsRecentEnough || !Step) return { is: "yes" };
      const logged: Saved<"logStepWithoutBackup"> = await save({ Body: { Step } });
      return logged.ok ? { is: "yes" } : { is: "failed", error: logged.error };
    },
    [ask, inPractice, save],
  );
}
