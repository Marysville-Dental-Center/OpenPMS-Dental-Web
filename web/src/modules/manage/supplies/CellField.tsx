// SPDX-License-Identifier: AGPL-3.0-or-later
// A number within a list, saved when one leaves it: a quantity to order, a price on an order, what was counted.
import { type KeyboardEvent, useRef, useState } from "react";
import { changedElsewhere, otherText, useBegun } from "../../../app/begun";
import { useUnsaved } from "../../../app/panel";
import { TextField } from "../../../ui/Field";

export function CellField({
  label,
  shown,
  read,
  version,
  onSave,
  readOnly,
}: {
  /** What it is and of which row: nobody who hears the page sees the head of the column. */
  label: string;
  /** What is stored, as it is shown. */
  shown: string;
  /** What is wrong with what was typed. */
  read: (typed: string) => string | null;
  /** The `ETag` of the row, where its save takes one. */
  version?: string | undefined;
  /** Whether it is saved. If not, what was typed stays. `version`: against which; never a colleague's number that one hasn't seen. */
  onSave: (typed: string, version: string | undefined) => Promise<boolean>;
  readOnly?: boolean;
}) {
  /** Nothing: it shows what is stored. So an old number never stands here as if somebody had typed it. */
  const [own, setOwn] = useState<string | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  const isSaving = useRef(false);
  const [isBusy, setBusy] = useState(false);
  const typed = own ?? shown;
  const { from, first, refused } = useBegun(own !== null, { shown, version });
  const isOther = own !== null && first.shown !== shown;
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
    // Another number of the row may have been saved meanwhile, as by oneself in the cell before: that is no matter here.
    const isNew = from.shown !== shown;
    if (isNew && version === undefined) return refused(changedElsewhere);
    isSaving.current = true;
    setBusy(true);
    const isSaved = await onSave(typed, isNew ? from.version : version);
    isSaving.current = false;
    setBusy(false);
    if (!isSaved) refused(changedElsewhere);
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
      hint={isOther ? otherText(shown) : undefined}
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
