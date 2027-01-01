// SPDX-License-Identifier: AGPL-3.0-or-later
import styles from "./Icon.module.css";
import { lines } from "./icons.data";

export type IconName = keyof typeof lines;

/** A picture beside words. It is never the only thing that says something, so those who hear the page don't hear it. */
export function Icon({ name, size }: { name: IconName; size?: "large" }) {
  return (
    <svg
      className={size ? styles.large : styles.icon}
      viewBox="0 0 18 18"
      strokeWidth={name === "more" ? 2.8 : 1.7}
      aria-hidden="true"
      focusable="false"
    >
      <path d={lines[name]} />
    </svg>
  );
}
