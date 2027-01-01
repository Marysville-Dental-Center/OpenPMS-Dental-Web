// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState } from "react";
import type { Schemas } from "../../api/types";
import { CheckField } from "../../ui/Field";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { fitted } from "../../ui/grid/widths";
import type { Action, Doing } from "./actions";
import type { Lists } from "./lists";
import { openingOfPlan, useOpening } from "./opening";
import { Add, List, Part } from "./Part";
import { hasCompleted, payPlanColumns, payPlanKey, payPlanLook, payPlansShown } from "./pay-plans";
import type { People } from "./words";

/** `marked`: the plans of what is selected elsewhere, which then are selected here. */
export function PayPlans({
  answer,
  lists,
  people,
  marked,
  showsCompleted,
  onShowCompleted,
  action,
  runs,
  onInstallment,
}: {
  answer: Schemas["AccountModule"];
  lists: Lists;
  people: People;
  marked: ReadonlySet<number>;
  showsCompleted: boolean;
  onShowCompleted: (shows: boolean) => void;
  /** Makes one of the three kinds. */
  action: Action | undefined;
  /** Those that can be made here already. */
  runs: Doing;
  onInstallment: (InstallmentPlanNum: number) => void;
}) {
  const open = useOpening();
  const rows = useMemo(() => payPlansShown(answer, showsCompleted), [answer, showsCompleted]);
  const columns = useMemo(
    () => fitted(payPlanColumns(lists, people, answer.Family?.Guarantor ?? 0), rows),
    [lists, people, answer.Family?.Guarantor, rows],
  );
  const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set());
  const [given, setGiven] = useState(marked);
  if (given !== marked) {
    setGiven(marked);
    setSelected(new Set(rows.filter((row) => marked.has(row.PayPlanNum ?? 0)).map(payPlanKey)));
  }
  const hasHidden = hasCompleted(answer);
  return (
    <Part
      title="Payment Plans"
      actions={
        <>
          {(hasHidden || showsCompleted) && (
            <CheckField label="Show Completed Pay Plans" checked={showsCompleted} onChange={onShowCompleted} />
          )}
          <Add action={action} runs={runs} />
        </>
      }
      none={rows.length === 0 && (hasHidden ? "All payment plans are completed." : "No payment plan yet.")}
    >
      <List>
        <Grid
          label="Payment Plans"
          rows={rows}
          columns={columns}
          rowKey={payPlanKey}
          rowLook={payPlanLook}
          selection="many"
          hasChecks={false}
          selected={selected}
          onSelect={(next) => setSelected(next)}
          startsCompact
          onOpen={(row) =>
            row.InstallmentPlanNum && !row.PayPlanNum ? onInstallment(row.InstallmentPlanNum) : open(openingOfPlan(row))
          }
        />
      </List>
    </Part>
  );
}
