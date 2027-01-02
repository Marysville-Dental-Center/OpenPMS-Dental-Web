// SPDX-License-Identifier: AGPL-3.0-or-later
// Charges Due: what was charged, what was paid, what is still to come, each in a row of its own with the balance after it, and the totals until
// today.
import { useMemo, useState } from "react";
import { Link } from "../../../app/Link";
import type { Blocked } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { CheckField } from "../../../ui/Field";
import { MenuButton } from "../../../ui/Menu";
import { type Cents, showMoney } from "../../../ui/money";
import type { Lists } from "../lists";
import styles from "../payments/Payment.module.css";
import { cents } from "../words";
import own from "./Plan.module.css";
import { chargeItem, currentTotals, type PlanRow, scheduleRows, toCome } from "./plan-rows";
import { openPart, paidOn, stateOf } from "./standing";
import type { PlanWindow } from "./usePlanWindow";

export function Schedule({
  window,
  lists,
  today,
  onDelete,
  deleting,
  onEdit,
  editing,
}: {
  window: PlanWindow;
  lists: Lists;
  today: string;
  /** Delete Charge. Only a charge of a dynamic plan can be deleted here. */
  onDelete: ((row: PlanRow) => void) | undefined;
  deleting: Blocked;
  /** Edit Charge, by its number. */
  onEdit: (PayPlanChargeNum: number) => void;
  editing: Blocked;
}) {
  const [isUngrouped, setUngrouped] = useState(false);
  const [hidesPast, setHidesPast] = useState(lists.isOn("PayPlansExcludePastActivity"));
  const rows = useMemo(() => scheduleRows(window, lists, { today, isUngrouped }), [window, lists, today, isUngrouped]);
  const totals = currentTotals(rows);
  const hasMore = window.PayPlan !== null || window.Charges.length > 0;
  const shown = hidesPast ? toCome(rows) : rows;
  const money = (value: Cents, hasNone = false) => <td className={styles.amount}>{hasNone ? "" : showMoney(value)}</td>;
  /** How the plan stands, where the server says it: then it is money that holds a charge, and no longer the number that a payment names. */
  const { Standing } = window;
  const openOf = (row: PlanRow) => Standing && openPart(Standing, row.PayPlanChargeNums, window.Charges);
  /** A plan with a fixed schedule keeps every charge that has money on it. */
  const isKept = (row: PlanRow): boolean => {
    const open = openOf(row);
    if (!open) return row.isNamed;
    if (row.PayPlanChargeNums.length === 0) return false;
    return open.numbers.length === 0 || (window.Type !== "Dynamic" && open.paid > 0);
  };
  const whyOf = (row: PlanRow): Blocked => {
    if (row.isDownPayment) return { why: "Down payments cannot be deleted." };
    if (isKept(row)) return { why: "Only a charge without a payment can be deleted." };
    return row.PayPlanChargeNums.length === 0 ? { why: "It hasn't been posted yet." } : deleting;
  };
  /** One entry for each charge of the row: those of one day stand together. */
  const editsOf = (row: PlanRow) => {
    const why: Blocked = row.isDownPayment
      ? {
          why: "Down payment charges cannot be altered. To change the down payment, delete the plan and make a new one.",
        }
      : openOf(row)?.numbers.length === 0 || (!Standing && row.isNamed)
        ? { why: paidWhole }
        : row.PayPlanChargeNums.length === 0
          ? { why: "Only posted charges can be edited." }
          : editing;
    const charges = window.Charges.filter((one) => row.PayPlanChargeNums.includes(one.PayPlanChargeNum ?? 0));
    if (charges.length < 2)
      return [{ text: "Edit Charge", onSelect: () => onEdit(row.PayPlanChargeNums[0] ?? 0), ...why }];
    return charges.map((one) => ({
      text: `Edit Charge: ${[chargeItem(window, one, lists), showMoney(cents(one.Principal))].filter(Boolean).join(" ")}`,
      onSelect: () => onEdit(one.PayPlanChargeNum ?? 0),
      ...(!why.why && !why.needs && Standing && paidOn(Standing, one).isWhole ? { why: paidWhole } : why),
    }));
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
              {hasMore && (
                <th scope="col" className={styles.more}>
                  <span className="only-read">More</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td className={styles.none} colSpan={hasMore ? 8 : 7}>
                  {hidesPast && rows.length > 0 ? "Nothing is still to come." : "Nothing was charged yet."}
                </td>
              </tr>
            )}
            {shown.map((row) => (
              <tr key={row.key} className={row.isToCome ? own.toCome : undefined}>
                <td>{row.date}</td>
                <td className={own.wraps}>
                  {row.address ? <Link to={row.address}>{row.description}</Link> : row.description}
                  {Standing && <State text={stateOf(Standing, row, { isUngrouped })} />}
                </td>
                {money(row.principal, row.isPayment)}
                {money(row.interest, row.isPayment)}
                {money(row.due, row.isPayment)}
                {money(row.payment, row.payment === 0)}
                {money(row.balance)}
                {hasMore && (
                  <td className={styles.more}>
                    {!row.isPayment && (row.PayPlanChargeNums.length > 0 || !row.isToCome) && (
                      <MenuButton
                        icon="more"
                        iconOnly
                        entries={[
                          ...editsOf(row),
                          ...(onDelete
                            ? [{ text: "Delete Charge", isDanger: true, onSelect: () => onDelete(row), ...whyOf(row) }]
                            : []),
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
              {hasMore && <td />}
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  );
}

const paidWhole = "Charges with payments attached cannot be edited.";

const State = ({ text }: { text: string }) => (text ? <span className={own.state}>{text}</span> : null);
