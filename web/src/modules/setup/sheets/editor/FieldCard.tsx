// SPDX-License-Identifier: AGPL-3.0-or-later
// What one sets of the fields that are chosen: their place, and of texts, lines, frames and pictures all that they have (FormSheetFieldOutput, …Static, …Line,
// …Rect, …Image). Of several only what they have in common shows; what one sets counts for all of them.
import { type ReactNode, useRef } from "react";
import { useApi } from "../../../../app/data";
import { later } from "../../../../app/later";
import { useLists } from "../../../../app/lists";
import { linesCutOff } from "../../../../app/sheets/measure";
import { words } from "../../../../app/sheets/room";
import { Button } from "../../../../ui/Button";
import { Card } from "../../../../ui/Card";
import { CheckField, ChoiceField, NoteField, TextField } from "../../../../ui/Field";
import { MenuButton } from "../../../../ui/Menu";
import { fromField, toField } from "../../colors";
import { ColorCell } from "../../EditList";
import { mayBeOnPhones } from "../kinds";
import { specialOf } from "./byProgram";
import { isDashboard } from "./dashboard";
import type { Def, Draft, FieldDef } from "./draft";
import styles from "./Editor.module.css";
import { FormPart } from "./FormPart";
import type { Offered } from "./offered";
import { withTextOnPhone } from "./onPhone";
import { ProgramPart } from "./ProgramPart";
import { fittingHeight, fittingWidth, growthOf, placedOf } from "./placed";
import { isLine, isSizable } from "./places";
import { fieldName, fonts, isFieldKnown, kindOfField } from "./rules";
import type { DeskWork } from "./useDesk";
import { usePicture } from "./usePicture";
import { WholeField } from "./WholeField";

/** What the API leaves out is the usual one. */
const withUsual = (field: FieldDef): FieldDef => ({ TextAlign: "Left", GrowthBehavior: "None", ...field });

/** What all of them have alike; `null` where they differ. */
function common<Name extends keyof FieldDef>(fields: readonly FieldDef[], name: Name): FieldDef[Name] | null {
  const [first] = fields;
  const value = first?.[name];
  return fields.every((one) => one[name] === value) ? (value ?? null) : null;
}
const areAll = (fields: readonly FieldDef[], ...types: readonly FieldDef["FieldType"][]) =>
  fields.length > 0 && fields.every(({ FieldType }) => types.includes(FieldType));

