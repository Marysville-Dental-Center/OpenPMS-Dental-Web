// SPDX-License-Identifier: AGPL-3.0-or-later
// A sheet that the API has filled, as it goes on paper: what can be drawn, and as what it is measured.
import type { Schemas } from "../../api/types";
import { type Content, type Growth, type Layout, linesCutOff } from "./measure";
import { endsAtFoot } from "./room";

export type Filled = Pick<Schemas["SheetFilled"], "Sheet" | "Fields">;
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

const contentOf = (field: SheetField, { FontName, FontSize }: Filled["Sheet"]): Content | null => {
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
    };
  if (field.FieldType === "Line" || field.FieldType === "Rectangle") return { kind: "line" };
  if (field.FieldType === "CheckBox" && field.FieldValue === "X") return { kind: "cross" };
  return field.FieldType === "Image" ? { kind: "picture" } : null;
};

const growthOf = ({ GrowthBehavior }: SheetField): Growth =>
  GrowthBehavior === "DownLocal" || GrowthBehavior === "DownGlobal" ? GrowthBehavior : "None";

/** A filled sheet as it is measured (`pagesOf`). What shows nothing isn't in it, as on the web server's paper. */
export function layoutOf({ Sheet, Fields }: Filled): Layout<SheetField> {
  const { SheetType, Width = 850, Height = 1100, IsLandscape } = Sheet;
  return {
    width: IsLandscape ? Height : Width,
    height: IsLandscape ? Width : Height,
    isOnePage: isOnePageKind(SheetType),
    isLandscape: IsLandscape ?? false,
    fields: Fields.flatMap((field) => {
      const content = contentOf(field, Sheet);
      const { XPos: x = 0, YPos: y = 0, Width: width = 0, Height: height = 0 } = field;
      return content ? [{ key: field, x, y, width, height, growth: growthOf(field), content }] : [];
    }),
  };
}

/** Texts that are longer than a place which doesn't grow. The browser's print has all of them. So has the web server's PDF, whose places grow then, but for labels and deposit slips. */
export const longerThanPlace = (sheets: readonly Filled[]): readonly string[] => [
  ...new Set(
    sheets
      .filter(({ Sheet }) => endsAtFoot(Sheet.SheetType))
      .flatMap((sheet) =>
        layoutOf(sheet).fields.flatMap((field) =>
          field.content.kind === "text" && linesCutOff(field) > 0 ? [field.content.text] : [],
        ),
      ),
  ),
];
