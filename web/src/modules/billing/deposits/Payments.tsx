// SPDX-License-Identifier: AGPL-3.0-or-later
// The payments of a deposit slip: those of patients above, those of insurances below.
import { useEffect, useMemo, useRef } from "react";
import { useRights } from "../../../app/rights";
import { narrow, useMedia } from "../../../app/useMedia";
import { Card } from "../../../ui/Card";
import { shortDate } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../../ui/grid/Grid";
import { showMoney } from "../../../ui/money";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { useGoToAccount } from "../parts";
import type { Kind, Row } from "./slip";

const rowKey = ({ num }: Row) => num;
const titles: Record<Kind, string> = { patient: "Patient Payments", insurance: "Insurance Payments" };

export function PaymentsOf({
  kind,
  rows,
  words,
  marked,
  found,
  onMark,
}: {
  kind: Kind;
  rows: readonly Row[];
  words: Words;
  /** Null: of a stored slip, on which nothing changes any more. */
  marked: ReadonlySet<number> | null;
  found: ReadonlySet<number>;
  onMark: (marked: ReadonlySet<number>) => void;
}) {
  const isNarrow = useMedia(narrow);
  const goToAccount = useGoToAccount();
  const { missing } = useRights();
  const list = useRef<GridHandle>(null);
  const [first] = found;
  useEffect(() => {
    if (first !== undefined) list.current?.scrollTo(first);
  }, [first]);
  const hasBank = rows.some(({ bankBranch }) => bankBranch);
  const columns = useMemo(
    (): readonly Column<Row>[] => [
      { id: "date", head: "Date", width: 86, text: ({ date }) => shortDate(date), sortBy: ({ date }) => date ?? "" },
      {
        id: "from",
        head: kind === "patient" ? "Patient" : "Carrier",
        width: 108,
        grow: 1,
        text: ({ from }) => from,
        look: () => ({ isBold: true }),
      },
      { id: "type", head: "Type", width: 84, grow: 1, text: ({ type }) => words.def(type) },
      { id: "check", head: "Check Number", width: 84, text: ({ checkNum }) => checkNum },
      {
        id: "bank",
        head: "Bank-Branch",
        width: 76,
        // Few payments have one, and the amount must stay in view.
        ...((isNarrow || !hasBank) && { isExtra: true }),
        text: ({ bankBranch }) => bankBranch,
      },
      {
        id: "amount",
        head: "Amount",
        width: 72,
        align: "right",
        text: ({ amount }) => showMoney(amount),
        sortBy: ({ amount }) => amount,
      },
    ],
    [kind, words, isNarrow, hasBank],
  );
  return (
    <Card
      title={titles[kind]}
      isFlush
      actions={
        <span className={styles.quiet}>
          {[marked ? `${marked.size} of ${rows.length}` : `${rows.length}`, found.size > 0 && `${found.size} found`]
            .filter(Boolean)
            .join(" · ")}
        </span>
      }
    >
      <div className={styles.inCard}>
        <Grid
          label={titles[kind]}
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          startsCompact
          handle={list}
          selection={marked ? "many" : "one"}
          {...(marked && {
            hasChecks: true,
            selected: marked,
            onSelect: (keys: ReadonlySet<string | number>) => onMark(new Set([...keys].map(Number))),
          })}
          rowLook={(row) => (found.has(row.num) ? { isBold: true, isLast: true } : undefined)}
          menu={([row]) =>
            row?.patNum
              ? [
                  {
                    text: "Go to Account",
                    icon: "account",
                    onSelect: () => goToAccount(row.patNum),
                    ...missing("AccountModule"),
                  },
                ]
              : []
          }
          empty="None."
        />
      </div>
    </Card>
  );
}
