// SPDX-License-Identifier: AGPL-3.0-or-later
import { useRef, useState } from "react";
import { type FieldProps, TextField } from "./Field";
import { type Cents, readMoney, showMoney } from "./money";
import { useWrongField } from "./wrong";

export interface MoneyFieldProps extends Omit<FieldProps, "fault"> {
  value: Cents | null;
  onChange: (value: Cents | null, fault: string | null) => void;
  onDone?: (value: Cents | null) => void;
  /** The least and the most that may be typed. */
  min?: Cents;
  max?: Cents;
  fault?: string | null | undefined;
  readOnly?: boolean;
}

export function MoneyField({ value, onChange, onDone, min, max, fault, readOnly = false, ...rest }: MoneyFieldProps) {
  const [text, setText] = useState(showMoney(value));
  const [given, setGiven] = useState(value);
  const [isLeft, setLeft] = useState(true);

  const read = (next: string) => {
    const typed = readMoney(next);
    if (typed.value === null) return typed;
    if (max !== undefined && typed.value > max)
      return { value: null, fault: `Number must be less than or equal to ${showMoney(max)}` };
    if (min !== undefined && typed.value < min)
      return { value: null, fault: `Number must be greater than or equal to ${showMoney(min)}` };
    return typed;
  };
  const typed = read(text);
  const input = useRef<HTMLInputElement>(null);
  useWrongField(rest.label, readOnly ? null : typed.fault, input);

  if (value !== given) {
    setGiven(value);
    if (value !== typed.value) setText(showMoney(value));
  }

  const finish = () => {
    setLeft(true);
    if (typed.fault !== null || readOnly) return;
    setText(showMoney(typed.value));
    onDone?.(typed.value);
  };

  return (
    <TextField
      {...rest}
      ref={input}
      letters={11}
      align="right"
      inputMode="decimal"
      value={text}
      readOnly={readOnly}
      fault={(isLeft ? typed.fault : null) ?? fault}
      onChange={(next) => {
        setLeft(false);
        setText(next);
        const now = read(next);
        onChange(now.value, now.fault);
      }}
      onBlur={finish}
      onKeyDown={(event) => event.key === "Enter" && finish()}
    />
  );
}
