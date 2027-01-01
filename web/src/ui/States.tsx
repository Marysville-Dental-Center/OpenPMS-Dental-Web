// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from "react";
import { Button } from "./Button";
import { Icon } from "./Icon";
import styles from "./States.module.css";

/** Shown only when it takes longer than a moment, so that a quick answer doesn't flicker. */
export function Loading({ children = "Loading" }: { children?: string }) {
  return (
    <div className={styles.loading} role="status">
      <span className={styles.ring} aria-hidden="true" />
      {children}
    </div>
  );
}

/** Nothing to show, and why: an empty list, a page that isn't built yet. */
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className={styles.state}>
      <h2>{title}</h2>
      {children}
    </div>
  );
}

/** A screen that couldn't be read. */
export function Failed({
  title,
  children,
  request,
  onRetry,
}: {
  title: string;
  /** What one can do now. */
  children?: ReactNode;
  /** The number with which support finds it in the log. */
  request?: string | undefined;
  onRetry?: () => void;
}) {
  return (
    <div className={styles.state} role="alert">
      <h2 className={styles.failed}>
        <Icon name="error" /> {title}
      </h2>
      {children}
      {onRetry && <Button onPress={onRetry}>Try again</Button>}
      {request && <p className={styles.request}>Request {request}</p>}
    </div>
  );
}
