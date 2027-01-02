// SPDX-License-Identifier: AGPL-3.0-or-later
// The paper of a sheet: its pages, where everything on it stands, check boxes that belong together, lists, and drawings by
// pen. After Sheets, SheetUtil, SheetFields and FormSheetFillEdit of the Windows app. A place is counted in hundredths of an inch.
import type { Schemas } from "../../../api/types";
import { prescribedOf } from "../../../app/sheets/drawing";
import { type Font, Letters, type Piece } from "../../../app/sheets/letters";
import { type Content, type Growth, type OnPage, pagesOf as onPages } from "../../../app/sheets/measure";
import { wholeOf } from "../../../app/sheets/whole";

export type Sheet = Schemas["Sheet"];
export type Stored = Schemas["SheetField"];
/** A field as the page holds it. `key` stays the same for as long as the page is open, also when a new one gets its number. */
export interface Field extends Stored {
  key: string;
  FieldValue: string;
  FieldName: string;
  XPos: number;
  YPos: number;
  Width: number;
  Height: number;
}

/** What the API leaves out counts as empty. */
export const fieldOf = (stored: Stored, key: string): Field => ({
  ...stored,
  key,
  FieldValue: stored.FieldValue ?? "",
  FieldName: stored.FieldName ?? "",
  XPos: stored.XPos ?? 0,
  YPos: stored.YPos ?? 0,
  Width: stored.Width ?? 0,
  Height: stored.Height ?? 0,
});

export const isBox = ({ FieldType }: Pick<Stored, "FieldType">): boolean =>
  FieldType === "SigBox" || FieldType === "SigBoxPractice";
export const isText = ({ FieldType }: Pick<Stored, "FieldType">): boolean =>
  FieldType === "InputField" || FieldType === "OutputText" || FieldType === "StaticText";

// ---- Pages ----------------------------------------------------------------------------------------------------------------------------

const onePage: readonly Sheet["SheetType"][] = [
  "LabelPatient",
  "LabelCarrier",
  "LabelReferral",
  "LabelAppointment",
  "Rx",
  "DepositSlip",
  "Check",
  "PatientDashboardWidget",
];

export interface Paper {
  width: number;
  /** Of one page. */
  height: number;
  top: number;
  bottom: number;
  isOnePage: boolean;
  isLandscape: boolean;
  kind: Sheet["SheetType"];
  /** The font of a text that names none. */
  family: string;
  size: number;
}

export function paperOf(sheet: Partial<Sheet>): Paper {
  const { SheetType, Width = 850, Height = 1100, IsLandscape = false } = sheet;
  const isOnePage = SheetType !== undefined && onePage.includes(SheetType);
  return {
    width: IsLandscape ? Height : Width,
    height: IsLandscape ? Width : Height,
    top: isOnePage ? 0 : 40,
    bottom: isOnePage ? 0 : 60,
    isOnePage,
    isLandscape: IsLandscape,
    kind: SheetType,
    family: sheet.FontName || "Arial",
    size: sheet.FontSize || 9,
  };
}

const bottomOf = (fields: readonly Field[]): number => Math.max(0, ...fields.map(({ YPos, Height }) => YPos + Height));

/** Where each page ends that another one follows. */
export function endsOf(paper: Paper, pages: number): readonly number[] {
  const each = paper.height - paper.top - paper.bottom;
  return Array.from({ length: pages - 1 }, (_, index) => (index + 1) * each + paper.top);
}

export const heightOf = (paper: Paper, fields: readonly Field[]): number =>
  Math.max(paper.height, bottomOf(fields) + 1);

// ---- Growing --------------------------------------------------------------------------------------------------------------------------

export const grows = (field: Field): boolean =>
  (isText(field) || field.FieldType === "Grid") &&
  (field.GrowthBehavior === "DownGlobal" || field.GrowthBehavior === "DownLocal");

/** A text as the paper has it. */
export interface Written {
  /** A piece for each line; its place is one on the whole sheet, as that of a field. */
  pieces: readonly Piece[];
  /** Of the letters, in hundredths of an inch. The paper can have smaller ones than the layout. */
  size: number;
  /** The font that is drawn. */
  family: string;
  /** From line to line, in letters of this size. */
  pitch: number;
}
export interface Laid extends Field {
  written: Written | null;
  /** The field that stands there. */
  of: Field;
}

/** What stands as it stood stays the very same, so that nothing of it is drawn anew when something else is typed. */
export function settled(before: ReadonlyMap<string, Laid>, now: readonly Laid[]): readonly Laid[] {
  return now.map((one) => {
    const old = before.get(one.key);
    const isSame =
      old?.of === one.of &&
      old.YPos === one.YPos &&
      old.Height === one.Height &&
      old.written?.size === one.written?.size &&
      old.written?.pieces.length === one.written?.pieces.length &&
      // Where the end of a page cuts a text, some of its lines stand elsewhere.
      (old.written?.pieces ?? []).every(({ baseline }, at) => baseline === one.written?.pieces[at]?.baseline);
    return isSame ? old : one;
  });
}

