// SPDX-License-Identifier: AGPL-3.0-or-later
import { type KeyboardEvent, type RefObject, useEffect, useId, useRef, useState } from "react";
import { Button } from "./Button";
import { timeText } from "./dates";
import { type FieldProps, TextField } from "./Field";
import styles from "./PickField.module.css";
import { usePopover } from "./popover";
import popover from "./popover.module.css";
import { dayLong, readTime } from "./times";
import { useWrongField } from "./wrong";

export interface TimeFieldProps extends Omit<FieldProps, "fault"> {
  /** Minutes after midnight. */
  value: number | null;
  onChange: (value: number | null, fault: string | null) => void;
  /** When the time stands: after Enter, Tab or a choice in the list. */
  onDone?: (value: number | null) => void;
  fault?: string | null | undefined;
  /** Minutes from one time of the list to the next. */
  step?: number;
  /** What time it is, for "Now" in the list. */
  now?: number | undefined;
  readOnly?: boolean;
}

const show = (value: number | null) => (value === null ? "" : timeText(value));

/** A time of the day: 930, 9:30, 2p, or from the list, which opens with the button or with Alt and arrow down. */
export function TimeField(props: TimeFieldProps) {
  const { value, onChange, onDone, fault, step = 10, now, readOnly = false, ...rest } = props;
  const [text, setText] = useState(show(value));
  const [given, setGiven] = useState(value);
  const [isLeft, setLeft] = useState(true);
  const [isOpen, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const typed = readTime(text);
  useWrongField(rest.label, readOnly ? null : typed.fault, input);
  if (value !== given) {
    setGiven(value);
    if (value !== typed.value) setText(show(value));
  }
  const take = (next: string) => {
    const read = readTime(next);
    setText(next);
    onChange(read.value, read.fault);
  };
  const finish = () => {
    setLeft(true);
    if (typed.fault !== null || readOnly) return;
    setText(show(typed.value));
    onDone?.(typed.value);
  };
  const close = () => {
    setOpen(false);
    input.current?.focus();
  };
  const name = `Times for ${rest.label}`;
  return (
    <>
      <TextField
        {...rest}
        ref={input}
        letters={9}
        value={text}
        readOnly={readOnly}
        fault={(isLeft ? typed.fault : null) ?? fault}
        onChange={(next) => {
          setLeft(false);
          take(next);
        }}
        onBlur={finish}
        onKeyDown={(event) => {
          if (event.key === "Enter") finish();
          if (event.key !== "ArrowDown" || !event.altKey || readOnly) return;
          event.preventDefault();
          setOpen(true);
        }}
        after={
          !readOnly && (
            <Button
              ref={button}
              kind="subtle"
              icon="clock"
              iconOnly
              tabIndex={-1}
              aria={{ "aria-haspopup": "listbox", "aria-expanded": isOpen }}
              onPress={() => setOpen(!isOpen)}
            >
              {name}
            </Button>
          )
        }
      />
      {isOpen && (
        <Times
          label={name}
          at={input}
          button={button}
          value={typed.value}
          step={step}
          now={now}
          onChoose={(next) => {
            setLeft(true);
            take(timeText(next));
            onDone?.(next);
            close();
          }}
          onClose={close}
          onLeave={() => setOpen(false)}
        />
      )}
    </>
  );
}

function Times({
  label,
  at,
  button,
  value,
  step,
  now,
  onChoose,
  onClose,
  onLeave,
}: {
  label: string;
  at: RefObject<HTMLElement | null>;
  button: RefObject<HTMLElement | null>;
  value: number | null;
  step: number;
  now: number | undefined;
  onChoose: (value: number) => void;
  onClose: () => void;
  onLeave: () => void;
}) {
  const box = usePopover(at, (target) => !button.current?.contains(target ?? null) && onLeave());
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const times = Array.from({ length: Math.ceil(dayLong / step) }, (_, index) => index * step);
  if (now !== undefined && !times.includes(now)) times.push(now);
  times.sort((one, other) => one - other);
  const nearest = value ?? now ?? 8 * 60;
  const [active, setActive] = useState(() =>
    Math.max(
      0,
      times.findLastIndex((one) => one <= nearest),
    ),
  );
  useEffect(() => list.current?.focus(), []);
  useEffect(() => {
    // Nothing is given back: newer browsers answer with a promise, which React would take for the way to clean up.
    document.getElementById(`${id}-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [id, active]);
  const onKeyDown = (event: KeyboardEvent) => {
    const to = { ArrowDown: active + 1, ArrowUp: active - 1, PageDown: active + 6, PageUp: active - 6 }[event.key];
    if (to !== undefined) setActive(Math.max(0, Math.min(to, times.length - 1)));
    else if (event.key === "Enter" || event.key === " ") onChoose(times[active] ?? 0);
    else if (event.key === "Escape") onClose();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <div ref={box} popover="manual" className={`${popover.box} ${styles.box}`} style={{ minWidth: "13rem" }}>
      <div
        ref={list}
        role="listbox"
        tabIndex={0}
        aria-label={label}
        aria-activedescendant={`${id}-${active}`}
        className={`${styles.list} ${styles.short}`}
        onKeyDown={onKeyDown}
      >
        {times.map((time, index) => (
          // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/useFocusableInteractive: the list has the focus
          <div
            key={time}
            id={`${id}-${index}`}
            role="option"
            aria-selected={time === value}
            className={`${styles.choice} ${index === active ? styles.active : ""}`}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => onChoose(time)}
          >
            {timeText(time)}
            {time === now && <span className={styles.about}>Now</span>}
          </div>
        ))}
      </div>
      <p className={styles.foot}>or type it: 930, 9:30, 2p</p>
    </div>
  );
}
