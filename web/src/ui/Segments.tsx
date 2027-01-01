// SPDX-License-Identifier: AGPL-3.0-or-later
import { useId } from "react";
import { MenuButton } from "./Menu";
import styles from "./Segments.module.css";

export interface Segment<Value> {
  value: Value;
  text: string;
}

const most = 5;

/** One of a few that lie side by side: a plan, a view, a filter. With more than five it is a menu by itself. Arrow keys choose. */
export function Segments<Value extends string | number>({
  label,
  value,
  segments,
  onChange,
}: {
  /** What one chooses, for those who hear the page. */
  label: string;
  value: Value;
  segments: readonly Segment<Value>[];
  onChange: (value: Value) => void;
}) {
  const name = useId();
  if (segments.length > most)
    return (
      <MenuButton
        entries={segments.map((one) => ({
          text: one.text,
          isChecked: one.value === value,
          onSelect: () => onChange(one.value),
        }))}
      >
        {segments.find((one) => one.value === value)?.text ?? label}
      </MenuButton>
    );
  return (
    <fieldset className={styles.segments}>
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
