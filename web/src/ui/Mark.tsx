// SPDX-License-Identifier: AGPL-3.0-or-later
// Small signs beside a name: a mark, a status, a person's letters, how much is used.
import type { CSSProperties } from "react";
import { Icon, type IconName } from "./Icon";
import styles from "./Mark.module.css";

export type MarkKind = "plain" | "accent" | "good" | "attention" | "danger";

/** One or two words on a light ground: "Premedicate", "Preauthorized". The color only repeats what the words say. */
export function Mark({ kind = "plain", icon, children }: { kind?: MarkKind; icon?: IconName; children: string }) {
  return (
    <span className={`${styles.mark} ${styles[kind] ?? ""}`}>
      {icon && <Icon name={icon} />}
      {children}
    </span>
  );
}

/**
 * The status of something: a dot and its word, "Arrived", "Seated". `color` is the practice's own (#rrggbb) for the dot and goes before
 * ours. `isMark` puts it on white, where it stands on a colored ground.
 */
export function Status({
  kind = "plain",
  color,
  isMark,
  children,
}: {
  kind?: MarkKind;
  color?: string | undefined;
  isMark?: boolean;
  children: string;
}) {
  return (
    <span className={`${styles.status} ${styles[`${kind}Dot`] ?? ""} ${isMark ? styles.onWhite : ""}`}>
      <i style={color ? { backgroundColor: color } : undefined} />
      {children}
    </span>
  );
}

/** An icon on the light blue: at the head of a card, or before a line of a list (`isRound`). */
export function Tile({ icon, isRound }: { icon: IconName; isRound?: boolean }) {
  return (
    <span className={`${styles.tile} ${isRound ? styles.round : ""}`}>
      <Icon name={icon} />
    </span>
  );
}

/** The letters of somebody in a circle, until there is a picture. The name stands beside it, so nobody hears them. */
export function Face({ letters, size }: { letters: string; size?: "small" | "large" }) {
  return (
    <span className={`${styles.face} ${size ? styles[size] : ""}`} aria-hidden="true">
      {letters}
    </span>
  );
}

/** How much of something is left or used: "Annual maximum, $1,050 of $1,500 left". */
export function Meter({
  label,
  text,
  value,
  max,
  amount,
}: {
  label: string;
  text: string;
  value: number;
  max: number;
  /** The one number that counts, large above the rest: "$1,050". */
  amount?: string | undefined;
}) {
  const share = max > 0 ? Math.max(0, Math.min(value / max, 1)) : 0;
  return (
    <div className={styles.meter}>
      {amount && <b className={styles.amount}>{amount}</b>}
      <span>{label}</span>
      <strong>{text}</strong>
      <span
        role="img"
        aria-label={`${Math.round(share * 100)} %`}
        className={styles.track}
        style={{ "--share": share } as CSSProperties}
      />
    </div>
  );
}
