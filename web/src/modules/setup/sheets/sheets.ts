// SPDX-License-Identifier: AGPL-3.0-or-later
// The layouts of sheets: their kinds by name, which come with the program, what uses one of the practice's, and a copy. After FormSheetDefs,
// SheetsInternal and SheetDefs of the Windows app.
import type { Operations, Schemas } from "../../../api/types";
import { type ListRows, type Lists, prefOf } from "../../../app/lists";

export type Kind = Schemas["SheetTypeEnum"];
export type Def = ListRows["SheetDefs"];
export type Whole = Schemas["SheetDefWhole"];
type FieldDef = Schemas["SheetFieldDef"];

/** Short ones that aren't words. */
const asTheyAre: Readonly<Partial<Record<Kind, string>>> = {
  ERA: "ERA",
  ERAGridHeader: "ERA Grid Header",
  MedLabResults: "MedLab Results",
  RxInstruction: "Rx Instruction",
  RxMulti: "Rx Multi",
};
/** "Treatment Plan" */
export const kindName = (kind: Kind): string => asTheyAre[kind] ?? kind.replace(/(?<=[a-z])(?=[A-Z])/g, " ");

/** What every practice has with the program, by the names that they have there. Its texts for a dashboard are set up elsewhere. */
export const builtIn: readonly { kind: Kind; name: string }[] = (
  [
    ["ChartModule", "Chart Standard Layout"],
    ["Check", "Check"],
    ["Consent", "Extraction Consent"],
    ["DepositSlip", "Deposit Slip"],
    ["ERA", "ERA"],
    ["ERAGridHeader", "ERA Grid Header"],
    ["ExamSheet", "Exam"],
    ["LabelAppointment", "Label Appointment"],
    ["LabelCarrier", "Label Carrier"],
    ["LabelPatient", "Label Patient LF Address"],
    ["LabelPatient", "Label Patient LF Chart Number"],
    ["LabelPatient", "Label Patient LF PatNum"],
    ["LabelPatient", "Label Patient Mail"],
    ["LabelPatient", "Label Patient Radiograph"],
    ["LabelReferral", "Label Referral"],
    ["LabSlip", "Lab Slip"],
    ["MedicalHistory", "Medical History"],
    ["PatientForm", "Dental Patient Screening Form"],
    ["PatientForm", "Financial Agreement"],
    ["PatientForm", "HIPAA"],
    ["PatientForm", "Registration Form"],
    ["PatientLetter", "Patient Letter"],
    ["PatientLetter", "Patient Letter Tx Finder"],
    ["PaymentPlan", "Payment Plan"],
    ["ReferralLetter", "Referral Letter"],
    ["ReferralSlip", "Referral Slip"],
    ["RoutingSlip", "Routing Slip"],
    ["Rx", "Rx"],
    ["RxInstruction", "Rx Instructions for a Patient"],
    ["RxMulti", "Rx Multi"],
    ["Screening", "Screening"],
    ["Statement", "Statement"],
    ["TreatmentPlan", "Treatment Plan"],
  ] as const
).map(([kind, name]) => ({ kind, name }));

/** Older layouts can be without a name. */
export const nameOf = ({ Description }: Pick<Def, "Description">): string => Description.trim() || "(no description)";

const ofDashboard: readonly Kind[] = ["PatientDashboard", "PatientDashboardWidget"];
/** The Chart's arranges a window of the Windows app. All others are papers. */
export const isPaper = (kind: Kind): boolean => kind !== "ChartModule";

const collate = new Intl.Collator("en-US", { sensitivity: "base", numeric: true }).compare;
/** By kind, then by name. Those of the dashboard have a setup of their own. */
export const inOrder = (defs: readonly Def[]): readonly Def[] =>
  defs
    .filter(({ SheetType }) => !ofDashboard.includes(SheetType))
    .sort(
      (one, other) =>
        collate(kindName(one.SheetType), kindName(other.SheetType)) ||
        collate(one.Description, other.Description) ||
        one.SheetDefNum - other.SheetDefNum,
    );

/** "8.5 × 11 in", as the paper lies. */
export function pageOf({ Width = 0, Height = 0, IsLandscape }: Schemas["SheetDef"]): string {
  const [across, down] = IsLandscape ? [Height, Width] : [Width, Height];
  return `${across / 100} × ${down / 100} in`;
}

/** The languages that it has beside the usual one, as they are stored. */
export const languagesOf = (fields: readonly FieldDef[]): readonly string[] =>
  [...new Set(fields.flatMap(({ Language }) => Language || []))].sort(collate);

const spoken = new Intl.DisplayNames("en-US", { type: "language" });
/** "Spanish" for "spa". A practice can also have one of its own, which stays as it is. */
export function languageName(code: string): string {
  try {
    return spoken.of(code) ?? code;
  } catch {
    return code;
  }
}

// ---- What uses one ---------------------------------------------------------------------------------------------------------------------

export const listsOfUses = ["Prefs", "ClinicPrefs", "Clinics", "Referrals", "Automations"] as const;

export interface Use {
  text: string;
  /** As long as it is so, the API doesn't delete the layout. */
  isHolding: boolean;
}

