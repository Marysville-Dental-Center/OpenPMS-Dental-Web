// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: answers of the API with invented codes, names and amounts.
import type { Schemas } from "../../api/types";
import type { Coverage, Plan, PlannedRow, SavedRow, Screen } from "./answers";
import { type Lists, listsOf } from "./lists";

const def = (DefNum: number, Category: string, ItemName: string, more = {}) => ({
  DefNum,
  ItemOrder: DefNum,
  Category,
  ItemName,
  ItemValue: "",
  ItemColor: -1,
  IsHidden: false,
  ...more,
});

const code = (CodeNum: number, Descript: string, TreatArea: string, LaymanTerm = "") => ({
  CodeNum,
  ProcCode: `EX${String(CodeNum).padStart(3, "0")}`,
  Descript,
  LaymanTerm,
  AbbrDesc: Descript.slice(0, 4),
  TreatArea,
});

/** `prefs` and `fields` are what a practice chose. */
export function listsAnswer(
  prefs: Readonly<Record<string, string>> = {},
  fields: readonly string[] = [],
  more: Partial<Record<Schemas["ReferenceListName"], Record<string, unknown>[]>> = {},
): Schemas["ReferenceLists"] {
  const rows: Partial<Record<Schemas["ReferenceListName"], Record<string, unknown>[]>> = {
    Carriers: [{ CarrierNum: 41, CarrierName: "Sample Insurance" }],
    ClinicPrefs: [],
    Clinics: [{ ClinicNum: 5, Abbr: "East" }],
    Defs: [
      def(11, "TxPriorities", "1", { ItemColor: -4194304 }),
      def(12, "TxPriorities", "2"),
      def(13, "TxPriorities", "Old", { IsHidden: true }),
      def(21, "Prognosis", "Good"),
      def(31, "Diagnosis", "Worn", { ItemValue: "W" }),
    ],
    DisplayFields: fields.map((InternalName, ItemOrder) => ({
      InternalName,
      ItemOrder,
      Description: InternalName === "Pat" ? "Patient pays" : "",
      ColumnWidth: 50,
      Category: "TreatmentPlanModule",
    })),
    Prefs: Object.entries(prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
    ProcedureCodes: [
      code(1, "Sample filling", "Surf"),
      code(2, "Sample crown", "Tooth", "Cap"),
      code(3, "Sample partial", "ToothRange"),
      code(4, "Sample sextant", "Sextant"),
    ],
    Programs: [
      { ProgramNum: 1, Enabled: true },
      { ProgramNum: 2, Enabled: false },
    ],
    Providers: [{ ProvNum: 7, Abbr: "GRAY" }],
    SheetDefs: [{ SheetDefNum: 33, Description: "Sample consent", SheetType: "Consent" }],
    SheetFieldDefs: [],
    ToolButItems: [
      { ProgramNum: 1, ToolBar: "TreatmentPlanModule", ButtonText: "Made Up" },
      { ProgramNum: 2, ToolBar: "TreatmentPlanModule", ButtonText: "Switched Off" },
      { ProgramNum: 1, ToolBar: "ChartModule", ButtonText: "Elsewhere" },
    ],
    Userods: [{ UserNum: 2, UserName: "Dr. Example", ProvNum: 7 }],
    ...more,
  };
  return {
    Items: Object.entries(rows).map(([Name, Rows]) => ({ Name, Version: "1", Rows })),
    ServerDateTime: "2026-12-31T18:00:00Z",
  };
}

export const coverage = (which: 1 | 2, more: Partial<Coverage>): Coverage => ({
  PlanNum: 20 + which,
  InsSubNum: 120 + which,
  HasEstimate: true,
  NoBillIns: false,
  InsEst: 0,
  BaseEst: 0,
  DeductibleApplied: 0,
  IsZeroForFrequency: false,
  FrequencyNote: "",
  ...more,
});

export const plannedAnswer = (ProcNum: number, more: Partial<PlannedRow> = {}): PlannedRow => ({
  ProcNum,
  Priority: null,
  CodeNum: 1,
  MedicalCode: "",
  ProcNumLab: null,
  ProcStatus: "TP",
  ToothNum: "",
  ToothRange: "",
  Surf: "",
  IsLingualClassV: false,
  Dx: null,
  Prognosis: null,
  ProvNum: null,
  ClinicNum: null,
  DateTP: null,
  ProcDate: "2026-12-01",
  NoBillIns: false,
  AptNum: null,
  AptStatus: null,
  PlannedAptNum: null,
  FeeAmt: 0,
  CatPercUCR: 0,
  TaxAmt: 0,
  ProcDiscount: 0,
  DiscountPlanAmt: null,
  IsOverFrequency: false,
  IsOverAnnualMax: false,
  WriteOff: 0,
  FeeAllowed: 0,
  Coverages: [],
  PatAmt: 0,
  PatAmtWithoutMax: 0,
  EstimateDate: "2026-12-31",
  IsByAppointment: false,
  EstimateNotes: "",
  HasSubstCode: false,
  PreAuthNeed: null,
  ...more,
});

export const savedAnswer = (ProcTPNum: number, more: Partial<SavedRow> = {}): SavedRow => ({
  ProcTPNum,
  ProcNumOrig: ProcTPNum + 1000,
  Priority: null,
  ToothNumTP: "",
  Surf: "",
  ProcCode: "EX001",
  Descript: "Sample filling",
  FeeAmt: 0,
  PriInsAmt: 0,
  SecInsAmt: 0,
  PatAmt: 0,
  Discount: 0,
  FeeAllowed: 0,
  TaxAmt: 0,
  CatPercUCR: 0,
  IsDone: false,
  AptNum: null,
  AptStatus: null,
  PlannedAptNum: null,
  IsLingualClassV: false,
  HasSubstCode: false,
  ProcNumLab: null,
  ...more,
});

export const planAnswer = (
  TreatPlanNum: number,
  TPStatus: Plan["TPStatus"],
  Heading: string,
  more: Partial<Plan> = {},
): Plan => ({
  TreatPlanNum,
  TPStatus,
  Heading,
  Note: "",
  TPType: "Insurance",
  DateTP: null,
  ResponsParty: null,
  ResponsPartyName: null,
  DateTDeclined: null,
  TreatPlanNumChosen: null,
  UserNumPresenter: null,
  DocNum: null,
  IsFileThere: null,
  IsSignedByPatient: false,
  IsSignedByPractice: false,
  IsUnassigned: false,
  IsRowsLeftOut: false,
  ...more,
});

export const insured = (which: 1 | 2, PlanType = "p"): Screen["PatPlans"][number] => ({
  PatPlanNum: 30 + which,
  Ordinal: which,
  InsSubNum: 120 + which,
  PlanNum: 20 + which,
  CarrierNum: 41,
  PlanType,
});

export const screenAnswer = (PatNum: number, more: Partial<Screen> = {}): Screen => ({
  PatNum,
  Patient: { PatNum, PatStatus: "Patient" } as Screen["Patient"],
  AsOf: "2026-12-31",
  IsSortedByTooth: false,
  IsInStep: true,
  PatPlans: [],
  HasInvalidPatPlans: false,
  InvalidPatPlans: [],
  DiscountPlanSub: null,
  DiscountPlan: null,
  TreatPlans: [],
  Summary: { Coverages: [], DiscountPlanUsed: null },
  PreAuths: [],
  ETags: [],
  Covers: { PatNums: [PatNum] },
  ...more,
});

/** The lists as the app gives them to a page. */
export const listsFor = (...given: Parameters<typeof listsAnswer>): Lists =>
  listsOf(
    Object.fromEntries(listsAnswer(...given).Items.map(({ Name, Rows }) => [Name, Rows])) as unknown as Parameters<
      typeof listsOf
    >[0],
  );
