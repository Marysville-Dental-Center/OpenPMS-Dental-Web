// SPDX-License-Identifier: AGPL-3.0-or-later
// All tasks of an appointment, done ones too, the newest first (FormTasksForAppt.cs).
import { useApi } from "../../app/data";
import { useOpenPanel } from "../../app/panels";
import { troubleOf } from "../../app/problems";
import { Mark } from "../../ui/Mark";
import { LinkRow, Rows } from "../../ui/Rows";
import { Failed, Loading, Nothing } from "../../ui/States";
import { named } from "./names";
import { dayAndTime } from "./times";

export const inputsFor = (AptNum: number) => ({ Query: { Tab: "Appointment" as const, AptNum } });

export function AppointmentTasks({ AptNum }: { AptNum: number }) {
  const answer = useApi("getTaskView", inputsFor(AptNum));
  const openPanel = useOpenPanel();
  const rows = answer.data?.data.Tasks;
  if (!rows) {
    if (!answer.error) return <Loading />;
    const { title, text, request } = troubleOf(answer.error);
    return (
      <Failed title={title} request={request} onRetry={() => void answer.refetch()}>
        <p>{text}</p>
      </Failed>
    );
  }
  if (rows.length === 0) return <Nothing>No tasks for this appointment.</Nothing>;
  const references = answer.data?.data.References;
  return (
    <Rows label="Tasks of the appointment">
      {rows.map(({ Task, TaskListPath, NoteCount }) => {
        const number = Task.TaskNum ?? 0;
        const isDone = Task.TaskStatus === "Done";
        return (
          <LinkRow
            key={number}
            icon="tasks"
            title={named(Task.Descript ?? "", references, { isShort: true }).text}
            about={[
              TaskListPath.join(" / "),
              `Created ${dayAndTime(Task.DateTimeOriginal ?? Task.DateTimeEntry)}`,
              isDone && `Completed ${dayAndTime(Task.DateTimeFinished)}`,
              NoteCount > 0 && `${NoteCount} notes`,
            ]
              .filter(Boolean)
              .join(" · ")}
            aside={isDone && <Mark kind="good">Done</Mark>}
            onOpen={() => void openPanel("task", { TaskNum: number })}
          />
        );
      })}
    </Rows>
  );
}
