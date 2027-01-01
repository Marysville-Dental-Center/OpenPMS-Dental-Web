// SPDX-License-Identifier: AGPL-3.0-or-later
// One part of the page: its records in a list, with Add, and the way to each.
import type { ReactNode } from "react";
import { type Blocked, Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { MenuButton, type MenuEntry } from "../../ui/Menu";
import { Loading, Nothing, Unread } from "../../ui/States";
import styles from "./Ehr.module.css";

export interface PartColumn<Row> {
  head: string;
  show: (row: Row) => ReactNode;
}

export interface Answer {
  data: unknown;
  error: unknown;
  refetch: () => unknown;
}

export function PartCard<Row>({
  title,
  label = title,
  about,
  rows,
  columns,
  keyOf,
  nameOf,
  onOpen,
  menu,
  empty,
  add,
  actions,
  answer,
  children,
}: {
  title: string;
  /** Of the list, where there are two in one part. */
  label?: string;
  /** A line above the list. */
  about?: ReactNode;
  rows: readonly Row[];
  columns: readonly PartColumn<Row>[];
  keyOf: (row: Row) => number | string;
  /** In the first column; it opens the record where there is one to open. */
  nameOf: (row: Row) => string;
  onOpen?: (row: Row) => void;
  menu?: (row: Row) => readonly MenuEntry[];
  empty: string;
  add?: (Blocked & { onPress: () => void }) | undefined;
  actions?: ReactNode;
  answer: Answer;
  /** Below the list. */
  children?: ReactNode;
}) {
  const [first, ...others] = columns;
  const { onPress, ...blocked } = add ?? { onPress: () => {} };
  return (
    <Card
      title={title}
      isFlush
      actions={
        <>
          {actions}
          {add && (
            <Button kind="primary" icon="add" {...blocked} onPress={onPress}>
              Add
            </Button>
          )}
        </>
      }
    >
      {about && <div className={styles.about}>{about}</div>}
      {answer.data === undefined ? (
        answer.error ? (
          <Unread onRetry={() => void answer.refetch()} />
        ) : (
          <Loading />
        )
      ) : rows.length === 0 ? (
        <div className={styles.empty}>
          <Nothing>{empty}</Nothing>
        </div>
      ) : (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard scrolls it where it is wider than the page
        <section className={styles.scroller} aria-label={`${label}, table`} tabIndex={0}>
          <table className={styles.list} aria-label={label}>
            <thead>
              <tr>
                <th scope="col">{first?.head}</th>
                {others.map((one) => (
                  <th key={one.head} scope="col">
                    {one.head}
                  </th>
                ))}
                {menu && (
                  <th scope="col">
                    <span className="only-read">More</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={keyOf(row)}>
                  <th scope="row">
                    {onOpen ? (
                      <button type="button" className={styles.open} onClick={() => onOpen(row)}>
                        {first?.show(row)}
                        <span className="only-read">{`, open ${nameOf(row)}`}</span>
                      </button>
                    ) : (
                      first?.show(row)
                    )}
                  </th>
                  {others.map((one) => (
                    <td key={one.head}>{one.show(row)}</td>
                  ))}
                  {menu && (
                    <td className={styles.more}>
                      <MenuButton icon="more" iconOnly iconAfter={undefined} kind="subtle" entries={menu(row)}>
                        {`More for ${nameOf(row)}`}
                      </MenuButton>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {children}
    </Card>
  );
}
