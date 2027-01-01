// SPDX-License-Identifier: AGPL-3.0-or-later
// How a field stands in its row: the group Layout of the windows FrmEForm…Edit.
import { prefOf, useLists } from "../../../../app/lists";
import { Card } from "../../../../ui/Card";
import { CheckField, ChoiceField } from "../../../../ui/Field";
import type { FieldDef, Item } from "./draft";
import styles from "./Editor.module.css";
import { numberFault } from "./faults";
import { mayShare } from "./order";
import { NumberField } from "./Properties";
import { rowOf, withField, withPercent } from "./question";
import type { LayoutWork } from "./useLayout";

const alignments = [
  { value: "TopLeft", text: "Above the choices" },
  { value: "LeftLeft", text: "Left of them" },
  { value: "Right", text: "Right of them" },
] as const;
type Numbers = "Width" | "MinWidth" | "WidthLabel" | "FontScale" | "SpaceBelow" | "SpaceToRight";

export function PlaceCard({ work, item, readOnly }: { work: LayoutWork; item: Item; readOnly: boolean }) {
  const { draft, change, base } = work;
  const { def, items } = draft;
  const { key, field } = item;
  const { lists } = useLists("Prefs");
  const row = rowOf(items, key);
  const isLast = row.at(-1)?.key === key;
  const isPercent = field.IsWidthPercentage ?? false;
  const was = base.fields.find((one) => one.EFormFieldDefNum === field.EFormFieldDefNum);
  const set = (members: Partial<FieldDef>, typing?: string) =>
    change(
      (now) => ({ ...now, items: withField(now.items, key, members) }),
      typing ? { typing: `${typing} ${key}` } : {},
    );
  const number = (name: Numbers, label: string, hint: string, empty?: number) => (
    <NumberField
      key={`${key} ${name}`}
      label={label}
      hint={hint}
      value={field[name] ?? empty ?? 0}
      {...(empty !== undefined && { empty })}
      fault={numberFault(name, field, was)}
      readOnly={readOnly}
      onChange={(value) => set({ [name]: value }, name)}
    />
  );
  const usual = (own: number | undefined, pref: string, other: string) =>
    `Leave blank to use the default value of ${own !== undefined && own >= 0 ? own : (lists && prefOf(lists.Prefs, pref)) || other}`;
  const hasNoRow = field.FieldType === "SigBox" || field.FieldType === "MedicationList";
  return (
    <Card title="Layout" icon="settings">
      <div className={styles.fields}>
        {mayShare(item) && (
          <>
            {number(
              "Width",
              isPercent ? "Width%" : "Width",
              row.length > 1 ? "Beside another one it needs a width" : "Leave blank for the full width",
              0,
            )}
            {isPercent && number("MinWidth", "Min Width", "Narrower than this it goes to the next line", 0)}
            <div className={styles.wide}>
              <CheckField
                label="Width is a percentage"
                checked={isPercent}
                readOnly={readOnly}
                onChange={(isOn) => change((now) => ({ ...now, items: withPercent(now.items, key, isOn) }))}
              />
              {row.length > 1 && <p className={styles.quiet}>It counts for the whole row.</p>}
            </div>
          </>
        )}
        {field.FieldType === "RadioButtons" && (
          <ChoiceField
            label="Label stands"
            value={field.LabelAlign ?? "TopLeft"}
            choices={alignments}
            readOnly={readOnly}
            onChange={(LabelAlign) => set({ LabelAlign, ...(LabelAlign !== "LeftLeft" && { WidthLabel: 0 }) })}
          />
        )}
        {field.FieldType === "RadioButtons" &&
          field.LabelAlign === "LeftLeft" &&
          number("WidthLabel", "Width of the label", "Leave blank for as wide as it is", 0)}
        {field.FieldType !== "Label" && number("FontScale", "Font Scale", "50 to 300%. Not on the screen here")}
        {isLast &&
          number("SpaceBelow", "Space Below", usual(def.SpaceBelowEachField, "EformsSpaceBelowEachField", "20"), -1)}
        {!hasNoRow &&
          number(
            "SpaceToRight",
            "Space to Right",
            usual(def.SpaceToRightEachField, "EformsSpaceToRightEachField", "10"),
            -1,
          )}
        <div className={styles.wide}>
          <CheckField
            label="Border"
            checked={field.Border === "ThreeD"}
            readOnly={readOnly}
            onChange={(isOn) => set({ Border: isOn ? "ThreeD" : "None" })}
          />
          {!isLast && <p className={styles.quiet}>The space below is set at the last one of the row.</p>}
        </div>
      </div>
    </Card>
  );
}
