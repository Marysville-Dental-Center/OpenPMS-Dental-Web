// SPDX-License-Identifier: AGPL-3.0-or-later
// The chosen slot or text in numbers, beside the mount. After the Windows app's FrmMountItemEdit.xaml.cs.
import { useRef, useState } from "react";
import { rangeShown } from "../../../app/teeth";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { ChoiceField, Fields, NoteField, TextField } from "../../../ui/Field";
import { MenuButton } from "../../../ui/Menu";
import type { Numbering } from "../../../ui/tooth-chart/teeth";
import { readTeeth } from "../teeth";
import styles from "./EditLayout.module.css";
import { FIELDS, isText, LIMITS, type Slot } from "./slots";

const TURNS = [0, 90, 180, 270].map((value) => ({ value, text: String(value) }));

/** A whole number. What is typed counts once the field is left or Enter is pressed, as each step on the way is another size. */
export function NumberField({
  label,
  value,
  limits: [from, to],
  onChange,
}: {
  label: string;
  value: number;
  limits: readonly [number, number];
  onChange: (value: number) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const isGood = typed === null || (/^\d+$/.test(typed.trim()) && Number(typed) >= from && Number(typed) <= to);
  const take = () => {
    if (typed === null || !isGood) return;
    if (Number(typed) !== value) onChange(Number(typed));
    setTyped(null);
  };
  return (
    <TextField
      label={label}
      inputMode="numeric"
      letters={7}
      value={typed ?? String(value)}
      fault={isGood ? undefined : `${from} to ${to.toLocaleString("en-US")}`}
      onChange={setTyped}
      onBlur={take}
      onKeyDown={(event) => event.key === "Enter" && take()}
    />
  );
}

/** With a `key` for each slot. */
export function SlotPart({
  slot,
  name,
  hasImage,
  shown,
  textFault,
  numbering,
  onChange,
  onDelete,
}: {
  slot: Slot;
  name: string;
  hasImage: boolean;
  /** The text as the person may read it. */
  shown: string;
  /** Why this text can't stay. */
  textFault: string | null;
  numbering: Numbering;
  onChange: (change: Partial<Slot>) => void;
  onDelete: () => void;
}) {
  const [teeth, setTeeth] = useState(() => rangeShown(slot.ToothNumbers, numbering));
  const [font, setFont] = useState(slot.FontSize ? String(slot.FontSize) : "");
  const read = readTeeth(teeth, numbering);
  /** Where a field goes: where one writes, or at the end. */
  const cursor = useRef<readonly [from: number, to: number] | null>(null);
  const isOne = isText(slot);
  const isMasked = shown !== slot.TextShowing;
  const size = font.trim() === "" ? 0 : Number(font);
  const isSize = Number.isFinite(size) && size >= 0;
  const number = (field: "Xpos" | "Ypos" | "Width" | "Height", label: string) => (
    <NumberField
      label={label}
      value={slot[field]}
      limits={LIMITS[field]}
      onChange={(value) => onChange({ [field]: value })}
    />
  );
  const addField = (field: string) => {
    const [from, to] = cursor.current ?? [slot.TextShowing.length, slot.TextShowing.length];
    const word = `[${field}]`;
    cursor.current = [from + word.length, from + word.length];
    onChange({ TextShowing: slot.TextShowing.slice(0, from) + word + slot.TextShowing.slice(to) });
  };
  const textWhy = hasImage ? "An image is in this slot, so it can't show a text." : undefined;
  const maskedWhy = isMasked ? "You may not see all of this text, so it stays as it is." : undefined;
  return (
    <Card title={name} level={3}>
      <Fields>
        {number("Xpos", "X")}
        {number("Ypos", "Y")}
        {number("Width", "Width")}
        {number("Height", "Height")}
      </Fields>
      {!isOne && (
        <>
          <ChoiceField
            label="Rotate degrees when Acquire"
            value={slot.RotateOnAcquire}
            choices={TURNS}
            none={String(slot.RotateOnAcquire)}
            onChange={(RotateOnAcquire) => onChange({ RotateOnAcquire })}
          />
          <TextField
            label="Tooth Numbers"
            hint="Copied to an image that comes into the slot. One that is there keeps its own."
            value={teeth}
            fault={read.fault ?? undefined}
            onChange={(text) => {
              setTeeth(text);
              const now = readTeeth(text, numbering);
              if (now.fault === null) onChange({ ToothNumbers: now.value });
            }}
          />
        </>
      )}
      {/* It only hears where the cursor is in the field. */}
      <div
        onSelect={({ target }) => {
          if (target instanceof HTMLTextAreaElement) cursor.current = [target.selectionStart, target.selectionEnd];
        }}
      >
        <NoteField
          kind={null}
          label="Text to show"
          hint={textWhy ?? maskedWhy ?? "No images can be placed where there is text"}
          fault={textFault ?? undefined}
          rows={isOne ? 4 : 2}
          value={shown}
          readOnly={hasImage || isMasked}
          onChange={(TextShowing) => onChange({ TextShowing })}
        />
      </div>
      {isOne && (
        <TextField
          label="Font Size"
          hint="Scale is mount pixels"
          inputMode="decimal"
          letters={8}
          value={font}
          fault={!isSize ? "A number, like 80 or 12.5." : size === 0 ? "Please enter a font size." : undefined}
          onChange={(text) => {
            setFont(text);
            const now = Number(text);
            onChange({ FontSize: Number.isFinite(now) && now > 0 ? now : 0 });
          }}
        />
      )}
      <div className={styles.line}>
        <MenuButton
          why={textWhy ?? maskedWhy}
          entries={FIELDS.map(([field, note]) => ({ text: `[${field}]`, note, onSelect: () => addField(field) }))}
        >
          Add Field
        </MenuButton>
        <Button
          kind="danger"
          why={hasImage ? "An image is in this slot. Move it out first." : undefined}
          onPress={onDelete}
        >
          Delete
        </Button>
      </div>
    </Card>
  );
}
