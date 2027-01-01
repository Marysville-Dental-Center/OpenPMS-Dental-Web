// SPDX-License-Identifier: AGPL-3.0-or-later
// A part of the school's page: its name, its buttons, and a list.
import type { ReactNode } from "react";
import { NotRead } from "../../app/NotRead";
import { type Blocked, Button } from "../../ui/Button";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { Loading } from "../../ui/States";
import styles from "./School.module.css";

export function Part({
  title,
  isReady,
  error,
  onRetry,
  add,
  buttons,
  children,
}: {
  title: string;
  isReady: boolean;
  error: unknown;
  onRetry: () => void;
  add?: Blocked & { onPress: () => void };
  buttons?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <div className={styles.head}>
        <h2>{title}</h2>
        <div className={styles.buttons}>
          {buttons}
          {add && (
            <Button kind="primary" icon="add" {...add}>
              Add
            </Button>
          )}
        </div>
      </div>
      {isReady ? children : error ? <NotRead error={error} onRetry={onRetry} /> : <Loading />}
    </>
  );
}

export function Table<Row>({
  label,
  rows,
  columns,
  keyOf,
  onOpen,
  onSelect,
  empty,
}: {
  label: string;
  rows: readonly Row[];
  columns: readonly Column<Row>[];
  keyOf: (row: Row) => number;
  onOpen?: (row: Row) => void;
  /** Which one is chosen, by its number. */
  onSelect?: (num: number | null) => void;
  empty: string;
}) {
  return (
    <div className={styles.list}>
      <Grid
        label={label}
        rows={rows}
        columns={columns}
        rowKey={keyOf}
        {...(onOpen && {
          onOpen,
          menu: ([one]: readonly Row[]) => (one ? [{ text: "Open", keys: "Enter", onSelect: () => onOpen(one) }] : []),
        })}
        {...(onSelect && { onSelect: (chosen: ReadonlySet<Key>) => onSelect(Number([...chosen][0]) || null) })}
        empty={empty}
      />
    </div>
  );
}
