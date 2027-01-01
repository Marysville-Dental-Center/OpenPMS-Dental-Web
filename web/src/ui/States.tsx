// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from "react";
import { type Blocked, Button, blockedText } from "./Button";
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
      {onRetry && <Button onPress={onRetry}>Retry</Button>}
      {request && <p className={styles.request}>Request {request}</p>}
    </div>
  );
}

/** A part of a page that this person may not see: it stands there and says what is missing. */
export function Locked(blocked: Blocked) {
  return (
    <p className={styles.locked}>
      <Icon name="lock" />
      <span>Not shown to you. {blockedText(blocked)}</span>
    </p>
  );
}

/** One line in a card where there is nothing yet, with the button that begins it. */
export function Nothing({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <div className={styles.nothing}>
      <p>{children}</p>
      {action}
    </div>
  );
}

/** A card, or a part of one, that couldn't be read while the rest of the page is there. */
export function Unread({ children = "This couldn't be read.", onRetry }: { children?: string; onRetry: () => void }) {
  return (
    <p className={styles.unread} role="alert">
      <Icon name="warning" />
      <span>{children}</span>
      <Button kind="subtle" onPress={onRetry}>
        Retry
      </Button>
    </p>
  );
}
