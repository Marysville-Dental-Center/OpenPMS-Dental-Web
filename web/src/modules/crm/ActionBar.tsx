// SPDX-License-Identifier: AGPL-3.0-or-later
// What can be done with the chosen row, at the foot of the list. A note is written in the same place, so that the list doesn't move.
import { type KeyboardEvent, type ReactNode, useState } from "react";
import { Button } from "../../ui/Button";
import { ChoiceField, TextField } from "../../ui/Field";
import styles from "./Crm.module.css";
import { type LostReason, lostGroups, lostText } from "./words";

/** The bar itself; `name`: with whom it is done. */
export function ActionBar({ name, children, onClose }: { name: string; children: ReactNode; onClose: () => void }) {
  return (
    <section className={styles.bar} data-foot="" aria-label={`What can be done with ${name}`}>
      <strong>{name}</strong>
      {children}
      <Button kind="subtle" icon="close" iconOnly onPress={onClose}>
        Close
      </Button>
    </section>
  );
}

const many = 5000;

/** Writes what was done. Enter is Done, Escape closes. */
export function NoteBar({
  label,
  button,
  needed,
  isSaving,
  fault,
  before,
  onSave,
  onCancel,
}: {
  label: string;
  button: string;
  /** Said when nothing is written; without it a note may be left out. */
  needed?: string;
  isSaving: boolean;
  /** Why it was refused. What is written stays. */
  fault: string | undefined;
  /** A choice before the note. */
  before?: ReactNode;
  onSave: (note: string) => void;
  onCancel: () => void;
}) {
  const [note, setNote] = useState("");
  const [isEmpty, setEmpty] = useState(false);
  const save = () => {
    if (isSaving) return;
    if (needed && !note.trim()) setEmpty(true);
    else onSave(note.trim());
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") save();
    else if (event.key === "Escape") onCancel();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <>
      {before}
      <TextField
        ref={focusFirst}
        label={label}
        labelHidden
        placeholder={label}
        letters={34}
        maxLength={many}
        value={note}
        onChange={(next) => {
          setNote(next);
          setEmpty(false);
        }}
        onKeyDown={onKeyDown}
        fault={isEmpty ? needed : fault}
      />
      <Button kind="primary" busy={isSaving} onPress={save}>
        {button}
      </Button>
      <Button onPress={onCancel}>Cancel</Button>
    </>
  );
}

const focusFirst = (field: HTMLInputElement | null) => field?.focus();

export const lostChoices = lostGroups.flatMap(({ title, reasons }) =>
  reasons.map((reason) => ({ value: reason, text: `${title}: ${lostText(reason)}` })),
);

export const LostField = ({
  value,
  onChange,
  fault,
}: {
  value: LostReason | null;
  onChange: (reason: LostReason) => void;
  fault?: string | undefined;
}) => (
  <ChoiceField
    label="Why"
    labelHidden
    none="Why..."
    value={value}
    choices={lostChoices}
    onChange={onChange}
    fault={fault}
  />
);
