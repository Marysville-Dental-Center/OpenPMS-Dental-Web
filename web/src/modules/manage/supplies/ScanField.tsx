// SPDX-License-Identifier: AGPL-3.0-or-later
// The field that a scanner types into. It keeps the keyboard, and takes the next code while the one before is still looked up.
import { type Ref, useState } from "react";
import { TextField } from "../../../ui/Field";

export function ScanField({
  onScan,
  hint,
  readOnly = false,
  ref,
}: {
  onScan: (code: string) => void;
  hint: string;
  readOnly?: boolean;
  ref?: Ref<HTMLInputElement>;
}) {
  const [typed, setTyped] = useState("");
  return (
    <TextField
      {...(ref && { ref })}
      label="Scan"
      hint={hint}
      value={typed}
      readOnly={readOnly}
      onChange={setTyped}
      onKeyDown={(event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        const code = typed.trim();
        setTyped("");
        if (code) onScan(code);
      }}
    />
  );
}
