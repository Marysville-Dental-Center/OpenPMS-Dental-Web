// SPDX-License-Identifier: AGPL-3.0-or-later
// A number within a list, saved when one leaves it: a quantity to order, a price on an order, what was counted.
import { type KeyboardEvent, useRef, useState } from "react";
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
  /** Nothing: it shows what is stored. So an old number never stands here as if somebody had typed it. */
  const [own, setOwn] = useState<string | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  const isSaving = useRef(false);
  const [isBusy, setBusy] = useState(false);
  const typed = own ?? shown;
  const isUnsaved = typed.trim() !== shown;
  useUnsaved(isUnsaved && !isBusy);
  const keep = async () => {
    if (isSaving.current) return;
    if (!isUnsaved) {
      setOwn(null);
      return;
    }
    const wrong = read(typed);
    setFault(wrong);
    if (wrong) return;
    isSaving.current = true;
    setBusy(true);
    const isSaved = await onSave(typed);
    isSaving.current = false;
    setBusy(false);
    // What was typed meanwhile stays.
    if (isSaved) setOwn((now) => (now === typed ? null : now));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void keep();
    }
    if (event.key === "Escape" && isUnsaved) {
      event.stopPropagation();
      setOwn(null);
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
        setOwn(next === shown ? null : next);
        setFault(null);
      }}
      onBlur={() => void keep()}
      onKeyDown={onKeyDown}
    />
  );
}
