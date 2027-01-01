// SPDX-License-Identifier: AGPL-3.0-or-later
// A whole number that counts with each digit, so that the paper follows. What is no number yet changes nothing, and is gone when one leaves the field.
import { useState } from "react";
import { TextField } from "../../../../ui/Field";

export function WholeField({
  label,
  value,
  readOnly,
  isDecimal = false,
  onChange,
}: {
  label: string;
  /** `null`: several are chosen, and they differ. */
  value: number | null;
  readOnly: boolean;
  isDecimal?: boolean;
  onChange: (value: number) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const isNumber = (text: string) => (isDecimal ? /^\d+(\.\d+)?$/ : /^-?\d+$/).test(text.trim());
  const isOdd = typed !== null && typed.trim() !== "" && !isNumber(typed);
  // "007" stays while one types it. What was undone, or moved by hand meanwhile, shows as it is.
  const isCurrent = typed !== null && (!isNumber(typed) || Number(typed) === value);
  return (
    <TextField
      label={label}
      letters={6}
      inputMode={isDecimal ? "decimal" : "numeric"}
      value={isCurrent ? typed : value === null ? "" : String(value)}
      placeholder={value === null ? "differ" : ""}
      fault={isOdd && isCurrent ? "A number" : null}
      readOnly={readOnly}
      onChange={(text) => {
        setTyped(text);
        if (isNumber(text) && Number(text) !== value) onChange(Number(text));
      }}
      onBlur={() => setTyped(null)}
    />
  );
}
