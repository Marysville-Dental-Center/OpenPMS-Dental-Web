// SPDX-License-Identifier: AGPL-3.0-or-later
// What is said in a question or a bar, where it has more than one line.
import type { ReactNode } from "react";
import type { Address } from "./address";
import styles from "./Edit.module.css";

export const inLines = (text: string): ReactNode => <span className={styles.said}>{text}</span>;

const rows = [
  ["Address", "Address"],
  ["Address2", "Address2"],
  ["City", "City"],
  ["State", "ST"],
  ["Zip", "Zip"],
] as const;

/** What was typed beside what the postal service recommends. What differs stands out. */
export const addressCompare = (typed: Address, recommended: Address, note: string): ReactNode => (
  <div className={styles.compare}>
    <p>The United States Postal Service has recommended the following changes to the address you provided.</p>
    <table>
      <thead>
        <tr>
          <td />
          <th scope="col">You typed</th>
          <th scope="col">Recommended</th>
        </tr>
      </thead>
      <tbody>
        {rows
          .filter(([field]) => typed[field] || recommended[field])
          .map(([field, label]) => (
            <tr key={field}>
              <th scope="row">{label}</th>
              <td>{typed[field]}</td>
              <td>
                {typed[field] === recommended[field] ? recommended[field] : <strong>{recommended[field]}</strong>}
              </td>
            </tr>
          ))}
      </tbody>
    </table>
    {note && <p>{note}</p>}
    <p>Would you like to accept the changes?</p>
  </div>
);
