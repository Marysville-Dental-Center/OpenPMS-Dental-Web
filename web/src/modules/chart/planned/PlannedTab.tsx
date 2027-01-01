// SPDX-License-Identifier: AGPL-3.0-or-later
// The planned appointments, for looking.
import { useMemo } from "react";
import { useOpenPanel } from "../../app/panels";
import { Button } from "../../ui/Button";
import type { Day } from "../../ui/dates";
import { CheckField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import styles from "./Chart.module.css";
import { Later, laterEntry } from "./Later";
import type { Lists } from "./lists";
import { type PlannedLine, plannedLines } from "./planned";
import type { Chart } from "./rows";

const columns: readonly Column<PlannedLine>[] = [
  {
    id: "place",
    head: "#",
    width: 25,
    align: "center",
    text: (line) => String(line.place),
    sortBy: (line) => line.place,
  },
  { id: "minutes", head: "Min", width: 35, text: (line) => String(line.minutes), sortBy: (line) => line.minutes },
  { id: "procedures", head: "Procedures", width: 150, grow: 2, isWrapped: true, text: (line) => line.procedures },
  { id: "note", head: "Note", width: 90, grow: 2, isWrapped: true, text: (line) => line.planned.Note },
  { id: "scheduled", head: "DateSched", width: 84, text: (line) => line.scheduled, sortBy: (line) => line.day },
  { id: "release", head: "Scheduling", width: 110, grow: 1, isWrapped: true, text: (line) => line.release },
];
const rowKey = (line: PlannedLine) => line.planned.AptNum;
export function PlannedTab({
  chart,
  lists,
  today,
  showsCompleted,
  onShowCompleted,
}: {
  chart: Chart;
  lists: Lists;
  today: Day;
  showsCompleted: boolean;
  onShowCompleted: (shows: boolean) => void;
}) {
  const lines = useMemo(
    () => plannedLines(chart.PlannedAppts ?? [], showsCompleted, lists, today),
    [chart.PlannedAppts, showsCompleted, lists, today],
  );
  const openPanel = useOpenPanel();
  const open = ({ planned }: PlannedLine) => void openPanel("appointment", { AptNum: planned.AptNum });
  const isDone = chart.Family.Members.find((one) => one.PatNum === chart.PatNum)?.PlannedIsDone ?? false;
  return (
    <>
      <div className={styles.list}>
        <Grid
          label="Planned Appointments"
          rows={lines}
          columns={columns}
          rowKey={rowKey}
          onOpen={open}
          menu={([line]) => [
            { text: "Open...", onSelect: () => line && open(line) },
            ...["Schedule", "Scheduling", "Up", "Down", "Delete"].map((text) => laterEntry(text)),
          ]}
          startsCompact
          empty="No planned appointments."
        />
      </div>
      <div className={styles.row}>
        <Button icon="add" onPress={() => void openPanel("appointment", { PatNum: chart.PatNum, IsPlanned: true })}>
          Add
        </Button>
        <Later kind="plain">Pinboard</Later>
        <span className={styles.space} />
        <CheckField label="Show Completed" checked={showsCompleted} onChange={onShowCompleted} />
        <CheckField label="Done" checked={isDone} readOnly onChange={() => {}} />
      </div>
    </>
  );
}
