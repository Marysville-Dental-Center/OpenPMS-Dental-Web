// SPDX-License-Identifier: AGPL-3.0-or-later
// The words of a label with their looks: FrmEFormLabelEdit, with FrmFont and FrmParagraph beside the text instead of in windows of their own.
import { useRef, useState } from "react";
import { Button } from "../../../../ui/Button";
import { Card } from "../../../../ui/Card";
import { ColorField } from "../../../../ui/ColorField";
import { ChoiceField, TextField } from "../../../../ui/Field";
import { MenuButton } from "../../../../ui/Menu";
import { cssColor, textOfLabel } from "../rich";
import type { Item } from "./draft";
import styles from "./Editor.module.css";
import type { Kinds } from "./kinds";
import { withField } from "./question";
import { RichField, type RichHandle } from "./RichField";
import {
  type Align,
  emptyParagraph,
  type Look,
  labelOf,
  leftOf,
  marginOf,
  type Paragraph,
  percentOf,
  plainLook,
  programColor,
  type Range,
  type Rich,
  richOf,
  sizeOf,
  withList,
  withParagraphs,
} from "./richText";
import type { LayoutWork } from "./useLayout";

const sizes = [50, 75, 90, 100, 115, 130, 150, 175, 200, 250, 300];
const aligns: readonly { value: Align; text: string }[] = [
  { value: "Left", text: "Left" },
  { value: "Center", text: "Center" },
  { value: "Right", text: "Right" },
  { value: "Justify", text: "Justify" },
];
const first = { paragraph: 0, at: 0 };

export function LabelCard({
  work,
  item,
  kinds,
  readOnly,
}: {
  work: LayoutWork;
  item: Item;
  kinds: Kinds;
  readOnly: boolean;
}) {
  const { key, field } = item;
  return (
    <Card title="Text" icon="edit">
      <LabelText
        label="Words of the label"
        value={field.ValueLabel ?? ""}
        work={work}
        kinds={kinds}
        readOnly={readOnly}
        onChange={(ValueLabel, isTyping) =>
          work.change(
            (was) => ({ ...was, items: withField(was.items, key, { ValueLabel }) }),
            isTyping ? { typing: `label ${key}` } : {},
          )
        }
      />
    </Card>
  );
}

