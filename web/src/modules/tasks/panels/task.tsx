// SPDX-License-Identifier: AGPL-3.0-or-later
// A task as any page opens it: one by its number, or a new one, for a patient, for one of their appointments, or for somebody in the practice.
import { useState } from "react";
import { useApi } from "../../../app/data";
import type { PanelProps } from "../../../app/panels";
import { troubleOf } from "../../../app/problems";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import { AppointmentTasks, inputsFor } from "../AppointmentTasks";
import { NewTask, type Start } from "../NewTask";
import { stepFor } from "../ofAppointment";
import { TaskPanel } from "../TaskPanel";
import { allowsMultiple, usePractice } from "../use";

export default function Task({ inputs, onClose }: PanelProps<"task">) {
  if ("TaskNum" in inputs) return <TaskPanel TaskNum={inputs.TaskNum} onClose={onClose} />;
  const start: Start = {
    list: undefined,
    isRepeating: false,
    isReminder: false,
    patient: inputs.PatNum,
    appointment: inputs.AptNum,
    text: inputs.Descript,
  };
  return inputs.AptNum ? (
    <OfAppointment AptNum={inputs.AptNum} start={start} onClose={onClose} />
  ) : (
    <NewTask start={start} onMade={inputs.onMade} onClose={onClose} />
  );
}

/** As the button Task of Edit Appointment: a new one, the one that is open, or a list to choose from (ApptTasks.cs). */
function OfAppointment({ AptNum, start, onClose }: { AptNum: number; start: Start; onClose: () => void }) {
  const { lists, error } = usePractice();
  const mayHaveMore = lists !== undefined && allowsMultiple(lists);
  const tasks = useApi("getTaskView", inputsFor(AptNum), { isOn: lists !== undefined && !mayHaveMore });
  const rows = mayHaveMore ? [] : tasks.data?.data.Tasks;
  const fault = error ?? tasks.error;
  if (!rows) {
    const trouble = fault ? troubleOf(fault) : null;
    return (
      <Panel title="Tasks of the appointment" onClose={onClose}>
        {trouble ? (
          // Without knowing what is there a second task could begin.
          <Failed title={trouble.title} request={trouble.request} onRetry={() => void tasks.refetch()}>
            <p>{trouble.text}</p>
          </Failed>
        ) : (
          <Loading />
        )}
      </Panel>
    );
  }
  return <Chosen first={stepFor(rows, mayHaveMore)} {...{ AptNum, start, onClose }} />;
}

/** What was there when it was opened decides, so that a task that somebody files meanwhile takes nothing away. */
function Chosen({
  first,
  AptNum,
  start,
  onClose,
}: {
  first: ReturnType<typeof stepFor>;
  AptNum: number;
  start: Start;
  onClose: () => void;
}) {
  const [step] = useState(first);
  if (step.kind === "new") return <NewTask start={start} onClose={onClose} />;
  if (step.kind === "open") return <TaskPanel TaskNum={step.number} onClose={onClose} />;
  return (
    <Panel title="Tasks of the appointment" onClose={onClose}>
      <AppointmentTasks AptNum={AptNum} />
    </Panel>
  );
}
