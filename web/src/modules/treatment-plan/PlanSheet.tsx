// SPDX-License-Identifier: AGPL-3.0-or-later
// In the place of the paper: the rows, the sums and the note of a saved plan, which is what a signature is bound to.
import { Bar } from "../../ui/Bar";
import { shortDate } from "../../ui/dates";
import { showMoney } from "../../ui/money";
import type { Screen } from "./answers";
import { payerOf } from "./estimate";
import { headingOf, type Option } from "./HandedPlan";
import type { Lists } from "./lists";
import { sumOf } from "./rows";
import styles from "./Sign.module.css";

export function PlanSheet({
  option,
  name,
  screen,
  lists,
  isSigned,
}: {
  option: Option;
  /** The patient's. */
  name: string;
  screen: Screen;
  lists: Lists;
  /** Somebody has signed it already, so its paper is drawn no more. */
  isSigned: boolean;
}) {
  const { plan, rows } = option;
  const sum = sumOf(rows);
  const payer = payerOf(screen, plan, sum, lists.hidesInsurance);
  const hasDiscount = sum.discount !== 0;
  return (
    <article className={styles.sheet} aria-label="What is signed">
      <Bar kind="info">
        {isSigned
          ? "This plan is signed already, so its paper isn't drawn again. This is what is signed."
          : "The paper on the practice's own layout comes with a later version of the server. Until then this is what is signed."}
      </Bar>
      <header>
        <div>
          <h2>{headingOf(option)}</h2>
          <p>{lists.practiceTitle}</p>
        </div>
        <div className={styles.whose}>
          <strong>{name}</strong>
          <p>{shortDate(plan.DateTP)}</p>
        </div>
      </header>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a wide table is scrolled with the keys too */}
      <section className={styles.scroll} aria-label="Procedures" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">Priority</th>
              <th scope="col">Tth</th>
              <th scope="col">Surf</th>
              <th scope="col">Code</th>
              <th scope="col">Description</th>
              <th scope="col">Fee</th>
              {payer && <th scope="col">{payer === "insurance" ? "Insurance" : "DPlan"}</th>}
              {hasDiscount && <th scope="col">Discount</th>}
              <th scope="col">Patient</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <td>{lists.priorities.get(row.Priority ?? 0)?.name}</td>
                <td>{row.tooth}</td>
                <td>{row.area}</td>
                <td>{row.code}</td>
                <td>{row.description}</td>
                <td>{showMoney(row.fee)}</td>
                {payer && <td>{showMoney(row.first + row.second)}</td>}
                {hasDiscount && <td>{showMoney(row.discount)}</td>}
                <td>{showMoney(row.patient)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={5}>
                Total
              </th>
              <td>{showMoney(sum.fee)}</td>
              {payer && <td>{showMoney(sum.first + sum.second)}</td>}
              {hasDiscount && <td>{showMoney(sum.discount)}</td>}
              <td>{showMoney(sum.patient)}</td>
            </tr>
          </tfoot>
        </table>
      </section>
      {plan.Note && (
        <section aria-label="Note">
          <h3>Note</h3>
          <p className={styles.note}>{plan.Note}</p>
        </section>
      )}
    </article>
  );
}
