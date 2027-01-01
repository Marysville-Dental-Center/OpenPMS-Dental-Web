// SPDX-License-Identifier: AGPL-3.0-or-later
// A color that the practice gives to a provider, a definition, a status.
import { type RefObject, useEffect, useRef, useState } from "react";
import styles from "./ColorField.module.css";
import { Field, type FieldProps } from "./Field";
import fieldStyles from "./Field.module.css";
import { Icon } from "./Icon";
import { usePopover } from "./popover";
import popover from "./popover.module.css";
import { swatches } from "./swatches";

const isColor = (text: string) => /^#?[0-9a-f]{6}$/i.test(text.trim());
const tidy = (text: string) => `#${text.trim().replace("#", "").toLowerCase()}`;
const nameOf = (color: string) => swatches.find((one) => one.color === color)?.name ?? color.toUpperCase();

export interface ColorFieldProps extends Omit<FieldProps, "required" | "fault"> {
  /** #rrggbb */
  value: string;
  onChange: (value: string) => void;
  readOnly?: boolean;
}

export function ColorField(props: ColorFieldProps) {
  const { value, onChange, readOnly } = props;
  const [isOpen, setOpen] = useState(false);
  const at = useRef<HTMLButtonElement>(null);
  const color = value.toLowerCase();
  return (
    <Field {...props}>
      {({ id, "aria-describedby": told }) => (
        <>
          <button
            id={id}
            aria-describedby={told}
            ref={at}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={isOpen}
            disabled={readOnly}
            className={`${fieldStyles.input} ${styles.field}`}
            onClick={() => setOpen(!isOpen)}
          >
            <i className={styles.dot} style={{ backgroundColor: color }} />
            <span>{nameOf(color)}</span>
            <Icon name="down" />
          </button>
          {isOpen && (
            <Colors
              label={props.label}
              at={at}
              value={color}
              onChange={onChange}
              onLeave={() => setOpen(false)}
              onClose={() => {
                setOpen(false);
                at.current?.focus();
              }}
            />
          )}
        </>
      )}
    </Field>
  );
}

function Colors({
  label,
  at,
  value,
  onChange,
  onLeave,
  onClose,
}: {
  label: string;
  at: RefObject<HTMLElement | null>;
  value: string;
  onChange: (value: string) => void;
  onLeave: () => void;
  onClose: () => void;
}) {
  const box = usePopover(at, onLeave);
  const [before] = useState(value);
  const [text, setText] = useState(value.toUpperCase());
  useEffect(() => {
    const all = box.current?.querySelectorAll<HTMLElement>("button") ?? [];
    ([...all].find((one) => one.getAttribute("aria-pressed") === "true") ?? all[0])?.focus();
  }, [box]);
  return (
    <div
      ref={box}
      popover="manual"
      role="dialog"
      aria-label={label}
      className={`${popover.box} ${styles.box}`}
      onKeyDown={(event) => {
        const isButton = (event.target as Element).tagName === "BUTTON";
        if (event.key !== "Escape" && (event.key !== "Enter" || isButton)) return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <div className={styles.swatches}>
        {swatches.map(({ name, color }) => (
          <button
            key={color}
            type="button"
            aria-label={name}
            aria-pressed={color === value}
            title={name}
            style={{ backgroundColor: color }}
            onClick={() => {
              setText(color.toUpperCase());
              onChange(color);
            }}
          />
        ))}
      </div>
      <div className={styles.line}>
        <label>
          Hex{" "}
          <input
            type="text"
            className={fieldStyles.input}
            value={text}
            maxLength={7}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={!isColor(text) || undefined}
            onChange={(event) => {
              setText(event.target.value);
              if (isColor(event.target.value)) onChange(tidy(event.target.value));
            }}
          />
        </label>
        <span>
          before <i className={styles.dot} style={{ backgroundColor: before }} />
        </span>
        <span>
          now <i className={styles.dot} style={{ backgroundColor: value }} />
        </span>
      </div>
    </div>
  );
}
