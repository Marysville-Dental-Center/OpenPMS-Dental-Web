// SPDX-License-Identifier: AGPL-3.0-or-later
// What the family owes: one amount large, the others beside it, and what some of them are made of.
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import type { Schemas } from "../../api/types";
import { Link } from "../../app/Link";
import { Button } from "../../ui/Button";
import { Hint } from "../../ui/Hint";
import styles from "./Account.module.css";
import {
  type Balance,
  balances,
  estimatesTable,
  leftOfPrimary,
  remaining,
  type Table,
  unearnedTable,
} from "./balance-rows";
import type { Lists } from "./lists";

export function Balances({ answer, lists }: { answer: Schemas["AccountModule"]; lists: Lists }) {
  const estimates = estimatesTable(answer, lists);
  const unearned = unearnedTable(answer, lists);
  const rest = remaining(answer);
  const { PatNum } = answer;
  const tables: Partial<Record<Balance["id"], Table | null>> = { insurance: estimates, unearned };
  const all = balances(answer, lists);
  return (
    <section aria-label="Balances" className={styles.balances}>
      <dl>
        {all
          .filter((one) => !one.isAge)
          .map((one) => {
            const table = tables[one.id];
            return (
              <div key={one.id} data-field={one.field} className={one.isMain ? styles.main : undefined}>
                <dt>{table ? <More name={one.name} tables={[table]} /> : one.name}</dt>
                <dd className={one.isWaiting ? styles.waiting : undefined}>{one.text}</dd>
              </div>
            );
          })}
        <div>
          <dt>
            <More name={rest.name} tables={rest.tables} />
          </dt>
          {/* In Canada a click on it leads on: what an insurance has paid is asked there. */}
          <dd>
            {lists.isCanada && !answer.DiscountPlanSub ? (
              <Link to={`/patients/${PatNum}/insurance`} aria-label={`Insurance Remaining: ${leftOfPrimary(answer)}`}>
                {leftOfPrimary(answer)}
              </Link>
            ) : (
              leftOfPrimary(answer)
            )}
          </dd>
        </div>
      </dl>
      <div className={styles.aging}>
        <h2>Family Aging</h2>
        <dl>
          {all
            .filter((one) => one.isAge)
            .map((one) => (
              <div key={one.id} data-field={one.field}>
                <dt>{one.name}</dt>
                <dd>{one.text}</dd>
              </div>
            ))}
        </dl>
      </div>
    </section>
  );
}

const moment = 300;

/** A word that says more when the mouse rests on it, and with a click, Enter or a tap. */
function More({ name, tables }: { name: string; tables: readonly Table[] }) {
  const at = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState<"byMouse" | "asked" | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const wait = (next: "byMouse" | null) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen((now) => (now === "asked" ? now : next)), moment);
  };
  // Any key closes what is open. The one that would open it again must not.
  const onKeyDown = (event: KeyboardEvent) => {
    if (open && (event.key === "Enter" || event.key === " ")) event.preventDefault();
  };
  return (
    <span
      onPointerEnter={(event) => event.pointerType === "mouse" && wait("byMouse")}
      onPointerLeave={() => wait(null)}
      onKeyDownCapture={onKeyDown}
    >
      <Button
        ref={at}
        kind="subtle"
        aria={{ "aria-expanded": open !== null }}
        onPress={() => {
          clearTimeout(timer.current);
          setOpen(open === "asked" ? null : "asked");
        }}
      >
        {name}
      </Button>
      {open && (
        <Hint
          at={at}
          isAsked={open === "asked"}
          onEnter={() => clearTimeout(timer.current)}
          onLeave={() => wait(null)}
          onClose={() => setOpen(null)}
        >
          {tables.map((table) => (
            <Small key={table.title} {...table} />
          ))}
        </Hint>
      )}
    </span>
  );
}

function Small({ title, heads, rows, hasTotal }: Table) {
  return (
    <table className={styles.small}>
      <caption>{title}</caption>
      {heads.length > 0 && (
        <thead>
          <tr>
            {heads.map((head) =>
              head ? (
                <th key={head} scope="col">
                  {head}
                </th>
              ) : (
                <td key="blank" />
              ),
            )}
          </tr>
        </thead>
      )}
      <tbody>
        {rows.map((cells, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: these rows have no numbers and never move
          <tr key={index} className={hasTotal && index === rows.length - 1 ? styles.total : undefined}>
            {cells.map((cell, at) =>
              at === 0 ? (
                // biome-ignore lint/suspicious/noArrayIndexKey: as above
                <th key={at} scope="row">
                  {cell}
                </th>
              ) : (
                // biome-ignore lint/suspicious/noArrayIndexKey: as above
                <td key={at}>{cell}</td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
