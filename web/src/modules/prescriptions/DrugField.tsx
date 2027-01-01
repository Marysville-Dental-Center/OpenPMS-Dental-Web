// SPDX-License-Identifier: AGPL-3.0-or-later
// Select Prescription, as the field Drug: one types a name of one's own, or takes one of the practice's templates, which open below it.
import { type KeyboardEvent, type Ref, type RefObject, useEffect, useId, useRef, useState } from "react";
import { Field, type FieldProps } from "../../ui/Field";
import fieldStyles from "../../ui/Field.module.css";
import { Mark } from "../../ui/Mark";
import { usePopover } from "../../ui/popover";
import popover from "../../ui/popover.module.css";
import styles from "./Prescriptions.module.css";
import { longest, type Template, templatesFor } from "./rx";

export interface DrugFieldProps extends Omit<FieldProps, "label"> {
  value: string;
  templates: readonly Template[];
  onChange: (value: string) => void;
  onPick: (template: Template) => void;
  /** Begins empty. Not there where each prescription needs a template. */
  onBlank?: (() => void) | undefined;
  readOnly?: boolean;
  ref?: Ref<HTMLInputElement>;
}

export function DrugField({
  value,
  templates,
  onChange,
  onPick,
  onBlank,
  readOnly = false,
  ref,
  ...rest
}: DrugFieldProps) {
  const at = useRef<HTMLSpanElement>(null);
  const id = useId();
  const [isOpen, setOpen] = useState(false);
  /** Only what is typed since it opened is a search. What stood there already is a name. */
  const [searched, setSearched] = useState("");
  const [isControlledOnly, setControlledOnly] = useState(false);
  const [active, setActive] = useState(-1);
  const found = templatesFor(templates, searched, isControlledOnly);
  const now = Math.min(active, found.length - 1);
  const canOpen = !readOnly && templates.length > 0;
  const open = () => {
    setSearched("");
    setActive(-1);
    setOpen(canOpen);
  };
  const close = () => setOpen(false);
  const pick = (template: Template) => {
    close();
    onPick(template);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    const chosen = found[now];
    if (step && !isOpen) open();
    else if (step) setActive(Math.max(0, Math.min(now + step, found.length - 1)));
    else if (event.key === "Enter" && isOpen && chosen) pick(chosen);
    else if (event.key === "Escape" && isOpen) close();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <Field label="Drug" isWide {...rest}>
      {(ties) => (
        // biome-ignore lint/a11y/noStaticElementInteractions: it only notices that somebody went elsewhere
        <span
          ref={at}
          className={styles.drug}
          onBlur={({ relatedTarget }) => {
            if (!at.current?.contains(relatedTarget)) close();
          }}
        >
          <input
            {...ties}
            ref={ref}
            type="text"
            role="combobox"
            className={fieldStyles.input}
            aria-expanded={isOpen}
            aria-controls={isOpen ? id : undefined}
            aria-activedescendant={isOpen && found[now] ? `${id}-${now}` : undefined}
            aria-autocomplete="list"
            value={value}
            maxLength={longest.Drug}
            readOnly={readOnly}
            autoComplete="off"
            spellCheck={false}
            onClick={() => !isOpen && open()}
            onKeyDown={onKeyDown}
            onChange={(event) => {
              setSearched(event.target.value);
              setActive(-1);
              setOpen(canOpen);
              onChange(event.target.value);
            }}
          />
          {isOpen && (
            <Templates
              id={id}
              at={at}
              found={found}
              active={now}
              isControlledOnly={isControlledOnly}
              onControlledOnly={setControlledOnly}
              onPick={pick}
              onBlank={
                onBlank &&
                (() => {
                  close();
                  onBlank();
                })
              }
              onLeave={close}
            />
          )}
        </span>
      )}
    </Field>
  );
}

function Templates({
  id,
  at,
  found,
  active,
  isControlledOnly,
  onControlledOnly,
  onPick,
  onBlank,
  onLeave,
}: {
  id: string;
  at: RefObject<HTMLElement | null>;
  found: readonly Template[];
  active: number;
  isControlledOnly: boolean;
  onControlledOnly: (is: boolean) => void;
  onPick: (template: Template) => void;
  onBlank: (() => void) | undefined;
  onLeave: () => void;
}) {
  const box = usePopover(at, onLeave);
  useEffect(() => {
    document.getElementById(`${id}-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [id, active]);
  return (
    <div
      ref={box}
      popover="manual"
      className={`${popover.box} ${styles.templates}`}
      style={{ width: at.current?.offsetWidth }}
    >
      <div id={id} role="listbox" aria-label="Templates" className={styles.found}>
        {found.map((one, index) => (
          // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/useFocusableInteractive: the field has the keyboard
          <div
            key={one.RxDefNum}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === active}
            className={`${styles.template} ${index === active ? styles.active : ""}`}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => onPick(one)}
          >
            <strong>{one.Drug}</strong>
            {one.IsControlled && <Mark kind="attention">Controlled</Mark>}
            <span className={styles.about}>
              {[one.Sig, one.Disp && `Disp ${one.Disp}`, one.Refills && `Refills ${one.Refills}`]
                .filter(Boolean)
                .join(" · ")}
            </span>
            {one.Notes && <span className={styles.about}>{one.Notes}</span>}
          </div>
        ))}
      </div>
      <p role="status" className={found.length === 0 ? styles.quiet : "only-read"}>
        {found.length === 0
          ? "No template is called so. What you typed stays as your own words."
          : `${found.length} found`}
      </p>
      <div className={styles.foot}>
        <label>
          <input
            type="checkbox"
            checked={isControlledOnly}
            onChange={(event) => onControlledOnly(event.target.checked)}
          />
          Controlled Only
        </label>
        {onBlank && (
          <button type="button" onClick={onBlank}>
            Blank
          </button>
        )}
      </div>
    </div>
  );
}
