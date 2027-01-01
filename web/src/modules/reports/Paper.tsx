// SPDX-License-Identifier: AGPL-3.0-or-later
// The report on paper: its title, the practice, the period, and every row, with the heads again on each page. It is there only while the
// browser prints.
import { createPortal } from "react-dom";
import type { Sheet } from "./file";
import styles from "./Paper.module.css";
import { headingOf, isSum } from "./table";

/** As wide on the screen as what still reads well on paper that stands upright. */
const upright = 860;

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
  // Across when it is too wide to stand upright. The print window can still turn it.
  const isWide = sheets.some(
    ({ columns }) => columns.reduce((sum, { width, isExtra }) => sum + (isExtra ? 0 : width), 0) > upright,
  );
  // Beside the page, so that the page itself can stay away from the paper.
  return createPortal(
    <div className={styles.paper} data-paper="" data-across={isWide || undefined}>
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
