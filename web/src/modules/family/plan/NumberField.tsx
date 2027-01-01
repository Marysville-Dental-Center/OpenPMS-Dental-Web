// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from "react";
import { type FieldProps, TextField } from "../../../ui/Field";

/** A whole number, or nothing. What can't be read stays as it was typed, and says so. */
export function NumberField({
  value,
  onChange,
  max,
  min = 0,
  ...rest
}: Omit<FieldProps, "fault"> & {
  value: number | null;
  onChange: (value: number | null, fault: string | null) => void;
  min?: number;
  max: number;
  readOnly?: boolean;
}) {
  const shown = value === null ? "" : String(value);
  const [text, setText] = useState(shown);
  const [given, setGiven] = useState(value);
  const read = (typed: string): { value: number | null; fault: string | null } => {
    const trimmed = typed.trim();
    if (trimmed === "") return { value: null, fault: null };
    const number = Number(trimmed);
    if (!/^\d+$/.test(trimmed)) return { value: null, fault: "Please enter a whole number." };
    return number < min || number > max
      ? { value: null, fault: `Must be between ${min} and ${max}.` }
      : { value: number, fault: null };
  };
  if (value !== given) {
    setGiven(value);
    if (read(text).value !== value) setText(shown);
  }
  return (
    <TextField
      {...rest}
      letters={4}
      align="right"
      inputMode="numeric"
      value={text}
      fault={read(text).fault}
      onChange={(next) => {
        setText(next);
        const { value: number, fault } = read(next);
        if (fault === null) setGiven(number);
        onChange(number, fault);
      }}
    />
  );
}
