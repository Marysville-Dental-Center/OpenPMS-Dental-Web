// SPDX-License-Identifier: AGPL-3.0-or-later
// A number within a list, saved when one leaves it: a quantity to order, a price on an order, what was counted.
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useUnsaved } from "../../../app/panel";
import { TextField } from "../../../ui/Field";

export function CellField({
  label,
  shown,
  read,
  onSave,
  readOnly,
}: {
  /** What it is and of which row: nobody who hears the page sees the head of the column. */
  label: string;
  /** What is stored, as it is shown. */
  shown: string;
  /** What is wrong with what was typed. */
  read: (typed: string) => string | null;
  /** Whether it is saved. If not, what was typed stays. */
  onSave: (typed: string) => Promise<boolean>;
  readOnly?: boolean;
}) {
  const [typed, setTyped] = useState(shown);
  const [fault, setFault] = useState<string | null>(null);
  const before = useRef(shown);
  const isSaving = useRef(false);
  const [isBusy, setBusy] = useState(false);
  const isUnsaved = typed.trim() !== before.current;
  useUnsaved(isUnsaved && !isBusy);
  useEffect(() => {
    setTyped((now) => (now.trim() === before.current ? shown : now));
    before.current = shown;
  }, [shown]);
  const keep = async () => {
    if (!isUnsaved || isSaving.current) return;
    const wrong = read(typed);
    setFault(wrong);
    if (wrong) return;
    isSaving.current = true;
    setBusy(true);
    const isSaved = await onSave(typed);
    isSaving.current = false;
    setBusy(false);
    // Where nothing came back that is new, the field shows again what is stored.
    if (isSaved) setTyped((now) => (now === typed ? before.current : now));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void keep();
    }
    if (event.key === "Escape" && isUnsaved) {
      event.stopPropagation();
      setTyped(before.current);
      setFault(null);
    }
  };
  return (
    <TextField
      label={label}
      labelHidden
      align="right"
      inputMode="decimal"
      value={typed}
      fault={fault}
      readOnly={readOnly ?? false}
      onChange={(next) => {
        setTyped(next);
        setFault(null);
      }}
      onBlur={() => void keep()}
      onKeyDown={onKeyDown}
    />
  );
}
