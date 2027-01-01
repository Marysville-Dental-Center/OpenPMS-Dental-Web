// SPDX-License-Identifier: AGPL-3.0-or-later
// One of six to eight in one line, where all of them have to be in view all day: the parts of the Chart and the entry statuses. The shared
// Segments make a menu of more than five. It takes the same inputs, so that one can take the place of the other.
import { useId } from "react";
import type { Segment } from "../../ui/Segments";
import styles from "./LongSegments.module.css";

export function LongSegments<Value extends string | number>({
  label,
  value,
  segments,
  isClosed = false,
  onChange,
}: {
  label: string;
  value: Value;
  segments: readonly Segment<Value>[];
  /** Nothing can be chosen now, and what stands beside it says why. */
  isClosed?: boolean;
  onChange: (value: Value) => void;
}) {
  const name = useId();
  return (
    <fieldset className={styles.segments} disabled={isClosed}>
      <legend className="only-read">{label}</legend>
      {segments.map((one) => (
        <label key={one.value} className={styles.segment}>
          <input
            type="radio"
            name={name}
            className="only-read"
            checked={one.value === value}
            onChange={() => onChange(one.value)}
          />
          {one.text}
        </label>
      ))}
    </fieldset>
  );
}
