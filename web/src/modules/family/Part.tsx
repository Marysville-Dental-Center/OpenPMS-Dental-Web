// SPDX-License-Identifier: AGPL-3.0-or-later
import { type ReactNode, useId } from "react";
import styles from "./Family.module.css";

/** A section of the page: its heading, what can be done with it, and what it shows. */
export function Part({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={styles.part}>
      <div className={styles.partHead}>
        <h2 id={id}>{title}</h2>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/** A list as high as its rows: the page scrolls, and not the list. */
export const Whole = ({ children }: { children: ReactNode }) => <div className={styles.whole}>{children}</div>;
