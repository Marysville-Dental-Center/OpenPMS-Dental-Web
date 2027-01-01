// SPDX-License-Identifier: AGPL-3.0-or-later
// A sheet that the API has filled, as it goes on paper: what can be drawn, and as what it is measured.
import type { Schemas } from "../../api/types";
import type { Content, Growth, Layout } from "./measure";
import { drugsOf, type Person, roomsOf, shorterOf, usedRooms, wholeOf } from "./whole";

export type Filled = Pick<Schemas["SheetFilled"], "Sheet" | "Fields"> & {
  /** Who the patient is, once a text has no room and that was looked up: of this name titles and middle names give way. Empty: there is no patient. */
  person?: Person;
};
export type SheetField = Schemas["SheetField"];

export const isText = ({ FieldType }: SheetField): boolean =>
  FieldType === "OutputText" || FieldType === "StaticText" || FieldType === "InputField";

const drawn: readonly SheetField["FieldType"][] = [
  "OutputText",
  "StaticText",
  "InputField",
  "Line",
  "Rectangle",
  "CheckBox",
  "Image",
  // Nothing of these is on the paper.
  "Parameter",
  "MobileHeader",
  "MobileStaticText",
];
const named: Partial<Record<NonNullable<SheetField["FieldType"]>, string>> = {
  PatImage: "picture of the patient",
  SigBox: "signature box",
  SigBoxPractice: "signature box",
  ComboBox: "field with a choice",
  Special: "tooth chart",
};
/** What this page can't draw yet, if the layout has any of it. Half a sheet is none, so it isn't printed then. */
export const undrawn = (fields: readonly SheetField[]): readonly string[] => [
  ...new Set(
    fields.flatMap(({ FieldType, FieldValue }) =>
      !FieldType || drawn.includes(FieldType) || (FieldType === "PatImage" && !FieldValue)
        ? []
        : [named[FieldType] ?? FieldType.toLowerCase()],
    ),
  ),
];

const onePage: readonly (string | undefined)[] = [
  "LabelPatient",
  "LabelCarrier",
  "LabelReferral",
  "LabelAppointment",
  "Rx",
  "DepositSlip",
  "Check",
];
/** Sheets of this kind are always one page and use all of it (`Sheets.SheetTypeIsSinglePage`). */
export const isOnePageKind = (kind: string | undefined): boolean => onePage.includes(kind);

/** Whether a patient signs on it. */
export const isToSign = (fields: readonly SheetField[]): boolean =>
  fields.some(({ FieldType }) => FieldType === "SigBox");

/** A prescription, or a sheet for several (`Layout.prescribed`). The patient's instructions are a letter. */
export const prescribedOf = (kind: string | undefined): Layout<unknown>["prescribed"] =>
  kind === "Rx" ? "One" : kind === "RxMulti" ? "Several" : undefined;

const contentOf = (
  field: SheetField,
  { Sheet: { FontName, FontSize, SheetType }, Fields, person }: Filled,
  drug: string | undefined,
): Content | null => {
  if (isText(field))
    return {
      kind: "text",
      text: field.FieldValue ?? "",
      font: {
        family: field.FontName || FontName || "Arial",
        size: field.FontSize || FontSize || 9,
        isBold: field.FontIsBold ?? false,
      },
      align: field.TextAlign ?? "Left",
      whole: {
        ...wholeOf(field, SheetType, { drug, person, isToSign: isToSign(Fields) }),
        ...(person && { shorter: shorterOf(field, person, SheetType) }),
      },
    };
  if (field.FieldType === "Line" || field.FieldType === "Rectangle") return { kind: "line" };
  if (field.FieldType === "CheckBox" && field.FieldValue === "X") return { kind: "cross" };
  return field.FieldType === "Image" ? { kind: "picture" } : null;
};

const growths: readonly unknown[] = ["DownLocal", "DownGlobal", "FillDown"] satisfies Growth[];
const growthOf = ({ GrowthBehavior }: SheetField): Growth =>
  growths.includes(GrowthBehavior) ? (GrowthBehavior as Growth) : "None";

/** A filled sheet as it is measured (`pagesOf`). What shows nothing isn't in it, as on the web server's paper. */
export function layoutOf(filled: Filled): Layout<SheetField> {
  const { Sheet, Fields } = filled;
  const { SheetType, Width = 850, Height = 1100, IsLandscape } = Sheet;
  const rooms = roomsOf(Fields, SheetType);
  const drugs = drugsOf(Fields, SheetType);
  const used = SheetType === "RxMulti" ? usedRooms(Fields, rooms) : null;
  return {
    width: IsLandscape ? Height : Width,
    height: IsLandscape ? Width : Height,
    isOnePage: isOnePageKind(SheetType),
    isLandscape: IsLandscape ?? false,
    prescribed: prescribedOf(SheetType),
    fields: Fields.flatMap((field, at) => {
      const room = rooms[at];
      const isUsed = !used || room === undefined || used.has(room);
      const content = isUsed ? contentOf(field, filled, drugs[at]) : null;
      const { XPos: x = 0, YPos: y = 0, Width: width = 0, Height: height = 0 } = field;
      return content ? [{ key: field, x, y, width, height, growth: growthOf(field), content }] : [];
    }),
  };
}
