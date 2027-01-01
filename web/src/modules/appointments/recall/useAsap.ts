// SPDX-License-Identifier: AGPL-3.0-or-later
// Recalls off the ASAP list: their priority is normal again (FormASAP.RemoveRecalls_Click).
import { useQueryClient } from "@tanstack/react-query";
import { wordsFor } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import type { Due } from "./rows";

export function useAsap(): (rows: readonly Due[]) => Promise<void> {
  const memory = useQueryClient();
  const ask = useAsk();
  const tell = useTell();
  const { save } = useSave("updateRecall");
  return async (rows) => {
    const isOne = rows.length === 1;
    const isYes = await ask({
      title: isOne ? "Take it off the ASAP list?" : "Take them off the ASAP list?",
      text: "Change priority to normal for all selected recalls?",
      yes: "Take off",
    });
    if (!isYes) return;
    let count = 0;
    let trouble = "";
    // One after the other: each is a save of its own, and what was done stays done.
    for (const { RecallNum, ETag } of rows) {
      const saved = await save({ Path: { RecallNum }, Body: { Priority: "Normal" } }, { etag: ETag });
      if (!saved.ok) {
        trouble = wordsFor(saved.error);
        break;
      }
      count += 1;
    }
    void memory.invalidateQueries({ queryKey: ["listRecallList"] });
    const done = count === 1 ? "1 recall is off the ASAP list" : `${count} recalls are off the ASAP list`;
    if (trouble) tell({ kind: "danger", text: count > 0 ? `${done}. The others aren't: ${trouble}` : trouble });
    else tell({ kind: "done", text: isOne ? "Off the ASAP list" : done });
  };
}
