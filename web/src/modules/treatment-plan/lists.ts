// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's lists, as far as this page looks something up in them.
import { type Lists as AppLists, defsOf, isPrefOn, type ListRows, prefOf } from "../../app/lists";
import { programLinks } from "../../app/program-links";
import { type ConsentForm, consentForms } from "../../app/sheets/consents";
import { fromArgb } from "../../ui/colors";
import type { MenuEntry } from "../../ui/Menu";
import type { Numbering } from "../../ui/tooth-chart/teeth";

export const listNames = [
  "Carriers",
  "ClinicPrefs",
  "Clinics",
  "Defs",
  "DisplayFields",
  "Prefs",
  "ProcedureCodes",
  "Programs",
  "Providers",
  "SheetDefs",
  "SheetFieldDefs",
  "ToolButItems",
  "Userods",
] as const;

export type Code = ListRows["ProcedureCodes"];

export interface Priority {
  DefNum: number;
  name: string;
  /** #rrggbb, when the practice chose one. */
  color: string | undefined;
  isHidden: boolean;
  /** Its place among the priorities. */
  order: number;
}

/** A column that the practice chose, in its order. */
export interface Field {
  name: string;
  /** What the practice calls it, or "". */
  title: string;
  width: number;
}

/** What the practice's layout of a treatment plan says of one box for a signature. */
export interface SignBoxRules {
  label: string;
  /** Only somebody who is a provider may sign. */
  isForProviders: boolean;
  /** Who is signed in may sign by a button, without drawing. */
  allowsElectronic: boolean;
  /** There is a line for the name in letters. */
  hasName: boolean;
}

export interface Lists {
  priorities: ReadonlyMap<number, Priority>;
  prognosis: (DefNum: number | null) => string;
  diagnosis: (DefNum: number | null) => string;
  code: (CodeNum: number) => Code | undefined;
  /** Those that one can still choose: not those of a hidden category. */
  codes: readonly Code[];
  /** The practice takes the code that its auto codes recommend, and no other. */
  needsAutoCode: boolean;
  provider: (ProvNum: number | null | undefined) => string;
  clinic: (ClinicNum: number | null | undefined) => string;
  carrier: (CarrierNum: number | null) => string | undefined;
  user: (UserNum: number | null | undefined) => string | undefined;
  /** Whom one can choose as presenter. */
  users: readonly { UserNum: number; UserName: string }[];
  /** None: the practice has chosen nothing. */
  fields: readonly Field[];
  /** The program links that the practice has put here. */
  links: (PatNum: number) => readonly MenuEntry[];
  /** The practice's consent forms; without any, the one that every practice has. */
  consents: readonly ConsentForm[];
  numbering: Numbering;
  isCanada: boolean;
  /** Estimates can be shown as of another day. */
  checksFrequency: boolean;
  hidesInsurance: boolean;
  hidesPublicHealth: boolean;
  isMedical: boolean;
  showsCompleted: boolean;
  /** Numbers say nothing about the order in which something was entered. */
  hasRandomNumbers: boolean;
  /** The adjustment type of a treatment plan's discount: a permission can be limited to some. null: none is set. */
  discountType: number | null;
  /** What the field of the discount begins with. */
  discountPercent: string;
  /** Save TP asks for the heading. */
  asksHeading: boolean;
  /** A plan that the patient signed is kept as a PDF. */
  keepsSignedCopy: boolean;
  /** The categories of a patient's images that get a copy of each plan that is printed or e-mailed. */
  copyCategories: readonly number[];
  /** What a new plan has as its note. */
  planNote: string;
  practiceTitle: string;
  /** The boxes of the layout that a patient of this clinic signs on. Without one for the practice nobody signs for it. */
  signBoxes: (ClinicNum: number | null | undefined) => { Patient: SignBoxRules; Practice: SignBoxRules | null };
  /** Whether this user is a provider. */
  isProvider: (UserNum: number) => boolean;
}

const numberings: readonly Numbering[] = ["universal", "fdi", "haderup", "palmer"];

/** A row by its number; none for no number. */
function finder<Row>(rows: readonly Row[], key: (row: Row) => number) {
  const found = new Map(rows.map((row) => [key(row), row]));
  return (number: number | null | undefined) => (number ? found.get(number) : undefined);
}

const layoutPref = "SheetsDefaultTreatmentPlan";