export function FieldCard({
  work,
  draft,
  offered,
  readOnly,
}: {
  work: DeskWork;
  draft: Draft;
  offered: Offered;
  readOnly: boolean;
}) {
  const { def } = draft;
  const fields = work.own.map(({ field }) => withUsual(field));
  const [first] = fields;
  const [own] = work.own;
  if (!first) return null;
  const isOne = fields.length === 1;
  const isKnown = fields.every(({ FieldType }) => isFieldKnown(FieldType));
  const areTexts = areAll(fields, "StaticText", "OutputText");
  const areTyped = areAll(fields, "InputField");
  const isForm = isOne && areAll(fields, "InputField", "CheckBox", "ComboBox", "SigBox", "SigBoxPractice");
  const areDrawn = areAll(fields, "Line", "Rectangle");
  const isHeader = isOne && areAll(fields, "MobileHeader");
  const isOfProgram = isOne && areAll(fields, "Grid", "Special", "ScreenChart");
  const isHere =
    isOfProgram ||
    isHeader ||
    isForm ||
    areTyped ||
    areTexts ||
    areDrawn ||
    areAll(fields, "Image") ||
    areAll(fields, "PatImage");
  const number = (name: "XPos" | "YPos" | "Width" | "Height", label: string, isFixed = false) => (
    <WholeField
      // Another field's number is never the one that somebody has begun to type here.
      key={`${name} ${[...work.keys].join()}`}
      label={label}
      value={common(fields, name) as number | null}
      readOnly={readOnly || isFixed}
      onChange={(value) => work.set({ [name]: value }, name)}
    />
  );
  const noSize = !fields.every(isSizable) || (isOne && specialOf(offered.kind, first)?.IsSizeFixed === true);
  return (
    <div data-field-card="">
      <Card title={isOne ? kindOfField(first.FieldType) : `${fields.length} fields`} icon="edit">
        <div className={styles.fields}>
          {isOne &&
            !isForm &&
            first.FieldType !== "StaticText" &&
            fieldName(first) !== kindOfField(first.FieldType) && (
              <p className={`${styles.wide} ${styles.quiet}`}>{fieldName(first)}</p>
            )}
          {isOne && first.FieldType === "StaticText" && <Words {...{ work, offered, readOnly }} field={first} />}
          {isOne && first.FieldType === "OutputText" && offered.kind && (
            <div className={styles.wide}>
              <ChoiceField
                label="Which field"
                value={first.FieldName ?? ""}
                choices={[...new Set([first.FieldName ?? "", ...offered.kind.OutputTexts])].map((value) => ({
                  value,
                  text: value || "(none)",
                }))}
                readOnly={readOnly}
                onChange={(FieldName) => work.set({ FieldName })}
              />
            </div>
          )}
          {isOne && first.FieldType === "Image" && <PictureOf {...{ work, readOnly }} field={first} />}
          {isOne && first.FieldType === "PatImage" && <CategoryOf {...{ work, readOnly }} field={first} />}
          {isHeader && first && (
            <div className={styles.wide}>
              <TextField
                label="Words"
                maxLength={255}
                value={first.UiLabelMobile ?? ""}
                readOnly={readOnly}
                onChange={(UiLabelMobile) => work.set({ UiLabelMobile }, "UiLabelMobile")}
              />
            </div>
          )}
          {!isHeader && number("XPos", "Across")}
          {!isHeader && number("YPos", "Down")}
          {!isHeader && number("Width", "Width", noSize)}
          {!isHeader && number("Height", "Height", noSize)}
          {(areTexts || areTyped) && <Letters {...{ work, def, fields, readOnly }} isTyped={areTyped} />}
          {isOfProgram && <ProgramPart {...{ work, offered, readOnly }} field={first} />}
          {isForm && own && <FormPart {...{ work, def, draft, offered, readOnly }} field={own.field} key={own.key} />}
          {(areTexts || areDrawn) && (
            <ColorOf
              color={common(fields, "ItemColor")}
              readOnly={readOnly}
              onChange={(ItemColor) => work.set({ ItemColor })}
            />
          )}
          {isOne && first.FieldType === "StaticText" && <Room {...{ work, def, readOnly }} field={first} />}
          {isOne && first.FieldType === "StaticText" && mayBeOnPhones(def) && own && (
            <div className={styles.wide}>
              <CheckField
                label="On phones too"
                checked={(first.TabOrderMobile ?? 0) > 0}
                readOnly={readOnly}
                onChange={(is) => work.edit((now, key) => withTextOnPhone(now, key, is))}
              />
            </div>
          )}
          {def.SheetType === "Statement" && areAll(fields, "StaticText", "Line") && (
            <div className={styles.wide}>
              <CheckField
                label="Payment option: not on a printed statement where the practice hides them"
                checked={common(fields, "IsPaymentOption") ?? false}
                readOnly={readOnly}
                onChange={(IsPaymentOption) => work.set({ IsPaymentOption })}
              />
            </div>
          )}
          {!isHere && (
            <p className={`${styles.wide} ${styles.quiet}`}>
              {!isOne
                ? "They are moved, lined up, copied and deleted together. What else they have depends on their kind: choose one alone."
                : isKnown
                  ? "It is moved here, and has nothing else to set."
                  : "This page doesn't know it. It is kept as it is, and moves only when you type its place."}
            </p>
          )}
          {isOne && isLine(first) && (
            <p className={`${styles.wide} ${styles.quiet}`}>
              Width and height say how far it goes: 0 is straight down or across, below 0 to the left or up.
            </p>
          )}
        </div>
      </Card>
    </div>
  );
}

const noWords = "The server doesn't say which there are. A word in brackets can be typed all the same, as [nameFL].";
/** Words as the Windows app stores them, with its line ends. */
const stored = (text: string) => text.replace(/\r?\n/g, "\r\n");
const typedOf = (text: string) => text.replace(/\r\n/g, "\n");

