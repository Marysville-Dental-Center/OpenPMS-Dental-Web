// SPDX-License-Identifier: AGPL-3.0-or-later
// Production: what a payment plan is for. What can go on it has a box; what is stored on it already goes only with Remove, as its charges go too.
import { useMemo } from "react";
import { narrow, useMedia } from "../../../app/useMedia";
import { type Blocked, Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { CheckField, RadioField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, showMoney } from "../../../ui/money";
import { Loading } from "../../../ui/States";
import styles from "../payments/Payment.module.css";
import own from "./Plan.module.css";
import { itemKey, type ProductionRow } from "./plan-rows";
import type { Item, Terms } from "./terms";

export function Production({
  rows,
  isComing,
  items,
  planned,
  onPlanned,
  onItems,
  onWrong,
  onRemove,
  blocked,
  onClose,
}: {
  /** What is on the plan, then what could be. */
  rows: readonly ProductionRow[];
  /** What could be on it is still being read. */
  isComing: boolean;
  items: readonly Item[];
  planned: Terms["planned"];
  onPlanned: (planned: Terms["planned"]) => void;
  onItems: (items: readonly Item[]) => void;
  /** An amount that is none. */
  onWrong: (field: string, fault: string | null) => void;
  /** Takes a stored one off. */
  onRemove: (row: ProductionRow) => void;
  blocked: Blocked;
  onClose?: () => void;
}) {
  const chosen = useMemo(() => new Map(items.map((one) => [itemKey(one), one])), [items]);
  const isNarrow = useMedia(narrow);
  const isLocked = Boolean(blocked.why || blocked.needs);
  const change = (key: string, only: Cents | null) =>
    onItems(items.map((one) => (itemKey(one) === key ? { ...one, only } : one)));
  return (
    <Card title="Production" isFlush actions={onClose && <Button onPress={onClose}>Done</Button>}>
      <div className={styles.scroll}>
        <table className={`${styles.list} ${own.list}`} aria-label="Production">
          <thead>
            <tr>
              <th scope="col">
                <span className="only-read">On the plan</span>
              </th>
              {["Date", ...(isNarrow ? [] : ["Prov"]), "Status", "Type"].map((one) => (
                <th key={one} scope="col">
                  {one}
                </th>
              ))}
              {[...(isNarrow ? [] : ["Amount Original"]), "Amount Unpaid", "Amount Override"].map((one) => (
                <th key={one} scope="col" className={styles.amount}>
                  {one}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const item = chosen.get(row.key);
              const name = `${row.text} ${row.date}`;
              const isStored = row.item.PayPlanLinkNum !== 0;
              return (
                <tr key={row.key} data-chosen={item !== undefined}>
                  <td>
                    {isStored ? (
                      <Button icon="delete" iconOnly {...blocked} onPress={() => onRemove(row)}>
                        {`Remove ${name}`}
                      </Button>
                    ) : (
                      <CheckField
                        label={name}
                        labelHidden
                        checked={item !== undefined}
                        readOnly={isLocked}
                        onChange={(is) => {
                          onWrong(row.key, null);
                          onItems(is ? [...items, row.item] : items.filter((one) => itemKey(one) !== row.key));
                        }}
                      />
                    )}
                  </td>
                  <td>{row.date}</td>
                  {!isNarrow && <td>{row.provider}</td>}
                  <td>{row.status}</td>
                  <td className={own.wraps}>{row.text}</td>
                  {!isNarrow && <td className={styles.amount}>{showMoney(row.original)}</td>}
                  <td className={styles.amount}>{showMoney(row.item.amount)}</td>
                  <td className={styles.field}>
                    {item && (
                      <MoneyField
                        label={`Amount Override, ${name}`}
                        labelHidden
                        value={item.only}
                        readOnly={isLocked}
                        onChange={(only, fault) => {
                          onWrong(row.key, fault);
                          if (fault === null) change(row.key, only);
                        }}
                      />
                    )}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && !isComing && (
              <tr>
                <td className={styles.none} colSpan={isNarrow ? 6 : 8}>
                  Nothing of this patient is open. A plan can also be made for an amount alone.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {isComing && <Loading />}
      </div>
      <div className={own.handling}>
        <RadioField
          label="Handle Treatment Planned"
          value={planned}
          choices={[
            { value: "AwaitComplete" as const, text: "Await procedure completion", why: undefined },
            { value: "TreatAsComplete" as const, text: "Treat procedure as complete", why: undefined },
          ].map((one) => ({ ...one, why: isLocked && one.value !== planned ? "Locked" : undefined }))}
          onChange={onPlanned}
        />
      </div>
    </Card>
  );
}
