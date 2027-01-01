// SPDX-License-Identifier: AGPL-3.0-or-later
// What a card says when it has nothing to show yet, or may not, or couldn't read it.
import type { ReactNode } from "react";
import { Button, blockedText } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Loading, Locked } from "../../ui/States";
import styles from "./Overview.module.css";
import type { Card, Gap } from "./reading";

/** The content of a card, or why it isn't there. */
export function Said<Facts>({ card, children }: { card: Card<Facts>; children: (facts: Facts) => ReactNode }) {
  if (card.is === "There") return children(card.facts);
  if (card.is === "Reading") return <Loading />;
  if (card.is === "NotAllowed") return <Locked needs={card.needs} />;
  const { title, text, request } = card.trouble;
  return (
    <div className={styles.failed} role="status">
      <p className={styles.said}>
        <Icon name="error" />
        <span>
          <strong>{title}</strong> {text}
          {request && <small>{` Request ${request}`}</small>}
        </span>
      </p>
      <Button onPress={card.retry}>Retry</Button>
    </div>
  );
}

/** One line for a part that is missing among others that are there. */
export function Missing({ what, card }: Gap) {
  if (card.is === "Reading") return <p className={styles.said}>{`${what}: still reading`}</p>;
  const isLocked = card.is === "NotAllowed";
  return (
    <div className={styles.missing}>
      <p className={styles.said}>
        <Icon name={isLocked ? "lock" : "error"} />
        <span>{`${what}: ${isLocked ? blockedText(card) : card.trouble.title}`}</span>
      </p>
      {!isLocked && (
        <Button kind="subtle" onPress={card.retry}>
          Retry
        </Button>
      )}
    </div>
  );
}
