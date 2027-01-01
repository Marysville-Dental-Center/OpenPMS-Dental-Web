// SPDX-License-Identifier: AGPL-3.0-or-later
// Some days of the week, as bits: Sunday 1 to Saturday 64.
import { CheckField } from "../../../ui/Field";
import styles from "./Maintenance.module.css";
import { dayNames, hasDay, withDay } from "./schedule";

export function Weekdays({
  label,
  value,
  fault,
  onChange,
}: {
  label: string;
  value: number;
  fault?: string | null | undefined;
  onChange: (value: number) => void;
}) {
  return (
    <fieldset className={styles.weekdays}>
      <legend>{label}</legend>
      {dayNames.map((name, day) => (
        <CheckField
          key={name}
          label={name}
          checked={hasDay(value, day)}
          onChange={(is) => onChange(withDay(value, day, is))}
        />
      ))}
      {fault && <p role="alert">{fault}</p>}
    </fieldset>
  );
}