/** One text, of the usual language or of another. */
export function LabelText({
  label,
  value,
  work,
  kinds,
  readOnly,
  onChange,
}: {
  label: string;
  value: string;
  work: Pick<LayoutWork, "undo" | "redo">;
  kinds: Kinds;
  readOnly: boolean;
  onChange: (value: string, isTyping: boolean) => void;
}) {
  /** As it was typed: an empty paragraph that stands there for now isn't in the stored text. */
  const [mine, setMine] = useState(() => ({ value, ...richOf(value) }));
  const now = mine.value === value ? mine : { value, ...richOf(value) };
  if (now !== mine) setMine(now);
  const { rich, unknown } = now;
  const box = useRef<RichHandle>(null);
  const [range, setRange] = useState<Range>({ from: first, to: first });
  const [look, setLook] = useState<Look>(() => rich[0]?.runs[0] ?? plainLook);
  if (unknown.length > 0)
    return (
      <>
        <p className={styles.quiet}>{textOfLabel(value)}</p>
        <p>
          It has {unknown.join(", ")}, which can't be shown here. So it is saved as it is, and changed in the Windows
          app.
        </p>
      </>
    );
  const put = (next: Rich, isTyping: boolean) => {
    const text = labelOf(next);
    setMine({ value: text, rich: next, unknown: [] });
    if (text !== value) onChange(text, isTyping);
  };
  const paragraph = rich[range.from.paragraph] ?? emptyParagraph;
  const paragraphs = (change: Partial<Paragraph>) => put(withParagraphs(rich, range, change), false);
  const percent = percentOf(look.size);
  const toggle = (name: "isBold" | "isItalic" | "isUnderlined", text: string, mark: string) => (
    <Button
      kind="subtle"
      pressed={look[name]}
      aria={{ "aria-label": text, "aria-keyshortcuts": `Control+${mark}` }}
      onPress={() => {
        box.current?.setLook({ [name]: !look[name] });
        box.current?.focus();
      }}
    >
      <span className={styles[name]}>{mark}</span>
    </Button>
  );
  const marked = (list: "Disc" | "Decimal", text: string) => (
    <Button
      kind="subtle"
      pressed={paragraph.list === list}
      onPress={() => {
        put(withList(rich, range, list), false);
        box.current?.focus();
      }}
    >
      {text}
    </Button>
  );
  const words = kinds.kind?.Words ?? [];
  return (
    <>
      {!readOnly && (
        <div role="toolbar" aria-label="Look of the words" className={styles.tools}>
          {toggle("isBold", "Bold", "B")}
          {toggle("isItalic", "Italic", "I")}
          {toggle("isUnderlined", "Underline", "U")}
          {marked("Disc", "Dots")}
          {marked("Decimal", "Numbers")}
          {words.length > 0 && (
            <MenuButton
              kind="subtle"
              entries={words.map((word) => ({
                text: word,
                onSelect: () => {
                  box.current?.insert(`[${word}]`);
                  box.current?.focus();
                },
              }))}
            >
              Fill in
            </MenuButton>
          )}
        </div>
      )}
      <RichField
        ref={box}
        label={label}
        hint={
          words.length > 0
            ? "A word from Fill in stands in square brackets, and has one look"
            : "A word in square brackets, as [nameFL], is filled in, and has one look"
        }
        rich={rich}
        readOnly={readOnly}
        onChange={put}
        onChosen={(at, next) => {
          setRange(at);
          setLook(next);
        }}
        onUndo={work.undo}
        onRedo={work.redo}
      />
      <div className={styles.fields}>
        <ChoiceField
          label="Font Scale"
          value={String(percent)}
          choices={[...new Set([...sizes, percent])]
            .sort((one, other) => one - other)
            .map((one) => ({ value: String(one), text: `${one}%` }))}
          readOnly={readOnly}
          onChange={(next) => box.current?.setLook({ size: sizeOf(Number(next)) })}
        />
        <ChoiceField
          label="Text Alignment"
          value={paragraph.align}
          choices={aligns}
          readOnly={readOnly}
          onChange={(align) => paragraphs({ align })}
        />
        <ColorField
          label="Text Color"
          value={(cssColor(look.color) ?? "#000000").slice(0, 7)}
          readOnly={readOnly}
          onChange={(color) => box.current?.setLook({ color: color === "#000000" ? null : programColor(color) })}
        />
        <ColorField
          label="Background Color"
          value={(cssColor(look.back) ?? "#ffffff").slice(0, 7)}
          readOnly={readOnly}
          onChange={(back) => box.current?.setLook({ back: back === "#ffffff" ? null : programColor(back) })}
        />
        <Units
          label="Indent First Line"
          value={paragraph.indent}
          least={-300}
          readOnly={readOnly}
          onChange={(indent) => paragraphs({ indent })}
        />
        <Units
          label="Left Margin"
          value={leftOf(paragraph)}
          least={0}
          readOnly={readOnly}
          onChange={(left) => paragraphs({ margin: marginOf(left) })}
        />
        {!readOnly && (
          <div className={styles.wide}>
            <Button kind="subtle" onPress={() => paragraphs({ indent: -25, margin: marginOf(25) })}>
              Hanging Indent
            </Button>
          </div>
        )}
      </div>
    </>
  );
}

/** In the units of the program, in which the usual letter has 11.5. */
function Units({
  label,
  value,
  least,
  readOnly,
  onChange,
}: {
  label: string;
  value: number;
  least: number;
  readOnly: boolean;
  onChange: (value: number) => void;
}) {
  const shown = value === 0 ? "" : String(value);
  const [typed, setTyped] = useState<{ text: string; of: string } | null>(null);
  // Another paragraph, or a step back: then its number shows.
  const text = typed?.of === shown ? typed.text : shown;
  const read = (given: string) => {
    const number = given.trim() === "" ? 0 : /^-?\d{1,3}$/.test(given.trim()) ? Number(given) : Number.NaN;
    return number >= least && number <= 300 ? number : null;
  };
  return (
    <TextField
      label={label}
      value={text}
      readOnly={readOnly}
      fault={read(text) === null ? `A whole number from ${least} to 300, or nothing.` : null}
      onChange={(next) => {
        const number = read(next);
        setTyped({ text: next, of: number === null ? shown : number === 0 ? "" : String(number) });
        if (number !== null && number !== value) onChange(number);
      }}
    />
  );
}
