// SPDX-License-Identifier: AGPL-3.0-or-later
// One place of a mount or one of its texts (FormMountItemDefEdit.cs), beside the mount itself.
import { useState } from "react";
import { rangeShown } from "../../../app/teeth";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { ChoiceField, NoteField, SwitchField, TextField } from "../../../ui/Field";
import { MenuButton } from "../../../ui/Menu";
import type { Numbering } from "../../../ui/tooth-chart/teeth";
import { isText, type Layout, numberOf, readRange, type Slot } from "./layouts";
import styles from "./Mounts.module.css";

const turns = [0, 90, 180, 270].map((value) => ({ value, text: String(value) }));
const kinds = [
  { value: "Intraoral", text: "Intraoral photo" },
  { value: "Extraoral", text: "Extraoral photo" },
] as const;
/** What is filled in when the mount is made for a patient. */
const fields = [
  ["NameFL", "First 'Preferred' Middle Last"],
  ["NameLF", "Last, 'Preferred' First Middle"],
  ["PatNum", "The patient's account number"],
  ["ChartNumber", "The patient's chart number"],
  ["Birthdate", "The patient's birthdate"],
  ["MountDate", "Date of the mount"],
  ["MountDescript", "Description of the mount"],
  ["MountProv", "Provider of the mount"],
  ["SubscriberID", "Of the primary insurance"],
  ["OfficeName", "Of the practice or clinic"],
  ["OfficePhone", "Of the practice or clinic"],
] as const;

export function SlotCard({
  layout,
  slot,
  numbering,
  readOnly,
  onChange,
  onFault,
  onRemove,
}: {
  layout: Layout;
  slot: Slot;
  numbering: Numbering;
  readOnly: boolean;
  onChange: (slot: Slot) => void;
  /** What is typed for the teeth can't be read. */
  onFault: (fault: string | null) => void;
  onRemove: () => void;
}) {
  const [teeth, setTeeth] = useState(() => rangeShown(slot.ToothNumbers, numbering));
  const [font, setFont] = useState(slot.FontSize ? String(slot.FontSize) : "");
  const read = readRange(teeth, numbering);
  const put = (change: Partial<Slot>) => onChange({ ...slot, ...change });
  const isOne = isText(slot);
  const number = (name: "Xpos" | "Ypos" | "Width" | "Height", label: string) => (
    <TextField
      label={label}
      inputMode="numeric"
      letters={6}
      readOnly={readOnly}
      value={String(slot[name])}
      onChange={(text) => put({ [name]: Number(text.replace(/\D/g, "")) })}
    />
  );
  return (
    <Card title={isOne ? "Text" : `Place ${numberOf(layout.slots, slot)}`} level={2}>
      <div className={styles.pair}>
        {number("Xpos", "X")}
        {number("Ypos", "Y")}
        {number("Width", "Width")}
        {number("Height", "Height")}
      </div>
      {!isOne && (
        <>
          <ChoiceField
            label="Rotate degrees when Acquire"
            value={slot.RotateOnAcquire}
            none={String(slot.RotateOnAcquire)}
            readOnly={readOnly}
            choices={turns}
            onChange={(RotateOnAcquire) => put({ RotateOnAcquire })}
          />
          <TextField
            label="Tooth Numbers"
            value={teeth}
            fault={read.fault ?? undefined}
            readOnly={readOnly}
            onChange={(text) => {
              setTeeth(text);
              const { stored, fault } = readRange(text, numbering);
              onFault(fault);
              if (stored !== null) put({ ToothNumbers: stored });
            }}
          />
          <TextField
            label="Camera guide"
            hint={layout.isPhoto ? "What to take there: Upper occlusal" : undefined}
            value={slot.guide}
            maxLength={255}
            readOnly={readOnly}
            onChange={(guide) => put({ guide })}
          />
          {layout.isPhoto && (
            <>
              <ChoiceField
                label="Slot kind"
                value={slot.kind === "Extraoral" ? "Extraoral" : "Intraoral"}
                readOnly={readOnly}
                choices={kinds}
                onChange={(kind) => put({ kind })}
              />
              <SwitchField
                label="Mirror shot"
                checked={slot.isMirror}
                why={readOnly ? "You may look at it only." : undefined}
                onChange={(isMirror) => put({ isMirror })}
              />
            </>
          )}
        </>
      )}
      <NoteField
        kind={null}
        label="Text to show"
        hint="No images can be placed where there is text"
        rows={isOne ? 4 : 2}
        value={slot.TextShowing}
        readOnly={readOnly}
        onChange={(TextShowing) => put({ TextShowing })}
      />
      {isOne && (
        <TextField
          label="Font Size"
          hint="Measured in the mount's pixels, so it is a large number"
          inputMode="decimal"
          letters={8}
          value={font}
          readOnly={readOnly}
          onChange={(text) => {
            setFont(text);
            put({ FontSize: Number(text) || 0 });
          }}
        />
      )}
      {!readOnly && (
        <div>
          <MenuButton
            label="Add Field"
            entries={fields.map(([name, note]) => ({
              text: name,
              note,
              onSelect: () => {
                // Without a size it can't be saved, and what fits is hard to guess.
                if (!slot.FontSize) setFont("80");
                put({ TextShowing: `${slot.TextShowing}[${name}]`, FontSize: slot.FontSize || 80 });
              },
            }))}
          >
            Add Field
          </MenuButton>{" "}
          <Button kind="danger" onPress={onRemove}>
            Delete
          </Button>
        </div>
      )}
    </Card>
  );
}
