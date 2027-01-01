// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's lists and settings that Edit patient and Add family ask.
import { isPrefOn, type ListName, type Lists, prefOf } from "../../../app/lists";

export const editListNames = [
  "Prefs",
  "Defs",
  "Providers",
  "ProviderClinicLinks",
  "Userods",
  "UserClinics",
  "Clinics",
  "ClinicPrefs",
  "FeeScheds",
  "Programs",
  "ProgramProperties",
  "HL7Defs",
  "RequiredFields",
  "RequiredFieldConditions",
  "StateAbbrs",
  "Counties",
  "Sites",
  "ZipCodes",
  "Employers",
  "Referrals",
] as const satisfies readonly ListName[];
export type EditLists = Lists<(typeof editListNames)[number]>;

export const isOn = ({ Prefs }: EditLists, pref: string): boolean => isPrefOn(Prefs, pref);

/** The CDC's whole list of races; who reports with the EHR has the short one, as the Windows app has it. */
export const usesAllRaces = (lists: EditLists): boolean =>
  !isOn(lists, "ShowFeatureEhr") && !isOn(lists, "EasyHidePublicHealth");

/** "US", "CA", "GB" */
export const regionOf = ({ Prefs }: EditLists): string =>
  prefOf(Prefs, "LanguageAndRegion").slice(-2).toUpperCase() || "US";

/** A program link by its name in the Windows app. */
export const hasProgram = ({ Programs }: EditLists, name: string): boolean =>
  Programs.some((one) => one.ProgName === name && one.Enabled);

/** Prescriptions go through DoseSpot, which asks for the patient's consent. */
export function hasDoseSpot({ Programs, ProgramProperties }: EditLists): boolean {
  const erx = Programs.find((one) => one.ProgName === "eRx" && one.Enabled);
  const option = ProgramProperties.find(
    (one) => one.ProgramNum === erx?.ProgramNum && one.PropertyDesc === "eRx Option",
  )?.PropertyValue;
  return erx !== undefined && ["1", "2", "DoseSpot", "DoseSpotWithNewCrop"].includes(option ?? "");
}

export const same = (one: string, other: string): boolean => one.toLowerCase() === other.toLowerCase();

/** The connection to another program is set so that patients are changed there only. */
export const isShownOnly = ({ HL7Defs }: EditLists): boolean =>
  HL7Defs.some((one) => one.IsEnabled && one.InternalType !== "MedLabv2_3" && one.ShowDemographics === "Show");
