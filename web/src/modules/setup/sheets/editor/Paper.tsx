// SPDX-License-Identifier: AGPL-3.0-or-later
// A layout on its paper, each thing at its place. Lines of texts and the ends of pages come from app/sheets/measure.ts, as on the print: what is too
// long goes on below its place here, and is marked, so that one sees it.
import { useMemo } from "react";
import { linesCutOff, type Placed, pagesOf } from "../../../../app/sheets/measure";
import { fromArgb } from "../../../../ui/colors";
import type { Def, Draft, FieldDef, Item } from "./draft";
import styles from "./Editor.module.css";
import { pageEnds, pageSize, roomOf } from "./pages";
import { fieldName, isFieldKnown, kindOfField } from "./rules";

const isText = ({ FieldType }: FieldDef) =>
  FieldType === "StaticText" || FieldType === "OutputText" || FieldType === "InputField";
/** Fixed words as they are; of a field that is filled later, which one it is. */
const wordsOf = (field: FieldDef): string =>
  field.FieldType === "StaticText" ? (field.FieldValue ?? "") : field.FieldName || kindOfField(field.FieldType);

const placedOf = (def: Def, { key, field }: Item): Placed<string> => ({
  key,
  x: field.XPos ?? 0,
  y: field.YPos ?? 0,
  width: field.Width ?? 0,
  height: field.Height ?? 0,
  // Nothing moves here: it stands where somebody has put it.
  growth: "None",
  content: isText(field)
    ? {
        kind: "text",
        text: wordsOf(field),
        font: {
          family: field.FontName || def.FontName || "Arial",
          size: field.FontSize || def.FontSize || 9,
          isBold: field.FontIsBold ?? false,
        },
        align: field.TextAlign ?? "Left",
      }
    : { kind: "line" },
});
const colorOf = ({ ItemColor }: FieldDef) => (ItemColor ? fromArgb(ItemColor) : undefined);

export function Paper({ draft: { def, items }, language }: { draft: Draft; language: string }) {
  const shown = useMemo(() => items.filter(({ field }) => (field.Language ?? "") === language), [items, language]);
  const { width } = pageSize(def);
  const room = useMemo(() => roomOf(def), [def]);
  const ends = useMemo(() => pageEnds(def), [def]);
  const pieces = useMemo(() => {
    const fields = shown.map((item) => placedOf(def, item));
    const [page] = pagesOf({ width, height: room, isOnePage: true, fields }, { spills: true });
    return new Map(page?.fields.map((one) => [one.key, one]));
  }, [shown, def, width, room]);
  if (width <= 0 || room <= 0) return null;
  return (
    <svg
      className={styles.paper}
      viewBox={`0 0 ${width} ${room}`}
      style={{ maxWidth: `${width / 100}in` }}
      role="img"
      aria-label={`The layout on paper, with ${shown.length} ${shown.length === 1 ? "field" : "fields"}`}
    >
      {shown.map(({ key, field }) => {
        const one = pieces.get(key);
        return one && <Shown key={key} field={field} placed={one} />;
      })}
      {ends.map((end) => (
        <line key={end} className={styles.end} x1={0} x2={width} y1={end} y2={end} />
      ))}
    </svg>
  );
}

type OnPaper = ReturnType<typeof pagesOf<string>>[number]["fields"][number];

function Shown({ field, placed }: { field: FieldDef; placed: OnPaper }) {
  const { x, y, width, height, pieces, letters, content } = placed;
  const { FieldType } = field;
  const color = colorOf(field);
  if (FieldType === "Line")
    return <line className={styles.line} x1={x} y1={y} x2={x + width} y2={y + height} style={{ stroke: color }} />;
  if (FieldType === "Rectangle")
    return <rect className={styles.line} {...{ x, y, width, height }} style={{ stroke: color }} />;
  const isTooLong = FieldType === "StaticText" && !grows(field) && linesCutOff(placed) > 0;
  return (
    <g>
      <rect className={`${styles.place} ${isTooLong ? styles.tooLong : ""}`} {...{ x, y, width, height }} />
      {content.kind === "text" && letters
        ? pieces.map((piece, at) => (
            <text
              // biome-ignore lint/suspicious/noArrayIndexKey: a line has nothing else to be told by
              key={at}
              className={FieldType === "StaticText" ? styles.words : styles.filled}
              x={piece.x}
              y={piece.baseline}
              textLength={piece.width || undefined}
              lengthAdjust="spacingAndGlyphs"
              style={{
                fill: color,
                fontFamily: `"${content.font.family}", "${letters.family}"`,
                fontSize: `${letters.size}px`,
                fontWeight: content.font.isBold ? 700 : 400,
              }}
            >
              {piece.text}
            </text>
          ))
        : FieldType !== "CheckBox" && (
            <text className={styles.name} x={x + 3} y={y + 11}>
              {isFieldKnown(FieldType)
                ? [kindOfField(FieldType), field.FieldName].filter(Boolean).join(": ")
                : `Kept as it is: ${kindOfField(FieldType)}`}
            </text>
          )}
      <title>{fieldName(field)}</title>
    </g>
  );
}

const grows = ({ GrowthBehavior }: FieldDef) => (GrowthBehavior ?? "None") !== "None";