const fontOf = ({ FontName, FontSize, FontIsBold = false }: Field, paper: Paper): Font => ({
  family: FontName || paper.family,
  size: FontSize || paper.size,
  isBold: FontIsBold,
});
function contentOf(field: Field, tables: ReadonlyMap<string, number>, paper: Paper): Content {
  if (isText(field))
    return {
      kind: "text",
      text: field.FieldValue,
      font: fontOf(field, paper),
      align: field.TextAlign ?? "Left",
      // A text without room gets smaller letters, here as on paper.
      whole: wholeOf(field, paper.kind),
    };
  if (isBox(field)) return { kind: "signature" };
  if (field.FieldType === "Drawing") return { kind: "strokes" };
  if (field.FieldType !== "Grid") return { kind: "line" };
  return { kind: "table", heightAt: () => tables.get(field.key) ?? 0, mayVanish: false };
}
function writtenOf({ content, letters }: OnPage<Field>): Omit<Written, "pieces"> | null {
  if (content.kind !== "text" || !letters) return null;
  const { size, family } = letters;
  const pitch = Letters.of({ family, size: 72, isBold: content.font.isBold }, 1)?.pitch ?? 1.15;
  return { size, family, pitch };
}

/**
 * The fields where the paper has them, and how many pages that makes: `app/sheets/measure.ts` says it, and nothing here grows or moves by a rule of
 * its own. On the screen the pages are one long sheet, so a text that goes on on the next page is one again. `tables`: how high each table is now.
 */
export function laidOut(
  fields: readonly Field[],
  tables: ReadonlyMap<string, number>,
  paper: Paper,
): { fields: readonly Laid[]; pages: number } {
  const pages = onPages(
    {
      ...paper,
      prescribed: prescribedOf(paper.kind),
      fields: fields.map((field) => ({
        key: field,
        x: field.XPos,
        y: field.YPos,
        width: field.Width,
        height: field.Height,
        growth: grows(field) ? (field.GrowthBehavior as Growth) : "None",
        content: contentOf(field, tables, paper),
      })),
    },
    // No text ends without a word here: what has no room in its place stands below it.
    { spills: true },
  );
  const each = paper.height - paper.top - paper.bottom;
  const found = new Map<string, Laid>();
  for (const [at, page] of pages.entries())
    for (const one of page.fields) {
      const down = at * each;
      const YPos = one.y + down;
      const before = found.get(one.key.key);
      const pieces = one.pieces.map((piece) => ({ ...piece, baseline: piece.baseline + down }));
      if (!before) {
        const letters = writtenOf(one);
        found.set(one.key.key, {
          ...one.key,
          of: one.key,
          YPos,
          Height: one.height,
          written: letters && { ...letters, pieces },
        });
      } else if (before.YPos !== YPos && before.written) {
        // The same place on two pages is one that reaches over the end of the first; another place is the rest of a text.
        const top = Math.min(before.YPos, YPos);
        const Height = Math.max(before.YPos + before.Height, YPos + one.height) - top;
        const all = [...before.written.pieces, ...pieces];
        found.set(one.key.key, { ...before, YPos: top, Height, written: { ...before.written, pieces: all } });
      }
    }
  return { fields: fields.map((one) => found.get(one.key) ?? { ...one, of: one, written: null }), pages: pages.length };
}

/** How many pages the fields take as the layout has them, with no table measured. */
export const pagesOf = (paper: Paper, fields: readonly Field[]): number => laidOut(fields, new Map(), paper).pages;

// ---- Check boxes and lists -------------------------------------------------------------------------------------------------------------

export const isChecked = ({ FieldValue }: Pick<Field, "FieldValue">): boolean => FieldValue === "X";
export const isOneOfSeveral = ({ RadioButtonValue, RadioButtonGroup }: Stored): boolean =>
  Boolean(RadioButtonValue || RadioButtonGroup);

/** Ticks a box, or takes its tick away. Of those that belong together one at most stays ticked. */
export function ticked(fields: readonly Field[], box: Field): readonly Field[] {
  const isOn = !box.FieldValue;
  return fields.map((one) => {
    if (one.key === box.key) return { ...one, FieldValue: isOn ? "X" : "" };
    const isBeside =
      isOn &&
      isOneOfSeveral(box) &&
      one.FieldType === "CheckBox" &&
      one.FieldName === box.FieldName &&
      (box.FieldName !== "misc" || one.RadioButtonGroup === box.RadioButtonGroup);
    return isBeside && one.FieldValue ? { ...one, FieldValue: "" } : one;
  });
}

