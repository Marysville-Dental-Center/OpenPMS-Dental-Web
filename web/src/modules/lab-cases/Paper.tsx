// SPDX-License-Identifier: AGPL-3.0-or-later
// The list on paper, with its heads again on each page. It is there only while the browser prints.
import { createPortal } from "react-dom";
import type { Column } from "../../ui/grid/arrange";
import styles from "./Paper.module.css";

export function Paper<Row>({
  title,
  columns,
  rows,
  rowKey,
}: {
  title: string;
  columns: readonly Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string | number;
}) {
  // Beside the page, so that the page itself can stay away from the paper.
  return createPortal(
    <div className={styles.paper} data-paper="">
      <h1>{title}</h1>
      <table>
        <thead>
          <tr>
            {columns.map(({ id, head }) => (
              <th key={id} scope="col">
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map(({ id, text }) => (
                <td key={id}>{text(row)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>,
    document.body,
  );
}
