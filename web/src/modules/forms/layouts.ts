// SPDX-License-Identifier: AGPL-3.0-or-later
// Which sheets one can add to a patient, and what has to be chosen before one is filled. After FrmSheetPicker, SheetDefs and SheetUtilL of
// the Windows app.
import type { Operations, Schemas } from "../../api/types";
import { isPrefOn, type ListRows, type Lists } from "../../app/lists";

export const layoutLists = ["Prefs", "SheetDefs", "SheetFieldDefs"] as const;
type LayoutLists = Lists<(typeof layoutLists)[number]>;
type BuiltIn = NonNullable<Schemas["SheetFill"]["BuiltIn"]>;

/** One of the practice's layouts, or one that every practice has. */
export interface Layout {
  key: string;
  name: string;
  of: { SheetDefNum: number } | { BuiltIn: BuiltIn };
  /** It has a table of procedures that one chooses. */
  asksProcedures: boolean;
  /** Its text names an appointment. */
  namesAppointment: boolean;
}

const procedureTables = ["ProcsWithFee", "ProcsNoFee"];
const appointmentWords = ["[apptDateMonthSpelled]", "[apptProcs]", "[apptProvNameFormal]"];

function own(def: ListRows["SheetDefs"], fields: LayoutLists["SheetFieldDefs"]): Layout {
  const its = fields.filter((field) => field.SheetDefNum === def.SheetDefNum);
  return {
    key: String(def.SheetDefNum),
    name: def.Description,
    of: { SheetDefNum: def.SheetDefNum },
    asksProcedures: its.some(
      ({ FieldType, FieldName }) => FieldType === "Grid" && procedureTables.some((name) => FieldName.includes(name)),
    ),
    namesAppointment: its.some(
      ({ FieldType, FieldValue }) =>
        FieldType === "StaticText" && appointmentWords.some((word) => FieldValue.includes(word)),
    ),
  };
}
const builtIn = (BuiltIn: BuiltIn, name: string): Layout => ({
  key: BuiltIn,
  name,
  of: { BuiltIn },
  asksProcedures: false,
  namesAppointment: false,
});

const extraction = builtIn("Consent", "Extraction Consent");

/** Patient forms, medical histories, and consents where the practice wants them here. Of a kind without an own layout the built-in ones. */
export function layoutsToAdd({ Prefs, SheetDefs, SheetFieldDefs }: LayoutLists): readonly Layout[] {
  const ownOf = (type: Schemas["SheetTypeEnum"], others: readonly Layout[]) => {
    const found = SheetDefs.filter((def) => def.SheetType === type).map((def) => own(def, SheetFieldDefs));
    return found.length > 0 ? found : others;
  };
  return [
    ...ownOf("PatientForm", [
      builtIn("PatientRegistration", "Registration Form"),
      builtIn("FinancialAgreement", "Financial Agreement"),
      builtIn("HIPAA", "HIPAA"),
      builtIn("COVID19", "Dental Patient Screening Form"),
    ]),
    ...ownOf("MedicalHistory", [builtIn("MedicalHist", "Medical History")]),
    ...(isPrefOn(Prefs, "PatientFormsShowConsent") ? ownOf("Consent", [extraction]) : []),
  ].sort((one, other) => one.name.localeCompare(other.name, "en-US", { sensitivity: "base" }));
}

/** One of the practice's consent forms, or without a number the one that every practice has. */
export function consentLayout(
  { SheetDefs, SheetFieldDefs }: LayoutLists,
  SheetDefNum: number | null,
): Layout | undefined {
  if (!SheetDefNum) return extraction;
  const def = SheetDefs.find((one) => one.SheetDefNum === SheetDefNum);
  return def && own(def, SheetFieldDefs);
}

/** What was chosen for the forms that are to be filled. */
export interface Choice {
  ProcNums?: readonly number[] | undefined;
  /** Of a treatment plan: the planned procedures that the text of the sheet lists, in place of all. */
  TreatmentPlanProcNums?: readonly number[] | undefined;
  AptNum?: number | undefined;
}

export const fillOf = (
  layout: Layout,
  PatNum: number,
  { ProcNums, TreatmentPlanProcNums, AptNum }: Choice,
): Schemas["SheetFill"] => ({
  ...layout.of,
  PatNum,
  ...(layout.asksProcedures && ProcNums && { ProcNums: [...ProcNums] }),
  ...(TreatmentPlanProcNums && { TreatmentPlanProcNums: [...TreatmentPlanProcNums] }),
  ...(layout.namesAppointment && AptNum && { AptNum }),
});

/** The page that fills a new sheet. Nothing of it is saved before Save. */
export function newSheetAddress(layout: Layout, PatNum: number, choice: Choice): string {
  const { ProcNums, TreatmentPlanProcNums, ...fill } = fillOf(layout, PatNum, choice);
  const search = new URLSearchParams(Object.entries(fill).map(([name, value]) => [name, String(value)]));
  if (ProcNums) search.set("ProcNums", ProcNums.join("."));
  if (TreatmentPlanProcNums?.length) search.set("TreatmentPlanProcNums", TreatmentPlanProcNums.join("."));
  return `/forms/0?${search}`;
}

type FilledField = Schemas["SheetFilled"]["Fields"][number];
type NewSheet = Operations["createSheets"]["Body"]["Sheets"][number];

/** A new field as `saveSheet` and `createSheets` take it: without numbers, and a signature box without its signature. */
export function newField({
  SheetFieldNum: _,
  SheetNum: __,
  FieldValue,
  DateTimeSig: ___,
  UserSigned: ____,
  ...field
}: FilledField): Schemas["SheetFieldSave"] {
  const isBox = field.FieldType === "SigBox" || field.FieldType === "SigBoxPractice";
  return isBox || FieldValue === undefined ? field : { ...field, FieldValue };
}

/** A filled sheet for the end of the patient's queue at the kiosk: the API gives it its place. */
export function forKiosk({ Sheet, Fields }: Schemas["SheetFilled"]): NewSheet {
  const { SheetNum: _, ShowInTerminal: __, DateTSheetEdited: ___, ...sheet } = Sheet;
  return { Sheet: { ...sheet, InternalNote: "" }, Fields: Fields.map(newField), ToKiosk: true };
}
