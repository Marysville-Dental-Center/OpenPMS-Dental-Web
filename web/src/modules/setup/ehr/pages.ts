// SPDX-License-Identifier: AGPL-3.0-or-later
// EHR Settings and the time check (FormEhrSettings.cs, FormEhrTimeSynch.cs), as a page of settings like those of Preferences.
import { choice, onOff, type Page, words } from "../preferences/rows";

export const encounterSystems = [
  ["", "None"],
  ["SNOMEDCT", "SNOMED CT"],
  ["HCPCS", "HCPCS"],
  ["CDT", "CDT"],
  ["CPT", "CPT"],
] as const;
const problemSystems = [
  ["", "None"],
  ["SNOMEDCT", "SNOMED CT"],
  ["ICD9CM", "ICD-9 CM"],
  ["ICD10CM", "ICD-10 CM"],
] as const;

export const ehrPage: Page = {
  id: "ehr",
  name: "EHR Settings",
  title: "EHR Settings",
  groups: [
    {
      title: "Global Settings",
      rows: [
        onOff("EhrRxAlertHighSeverity", "Only show high significance Rx alerts"),
        choice("MeaningfulUseTwo", "Meaningful use", ["Stage 1", "Stage 2", "Modified Stage 2"]),
        onOff("AutomaticSummaryOfCareWebmail", "Automatically send Summary of Care webmails"),
        onOff("EhrEmergencyNow", "Emergency Now", {
          hint: "As long as it is on, those with the permission for it may open what they otherwise can't.",
        }),
      ],
    },
    {
      title: "Default Encounter Code",
      hint: "A patient counts for the quality measures only with an encounter of a code that they know. The recommended ones are SNOMED CT codes of the value sets for encounters.",
      rows: [
        choice("CQMDefaultEncounterCodeSystem", "Code system", encounterSystems),
        words("CQMDefaultEncounterCodeValue", "Code", { hint: '"none" makes no encounters by itself' }),
      ],
    },
    {
      title: "Default Pregnancy Diagnosis Code",
      hint: "A pregnant patient is left out of some measures only with a code that they know.",
      rows: [
        choice("PregnancyDefaultCodeSystem", "Code system", problemSystems),
        words("PregnancyDefaultCodeValue", "Code", { hint: '"none" makes no diagnosis by itself' }),
      ],
    },
    {
      title: "Time Synchronization",
      hint: "The records of an EHR need the right time. The server checks its own clock.",
      rows: [
        onOff("TimeSyncMode", "Check the database server's clock every 4 hours and warn", {
          isOwn: true,
          without: "0",
        }),
        words("NistTimeServerUrl", "Time server"),
      ],
    },
  ],
};