/** The clinic's own layout, else the practice's, else the built-in one, which has a box for the patient and nothing more. */
function signBoxesOf(all: AppLists<(typeof listNames)[number]>): Lists["signBoxes"] {
  return (ClinicNum) => {
    const own = all.ClinicPrefs.find((pref) => pref.PrefName === layoutPref && pref.ClinicNum === ClinicNum);
    const layout = Number(own ? own.ValueString : prefOf(all.Prefs, layoutPref)) || 0;
    const fields = all.SheetFieldDefs.filter((field) => field.SheetDefNum === layout && !field.Language);
    const rules = (kind: "SigBox" | "SigBoxPractice", name: string, usual: string): SignBoxRules | null => {
      const field = layout ? fields.find((one) => one.FieldType === kind) : undefined;
      if (!field) return null;
      return {
        label: field.FieldName ? `${field.FieldName} sign here` : usual,
        isForProviders: field.IsSigProvRestricted,
        allowsElectronic: field.CanElectronicallySign,
        hasName: fields.some((one) => one.FieldName === name),
      };
    };
    const label = "Please Sign Here";
    return {
      Patient: rules("SigBox", "SignatureText", label) ?? {
        label,
        isForProviders: false,
        allowsElectronic: false,
        hasName: false,
      },
      Practice: rules("SigBoxPractice", "SignaturePracticeText", "Practice Sign Here"),
    };
  };
}

export function listsOf(all: AppLists<(typeof listNames)[number]>): Lists {
  const defs = finder(all.Defs, (def) => def.DefNum);
  const providers = finder(all.Providers, (provider) => provider.ProvNum);
  const clinics = finder(all.Clinics, (clinic) => clinic.ClinicNum);
  const carriers = finder(all.Carriers, (carrier) => carrier.CarrierNum);
  const users = finder(all.Userods, (user) => user.UserNum);
  const isOn = (name: string) => isPrefOn(all.Prefs, name);
  return {
    priorities: new Map(
      defsOf(all.Defs, "TxPriorities", { withHidden: true }).map((def, order) => {
        const color = fromArgb(def.ItemColor);
        // White is how a definition says that it has none.
        const shown = color === "#ffffff" ? undefined : color;
        return [def.DefNum, { DefNum: def.DefNum, name: def.ItemName, color: shown, isHidden: def.IsHidden, order }];
      }),
    ),
    prognosis: (number) => defs(number)?.ItemName ?? "",
    diagnosis: (number) => defs(number)?.ItemValue ?? "",
    code: finder(all.ProcedureCodes, (code) => code.CodeNum),
    codes: all.ProcedureCodes.filter((code) => !defs(code.ProcCat)?.IsHidden),
    needsAutoCode: isOn("ProcEditRequireAutoCodes"),
    provider: (number) => providers(number)?.Abbr ?? "",
    clinic: (number) => clinics(number)?.Abbr ?? "",
    carrier: (number) => carriers(number)?.CarrierName,
    user: (number) => users(number)?.UserName,
    users: all.Userods.filter((user) => !user.IsHidden)
      .map(({ UserNum, UserName }) => ({ UserNum, UserName }))
      .sort((one, other) => one.UserName.localeCompare(other.UserName)),
    fields: all.DisplayFields.filter((field) => field.Category === "TreatmentPlanModule")
      .sort((one, other) => one.ItemOrder - other.ItemOrder)
      .map((field) => ({ name: field.InternalName, title: field.Description, width: field.ColumnWidth })),
    links: (PatNum) => programLinks(all, "TreatmentPlanModule", PatNum),
    consents: consentForms(all.SheetDefs),
    numbering: numberings[Number(prefOf(all.Prefs, "UseInternationalToothNumbers"))] ?? "universal",
    isCanada: prefOf(all.Prefs, "LanguageAndRegion").endsWith("CA"),
    checksFrequency: isOn("InsChecksFrequency"),
    hidesInsurance: isOn("EasyHideInsurance"),
    hidesPublicHealth: isOn("EasyHidePublicHealth"),
    isMedical: isOn("PracticeIsMedicalOnly"),
    showsCompleted: isOn("TreatPlanShowCompleted"),
    hasRandomNumbers: isOn("RandomPrimaryKeys"),
    discountType: Number(prefOf(all.Prefs, "TreatPlanDiscountAdjustmentType")) || null,
    discountPercent: prefOf(all.Prefs, "TreatPlanDiscountPercent"),
    asksHeading: isOn("TreatPlanPromptSave"),
    keepsSignedCopy: isOn("TreatPlanSaveSignedToPdf"),
    // "R" among the uses of an image category: for treatment plans. None that is hidden.
    copyCategories: defsOf(all.Defs, "ImageCats").flatMap((one) => (one.ItemValue.includes("R") ? [one.DefNum] : [])),
    planNote: prefOf(all.Prefs, "TreatmentPlanNote"),
    practiceTitle: prefOf(all.Prefs, "PracticeTitle"),
    signBoxes: signBoxesOf(all),
    isProvider: (number) => Boolean(users(number)?.ProvNum),
  };
}
