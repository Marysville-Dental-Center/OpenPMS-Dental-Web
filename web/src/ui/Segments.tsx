// SPDX-License-Identifier: AGPL-3.0-or-later
import { useId } from "react";
import { MenuButton } from "./Menu";
import styles from "./Segments.module.css";

export interface Segment<Value> {
  value: Value;
  text: string;
  /** More about it, when the mouse rests there. */
  hint?: string | undefined;
}

/** One of a few that lie side by side: a plan, a view, a filter. With more than five it is a menu by itself (`most`). Arrow keys choose. */
export function Segments<Value extends string | number>({
  label,
  value,
  segments,
  most = 5,
  onChange,
  onOpen,
}: {
  /** What one chooses, for those who hear the page. */
  label: string;
  value: Value;
  segments: readonly Segment<Value>[];
  /** More of them side by side, where they are short and there is room in each window. */
  most?: number;
  onChange: (value: Value) => void;
  /** A double click: what the thing itself opens, as a chart view its settings. Nothing may be only there. */
  onOpen?: (value: Value) => void;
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
        <label
          key={one.value}
          className={styles.segment}
          title={one.hint}
          onDoubleClick={onOpen && (() => onOpen(one.value))}
        >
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
