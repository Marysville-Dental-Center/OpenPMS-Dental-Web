// SPDX-License-Identifier: AGPL-3.0-or-later
import styles from "./Star.module.css";

/** One of the practice's favorites. Drawn here, as no other part of the app has one. */
export function Star() {
  return (
    <svg className={styles.star} viewBox="0 0 18 18" role="img" aria-label="Favorite">
      <path d="M9 1.8l2.2 4.7 5 .6-3.7 3.5 1 5.1L9 13.2l-4.5 2.5 1-5.1L1.8 7.1l5-.6z" />
    </svg>
  );
}
