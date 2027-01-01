// SPDX-License-Identifier: AGPL-3.0-or-later
// The current treatment plans in place of the progress notes, with the procedures of those that are marked.
import { useMemo } from "react";
import { useOpenPanel } from "../../app/panels";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { Loading } from "../../ui/States";
import styles from "./Chart.module.css";
import { Later } from "./Later";
import type { Lists } from "./lists";
import { type Plan, type PlanLine, planLines } from "./plans";
import type { Line } from "./rows";

const planColumns: readonly Column<Plan>[] = [
  { id: "status", head: "Status", width: 62, text: (plan) => plan.TPStatus },
  { id: "heading", head: "Heading", width: 120, grow: 1, isWrapped: true, text: (plan) => plan.Heading },
  {
    id: "procs",
    head: "Procs",
    width: 50,
    align: "center",
    text: (plan) => String(plan.Rows.length),
    sortBy: (plan) => plan.Rows.length,
  },
];
const planKey = (plan: Plan) => plan.TreatPlanNum;

const columns: readonly Column<PlanLine>[] = [
  { id: "priority", head: "Priority", width: 76, text: (line) => line.priority },
  { id: "tooth", head: "Tth", width: 35, text: (line) => line.tooth },
  { id: "surfaces", head: "Surf", width: 50, text: (line) => line.surfaces },
  { id: "code", head: "Code", width: 60, text: (line) => line.code },
  { id: "description", head: "Description", width: 140, grow: 1, text: (line) => line.description },
];
const lineKey = (line: PlanLine) => line.key;
const isHeading = (line: PlanLine) => line.heading !== undefined;

export function Plans({
  plans,
  lines,
  lists,
  marked,
  onMark,
}: {
  /** Null as long as they aren't read. */
  plans: readonly Plan[] | null;
  lines: readonly Line[];
  lists: Lists;
  marked: ReadonlySet<Key>;
  onMark: (marked: ReadonlySet<Key>) => void;
}) {
  const rows = useMemo(
    () =>
      planLines(
        (plans ?? []).filter((plan) => marked.has(plan.TreatPlanNum)),
        lines,
        lists,
      ),
    [plans, marked, lines, lists],
  );
  const openPanel = useOpenPanel();
  if (!plans) return <Loading>Reading the treatment plans</Loading>;
  return (
    <div className={styles.plans}>
      <div className={styles.planned}>
        <Grid
          label="Treatment Plans"
          rows={plans}
          columns={planColumns}
          rowKey={planKey}
          selection="many"
          selected={marked}
          onSelect={onMark}
          onOpen={({ TreatPlanNum }) => void openPanel("treatment-plan", { TreatPlanNum })}
          empty="There is no current treatment plan."
        />
      </div>
      <div className={styles.list}>
        <Grid
          label="Procedures of the marked treatment plans"
          rows={rows}
          columns={columns}
          rowKey={lineKey}
          isSum={isHeading}
          empty="No procedures."
        />
      </div>
      <p className={styles.quiet}>
        The plans are shown as they were last stored. What was planned or done since then may not be on them yet.{" "}
        <Later icon="add">New TP</Later>
      </p>
    </div>
  );
}
