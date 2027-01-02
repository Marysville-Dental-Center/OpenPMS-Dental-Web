// SPDX-License-Identifier: AGPL-3.0-or-later
// After this payment: what the family owes now, and what it will owe with the splits that stand on the screen.
import { useApi } from "../../../app/data";
import { NotRead } from "../../../app/NotRead";
import { Card } from "../../../ui/Card";
import { showMoney } from "../../../ui/money";
import type { Lists } from "../lists";
import { cents } from "../words";
import styles from "./Payment.module.css";
import { afterPayment } from "./payment-save";
import type { Split } from "./splits";

export function AfterPayment({
  PatNum,
  before,
  now,
  lists,
  isInFamily,
}: {
  PatNum: number;
  /** The splits as they are stored, and those on the screen. */
  before: readonly Split[];
  now: readonly Split[];
  lists: Lists;
  isInFamily: (PatNum: number) => boolean;
}) {
  const { data, error, refetch } = useApi("getAccountModule", {
    Path: { PatNum },
    Query: { IsFamily: true, Entries: false },
  });
  const aging = data?.data.Aging;
  if (!aging)
    return error ? (
      <Card title="After this payment">
        <NotRead error={error} onRetry={() => void refetch()} />
      </Card>
    ) : null;
  const isHidden = ({ UnearnedType }: Split) => lists.find("Defs", "DefNum", UnearnedType)?.ItemValue === "X";
  const counts = (one: Split) => isInFamily(one.PatNum) && !isHidden(one);
  // How a plan's payments count in the balance depends on the practice's kind of plans: only the API knows it.
  const isOfPlan = [...before, ...now].some((one) => one.PayPlanNum && counts(one));
  const { total, estimate } = afterPayment(aging, isOfPlan ? { before, now: before } : { before, now }, counts);
  const isWhole = lists.isOn("BalancesDontSubtractIns");
  return (
    <Card title="After this payment">
      <dl className={styles.figures}>
        <dt>{isWhole ? "Balance" : "Total"}</dt>
        <dd>
          {total.before !== total.after && (
            <span className={styles.before}>
              {showMoney(total.before)}
              <span aria-hidden="true"> {"\u2192"} </span>
              <span className="only-read"> becomes </span>
            </span>
          )}
          {showMoney(total.after)}
        </dd>
        <dt>{isWhole ? "Ins Pending" : "-InsEst"}</dt>
        <dd>{showMoney(cents(aging.InsEst) + cents(aging.InsWriteOffEst))}</dd>
        <dt className={styles.strong}>{isWhole ? "After Ins" : "=Est Bal"}</dt>
        <dd className={styles.strong}>{showMoney(estimate.after)}</dd>
      </dl>
      {isOfPlan && (
        <p className={styles.quiet}>A split is on a payment plan: the balance with this payment shows after Save.</p>
      )}
    </Card>
  );
}
