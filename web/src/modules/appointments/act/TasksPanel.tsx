// SPDX-License-Identifier: AGPL-3.0-or-later
// The tasks about one appointment, from its menu (FormTasksForAppt.cs).
import { Inside } from "../../../app/Inside";
import { useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { Button } from "../../../ui/Button";
import { Panel } from "../../../ui/Panel";
import { type Subject, whenText } from "./rules";

export function TasksPanel({ one }: { one: Subject }) {
  const { close } = useSidePanel();
  const openPanel = useOpenPanel();
  return (
    <Panel
      title="Appointment Tasks"
      about={`${one.name}, ${whenText(one)}`}
      onClose={close}
      buttons={
        <Button
          icon="add"
          onPress={() => void openPanel("task", { PatNum: one.PatNum, AptNum: one.AptNum }, { comesBack: true })}
        >
          Add Task
        </Button>
      }
    >
      <Inside id="appointment-tasks" AptNum={one.AptNum} />
    </Panel>
  );
}
