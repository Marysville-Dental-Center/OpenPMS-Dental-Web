// SPDX-License-Identifier: AGPL-3.0-or-later
// A day and a time under one label: when something was sent, when somebody arrived.
import { useId } from "react";
import { DateField } from "./DateField";
import type { Day } from "./dates";
import styles from "./Field.module.css";
import { TimeField } from "./TimeField";

export interface DayTime {
  day: Day | null;
  /** Minutes after midnight. */
  minutes: number | null;
}

/** `now`: for the button Now, which fills in both. One without a day is no moment; what then counts is the page's to say. */
export function DateTimeField({
  label,
  value,
  onChange,
  fault,
  hint,
  now,
  readOnly = false,
  isWide,
}: {
  label: string;
  value: DayTime;
  /** With what is wrong with what is typed in either of them. */
  onChange: (value: DayTime, fault: string | null) => void;
  fault?: string | null | undefined;
  hint?: string | undefined;
  now?: { day: Day; minutes: number } | undefined;
  readOnly?: boolean;
  /** Over both columns of Fields. */
  isWide?: boolean;
}) {
  const id = useId();
  const { day, minutes } = value;
  return (
    <fieldset className={`${styles.moment} ${isWide ? styles.wide : ""}`} aria-describedby={hint ? id : undefined}>
      <legend>{label}</legend>
      <div className={styles.both}>
        <DateField
          label={`${label}: day`}
          labelHidden
          value={day}
          readOnly={readOnly}
          fault={fault}
          onChange={(next, wrong) => onChange({ day: next, minutes }, wrong)}
        />
        <TimeField
          label={`${label}: time`}
          labelHidden
          value={minutes}
          readOnly={readOnly}
          now={now?.minutes}
          // A time alone is today's, where the page says which day that is.
          onChange={(next, wrong) =>
            onChange({ day: day ?? (next === null ? null : (now?.day ?? null)), minutes: next }, wrong)
          }
        />
      </div>
      {hint && (
        <span id={id} className={styles.hint}>
          {hint}
        </span>
      )}
    </fieldset>
  );
}
