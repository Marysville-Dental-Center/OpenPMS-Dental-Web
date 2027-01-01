// SPDX-License-Identifier: AGPL-3.0-or-later
// The fields of a text on an image (FrmImageDrawEdit), and the color behind a text (FormImageDrawColor). The picture shows at once what they say.
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useUnsaved } from "../../../app/panel";
import { type Blocked, Button } from "../../../ui/Button";
import { ColorField } from "../../../ui/ColorField";
import { fromArgb } from "../../../ui/colors";
import { CheckField, TextField } from "../../../ui/Field";
import { CLEAR, FINDING, groundFor, isClear, LONGEST_TEXT, toArgb } from "../changes/drawings";
import { groundShown, isTyped, rounded, sized, type TextEdit, type TextFaults } from "./textEdit";

export interface TextFormProps {
  edit: TextEdit;
  onChange: (edit: TextEdit) => void;
  /** Says what is wrong, or saves. */
  onSave: () => TextFaults;
  onDelete: () => void;
  onCancel: () => void;
  isSaving: boolean;
  /** What shows in place of words that the person may not see all of. They can't be changed then, and the stored ones stay. */
  masked?: string | undefined;
  /** In which the practice has every text drawn. Then a size of its own has no use here. */
  fixedSize: number | null;
}

export function TextForm({ edit, onChange, onSave, onDelete, onCancel, isSaving, masked, fixedSize }: TextFormProps) {
  const [faults, setFaults] = useState<TextFaults>({});
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);
  useUnsaved(isTyped(edit));
  const isFinding = Boolean(edit.of?.Finding);
  const busy: Blocked = isSaving ? { why: "It is being saved." } : {};
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!isSaving) setFaults(onSave());
  };
  const put = (change: Partial<TextEdit>) => onChange({ ...edit, ...change });
  return (
    <form aria-label={edit.of ? "Edit Text" : "New text"} onSubmit={submit} noValidate>
      <TextField
        ref={first}
        label="Text"
        value={masked ?? edit.text}
        onChange={(text) => put({ text })}
        letters={28}
        maxLength={LONGEST_TEXT}
        readOnly={isFinding || masked !== undefined}
        fault={faults.text}
      />
      <TextField
        label="Apparent size"
        value={fixedSize === null ? edit.apparent : rounded(fixedSize * edit.zoom)}
        onChange={(text) => onChange(sized(edit, "apparent", text))}
        letters={5}
        maxLength={8}
        inputMode="decimal"
        readOnly={isFinding || fixedSize !== null}
      />
      <TextField
        label="Actual size"
        value={fixedSize === null ? edit.actual : rounded(fixedSize)}
        onChange={(text) => onChange(sized(edit, "actual", text))}
        letters={5}
        maxLength={8}
        inputMode="decimal"
        readOnly={isFinding || fixedSize !== null}
        fault={faults.actual}
      />
      <TextField
        label="From the left"
        value={edit.x}
        onChange={(x) => put({ x })}
        letters={5}
        maxLength={6}
        inputMode="numeric"
        fault={faults.x}
      />
      <TextField
        label="From the top"
        value={edit.y}
        onChange={(y) => put({ y })}
        letters={5}
        maxLength={6}
        inputMode="numeric"
        fault={faults.y}
      />
      <ColorField
        label="Color"
        value={fromArgb(edit.color) ?? "#000000"}
        onChange={(next) => put({ color: toArgb(next) })}
      />
      <GroundField color={edit.color} ground={edit.ground} onChange={(ground) => put({ ground })} />
      <Button {...busy} type="submit" kind="primary">
        Save
      </Button>
      <Button onPress={onCancel}>Cancel</Button>
      {edit.of && (
        <Button kind="danger" {...(isFinding ? { why: FINDING } : busy)} onPress={onDelete}>
          Delete
        </Button>
      )}
    </form>
  );
}

/** Behind the letters: a color, or the image itself. */
export function GroundField({
  color,
  ground,
  onChange,
  readOnly = false,
}: {
  color: number;
  ground: number;
  onChange: (ground: number) => void;
  readOnly?: boolean;
}) {
  return (
    <>
      <ColorField
        label="Background"
        value={fromArgb(groundShown(ground)) ?? "#ffffff"}
        onChange={(next) => onChange(toArgb(next))}
        readOnly={readOnly}
      />
      <CheckField
        label="Transparent"
        checked={isClear(ground)}
        onChange={(isOn) => onChange(isOn ? CLEAR : groundFor(color))}
        readOnly={readOnly}
      />
    </>
  );
}