/** The settings that name a layout, and whether a clinic can have its own. */
const usual: readonly (readonly [name: string, what: string, byClinic?: true])[] = [
  ["SheetsDefaultStatement", "statements"],
  ["SheetsDefaultInvoice", "invoices"],
  ["SheetsDefaultReceipt", "receipts"],
  ["SheetsDefaultLimited", "limited statements"],
  ["SheetsDefaultRx", "prescriptions", true],
  ["SheetsDefaultTreatmentPlan", "treatment plans", true],
  ["SheetsDefaultChartModule", "the Chart", true],
];

const few = 5;
const named = (names: readonly string[]): string =>
  names.length > few ? `${names.slice(0, few).join(", ")} and ${names.length - few} more` : names.join(", ");

export function usesOf(
  number: number,
  { Prefs, ClinicPrefs, Clinics, Referrals, Automations }: Lists<(typeof listsOfUses)[number]>,
  laboratories: readonly Schemas["Laboratory"][],
  templates: readonly Schemas["PayPlanTemplate"][],
): readonly Use[] {
  const isIt = (value: string) => Number(value) === number;
  const use = (names: readonly string[], what: string, isHolding = true): readonly Use[] =>
    names.length > 0 ? [{ text: `${what}: ${named(names)}`, isHolding }] : [];
  const clinic = (num: number | null) => Clinics.find(({ ClinicNum }) => ClinicNum === num)?.Abbr ?? `clinic ${num}`;
  return [
    ...use(
      usual.filter(([name]) => isIt(prefOf(Prefs, name))).map(([, what]) => what),
      "The practice's default for",
    ),
    ...usual.flatMap(([name, what, byClinic]) => {
      const own = byClinic ? ClinicPrefs.filter((one) => one.PrefName === name && isIt(one.ValueString)) : [];
      return use(
        own.map(({ ClinicNum }) => clinic(ClinicNum)),
        `A clinic's default for ${what}`,
      );
    }),
    ...use(
      Referrals.filter(({ Slip }) => Slip === number).map(({ LName, FName }) =>
        [FName, LName].filter(Boolean).join(" "),
      ),
      "Slip of referral sources",
    ),
    ...use(
      laboratories.filter(({ Slip }) => Slip === number).map(({ Description = "" }) => Description),
      "Slip of laboratories",
    ),
    ...use(
      Automations.filter(({ SheetDefNum }) => SheetDefNum === number).map(({ Description }) => Description),
      "Automations",
    ),
    ...(isIt(prefOf(Prefs, "LabelPatientDefaultSheetDefNum"))
      ? [{ text: "A patient's usual label. Without this layout it is the built-in one", isHolding: false }]
      : []),
    ...use(
      templates.filter(({ SheetDefNum }) => SheetDefNum === number).map((one) => one.PayPlanTemplateName ?? ""),
      "Pay plan templates. Without this layout they have the default one",
      false,
    ),
  ];
}

const holders: Readonly<Record<string, string>> = {
  Referral: "referral sources",
  Automation: "automations",
  Laboratory: "laboratories",
  PracticeDefault: "the practice's defaults",
  ClinicDefault: "a clinic's defaults",
  SharedDevice: "the forms that patients are asked to fill on a shared device",
};
/** What the API's refusal names, also what the page can't know beforehand. */
export const holdingText = (UsedBy: readonly string[]): string =>
  `It can't be deleted, as it is used by ${UsedBy.map((one) => holders[one] ?? one).join(", ")}. Choose another layout there first.`;

// ---- Copy and rename -------------------------------------------------------------------------------------------------------------------

type Save = Operations["saveSheetDef"]["Body"];
const longest = 255;
/** The same name with a 2 behind it. */
export const copyName = (name: string): string => `${name.slice(0, longest - 1)}2`;

/** A new layout with every field of this one, in each language, also of a kind that nobody knows here. */
export function copyOf({ SheetDef, Fields }: Whole): Save {
  const { SheetDefNum: _, DateTCreated, RevID, Description = "", ...rest } = SheetDef;
  return {
    SheetDef: { ...rest, Description: copyName(Description) },
    Fields: Fields.map(({ SheetFieldDefNum: __, SheetDefNum: ___, ...field }) => field),
    ...(RevID !== undefined && { RevID }),
    // One from before the program kept the day prints its words a little higher, and so does its copy.
    ...((!DateTCreated || DateTCreated.startsWith("0001")) && { IsCopyWithoutDate: true }),
  };
}

/** Only the name changes. Each field is there with its number, as one that is left out would be deleted. */
export function renamed({ SheetDef, Fields }: Whole, Description: string): Save {
  return {
    SheetDefNum: SheetDef.SheetDefNum ?? null,
    SheetDef: { Description },
    Fields: Fields.map(({ SheetFieldDefNum = null }) => ({ SheetFieldDefNum })),
  };
}

export function nameFault(name: string, kind: Kind): string | null {
  if (!name.trim()) return "A description is needed.";
  // Letters name the fields of an exam with them.
  return kind === "ExamSheet" && /[:;]/.test(name) ? "The description of an exam can't have : or ; in it." : null;
}