/** "March;January|February|March": what is chosen, and from what. */
export function listOf(value: string): { chosen: string; choices: readonly string[] } {
  const [first = "", second] = value.split(";");
  const choices = (second ?? first).split("|").filter(Boolean);
  return { chosen: second === undefined ? "" : first, choices };
}
export const withChosen = (value: string, chosen: string): string => {
  const [first = "", second] = value.split(";");
  return `${chosen};${second ?? first}`;
};

// ---- Drawings by pen ------------------------------------------------------------------------------------------------------------------

export type Point = readonly [x: number, y: number];

export const pointsOf = (value: string): readonly Point[] =>
  value.split(";").flatMap((pair): Point[] => {
    const [x, y, more] = pair.split(",").map(Number);
    return x !== undefined && y !== undefined && more === undefined && Number.isFinite(x + y) ? [[x, y]] : [];
  });
export const drawingText = (points: readonly Point[]): string => points.map(([x, y]) => `${x},${y}`).join(";");

/** So near the eraser has to come to a line. */
const reach = 8;
export const touched = (fields: readonly Field[], [x, y]: Point): Field | undefined =>
  fields.find(
    ({ FieldType, FieldValue }) =>
      FieldType === "Drawing" && pointsOf(FieldValue).some((point) => Math.hypot(point[0] - x, point[1] - y) <= reach),
  );

/** As the Windows app makes one: nothing but its points, which are places on the paper. */
export const drawingOf = (points: readonly Point[], key: string): Field =>
  fieldOf({ FieldType: "Drawing", FieldValue: drawingText(points), FontName: "", RadioButtonValue: "" }, key);

// ---- Texts ----------------------------------------------------------------------------------------------------------------------------

/** The smallest text there is, and half a point less each time. */
export const smaller = (fields: readonly Field[]): readonly Field[] =>
  fields.map((one) => {
    const size = one.FontSize ?? 0;
    return isText(one) ? { ...one, FontSize: size < 2.5 ? 2 : size - 0.5 } : one;
  });

/** The auto note that a field begins with: the layout names it, and its text takes the place. */
export const autoNoteOf = (value: string): number | null => {
  const number = /^AutoNoteNum:(\d+)$/.exec(value)?.[1];
  return number && Number(number) > 0 ? Number(number) : null;
};

/** On the built-in sheet of a screening the words stand before the box, and after it those of the next one. */
const boxes: Readonly<Record<string, string>> = { AssessmentProc: "Assessment Proc", FluorideProc: "Fluoride Proc" };

/** What a field is called for somebody who hears the page: its own name, or the words beside it on the paper. */
export function nameOf(field: Field, fields: readonly Field[]): string {
  const isTick = field.FieldType === "CheckBox";
  const own =
    (isTick ? field.UiLabelMobileRadioButton : "") ||
    field.ReportableName ||
    field.UiLabelMobile ||
    (isTick && boxes[field.FieldName]);
  const group = isTick && field.RadioButtonGroup;
  const words = fields.filter(({ FieldType, FieldValue }) => FieldType === "StaticText" && FieldValue.trim());
  const middle = field.YPos + Math.min(field.Height, 20) / 2;
  const beside = words
    .filter(({ YPos, Height }) => YPos <= middle && YPos + Height >= middle)
    .map((one) => ({ one, far: isTick ? one.XPos - field.XPos : field.XPos - one.XPos }))
    .filter(({ far }) => far > 0)
    .sort((one, other) => one.far - other.far)[0]
    ?.one.FieldValue.trim();
  const given = field.RadioButtonValue || (field.FieldName === "misc" ? "" : field.FieldName);
  const name = own || beside || given || (isTick ? "Check box" : "Field");
  return group && group !== name ? `${group}: ${name}` : name;
}

/** What stands at a line for a signature, and not any short text that happens to be near it. */
const ofSignature = /sign|patient|parent|guardian|escort|witness|doctor|dentist/i;
/** A box for a signature is called by the words at it: most papers have them below the line, others above. */
export function boxNameOf(box: Field, fields: readonly Field[]): string {
  const texts = fields.filter(
    ({ FieldType, FieldValue, XPos, Width }) =>
      FieldType === "StaticText" && FieldValue.trim() && XPos < box.XPos + box.Width && XPos + Width > box.XPos,
  );
  const nearest = (found: readonly Field[], distance: (one: Field) => number) => {
    const words = [...found]
      .sort((one, other) => distance(one) - distance(other) || one.XPos - other.XPos)[0]
      ?.FieldValue.trim();
    return words !== undefined && words.length <= 60 ? words : "";
  };
  const above = nearest(
    texts.filter(({ YPos, Height }) => YPos <= box.YPos && box.YPos - YPos - Height < 30),
    ({ YPos }) => -YPos,
  );
  const end = box.YPos + box.Height;
  const below = nearest(
    texts.filter(({ YPos }) => YPos > box.YPos && YPos >= end - 12 && YPos < end + 25),
    ({ YPos }) => YPos,
  );
  return box.UiLabelMobile || (ofSignature.test(below) && !ofSignature.test(above) && below) || above || "Signature";
}
