// SPDX-License-Identifier: AGPL-3.0-or-later
import { type KeyboardEvent, type Ref, type RefObject, useImperativeHandle, useRef, useState } from "react";
import { Button } from "./Button";
import { Calendar } from "./Calendar";
import { addDays, type Day, readDate, shortDate, useToday } from "./dates";
import { type FieldProps, TextField } from "./Field";
import { usePopover } from "./popover";
import popover from "./popover.module.css";
import { useWrongField } from "./wrong";

export interface DateFieldProps extends Omit<FieldProps, "fault"> {
  value: Day | null;
  /** With each letter: the date so far, or null and what is wrong with it. So a save by key has what is on the screen. */
  onChange: (value: Day | null, fault: string | null) => void;
  /** When the date stands: after Enter, Tab, a choice in the calendar, or a day ahead by key. For lists that are read anew. */
  onDone?: (value: Day | null) => void;
  /** What the page or the API says against a date that is written correctly. */
  fault?: string | null | undefined;
  readOnly?: boolean;
  /** To put the keyboard there. */
  ref?: Ref<HTMLInputElement>;
}

/**
 * A date, typed as in the Windows app: 0112, 011227, 1/12. Arrow up and down, + and - go a day further, and a calendar opens with
 * Alt and arrow down.
 */
export function DateField({ value, onChange, onDone, fault, readOnly = false, ref, ...rest }: DateFieldProps) {
  const today = useToday();
  const [text, setText] = useState(shortDate(value));
  const [given, setGiven] = useState(value);
  const [isLeft, setLeft] = useState(true);
  const [isOpen, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => input.current as HTMLInputElement, []);
  const button = useRef<HTMLButtonElement>(null);
  const typed = readDate(text, today);
  useWrongField(rest.label, readOnly ? null : typed.fault, input);

  // Another date from outside takes the place of the text; the echo of one's own typing doesn't.
  if (value !== given) {
    setGiven(value);
    if (value !== typed.value) setText(shortDate(value));
  }

  const take = (next: string) => {
    const read = readDate(next, today);
    setText(next);
    onChange(read.value, read.fault);
    return read;
  };

  const finish = () => {
    setLeft(true);
    if (typed.fault !== null || readOnly) return;
    setText(shortDate(typed.value));
    onDone?.(typed.value);
  };

  const choose = (day: Day | null) => {
    setOpen(false);
    setLeft(true);
    take(shortDate(day));
    onDone?.(day);
    input.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (readOnly) return;
    if (event.key === "ArrowDown" && event.altKey) {
      event.preventDefault();
      setOpen(true);
      return;
    }
    if (event.key === "Enter") finish();
    const isSign = event.key === "+" || event.key === "-";
    const isArrow = event.key === "ArrowUp" || event.key === "ArrowDown";
    // "1-12" may be on its way to 1-12-2027: + and - count only when two signs stand there already.
    if (!isArrow && !(isSign && (text.match(/\D/g)?.length ?? 0) >= 2)) return;
    if (!typed.value) return;
    event.preventDefault();
    take(shortDate(addDays(typed.value, event.key === "+" || event.key === "ArrowUp" ? 1 : -1)));
  };

  return (
    <>
      <TextField
        {...rest}
        ref={input}
        letters={10}
        value={text}
        readOnly={readOnly}
        fault={(isLeft ? typed.fault : null) ?? fault}
        onChange={(next) => {
          setLeft(false);
          take(next);
        }}
        onBlur={finish}
        onKeyDown={onKeyDown}
        after={
          !readOnly && (
            <Button
              ref={button}
              kind="subtle"
              icon="appointments"
              iconOnly
              tabIndex={-1}
              aria={{ "aria-haspopup": "dialog", "aria-expanded": isOpen }}
              onPress={() => setOpen(!isOpen)}
            >
              {`Calendar for ${rest.label}`}
            </Button>
          )
        }
      />
      {isOpen && (
        <CalendarBox
          label={`Calendar for ${rest.label}`}
          at={input}
          button={button}
          day={typed.value}
          onChoose={choose}
          onClear={rest.required ? undefined : () => choose(null)}
          onLeave={() => setOpen(false)}
          onClose={() => {
            setOpen(false);
            input.current?.focus();
          }}
        />
      )}
    </>
  );
}

function CalendarBox(props: {
  label: string;
  at: RefObject<HTMLElement | null>;
  /** It opens and closes the box itself. */
  button: RefObject<HTMLElement | null>;
  day: Day | null;
  onChoose: (day: Day) => void;
  onClear: (() => void) | undefined;
  onLeave: () => void;
  onClose: () => void;
}) {
  const box = usePopover(props.at, (target) => !props.button.current?.contains(target ?? null) && props.onLeave());
  return (
    <div
      ref={box}
      popover="manual"
      role="dialog"
      aria-label={props.label}
      className={popover.box}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        event.preventDefault();
        props.onClose();
      }}
    >
      <Calendar day={props.day} onChoose={props.onChoose} onClear={props.onClear} focus />
    </div>
  );
}
