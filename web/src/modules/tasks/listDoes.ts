// SPDX-License-Identifier: AGPL-3.0-or-later
// What is done to a task list from its menu: delete, archive, and following it.
import type { Operations } from "../../api/types";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { type Saved, type Screen, useSave } from "../../app/saving";
import { useAsk } from "../../ui/Dialog";
import type { TaskList } from "./answers";
import { ask, codeOf, isGone } from "./reading";

export function useListDoes(shown: readonly Screen[]) {
  const tell = useTell();
  const sure = useAsk();
  const erase = useSave("deleteTaskList");
  const put = useSave("archiveTaskList");
  const take = useSave("unarchiveTaskList");
  const follow = useSave("createTaskSubscription");
  const leave = useSave("deleteTaskSubscription");
  const screens: readonly Screen[] = [...shown, { name: "getTaskListTree", inputs: {} }];

  const say = (error: unknown) => {
    const { title, text } = troubleOf(error);
    tell({ kind: "danger", text: [title, text].filter(Boolean).join(". ") });
  };
  const end = <N extends keyof Operations>(saved: Saved<N>, text: string): boolean => {
    if (saved.ok) tell({ kind: "done", text });
    else say(saved.error);
    return saved.ok;
  };
  /** The tree gives no version with a list, so it is read before a save that needs it. */
  const versionOf = async (TaskListNum: number, etag: string | undefined): Promise<string | null> => {
    if (etag) return etag;
    const read = await ask("getTaskList", { Path: { TaskListNum } }).catch((error: unknown) => say(error));
    return read ? read.etag : null;
  };

  return {
    remove: async ({ TaskListNum = 0, Descript }: TaskList, known?: string): Promise<boolean> => {
      // Read before the question: what goes is the list that was asked about.
      const etag = await versionOf(TaskListNum, known);
      if (!etag) return false;
      if (!(await sure({ title: "Delete this empty list?", text: Descript, yes: "Delete", isDanger: true })))
        return false;
      const saved = await erase.save({ Path: { TaskListNum } }, { etag, screens });
      if (saved.ok) return end(saved, "The list is deleted.");
      const code = codeOf(saved.error);
      if (code === "in_use")
        tell({
          kind: "warning",
          text: `Not allowed to delete a list unless it's empty. ${troubleOf(saved.error).text}`.trim(),
        });
      else if (code === "is_inbox")
        tell({ kind: "warning", text: "Not allowed to delete task list because it is attached to a user inbox." });
      else say(saved.error);
      return false;
    },
    archive: async (TaskListNum: number, known?: string) => {
      const etag = await versionOf(TaskListNum, known);
      if (!etag) return;
      const isSure = await sure({
        title: "Archive this task list?",
        text: "Archiving a task list will remove all Subscribers, of the lists in it too.",
        yes: "Archive",
      });
      if (isSure) end(await put.save({ Path: { TaskListNum }, Body: {} }, { etag, screens }), "The list is archived.");
    },
    unarchive: async (TaskListNum: number, known?: string) => {
      const etag = await versionOf(TaskListNum, known);
      if (etag)
        end(await take.save({ Path: { TaskListNum }, Body: {} }, { etag, screens }), "The list is active again.");
    },
    subscribe: async (TaskListNum: number) => {
      const saved = await follow.save({ Body: { TaskListNum } }, { screens });
      if (!saved.ok && codeOf(saved.error) === "already_subscribed")
        tell({ kind: "info", text: "You follow this list already." });
      else end(saved, "You follow this list now.");
    },
    /** Whoever follows a list twice, as older programs let one do, doesn't follow it any more after this. */
    unsubscribe: async (TaskListNum: number, UserNum: number) => {
      const rows = await ask("listTaskSubscriptions", { Query: { UserNum, TaskListNum } }).catch((error: unknown) =>
        say(error),
      );
      if (!rows) return;
      for (const { TaskSubscriptionNum = 0 } of rows.data.Items) {
        const Path = { TaskSubscriptionNum };
        const read = await ask("getTaskSubscription", { Path }).catch((error: unknown) => {
          if (!isGone(error)) say(error);
        });
        if (!read) continue;
        const saved = await leave.save({ Path }, { etag: read.etag, screens });
        if (!saved.ok && !isGone(saved.error)) return say(saved.error);
      }
      tell({ kind: "done", text: "You don't follow this list any more." });
    },
  };
}
