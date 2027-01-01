// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from "react";
import { Button } from "./Button";
import styles from "./MarkedBar.module.css";

/** At the foot of a list in which several rows are marked: how many, and what can be done with them. The grid shows it by itself. */
export function MarkedBar({ count, children, onClear }: { count: number; children: ReactNode; onClear: () => void }) {
  return (
    <section className={styles.bar} aria-label="Selected rows" data-foot="">
      <strong role="status">{`${count} selected`}</strong>
      {children}
      <Button kind="subtle" icon="close" iconOnly onPress={onClear}>
        Select nothing
      </Button>
    </section>
  );
}
