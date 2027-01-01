// SPDX-License-Identifier: AGPL-3.0-or-later
// What a layout itself has (FormSheetDef.cs): its name, its usual letters, its paper, and what becomes of sheets that are made from it. Its kind never
// changes.
import { useState } from "react";
import { useLists } from "../../../../app/lists";
import { Button } from "../../../../ui/Button";
import { Card } from "../../../../ui/Card";
import { CheckField, ChoiceField, TextField } from "../../../../ui/Field";
import { mayBeOnPhones, maySaveToImages } from "../kinds";
import { type Kind, kindName } from "../sheets";
import { isDashboard } from "./dashboard";
import type { Def } from "./draft";
import styles from "./Editor.module.css";
import { pageCount } from "./pages";
import {
  areSmallest,
  fonts,
  inchesOf,
  isFontKnown,
  lettersSmaller,
  propertyNames,
  whyNoPageLess,
  whyNoPageMore,
} from "./rules";
import type { LayoutWork } from "./useLayout";

export function Properties({ work, readOnly }: { work: LayoutWork; readOnly: boolean }) {
  const { draft, faults, change } = work;
  const { def } = draft;
  const set = (to: Partial<Def>, typing?: keyof Def) =>
    change((now) => ({ ...now, def: { ...now.def, ...to } }), typing ? { typing } : {});
  const number = (name: "FontSize" | "Width" | "Height") => (
    <NumberField
      label={name === "FontSize" ? "Font size in points" : (propertyNames[name] ?? name)}
      value={def[name] ?? 0}
      fault={faults[name]}
      readOnly={readOnly}
      onChange={(value) => set({ [name]: value }, name)}
    />
  );
  const isOnScreen = isDashboard(def);
  const family = def.FontName ?? "";
  const [less, more] = [whyNoPageLess(draft), whyNoPageMore(def)];
  const turnTo = (PageCount: number) => set({ PageCount });
  return (
    <Card title="Properties" icon="settings">
      <div className={styles.fields}>
        <div className={styles.wide}>
          <TextField
            label="Description"
            required
            maxLength={255}
            value={def.Description ?? ""}
            fault={faults.Description}
            readOnly={readOnly}
            onChange={(Description) => set({ Description }, "Description")}
          />
        </div>
        <p
          className={`${styles.wide} ${styles.quiet}`}
        >{`Kind: ${kindName(def.SheetType as Kind)}. It never changes.${work.base.SheetDef.RevID !== undefined ? ` Revision ${work.base.SheetDef.RevID}.` : ""}`}</p>
        <div className={styles.wide}>
          <ChoiceField
            label="Font"
            hint={isFontKnown(family) ? "For new fields" : "The web app doesn't have it and prints the nearest font"}
            fault={faults.FontName}
            value={family}
            choices={[
              ...(fonts.includes(family) || !family ? [] : [{ value: family, text: `${family} (missing)` }]),
              ...fonts.map((value) => ({ value, text: value })),
            ]}
            readOnly={readOnly}
            onChange={(FontName) => set({ FontName })}
          />
        </div>
        <div className={styles.wide}>{number("FontSize")}</div>
        <div className={`${styles.wide} ${styles.pages}`}>
          <Button
            {...(readOnly ? { needs: "Setup" } : areSmallest(draft) && { why: "No letters are larger than 2 points." })}
            onPress={() => change(lettersSmaller)}
          >
            All letters smaller
          </Button>
          <span className={styles.quiet}>Half a point, each text too</span>
        </div>
        {number("Width")}
        {number("Height")}
        <p className={`${styles.wide} ${styles.quiet}`}>
          {isOnScreen ? "In points of the screen." : `In hundredths of an inch. The page is ${inchesOf(def)}.`}
        </p>
        {!isOnScreen && (
          <>
            <div className={`${styles.wide} ${styles.ticks}`}>
              <CheckField
                label="Landscape"
                checked={def.IsLandscape ?? false}
                readOnly={readOnly}
                onChange={(IsLandscape) => set({ IsLandscape })}
              />
            </div>
            <fieldset className={`${styles.wide} ${styles.pages}`}>
              <legend className="only-read">Pages</legend>
              <output>{`Pages: ${pageCount(def)}`}</output>
              <Button
                icon="remove"
                iconOnly
                {...(readOnly ? { needs: "Setup" } : less && { why: less })}
                onPress={() => turnTo(pageCount(def) - 1)}
              >
                Remove page
              </Button>
              <Button
                icon="add"
                iconOnly
                {...(readOnly ? { needs: "Setup" } : more && { why: more })}
                onPress={() => turnTo(pageCount(def) + 1)}
              >
                Add page
              </Button>
            </fieldset>
          </>
        )}
        <div className={`${styles.wide} ${styles.ticks}`}>
          {mayBeOnPhones(def) && (
            <CheckField
              label="Use Mobile Layout"
              checked={def.HasMobileLayout ?? false}
              readOnly={readOnly}
              onChange={(HasMobileLayout) => set({ HasMobileLayout })}
            />
          )}
          {faults.HasMobileLayout && (
            <p role="alert" className={styles.fault}>
              {faults.HasMobileLayout}
            </p>
          )}
          {!isOnScreen && (
            <CheckField
              label="Bypass lock date"
              checked={def.BypassGlobalLock === "BypassAlways"}
              readOnly={readOnly}
              onChange={(isOn) => set({ BypassGlobalLock: isOn ? "BypassAlways" : "NeverBypass" })}
            />
          )}
          {maySaveToImages(def) && <ToImages {...{ def, readOnly }} onChange={(to) => set(to)} />}
        </div>
      </div>
    </Card>
  );
}

