// SPDX-License-Identifier: AGPL-3.0-or-later
// A task as any page opens it: one by its number, or a new one, for a patient or for somebody in the practice.
import type { PanelProps } from "../../../app/panels";
import { NewTask } from "../NewTask";
import { TaskPanel } from "../TaskPanel";

export default function Task({ inputs, onClose }: PanelProps<"task">) {
  if ("TaskNum" in inputs) return <TaskPanel TaskNum={inputs.TaskNum} onClose={onClose} />;
  const start = { list: undefined, isRepeating: false, isReminder: false, patient: inputs.PatNum };
  return <NewTask start={start} onClose={onClose} />;
}
