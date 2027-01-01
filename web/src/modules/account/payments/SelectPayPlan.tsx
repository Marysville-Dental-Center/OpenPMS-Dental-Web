// SPDX-License-Identifier: AGPL-3.0-or-later
// Attach to payment plan: which one, when a split fits several.
import { useMemo, useState } from "react";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { CheckField } from "../../../ui/Field";
import { Icon } from "../../../ui/Icon";
import { showMoney } from "../../../ui/money";
import type { Lists } from "../lists";
import styles from "./Payment.module.css";
import { type PlanRow, planRows } from "./pay-plans";

export function SelectPayPlan({
  plans,
  lists,
  nameOf,
  onChoose,
}: {
  plans: Parameters<typeof planRows>[0];
  lists: Lists;
  nameOf: (PatNum: number) => string;
  /** 0: none. */
  onChoose: (PayPlanNum: number) => void;
}) {
  const [activeOnly, setActiveOnly] = useState(true);
  const rows = useMemo(() => planRows(plans, lists, { activeOnly }), [plans, lists, activeOnly]);
  const [chosen, setChosen] = useState<number | null>(null);
  const now = rows.find((one) => one.key === chosen) ?? rows[0];
  const amount = (row: PlanRow, name: "totalCost" | "balance" | "due") => (
    <td className={styles.amount}>{row[name] === null ? "" : showMoney(row[name])}</td>
  );
  return (
    <Dialog
      title="Attach to payment plan?"
      onClose={() => onChoose(0)}
      buttons={
        <>
          <Button onPress={() => onChoose(0)}>None</Button>
          <Button
            kind="primary"
            {...(!now && { why: "There is no plan to choose." })}
            onPress={() => now && onChoose(now.key)}
          >
            OK
          </Button>
        </>
      }
    >
      <div className={styles.spread}>
        <span>Select a Payment Plan to attach to, or click 'None'.</span>
        <CheckField label="Show Active Only" checked={activeOnly} onChange={setActiveOnly} />
      </div>
      <div className={styles.scroll}>
        <table className={styles.list}>
          <caption className="only-read">Payment plans</caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Patient</th>
              <th scope="col">Category</th>
              {["Total Cost", "Balance", "Due Now"].map((head) => (
                <th key={head} scope="col" className={styles.amount}>
                  {head}
                </th>
              ))}
              <th scope="col">Active</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} data-chosen={row === now}>
                <td>
                  <label className={styles.choice}>
                    <input type="radio" name="plan" checked={row === now} onChange={() => setChosen(row.key)} />
                    {row.date}
                  </label>
                </td>
                <td>{nameOf(row.PatNum)}</td>
                <td>{row.category}</td>
                {amount(row, "totalCost")}
                {amount(row, "balance")}
                {amount(row, "due")}
                <td>
                  {row.isActive && <Icon name="check" />}
                  <span className="only-read">{row.isActive ? "Yes" : "No"}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Dialog>
  );
}
