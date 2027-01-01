// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's own lists, as far as the Chart needs them: the answer has numbers, and the names, colors and settings are here.
import { useMemo } from "react";
import { countsStock } from "../../app/automations/materials";
import { clinicsOf } from "../../app/clinics";
import { defsOf, type ListName, type ListRows, prefOf, type Lists as Raw, useLists as useRows } from "../../app/lists";
import { programLinks } from "../../app/program-links";
import { consentForms } from "../../app/sheets/consents";

export type Def = ListRows["Defs"];
export type Code = ListRows["ProcedureCodes"];
export type ChartView = ListRows["ChartViews"];
export type Field = ListRows["DisplayFields"];

const names = [
  "ChartViews",
  "Clinics",
  "Defs",
  "DiseaseDefs",
  "DisplayFields",
  "FieldDefLinks",
  "ForkSettings",
  "HL7Defs",
  "Medications",
  "OrthoChartTabs",
  "OrthoHardwareSpecs",
  "PatFieldDefs",
  "Pharmacies",
  "Prefs",
  "ProcButtons",
  "ProcedureCodes",
  "Programs",
  "Providers",
  "Referrals",
  "SheetDefs",
  "Sops",
  "ToolButItems",
  "UserClinics",
  "UserOdPrefs",
  "Userods",
] as const satisfies readonly ListName[];
export type Given = Raw<(typeof names)[number]>;

const byNumber = <T>(rows: readonly T[], number: (row: T) => number) => new Map(rows.map((row) => [number(row), row]));
const inOrder = <T extends { ItemOrder: number }>(rows: readonly T[]) =>
  rows.toSorted((one, other) => one.ItemOrder - other.ItemOrder);

/** The lists, ready to be asked. A number that leads to nothing gives nothing: its entry was deleted. */
export function readLists(rows: Given) {
  const defs = byNumber(rows.Defs, (one) => one.DefNum);
  const categories = new Map<string, readonly Def[]>();
  const codes = byNumber(rows.ProcedureCodes, (one) => one.CodeNum);
  const providers = byNumber(rows.Providers, (one) => one.ProvNum);
  const users = byNumber(rows.Userods, (one) => one.UserNum);
  const forms = byNumber(rows.SheetDefs, (one) => one.SheetDefNum);
  const clinics = byNumber(rows.Clinics, (one) => one.ClinicNum);
  const pharmacies = byNumber(rows.Pharmacies, (one) => one.PharmacyNum);
  const medications = byNumber(rows.Medications, (one) => one.MedicationNum);
  const problems = byNumber(rows.DiseaseDefs, (one) => one.DiseaseDefNum);
  const referrals = byNumber(rows.Referrals, (one) => one.ReferralNum);
  const hardware = byNumber(rows.OrthoHardwareSpecs, (one) => one.OrthoHardwareSpecNum);
  const settings = new Map(rows.ForkSettings.map((one) => [one.SettingKey, one.SettingValue]));
  const sops = new Map(rows.Sops.map((one) => [one.SopCode, one.Description]));
  const at = <T>(map: ReadonlyMap<number, T>, number: number | null | undefined): T | undefined =>
    number ? map.get(number) : undefined;
  return {
    def: (number: number | null | undefined) => at(defs, number),
    /** All of a category, hidden ones too: colors are found by their place in it. */
    defsOf: (category: string): readonly Def[] => {
      const known = categories.get(category) ?? defsOf(rows.Defs, category, { withHidden: true });
      categories.set(category, known);
      return known;
    },
    code: (number: number | null | undefined) => at(codes, number),
    codes: rows.ProcedureCodes,
    buttons: inOrder(rows.ProcButtons),
    provider: (number: number | null | undefined) => at(providers, number),
    /** Those that one can still choose, in the practice's order. */
    /** The practice's own layout for routing slips, the first by name. None: the one that comes with the program. */
    routingSlip: rows.SheetDefs.filter((one) => one.SheetType === "RoutingSlip").toSorted(
      (one, other) => one.Description.localeCompare(other.Description, "en-US") || one.SheetDefNum - other.SheetDefNum,
    )[0],
    /** Of the two kinds of HL7 definitions that the practice has turned on: their buttons have these names. */
    hl7: rows.HL7Defs.find((one) => one.IsEnabled && one.InternalType !== "MedLabv2_3")?.Description,
    medLab: rows.HL7Defs.find((one) => one.IsEnabled && one.InternalType === "MedLabv2_3")?.Description,
    /** The program links that the practice has put here. */
    links: (PatNum: number) => programLinks(rows, "ChartModule", PatNum),
    consents: consentForms(rows.SheetDefs),
    form: (number: number | null | undefined) => at(forms, number),
    providers: inOrder(rows.Providers).filter((one) => !one.IsHidden),
    /** Those that somebody can choose: all, or their own ones for a user who is kept to some. */
    clinicsFor: (UserNum: number) => {
      const IsRestricted = users.get(UserNum)?.ClinicIsRestricted ?? false;
      const ClinicNums = rows.UserClinics.filter((one) => one.UserNum === UserNum).map((one) => one.ClinicNum ?? 0);
      return clinicsOf(rows, { IsRestricted, ClinicNums }).shown;
    },
    user: (number: number | null | undefined) => at(users, number),
    clinic: (number: number | null | undefined) => at(clinics, number),
    hasClinics: !isTrue(prefOf(rows.Prefs, "EasyNoClinics")) && rows.Clinics.some((one) => !one.IsHidden),
    pharmacy: (number: number | null | undefined) => at(pharmacies, number),
    medication: (number: number | null | undefined) => at(medications, number),
    problem: (number: number | null | undefined) => at(problems, number),
    referral: (number: number | null | undefined) => at(referrals, number),
    referrals: rows.Referrals,
    /** Those that one can still choose, by name. */
    doctors: rows.Referrals.filter((one) => one.IsDoctor && !one.IsHidden).toSorted((one, other) =>
      `${one.LName} ${one.FName}`.localeCompare(`${other.LName} ${other.FName}`, "en-US"),
    ),
    hardware: (number: number | null | undefined) => at(hardware, number),
    orthoTabs: inOrder(rows.OrthoChartTabs).filter((one) => !one.IsHidden),
    payorType: (code: string) => sops.get(code),
    views: inOrder(rows.ChartViews),
    fields: inOrder(rows.DisplayFields),
    patFields: inOrder(rows.PatFieldDefs),
    patFieldLinks: rows.FieldDefLinks,
    pref: (name: string): string => prefOf(rows.Prefs, name),
    isOn: (name: string): boolean => isTrue(prefOf(rows.Prefs, name)),
    /** The stock of supplies is counted: completed work takes from it. */
    tracksStock: countsStock(rows.ForkSettings),
    /** One of the settings that Open PMS has added. */
    setting: (key: string): string | undefined => settings.get(key),
    /** What a user has set for themselves. */
    own: (UserNum: number, kind: string): string | undefined =>
      rows.UserOdPrefs.find((one) => one.UserNum === UserNum && one.FkeyType === kind)?.ValueString,
  };
}

export type Lists = ReturnType<typeof readLists>;

export const isTrue = (value: string | undefined): boolean => value === "1" || value?.toLowerCase() === "true";

export function useChartLists() {
  const { lists, error, refetch } = useRows(...names);
  return { lists: useMemo(() => (lists ? readLists(lists) : null), [lists]), error, refetch };
}
