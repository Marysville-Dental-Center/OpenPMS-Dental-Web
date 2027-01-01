// SPDX-License-Identifier: AGPL-3.0-or-later
// Charges Due: what was charged with what was paid on it, what is still to come, and the totals until today.
import { useMemo, useState } from "react";
import type { Blocked } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { CheckField } from "../../../ui/Field";
import { MenuButton } from "../../../ui/Menu";
import { type Cents, showMoney } from "../../../ui/money";
import type { Lists } from "../lists";
import styles from "../payments/Payment.module.css";
import own from "./Plan.module.css";
import { currentTotals, type PlanRow, scheduleRows, toCome } from "./plan-rows";
import type { PlanWindow } from "./usePlanWindow";

export function Schedule({
  window,
  lists,
  today,
  onDelete,
  deleting,
}: {
  window: PlanWindow;
  lists: Lists;
  today: string;
  /** Delete Charge. Only a charge of a dynamic plan can be deleted here. */
  onDelete: ((row: PlanRow) => void) | undefined;
  deleting: Blocked;
}) {
  const [isUngrouped, setUngrouped] = useState(false);
  const [hidesPast, setHidesPast] = useState(false);
  const rows = useMemo(
    () => scheduleRows(window, lists, { today, isUngrouped }),
    [window, lists, today, isUngrouped],
  );
  const totals = currentTotals(rows);
  const shown = hidesPast ? toCome(rows) : rows;
  const money = (value: Cents, hasNone = false) => <td className={styles.amount}>{hasNone ? "" : showMoney(value)}</td>;
  const whyOf = (row: PlanRow): Blocked => {
    if (row.isDownPayment) return { why: "Down payments cannot be deleted." };
    if (row.payment !== 0) return { why: "Only a charge without a payment can be deleted." };
    return row.PayPlanChargeNums.length === 0 ? { why: "It hasn't been posted yet." } : deleting;
  };
  return (
    <Card
      title="Charges Due"
      isFlush
      actions={
        <>
          {window.Type === "Dynamic" && window.Production.length > 1 && (
            <CheckField label="Ungrouped" checked={isUngrouped} onChange={setUngrouped} />
          )}
          <CheckField label="Hide past activity" checked={hidesPast} onChange={setHidesPast} />
        </>
      }
    >
      <div className={styles.scroll}>
        <table className={`${styles.list} ${own.list}`} aria-label="Charges Due">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Description</th>
              {["Principal", "Interest", "Due", "Payment", "Balance"].map((one) => (
                <th key={one} scope="col" className={styles.amount}>
                  {one}
                </th>
              ))}
              {onDelete && (
                <th scope="col" className={styles.more}>
                  <span className="only-read">More</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td className={styles.none} colSpan={onDelete ? 8 : 7}>
                  {hidesPast && rows.length > 0 ? "Nothing is still to come." : "Nothing was charged yet."}
                </td>
              </tr>
            )}
            {shown.map((row) => (
              <tr key={row.key} className={row.isToCome ? own.toCome : undefined}>
                <td>{row.date}</td>
                <td className={own.wraps}>{row.description}</td>
                {money(row.principal, row.isPayment)}
                {money(row.interest, row.isPayment)}
                {money(row.due, row.isPayment)}
                {money(row.payment, row.payment === 0)}
                {money(row.balance)}
                {onDelete && (
                  <td className={styles.more}>
                    {!row.isPayment && !row.isToCome && (
                      <MenuButton
                        icon="more"
                        iconOnly
                        entries={[
                          { text: "Delete Charge", isDanger: true, onSelect: () => onDelete(row), ...whyOf(row) },
                        ]}
                      >
                        {`More: ${row.date} ${row.description}`}
                      </MenuButton>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={2}>
                Current Totals
              </th>
              {money(totals.principal)}
              {money(totals.interest)}
              {money(totals.due)}
              {money(totals.payment)}
              {money(totals.balance)}
              {onDelete && <td />}
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  );
}
