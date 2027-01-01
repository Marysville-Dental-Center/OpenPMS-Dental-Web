// SPDX-License-Identifier: AGPL-3.0-or-later
// Results as a laboratory writes them: what is out of range is red, and a word says it as well.
import { Mark } from "../../ui/Mark";
import { MenuButton, type MenuEntry } from "../../ui/Menu";
import styles from "./Labs.module.css";
import type { ResultRow } from "./results";

export function ResultTable({
  label,
  rows,
  menu,
  onOpen,
}: {
  label: string;
  rows: readonly ResultRow[];
  menu?: (row: ResultRow) => readonly MenuEntry[];
  /** A name that opens its result. */
  onOpen?: (row: ResultRow, index: number) => void;
}) {
  const has = (field: "range" | "lab" | "comments") => rows.some((row) => row[field]);
  const columns = 4 + Number(has("range")) + Number(has("lab")) + Number(Boolean(menu));
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard scrolls it where it is wider than the page
    <section className={styles.scroller} aria-label={`${label}, table`} tabIndex={0}>
      <table className={styles.results} aria-label={label}>
        <thead>
          <tr>
            <th scope="col">Test / Result</th>
            <th scope="col">Value</th>
            <th scope="col">Units</th>
            {has("range") && <th scope="col">Reference Interval</th>}
            <th scope="col">Flag</th>
            {has("lab") && <th scope="col">Lab</th>}
            {menu && (
              <th scope="col">
                <span className="only-read">More</span>
              </th>
            )}
          </tr>
        </thead>
        {rows.map((row, index) => {
          const isOut = row.flags.some((flag) => flag.kind === "danger");
          return (
            <tbody key={row.key}>
              {row.group && (
                <tr>
                  <th scope="rowgroup" colSpan={columns} className={styles.group}>
                    {row.group}
                  </th>
                </tr>
              )}
              <tr>
                <th scope="row">
                  {onOpen ? (
                    <button type="button" className={styles.open} onClick={() => onOpen(row, index)}>
                      {row.name}
                    </button>
                  ) : (
                    row.name
                  )}
                </th>
                <td className={isOut ? styles.outside : styles.value}>{row.value}</td>
                <td>{row.units}</td>
                {has("range") && <td>{row.range}</td>}
                <td>
                  <span className={styles.flags}>
                    {row.flags.map((flag) => (
                      <Mark key={flag.text} kind={flag.kind}>
                        {flag.text}
                      </Mark>
                    ))}
                  </span>
                </td>
                {has("lab") && <td>{row.lab}</td>}
                {menu && (
                  <td className={styles.more}>
                    <MenuButton icon="more" iconOnly iconAfter={undefined} kind="subtle" entries={menu(row)}>
                      {`More for ${row.name}`}
                    </MenuButton>
                  </td>
                )}
              </tr>
              {row.comments && (
                <tr className={styles.comment}>
                  <td colSpan={columns}>{row.comments}</td>
                </tr>
              )}
            </tbody>
          );
        })}
      </table>
    </section>
  );
}
