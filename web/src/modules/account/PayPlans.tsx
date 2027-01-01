// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState } from "react";
import type { Schemas } from "../../api/types";
import { CheckField } from "../../ui/Field";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import type { Lists } from "./lists";
import { useOpening } from "./opening";
import { Part, Whole } from "./Part";
import { hasCompleted, payPlanColumns, payPlanKey, payPlanLook, payPlansShown } from "./pay-plans";
import type { People } from "./words";

/** Nothing when there are none. `marked`: the plans of what is selected elsewhere, which then are selected here. */
export function PayPlans({
  answer,
  lists,
  people,
  marked,
  showsCompleted,
  onShowCompleted,
}: {
  answer: Schemas["AccountModule"];
  lists: Lists;
  people: People;
  marked: ReadonlySet<number>;
  showsCompleted: boolean;
  onShowCompleted: (shows: boolean) => void;
}) {
  const open = useOpening();
  const rows = useMemo(() => payPlansShown(answer, showsCompleted), [answer, showsCompleted]);
  const columns = useMemo(
    () => payPlanColumns(lists, people, answer.Family?.Guarantor ?? 0),
    [lists, people, answer.Family?.Guarantor],
  );
  const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set());
  const [given, setGiven] = useState(marked);
  if (given !== marked) {
    setGiven(marked);
    setSelected(new Set(rows.filter((row) => marked.has(row.PayPlanNum ?? 0)).map(payPlanKey)));
  }
  if (rows.length === 0 && !hasCompleted(answer)) return null;
  return (
    <Part
      title="Payment Plans"
      actions={<CheckField label="Show Completed Pay Plans" checked={showsCompleted} onChange={onShowCompleted} />}
    >
      <Whole>
        <Grid
          label="Payment Plans"
          rows={rows}
          columns={columns}
          rowKey={payPlanKey}
          rowLook={payPlanLook}
          selection="many"
          hasChecks={false}
          selected={selected}
          onSelect={setSelected}
          onOpen={(row) => open({ name: row.Type === "Installment" ? "Installment Plan" : "Payment Plan" })}
          empty="All payment plans are completed."
        />
      </Whole>
    </Part>
  );
}
