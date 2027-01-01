// SPDX-License-Identifier: AGPL-3.0-or-later
// The current treatment plans in place of the progress notes, with the procedures of those that are marked. They are brought in step when they
// are first shown, as the Windows app does each time it reads the Chart.
import { useEffect, useMemo, useRef, useState } from "react";
import { useOpenPanel } from "../../app/panels";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { MenuButton, type MenuEntries, type MenuEntry } from "../../ui/Menu";
import { Loading } from "../../ui/States";
import styles from "./Chart.module.css";
import type { Lists } from "./lists";
import { type Plan, type PlanLine, planLines, prioritiesBody, withLabFees } from "./plans";
import type { Line } from "./rows";
import { counted, useChartSaves } from "./saves";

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
const lookOf = ({ ink }: PlanLine) => (ink ? { ink } : undefined);
const nobody: ReadonlySet<Key> = new Set();
const noPriority = "No Priority";

export function Plans({
  PatNum,
  plans,
  lines,
  lists,
  marked,
  onMark,
}: {
  PatNum: number;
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
  const { missingAny } = useRights();
  const { screens, refused, done } = useChartSaves();
  const priorities = useSave("setTreatPlanPriorities");
  const isOld = useInStep(PatNum);
  const [chosen, setChosen] = useState<ReadonlySet<Key>>(nobody);
  const may = missingAny(["TPModule", "ChartModule"]);

  const setPriority = async (these: readonly PlanLine[], Priority: number | null, name: string) => {
    const Body = prioritiesBody(PatNum, these, Priority);
    if (!Body) return;
    const saved = await priorities.save({ Body }, { screens: screens() });
    if (!saved.ok) return refused("Set Priority", saved.error);
    const count = Body.Plans.reduce((sum, plan) => sum + plan.ProcNums.length, 0);
    done(`${counted(count, "procedure")}: ${name}`);
  };
  const entries = (these: readonly PlanLine[], say: (name: string) => string = (name) => name): MenuEntry[] => {
    const same = new Set(these.map(({ on }) => on?.Priority));
    const one = (Priority: number | null, name: string): MenuEntry => ({
      text: say(name),
      ...may,
      ...(same.size === 1 && same.has(Priority) && { isChecked: true }),
      onSelect: () => void setPriority(these, Priority, name),
    });
    const shown = lists.defsOf("TxPriorities").filter((priority) => !priority.IsHidden);
    return [one(null, noPriority), ...shown.map(({ DefNum, ItemName }) => one(DefNum, ItemName))];
  };
  const openRow = ({ on }: PlanLine) => on && void openPanel("procedure", { ProcNum: on.ProcNum });
  const menu = (these: readonly PlanLine[]): MenuEntries => [
    {
      text: "Edit Procedure...",
      keys: "Enter",
      onSelect: () => these[0] && openRow(these[0]),
      ...(these.length > 1 && { why: "Mark only one row." }),
    },
    "line",
    ...entries(these, (name) => `Set Priority: ${name}`),
  ];

  if (!plans) return <Loading>Reading the treatment plans</Loading>;
  const isCanada = lists.pref("LanguageAndRegion").endsWith("CA");
  const these = rows.filter((row) => row.on && chosen.has(row.key));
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
          onSelect={(next) => {
            setChosen(nobody);
            onMark(next);
          }}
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
          rowLook={lookOf}
          isSum={isHeading}
          selection="many"
          selected={chosen}
          onSelect={(next) => setChosen(isCanada ? withLabFees(next, rows, lines) : next)}
          onOpen={openRow}
          menu={menu}
          empty="No procedures."
        />
      </div>
      <div className={styles.row}>
        <Button icon="add" onPress={() => void openPanel("treatment-plan", { PatNum })} {...may}>
          New TP
        </Button>
        <MenuButton entries={entries(these)} {...(these.length === 0 && { why: "Mark procedures first." })}>
          Set Priority
        </MenuButton>
        {isOld && (
          <p className={styles.quiet}>
            The plans couldn't be brought in step now. What was planned or done lately may not be on them yet.
          </p>
        )}
      </div>
    </div>
  );
}

/** Once for each patient whose plans show. True when it couldn't be done: then they stand as they were last stored. */
function useInStep(PatNum: number): boolean {
  const { screens, readAgain } = useChartSaves();
  const { save } = useSave("synchronizeTreatPlans", { isAside: true });
  const last = useRef<number | null>(null);
  const [failed, setFailed] = useState<number | null>(null);
  useEffect(() => {
    if (last.current === PatNum) return;
    last.current = PatNum;
    void save({ Body: { PatNum } }, { screens: screens() }).then((saved) => {
      if (!saved.ok) setFailed(PatNum);
      else if (saved.data?.Changed) readAgain();
    });
  }, [PatNum, save, screens, readAgain]);
  return failed === PatNum;
}
