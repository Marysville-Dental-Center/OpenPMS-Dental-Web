// SPDX-License-Identifier: AGPL-3.0-or-later
// A few procedure codes, or a few records of a list: each with a button to take it away, and a field that finds the next one while one types.
import { useId, useState } from "react";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { type Code, codeWords, findCodes } from "./codes";
import styles from "./Setup.module.css";

export function CodesField({
  label,
  hint,
  codes,
  value,
  readOnly = false,
  isOne = false,
  onChange,
}: {
  label: string;
  hint?: string;
  /** All of the practice. */
  codes: readonly Code[];
  /** By their codes; one can be there twice. */
  value: readonly string[];
  readOnly?: boolean;
  /** Only one: the field is there while there is none. */
  isOne?: boolean;
  onChange: (value: readonly string[]) => void;
}) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const found = findCodes(codes, typed);
  const add = (code: Code | undefined) => {
    if (!code) return;
    onChange([...value, code.ProcCode]);
    setTyped("");
  };
  return (
    <section aria-labelledby={id} className={styles.some}>
      <h3 id={id}>{label}</h3>
      {value.length > 0 && (
        <ul>
          {value.map((code, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the same code can stand there twice
            <li key={`${code} ${at}`}>
              <span>{codeWords(codes, code)}</span>
              {!readOnly && (
                <Button
                  kind="subtle"
                  icon="close"
                  iconOnly
                  onPress={() => onChange(value.filter((_, other) => other !== at))}
                >
                  {`Remove ${code}`}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!readOnly && !(isOne && value.length > 0) && (
        <TextField
          label={`Add to ${label}`}
          labelHidden
          placeholder="Add: a code or a word"
          value={typed}
          hint={hint}
          onChange={setTyped}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            add(found[0]);
          }}
        />
      )}
      {found.length > 0 && (
        <ul className={styles.picks} aria-label="Codes that fit">
          {found.map((code) => (
            <li key={code.CodeNum}>
              <button type="button" className={styles.entry} onClick={() => add(code)}>
                {codeWords(codes, code.ProcCode)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
