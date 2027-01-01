// SPDX-License-Identifier: AGPL-3.0-or-later
// The paper of a sheet: its pages, what grows with its text and moves what is below, check boxes that belong together, lists, and drawings by
// pen. After Sheets, SheetUtil, SheetFields and FormSheetFillEdit of the Windows app. A place is counted in hundredths of an inch.
import type { Schemas } from "../../../api/types";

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
}

export function paperOf({ SheetType, Width = 850, Height = 1100, IsLandscape }: Partial<Sheet>): Paper {
  const isOnePage = SheetType !== undefined && onePage.includes(SheetType);
  return {
    width: IsLandscape ? Height : Width,
    height: IsLandscape ? Width : Height,
    top: isOnePage ? 0 : SheetType === "MedLabResults" ? 120 : 40,
    bottom: isOnePage ? 0 : 60,
    isOnePage,
  };
}

const bottomOf = (fields: readonly Field[]): number => Math.max(0, ...fields.map(({ YPos, Height }) => YPos + Height));

export function pagesOf({ height, top, bottom, isOnePage }: Paper, fields: readonly Field[]): number {
  const last = bottomOf(fields);
  const each = height - top - bottom;
  return isOnePage || last <= height || each < 1 ? 1 : Math.max(1, Math.ceil((last - top) / each));
}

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

const meets = (one: Field, more: number, other: Field): boolean =>
  one.XPos < other.XPos + other.Width &&
  other.XPos < one.XPos + one.Width &&
  one.YPos < other.YPos + other.Height &&
  other.YPos < one.YPos + one.Height + more + 1;

/** What moves with a field that makes room only for what is in its way, and for what is in the way of that. */
function inTheWay(grown: Field, by: number, fields: readonly Field[]): ReadonlySet<string> {
  const below = fields.filter((one) => one.key !== grown.key && one.YPos > grown.YPos && one.FieldType !== "Drawing");
  const moved = below.filter((one) => meets(grown, by, one));
  const keys = new Set(moved.map(({ key }) => key));
  for (let at = 0; at < moved.length; at++) {
    const now = moved[at] as Field;
    for (const one of below) {
      // A number beside a paragraph goes down with it.
      if (keys.has(one.key) || !(meets(now, by, one) || moved.some(({ YPos }) => YPos === one.YPos))) continue;
      keys.add(one.key);
      moved.push(one);
    }
  }
  return keys;
}

/**
 * The fields where they show: `needed` has the height that the text of each takes now. Nothing shrinks. A box for a signature that the end of
 * a page would cut goes to the next one.
 */
export function laidOut(fields: readonly Field[], needed: ReadonlyMap<string, number>, paper: Paper): readonly Field[] {
  let now = [...fields];
  const order = [...fields].sort((one, other) => one.YPos - other.YPos || one.XPos - other.XPos).map(({ key }) => key);
  for (const key of order) {
    const field = now.find((one) => one.key === key);
    const height = Math.ceil(needed.get(key) ?? 0);
    if (!field || !grows(field) || height <= field.Height) continue;
    const by = height - field.Height;
    const moved = field.GrowthBehavior === "DownLocal" ? inTheWay(field, by, now) : null;
    now = now.map((one) => {
      if (one.key === key) return { ...one, Height: height };
      return (moved ? moved.has(one.key) : one.YPos > field.YPos) ? { ...one, YPos: one.YPos + by } : one;
    });
  }
  const each = paper.height - paper.top - paper.bottom;
  for (const key of order) {
    const box = now.find((one) => one.key === key);
    if (!box || !isBox(box) || box.Height >= each) continue;
    const end = endsOf(paper, pagesOf(paper, now)).find((at) => box.YPos < at && box.YPos + box.Height > at);
    if (end === undefined) continue;
    const by = end + 1 - box.YPos;
    now = now.map((one) => (one.key === key || one.YPos > box.YPos ? { ...one, YPos: one.YPos + by } : one));
  }
  return now;
}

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

/** A box for a signature is called by the words above it. */
export function boxNameOf(box: Field, fields: readonly Field[]): string {
  const above = fields
    .filter(
      ({ FieldType, FieldValue, XPos, YPos, Width, Height }) =>
        FieldType === "StaticText" &&
        FieldValue.trim() &&
        XPos < box.XPos + box.Width &&
        XPos + Width > box.XPos &&
        YPos <= box.YPos &&
        box.YPos - YPos - Height < 30,
    )
    .sort((one, other) => other.YPos - one.YPos || one.XPos - other.XPos)[0]
    ?.FieldValue.trim();
  const isShort = above !== undefined && above.length <= 60;
  return box.UiLabelMobile || (isShort ? above : "") || "Signature";
}
