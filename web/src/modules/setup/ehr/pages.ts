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
export const problemSystems = [
  ["", "None"],
  ["SNOMEDCT", "SNOMED CT"],
  ["ICD9CM", "ICD-9 CM"],
  ["ICD10CM", "ICD-10 CM"],
] as const;

/** They are picked together, in cards of their own (EhrCode.tsx). */
const apart = { needs: "SecurityAdmin", isApart: true } as const;

export const ehrPage: Page = {
  id: "ehr",
  name: "EHR Settings",
  title: "EHR Settings",
  groups: [
    {
      title: "Global Settings",
      rows: [
        onOff("EhrRxAlertHighSeverity", "Only show high significance Rx alerts", { needs: "SecurityAdmin" }),
        choice("MeaningfulUseTwo", "Meaningful use", ["Stage 1", "Stage 2", "Modified Stage 2"], {
          needs: "SecurityAdmin",
        }),
        onOff("AutomaticSummaryOfCareWebmail", "Automatically send Summary of Care webmails"),
        onOff("EhrEmergencyNow", "Emergency Now", {
          hint: "As long as it is on, those with the permission for it may open what they otherwise can't.",
        }),
      ],
    },
    {
      title: "Default Encounter Code",
      hint: "A patient counts for the quality measures only with an encounter of a code that they know. The recommended ones are SNOMED CT codes of the value sets for encounters. None makes no encounters by itself.",
      rows: [
        choice("CQMDefaultEncounterCodeSystem", "Code system", encounterSystems, apart),
        words("CQMDefaultEncounterCodeValue", "Code", { ...apart, without: "none" }),
      ],
    },
    {
      title: "Default Pregnancy Diagnosis Code",
      hint: "A pregnant patient is left out of some measures only with a code that they know. None makes no diagnosis by itself.",
      rows: [
        choice("PregnancyDefaultCodeSystem", "Code system", problemSystems, apart),
        words("PregnancyDefaultCodeValue", "Code", { ...apart, without: "none" }),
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
