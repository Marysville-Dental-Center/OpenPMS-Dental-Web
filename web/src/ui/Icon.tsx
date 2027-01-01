// SPDX-License-Identifier: AGPL-3.0-or-later
import styles from "./Icon.module.css";
import { outlines } from "./icons.data";

export type IconName = keyof typeof outlines;

/** A picture beside words. It is never the only thing that says something, so those who hear the page don't hear it. */
export function Icon({ name, size }: { name: IconName; size?: "large" }) {
  return (
    <svg className={size ? styles.large : styles.icon} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d={outlines[name]} />
    </svg>
  );
}
