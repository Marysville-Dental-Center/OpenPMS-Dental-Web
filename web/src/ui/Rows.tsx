// SPDX-License-Identifier: AGPL-3.0-or-later
// Short lists within a card, of two lines each: what happened, and what is to do. Long ones and those with columns are a Grid.
import { type ReactNode, useId } from "react";
import type { IconName } from "./Icon";
import { Tile } from "./Mark";
import styles from "./Rows.module.css";

/** Around ActivityRow or TickRow. */
export function Rows({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul className={styles.rows} aria-label={label}>
      {children}
    </ul>
  );
}

/** One thing that happened: "Dec 29, Text from Ines, 4:10 PM". */
export function ActivityRow({
  day,
  icon,
  title,
  about,
  aside,
  onOpen,
}: {
  /** In words (`dayWords`). Empty where the row before has the same day. */
  day: string;
  icon: IconName;
  title: string;
  /** The second line. */
  about?: ReactNode;
  /** Small, at the right: the time, or who did it. */
  aside?: string | undefined;
  onOpen?: (() => void) | undefined;
}) {
  return (
    <li className={styles.activity}>
      <span className={styles.day}>{day}</span>
      <Tile icon={icon} isRound />
      <span className={styles.lines}>
        {onOpen ? (
          <button type="button" className={styles.open} onClick={onOpen}>
            {title}
          </button>
        ) : (
          <strong>{title}</strong>
        )}
        {about && <span className={styles.about}>{about}</span>}
      </span>
      {aside && <span className={styles.aside}>{aside}</span>}
    </li>
  );
}

/** One thing with its icon, which leads somewhere: "Medical history, 13 months old". */
export function LinkRow({
  icon,
  title,
  about,
  aside,
  onOpen,
}: {
  icon: IconName;
  title: string;
  about?: string | undefined;
  aside?: ReactNode;
  onOpen: () => void;
}) {
  return (
    <li className={styles.tick}>
      <Tile icon={icon} isRound />
      <span className={styles.lines}>
        <button type="button" className={styles.open} onClick={onOpen}>
          {title}
        </button>
        {about && <span className={styles.about}>{about}</span>}
      </span>
      {aside && <span className={styles.aside}>{aside}</span>}
    </li>
  );
}

/** One thing to do, with a box to tick when it is done. */
export function TickRow({
  title,
  about,
  checked,
  onChange,
  onOpen,
  why,
}: {
  title: string;
  about?: string | undefined;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Opens the thing itself; the box only ticks. */
  onOpen?: (() => void) | undefined;
  /** Why it can't be ticked. */
  why?: string | undefined;
}) {
  const id = useId();
  return (
    <li className={styles.tick}>
      <input
        id={`${id}-box`}
        type="checkbox"
        aria-labelledby={`${id}-title`}
        aria-describedby={about || why ? `${id}-about` : undefined}
        aria-disabled={why ? true : undefined}
        title={why}
        checked={checked}
        onChange={(event) => !why && onChange(event.target.checked)}
      />
      <span className={styles.lines}>
        {onOpen ? (
          <button type="button" id={`${id}-title`} className={styles.open} onClick={onOpen}>
            {title}
          </button>
        ) : (
          // Nothing else is opened by the words, so they belong to the box.
          <label htmlFor={`${id}-box`} className={styles.words}>
            <strong id={`${id}-title`}>{title}</strong>
          </label>
        )}
        {(about || why) && (
          <span id={`${id}-about`} className={styles.about}>
            {[about, why].filter(Boolean).join(". ")}
          </span>
        )}
      </span>
    </li>
  );
}