function Words({
  work,
  field,
  offered,
  readOnly,
}: {
  work: DeskWork;
  field: FieldDef;
  offered: Offered;
  readOnly: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const text = typedOf(field.FieldValue ?? "");
  const insert = (word: string) => {
    const area = box.current?.querySelector("textarea");
    const at = area?.selectionStart ?? text.length;
    const to = area?.selectionEnd ?? at;
    work.set({ FieldValue: stored(`${text.slice(0, at)}[${word}]${text.slice(to)}`) });
    area?.focus();
  };
  return (
    <div ref={box} className={styles.wide}>
      <NoteField
        kind={null}
        label="Words"
        rows={5}
        value={text}
        readOnly={readOnly}
        onChange={(next) => work.set({ FieldValue: stored(next) }, "FieldValue")}
      />
      <div className={styles.insert}>
        <MenuButton
          entries={[
            ...(offered.kind?.Words ?? []).map((word) => ({ text: word, onSelect: () => insert(word) })),
            ...(offered.kind?.HasExamWords
              ? (["line", { text: "A field of an exam sheet", why: later, onSelect: () => {} }] as const)
              : []),
          ]}
          {...(readOnly
            ? { needs: "Setup" }
            : { why: offered.why ?? (offered.kind?.Words.length === 0 ? noWords : undefined) })}
        >
          Insert a field
        </MenuButton>
      </div>
    </div>
  );
}

const growths = [
  { value: "None", text: "None: it ends at its foot" },
  { value: "DownLocal", text: "Down, moving what it meets" },
  { value: "DownGlobal", text: "Down, moving everything below" },
] as const;

function Letters({
  work,
  def,
  fields,
  isTyped,
  readOnly,
}: {
  work: DeskWork;
  def: Def;
  fields: readonly FieldDef[];
  /** What somebody types there begins at the left, and is never locked. */
  isTyped: boolean;
  readOnly: boolean;
}) {
  const family = common(fields, "FontName") ?? "";
  const growth = common(fields, "GrowthBehavior") ?? "";
  const isOwnGrowth = growth === "" || growths.some(({ value }) => value === growth);
  return (
    <>
      <div className={styles.wide}>
        <ChoiceField<string>
          label="Font"
          none="They differ"
          value={family}
          choices={[
            ...(!family || fonts.includes(family) ? [] : [{ value: family, text: `${family} (missing)` }]),
            ...fonts.map((value) => ({ value, text: value })),
          ]}
          readOnly={readOnly}
          onChange={(FontName) => work.set({ FontName })}
        />
      </div>
      <WholeField
        key={`size ${[...work.keys].join()}`}
        label="Size in points"
        isDecimal
        value={common(fields, "FontSize") ?? (fields.length === 1 ? (def.FontSize ?? 9) : null)}
        readOnly={readOnly}
        onChange={(FontSize) => work.set({ FontSize }, "FontSize")}
      />
      {!isTyped && (
        <ChoiceField<"Left" | "Center" | "Right" | "">
          label="Alignment"
          none="They differ"
          value={common(fields, "TextAlign") ?? ""}
          choices={(["Left", "Center", "Right"] as const).map((value) => ({ value, text: value }))}
          readOnly={readOnly}
          onChange={(TextAlign) => TextAlign && work.set({ TextAlign })}
        />
      )}
      {/* Nothing grows on a dashboard. */}
      {!isDashboard(def) && (
        <div className={styles.wide}>
          <ChoiceField<string>
            label="Growth"
            none="They differ"
            value={growth}
            choices={[...growths, ...(isOwnGrowth ? [] : [{ value: growth, text: `${growth} (kept as it is)` }])]}
            readOnly={readOnly}
            onChange={(next) => work.set({ GrowthBehavior: next as NonNullable<FieldDef["GrowthBehavior"]> })}
          />
        </div>
      )}
      <CheckField
        label="Bold"
        checked={common(fields, "FontIsBold") ?? false}
        readOnly={readOnly}
        onChange={(FontIsBold) => work.set({ FontIsBold })}
      />
      {!isTyped && (
        <CheckField
          label="Locked when it is filled"
          checked={common(fields, "IsLocked") ?? false}
          readOnly={readOnly}
          onChange={(IsLocked) => work.set({ IsLocked })}
        />
      )}
    </>
  );
}

const black = "#000000";
function ColorOf({
  color,
  readOnly,
  onChange,
}: {
  color: number | null | undefined;
  readOnly: boolean;
  onChange: (color: number) => void;
}): ReactNode {
  // None is black on paper, and not white as in a list of definitions.
  const now = color ? toField(color) : black;
  return (
    <div className={styles.color}>
      <span>Color</span>
      {readOnly ? (
        <span className={styles.quiet}>{now}</span>
      ) : (
        <ColorCell name="Color" color={now} onChange={(next) => onChange(fromField(next))} />
      )}
    </div>
  );
}

const few = 4;
/** What becomes of its words on paper where its place is too low, and how far it grows; with the way to give it the room. */
function Room({ work, def, field, readOnly }: { work: DeskWork; def: Def; field: FieldDef; readOnly: boolean }) {
  const { grown, there } = work;
  const now = Math.max(1, field.Height ?? 0);
  const missing =
    growthOf(field) === "None" ? linesCutOff(placedOf(def, { key: "", field: { ...field, Height: now } })) : 0;
  const pushed = there.filter(({ key }) => grown?.pushed.includes(key)).map((one) => fieldName(one.field));
  const isOnScreen = isDashboard(def);
  return (
    <div className={`${styles.wide} ${styles.ticks}`}>
      {missing > 0 && !isOnScreen && <p className={styles.fault}>{`${words.of(missing)}.`}</p>}
      {grown && !isOnScreen && (
        <p className={styles.quiet}>
          {`On paper it is ${grown.height} high, ${grown.more} more than its place, and `}
          {pushed.length === 0
            ? "moves nothing."
            : `moves down ${pushed.slice(0, few).join(", ")}${pushed.length > few ? ` and ${pushed.length - few} more` : ""}.`}
          {grown.isOff && " Something stands below the last page then."}
        </p>
      )}
      {(field.FieldValue ?? "").trim() !== "" && (
        // biome-ignore lint/a11y/useSemanticElements: two buttons that belong together, no fields of a form
        <div role="group" aria-label="Fit its place to the words" className={styles.insert}>
          <Button
            {...(readOnly && { needs: "Setup" })}
            onPress={() => work.set({ Height: fittingHeight(def, field, work.desk.height) })}
          >
            Fit height
          </Button>
          <Button
            {...(readOnly && { needs: "Setup" })}
            onPress={() => work.set({ Width: fittingWidth(def, field, work.desk.width - (field.XPos ?? 0)) })}
          >
            Fit width
          </Button>
        </div>
      )}
    </div>
  );
}

/** Of the patient's images the newest of a category shows there. */
function CategoryOf({ work, field, readOnly }: { work: DeskWork; field: FieldDef; readOnly: boolean }) {
  const all = useLists("Defs").lists?.Defs.filter(({ Category }) => Category === "ImageCats") ?? [];
  const now = Number(field.FieldName) || 0;
  return (
    <div className={styles.wide}>
      <ChoiceField
        label="Image category"
        none="Choose one"
        value={now}
        choices={[
          ...all
            .filter(({ DefNum, IsHidden }) => !IsHidden || DefNum === now)
            .map(({ DefNum, ItemName, IsHidden }) => ({
              value: DefNum,
              text: IsHidden ? `${ItemName} (hidden)` : ItemName,
            })),
          ...(now === 0 || all.some(({ DefNum }) => DefNum === now) ? [] : [{ value: now, text: "(missing)" }]),
        ]}
        readOnly={readOnly}
        onChange={(DefNum) => work.set({ FieldName: String(DefNum) })}
      />
    </div>
  );
}

function PictureOf({ work, field, readOnly }: { work: DeskWork; field: FieldDef; readOnly: boolean }) {
  const name = field.FieldName ?? "";
  const files = useApi(
    "listPracticeFiles",
    { Query: { Folder: "SheetImages" } },
    { old: { types: ["practicefile.*"] } },
  );
  const { shown, isMissing } = usePicture(name);
  const names = (files.data?.data.Items ?? []).map(({ Name }) => Name);
  const wide = field.Width ?? 0;
  return (
    <div className={`${styles.wide} ${styles.ticks}`}>
      <ChoiceField
        label="Picture"
        none="Choose one"
        hint={files.error ? "The practice's pictures can't be read now." : "New ones are added in the Windows app"}
        value={name}
        choices={[...(name && !names.includes(name) ? [name] : []), ...names].map((value) => ({
          value,
          text: value === name && isMissing ? `${value} (can't be shown)` : value,
        }))}
        readOnly={readOnly}
        onChange={(FieldName) => work.set({ FieldName })}
      />
      <Button
        {...(readOnly ? { needs: "Setup" } : !shown && { why: "The picture isn't here." })}
        onPress={() => shown && work.set({ Height: Math.max(1, Math.round((wide * shown.height) / shown.width)) })}
      >
        Its own shape
      </Button>
    </div>
  );
}
