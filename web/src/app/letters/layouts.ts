// SPDX-License-Identifier: AGPL-3.0-or-later
// The layouts for letters, and what each one asks for before it is filled. After FormOpenDental (menuLetter) and SheetUtilL of the Windows app.
import type { Schemas } from "../../api/types";
import type { ListRows, Lists } from "../lists";

export type Fill = Schemas["SheetFill"];
export type BuiltIn = NonNullable<Fill["BuiltIn"]>;
export type Of = { SheetDefNum: number } | { BuiltIn: BuiltIn };

export const layoutLists = ["SheetDefs", "SheetFieldDefs"] as const;
type LayoutLists = Lists<(typeof layoutLists)[number]>;

export interface Layout {
  key: string;
  name: string;
  of: Of;
  /** It has a table of procedures that one chooses. */
  asksProcedures: boolean;
  /** Its text names an appointment. */
  namesAppointment: boolean;
}
const tables = ["ProcsWithFee", "ProcsNoFee"];
const appointmentWords = ["[apptDateMonthSpelled]", "[apptProcs]", "[apptProvNameFormal]"];

function own(def: ListRows["SheetDefs"], fields: LayoutLists["SheetFieldDefs"]): Layout {
  const its = fields.filter((field) => field.SheetDefNum === def.SheetDefNum);
  return {
    key: String(def.SheetDefNum),
    name: def.Description,
    of: { SheetDefNum: def.SheetDefNum },
    asksProcedures: its.some(
      ({ FieldType, FieldName }) => FieldType === "Grid" && tables.some((name) => FieldName.includes(name)),
    ),
    namesAppointment: its.some(
      ({ FieldType, FieldValue }) =>
        FieldType === "StaticText" && appointmentWords.some((word) => FieldValue.includes(word)),
    ),
  };
}
const usual = { asksProcedures: false, namesAppointment: false };

/** The practice's own layouts for letters, or the one that every practice has. */
export type LetterKind = "PatientLetter" | "ReferralLetter";
export function letterLayouts(type: LetterKind, { SheetDefs, SheetFieldDefs }: LayoutLists): readonly Layout[] {
  const all = SheetDefs.filter((def) => def.SheetType === type).map((def) => own(def, SheetFieldDefs));
  if (all.length > 0) return all;
  return [
    {
      key: type,
      name: type === "PatientLetter" ? "Patient Letter" : "Referral Letter",
      of: { BuiltIn: type },
      ...usual,
    },
  ];
}

export interface Choice {
  ProcNums?: readonly number[];
  AptNum?: number;
}
/** The page that fills it. Nothing is stored before Save. */
export function letterAddress(layout: Layout, PatNum: number, ReferralNum: number | null, choice: Choice): string {
  const search = new URLSearchParams({ PatNum: String(PatNum) });
  for (const [name, value] of Object.entries(layout.of)) search.set(name, String(value));
  if (ReferralNum) search.set("ReferralNum", String(ReferralNum));
  if (layout.namesAppointment && choice.AptNum) search.set("AptNum", String(choice.AptNum));
  if (layout.asksProcedures && choice.ProcNums) search.set("ProcNums", choice.ProcNums.join("."));
  return `/forms/0?${search}`;
}