/** Only where the practice has an image category for forms that are kept by themselves. */
function ToImages({ def, readOnly, onChange }: { def: Def; readOnly: boolean; onChange: (to: Partial<Def>) => void }) {
  const all = useLists("Defs").lists?.Defs.filter(({ Category }) => Category === "ImageCats") ?? [];
  if (!all.some(({ IsHidden, ItemValue }) => !IsHidden && ItemValue.includes("U"))) return null;
  const now = def.AutoCheckSaveImageDocCategory ?? 0;
  const none = { value: 0, text: "As the practice has it" };
  return (
    <>
      <CheckField
        label="Check Save to Images by itself"
        checked={def.AutoCheckSaveImage ?? false}
        readOnly={readOnly}
        onChange={(AutoCheckSaveImage) => onChange({ AutoCheckSaveImage })}
      />
      <ChoiceField
        label="Image category"
        value={now}
        choices={[
          none,
          ...all
            .filter(({ DefNum, IsHidden }) => !IsHidden || DefNum === now)
            .map(({ DefNum, ItemName, IsHidden }) => ({
              value: DefNum,
              text: IsHidden ? `${ItemName} (hidden)` : ItemName,
            })),
          ...(now === 0 || all.some(({ DefNum }) => DefNum === now) ? [] : [{ value: now, text: "(missing)" }]),
        ]}
        readOnly={readOnly}
        onChange={(chosen) => onChange({ AutoCheckSaveImageDocCategory: chosen || null })}
      />
    </>
  );
}

/** What is no number yet stands there all the same, and counts as none, so that it can't be saved. */
function NumberField({
  label,
  value,
  fault,
  readOnly,
  onChange,
}: {
  label: string;
  value: number;
  fault: string | undefined;
  readOnly: boolean;
  onChange: (value: number) => void;
}) {
  const [typed, setTyped] = useState(String(value));
  const read = (text: string) => (/^\d+(\.\d+)?$/.test(text.trim()) ? Number(text) : 0);
  // It was undone, or somebody else's was taken.
  if (read(typed) !== value) setTyped(value ? String(value) : "");
  return (
    <TextField
      label={label}
      letters={6}
      inputMode="decimal"
      value={typed}
      fault={fault}
      readOnly={readOnly}
      onChange={(text) => {
        setTyped(text);
        if (read(text) !== value) onChange(read(text));
      }}
    />
  );
}
