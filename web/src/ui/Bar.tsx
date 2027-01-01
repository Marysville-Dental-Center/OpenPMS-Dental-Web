// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from "react";
import styles from "./Bar.module.css";
import { Button } from "./Button";
import { Icon, type IconName } from "./Icon";

export type BarKind = "info" | "done" | "warning" | "danger";

const looks: Record<BarKind, { icon: IconName; word: string }> = {
  info: { icon: "info", word: "Note" },
  done: { icon: "done", word: "Done" },
  warning: { icon: "warning", word: "Attention" },
  danger: { icon: "error", word: "Error" },
};

/**
 * Says something at the top of a page or panel, or across the window, without standing in the way. Errors are read out at once, the rest
 * when there is a pause.
 */
export function Bar({
  kind,
  children,
  actions,
  isDark,
  isFlat,
  onClose,
}: {
  kind: BarKind;
  children: ReactNode;
  /** What one can do about it: buttons. */
  actions?: ReactNode;
  /** Floats over the page for a few seconds: a word about what was done. */
  isDark?: boolean;
  /** From edge to edge of a card or a page: without corners. */
  isFlat?: boolean;
  onClose?: () => void;
}) {
  const look = looks[kind];
  return (
    <div
      className={`${styles.bar} ${styles[kind] ?? ""} ${isDark ? styles.dark : ""} ${isFlat ? styles.flat : ""}`}
      role={kind === "danger" ? "alert" : "status"}
    >
      <Icon name={look.icon} />
      <span className="only-read">{look.word}: </span>
      <div className={styles.words}>{children}</div>
      {actions}
      {onClose && (
        <Button kind="subtle" icon="close" iconOnly onPress={onClose}>
          Close this message
        </Button>
      )}
    </div>
  );
}
