// SPDX-License-Identifier: AGPL-3.0-or-later
// What a layout itself has (FrmEFormDef): its name, how wide it is, the space around its fields, and where its forms are filed.
import { useState } from "react";
import { defsOf, prefOf, useLists } from "../../../../app/lists";
import { Card } from "../../../../ui/Card";
import { CheckField, ChoiceField, TextField } from "../../../../ui/Field";
import type { Def } from "./draft";
import styles from "./Editor.module.css";
import { noNumber, words } from "./faults";
import type { LayoutWork } from "./useLayout";

const types = [
  { value: "PatientForm", text: "Patient Form" },
  { value: "MedicalHistory", text: "Medical History" },
  { value: "Consent", text: "Consent" },
] as const;

export function Properties({ work, readOnly }: { work: LayoutWork; readOnly: boolean }) {
  const { draft, faults, change } = work;
  const { def } = draft;
  const { lists } = useLists("Prefs", "Defs");
  const set = (to: Partial<Def>, typing?: keyof Def) =>
    change((now) => ({ ...now, def: { ...now.def, ...to } }), typing ? { typing } : {});
  const space = (name: "SpaceBelowEachField" | "SpaceToRightEachField", pref: string, usual: string) => (
    <NumberField
      label={words[name] ?? name}
      hint={`Leave blank to use the default value of ${(lists && prefOf(lists.Prefs, pref)) || usual}`}
      value={def[name] ?? -1}
      empty={-1}
      fault={faults[name]}
      readOnly={readOnly}
      onChange={(value) => set({ [name]: value }, name)}
    />
  );
  const categories = lists ? defsOf(lists.Defs, "ImageCats") : [];
  const now = def.SaveImageCategory || null;
  return (
    <Card title="Properties" icon="settings">
      <div className={styles.fields}>
        <div className={styles.wide}>
          <TextField
            label="Description"
            required
            hint="Patients read it"
            maxLength={255}
            value={def.Description ?? ""}
            fault={faults.Description}
            readOnly={readOnly}
            onChange={(Description) => set({ Description }, "Description")}
          />
        </div>
        <ChoiceField
          label="Type"
          hint="It changes nothing so far"
          value={def.FormType ?? "PatientForm"}
          choices={types}
          readOnly={readOnly}
          onChange={(FormType) => set({ FormType })}
        />
        <NumberField
          label="Max Width"
          hint="96 per inch"
          value={def.MaxWidth ?? 450}
          fault={faults.MaxWidth}
          readOnly={readOnly}
          onChange={(MaxWidth) => set({ MaxWidth }, "MaxWidth")}
        />
        {space("SpaceBelowEachField", "EformsSpaceBelowEachField", "20")}
        {space("SpaceToRightEachField", "EformsSpaceToRightEachField", "10")}
        <div className={styles.wide}>
          <CheckField
            label="Labels Bold"
            checked={def.ShowLabelsBold ?? false}
            readOnly={readOnly}
            onChange={(ShowLabelsBold) => set({ ShowLabelsBold })}
          />
        </div>
        <div className={styles.wide}>
          <ChoiceField
            label="Save to Image Cat"
            hint="Not recommended, as eForms show in the Chart already"
            value={now ?? 0}
            choices={[
              { value: 0, text: "None" },
              ...categories.map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName })),
              ...(now && lists && !categories.some(({ DefNum }) => DefNum === now)
                ? [{ value: now, text: "(hidden or missing)" }]
                : []),
            ]}
            readOnly={readOnly}
            onChange={(chosen) => set({ SaveImageCategory: chosen || null })}
          />
        </div>
        <p className={`${styles.wide} ${styles.quiet}`}>
          The spaces and Labels Bold count in the Windows app and on paper. On the screen here the room is the page's
          own.
        </p>
      </div>
    </Card>
  );
}

/** What is no number yet stands there all the same, and can't be saved. */
export function NumberField({
  value,
  empty,
  onChange,
  ...shared
}: {
  label: string;
  hint: string;
  value: number;
  /** What nothing at all means. */
  empty?: number;
  fault: string | null | undefined;
  readOnly: boolean;
  onChange: (value: number) => void;
}) {
  const textOf = (number: number) => (number === empty || Number.isNaN(number) ? "" : String(number));
  const read = (text: string): number => {
    const words = text.trim();
    if (words === "") return empty ?? noNumber;
    return /^\d+$/.test(words) ? Number(words) : noNumber;
  };
  const [typed, setTyped] = useState(textOf(value));
  // It was undone, or somebody else's was taken.
  if (!Object.is(read(typed), value)) setTyped(textOf(value));
  return (
    <TextField
      {...shared}
      inputMode="numeric"
      value={typed}
      onChange={(text) => {
        setTyped(text);
        if (!Object.is(read(text), value)) onChange(read(text));
      }}
    />
  );
}
