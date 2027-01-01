// SPDX-License-Identifier: AGPL-3.0-or-later
// A task of the card To do is done with one click, and there is a way back.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import type { TaskToDo } from "./todo";

/** `finish(task)`. It says what was done, or why not. */
export function useFinish(): { finish: (task: TaskToDo) => Promise<void>; isSaving: boolean } {
  const memory = useQueryClient();
  const tell = useTell();
  const { save: finishTask, isSaving } = useSave("finishTask");
  const { save: reopenTask } = useSave("reopenTask");
  const finish = useCallback(
    async ({ TaskNum, title }: TaskToDo) => {
      const inputs = { Path: { TaskNum }, Body: {} };
      const again = () => void memory.invalidateQueries({ queryKey: ["listTasks"] });
      const failed = (error: unknown) => {
        const { title: what, text } = troubleOf(error);
        tell({ kind: "danger", text: `${title}: ${what}. ${text}` });
        // Somebody else may have been first.
        again();
      };
      const done = await finishTask(inputs);
      if (!done.ok) {
        failed(done.error);
        return;
      }
      again();
      const undo = async () => {
        const back = await reopenTask(inputs);
        if (!back.ok) {
          failed(back.error);
          return;
        }
        again();
        tell({ kind: "done", text: `${title}: open again` });
      };
      // With a repeating reminder the next one is there already, and taking this one back would leave both.
      const isRepeating = Boolean(done.data.NextTaskNum);
      tell({ kind: "done", text: `${title}: done`, ...(!isRepeating && { undo: () => void undo() }) });
    },
    [memory, tell, finishTask, reopenTask],
  );
  return { finish, isSaving };
}
