// SPDX-License-Identifier: AGPL-3.0-or-later
// The report on paper: its title, the practice, the period, and every row, with the heads again on each page. It is there only while the
// browser prints.
import { createPortal } from "react-dom";
import type { Sheet } from "./file";
import styles from "./Paper.module.css";
import { headingOf, isSum } from "./table";

export function Paper({
  title,
  lines,
  sheets,
}: {
  title: string;
  /** Below the title: the practice, the period, whose rows. */
  lines: readonly string[];
  sheets: readonly Sheet[];
}) {
  // Beside the page, so that the page itself can stay away from the paper.
  return createPortal(
    <div className={styles.paper} data-paper="">
      <h1>{title}</h1>
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {sheets
        .map(({ columns: all, ...sheet }) => ({ ...sheet, columns: all.filter(({ isExtra }) => !isExtra) }))
        .map((sheet) => (
          <table key={sheet.title}>
            {sheets.length > 1 && <caption>{sheet.title}</caption>}
            <thead>
              <tr>
                {sheet.columns.map(({ id, head, align }) => (
                  <th key={id} scope="col" data-right={align === "right" || undefined}>
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.lines.map((line) => (
                <tr key={line.key} data-sum={isSum(line) || undefined}>
                  {headingOf(line) !== undefined && <td colSpan={sheet.columns.length}>{headingOf(line)}</td>}
                  {(headingOf(line) === undefined ? sheet.columns : []).map(({ id, text, align }) => (
                    <td key={id} data-right={align === "right" || undefined}>
                      {text(line)}
                    </td>
                  ))}
                </tr>
              ))}
              {sheet.columns.some(({ total }) => total !== undefined) && (
                <tr data-sum="">
                  {sheet.columns.map(({ id, total, align }) => (
                    <td key={id} data-right={align === "right" || undefined}>
                      {total}
                    </td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        ))}
    </div>,
    document.body,
  );
}
