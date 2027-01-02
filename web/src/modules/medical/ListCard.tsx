// SPDX-License-Identifier: AGPL-3.0-or-later
// One list of the page in its card: names that open their entry, a menu for each row, and the way to what is hidden or has no room.
import { Fragment, type ReactNode, useState } from "react";
import { type Blocked, Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { Nothing } from "../../ui/States";
import styles from "./Medical.module.css";

export interface ListColumn<Row> {
  head: string;
  show: (row: Row) => ReactNode;
  /** Of numbers, which stand below each other. */
  isNumber?: boolean;
  /** One word, which is never broken. */
  isShort?: boolean;
}
export interface RowAbout {
  key: string | number;
  /** In the first column, and what opens the entry. */
  name: string;
  look?: "danger" | "plain" | undefined;
  /** A line below the row. */
  note?: string | undefined;
  /** Nothing to open: the entry can't be shown. */
  onOpen?: (() => void) | undefined;
  menu: MenuEntries;
}

/** So many rows show at first; the rest when somebody asks. */
const usual = 8;

export function ListCard<Row>({
  title,
  head,
  rows,
  hidden,
  columns,
  about,
  empty,
  note,
  add,
  foot,
  most = usual,
}: {
  title: string;
  /** Of the first column. */
  head: string;
  rows: readonly Row[];
  /** What shows only when somebody asks: what is inactive, and the word for it: "Inactive", "Discontinued". */
  hidden?: { rows: readonly Row[]; word: string; isShown: boolean; onShow: (isShown: boolean) => void };
  columns: readonly ListColumn<Row>[];
  about: (row: Row) => RowAbout;
  empty: string;
  /** Above the list, also where it is empty. */
  note?: ReactNode;
  /** Not there when it can't be done; then it stands in the page's menu with the reason. */
  add?: ({ name: string; onPress: () => void } & Blocked) | undefined;
  foot?: ReactNode;
  most?: number;
}) {
  const [isAll, setAll] = useState(false);
  const all = hidden?.isShown ? [...rows, ...hidden.rows] : rows;
  // One row more takes no more room than the button that hides it.
  const shown = isAll || all.length <= most + 1 ? all : all.slice(0, most);
  return (
    <Card
      title={title}
      isFlush
      actions={
        <>
          {hidden && hidden.rows.length > 0 && (
            <Button kind="subtle" onPress={() => hidden.onShow(!hidden.isShown)}>
              {hidden.isShown ? `Hide ${hidden.word}` : `Show ${hidden.word} ${hidden.rows.length}`}
            </Button>
          )}
          {add && !add.needs && !add.why && (
            <Button icon="add" onPress={add.onPress}>
              Add<span className="only-read">{add.name.slice(3)}</span>
            </Button>
          )}
        </>
      }
    >
      {note && <div className={styles.fromForms}>{note}</div>}
      {all.length === 0 ? (
        <div className={styles.empty}>
          <Nothing>{empty}</Nothing>
        </div>
      ) : (
        <div className={styles.scroller}>
          <table className={styles.list} aria-label={title}>
            <thead>
              <tr>
                <th scope="col">{head}</th>
                {columns.map((one) => (
                  <th key={one.head} scope="col" className={one.isNumber ? styles.number : undefined}>
                    {one.head}
                  </th>
                ))}
                <th scope="col">
                  <span className="only-read">What can be done</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const { key, name, look, note, onOpen, menu } = about(row);
                return (
                  <Fragment key={key}>
                    <tr>
                      <th scope="row" className={look === "plain" ? styles.short : undefined}>
                        {onOpen ? (
                          <button
                            type="button"
                            className={`${styles.open} ${look === "danger" ? styles.danger : look === "plain" ? styles.plain : ""}`}
                            onClick={onOpen}
                          >
                            {name}
                          </button>
                        ) : (
                          name
                        )}
                      </th>
                      {columns.map((one) => (
                        <td
                          key={one.head}
                          className={one.isNumber ? styles.number : one.isShort ? styles.short : undefined}
                        >
                          {one.show(row)}
                        </td>
                      ))}
                      <td className={styles.more}>
                        <MenuButton kind="subtle" icon="more" iconOnly iconAfter={undefined} head={name} entries={menu}>
                          {`More for ${name}`}
                        </MenuButton>
                      </td>
                    </tr>
                    {note && (
                      <tr className={styles.note}>
                        <td colSpan={columns.length + 2}>{note}</td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {shown.length < all.length && (
        <div className={styles.all}>
          <Button kind="subtle" onPress={() => setAll(true)}>{`Show all ${all.length}`}</Button>
        </div>
      )}
      {foot}
    </Card>
  );
}
