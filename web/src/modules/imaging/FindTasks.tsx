// SPDX-License-Identifier: AGPL-3.0-or-later
// Find Tasks: the tasks that have a document attached. After ControlImageDisplay.cs (ToolBarTasks_Click), which opens the task search with them.
import { ask } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useInPractice } from "../../app/clock";
import { useSidePanel } from "../../app/panel";
import { useOpenPanel } from "../../app/panels";
import { troubleOf } from "../../app/problems";
import { Button } from "../../ui/Button";
import { useIsCovered } from "../../ui/covered";
import { shortDate } from "../../ui/dates";
import { Mark } from "../../ui/Mark";
import { Panel } from "../../ui/Panel";
import { Empty, Failed, Loading } from "../../ui/States";
import styles from "./FindTasks.module.css";
import { useLoaded } from "./useLoaded";

async function tasksOf(DocNum: number, signal: AbortSignal): Promise<readonly Schemas["TaskSearchRow"][]> {
  const { data } = await ask("listTaskAttachments", { Query: { DocNum } }, { signal });
  const TaskNums = [...new Set(data.Items.flatMap(({ TaskNum }) => TaskNum || []))];
  if (TaskNums.length === 0) return [];
  return (await ask("searchTasks", { Body: { TaskNums, IncludeDone: true } }, { signal })).data.Items;
}

export function useFindTasks(): (docNum: number, name: string) => void {
  const { open } = useSidePanel();
  return (docNum, name) =>
    void open(<FindTasks docNum={docNum} name={name} />, { name: `tasks of document ${docNum}` });
}

function FindTasks({ docNum, name }: { docNum: number; name: string }) {
  const { close } = useSidePanel();
  const openPanel = useOpenPanel();
  const inPractice = useInPractice();
  const dayOf = (at: string | null | undefined) => (at ? shortDate(inPractice(at).day) : "");
  // Once more when one comes back from a task, which may be done or gone by then.
  const tasks = useLoaded((signal) => tasksOf(docNum, signal), useIsCovered() ? "below" : "", { keepsLast: true });
  const trouble = tasks.is === "failed" ? troubleOf(tasks.error) : null;
  return (
    <Panel title="Find Tasks" about={`Tasks with ${name} attached`} onClose={close}>
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={tasks.again}>
          <p>{trouble.text}</p>
        </Failed>
      ) : tasks.is !== "here" ? (
        <Loading />
      ) : tasks.value.length === 0 ? (
        <Empty title="No task has it attached" />
      ) : (
        <ul className={styles.tasks}>
          {tasks.value.map(({ TaskNum, Descript, TaskListPath, TaskStatus, DateTimeOriginal, DateTimeEntry }) => (
            <li key={TaskNum}>
              <Button kind="link" onPress={() => void openPanel("task", { TaskNum }, { comesBack: true })}>
                {Descript.trim() || "A task without words"}
              </Button>
              <p>
                {[TaskListPath || "In no list", dayOf(DateTimeOriginal ?? DateTimeEntry)].filter(Boolean).join(" · ")}{" "}
                {TaskStatus === "Done" && <Mark kind="good">Done</Mark>}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
