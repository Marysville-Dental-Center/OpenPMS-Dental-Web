// SPDX-License-Identifier: AGPL-3.0-or-later
// The payment plans that a split is on, as they stand with this payment: what stays open, what is paid ahead. The server's answer.
import { Card } from "../../../ui/Card";
import { showMoney } from "../../../ui/money";
import own from "../plans/Plan.module.css";
import { openInstallments, overdueText, paidAheadText, type Standing } from "../plans/standing";
import { cents } from "../words";
import styles from "./Payment.module.css";

export function PlansAfter({
  standings,
  state,
  nameOf,
}: {
  standings: readonly Standing[];
  state: "none" | "asking" | "there" | "failed";
  nameOf: (PayPlanNum: number) => string;
}) {
  if (state === "none") return null;
  return (
    <Card title="Payment plans with this payment">
      <div aria-live="polite" aria-busy={state === "asking"}>
        {state === "asking" && <p className={styles.quiet}>The plans are worked out…</p>}
        {state === "failed" && (
          <p className={styles.quiet}>What is left of the payment plan could not be worked out now. Save asks again.</p>
        )}
        {standings.map((standing) => {
          const open = openInstallments(standing);
          return (
            <section key={standing.PayPlanNum} aria-label={nameOf(standing.PayPlanNum)}>
              <p>{nameOf(standing.PayPlanNum)}</p>
              <dl className={styles.figures}>
                {open.slice(0, most).map(({ key, day, left }) => (
                  <div key={key} className={own.pair}>
                    <dt>{day}</dt>
                    <dd>{showMoney(left)}</dd>
                  </div>
                ))}
                <dt className={styles.strong}>Due Now</dt>
                <dd className={styles.strong}>{showMoney(Math.max(0, cents(standing.Due)))}</dd>
              </dl>
              {open.length > most && <p className={styles.quiet}>{`and ${open.length - most} more installments`}</p>}
              {[overdueText(standing), paidAheadText(standing)].filter(Boolean).map((text) => (
                <p key={text} className={styles.quiet}>
                  {text}
                </p>
              ))}
            </section>
          );
        })}
      </div>
    </Card>
  );
}
const most = 6;
