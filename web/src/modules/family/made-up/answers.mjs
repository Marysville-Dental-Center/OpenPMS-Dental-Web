// SPDX-License-Identifier: AGPL-3.0-or-later
// Family for the made-up web server (dev/world.mjs).
import { patterns, refuse } from "../../../../dev/world.mjs";
import { editLists } from "./edit.mjs";
import { familyAnswers, lists as rows } from "./family.mjs";

/** They change with what is saved. */
export const lists = () => {
  const all = { ...rows };
  for (const [name, more] of Object.entries(editLists)) all[name] = [...(rows[name] ?? []), ...more];
  return all;
};
export const rights = [
  "FamilyModule",
  "PatientEdit",
  "SuperFamilyDisband",
  "PatientSSNView",
  "PatientDOBView",
  "PatientBillingEdit",
  "PatPriProvEdit",
  "PatientApptRestrict",
  "RefAttachAdd",
  "RefAttachDelete",
  "InsPlanChangeAssign",
  "InsPlanChangeSubsc",
  "InsPlanEdit",
  "InsPlanOrthoEdit",
  "InsPlanPickListExisting",
  "InsuranceVerification",
  "CarrierCreate",
  "CarrierEdit",
];
export const looks = [
  "/patients/912/family",
  "/patients/912/edit",
  "/patients/913/family",
  "/patients/440/family",
  "/patients/add-family",
  "/patients/912/insurance",
  "/patients/440/insurance",
  "/patients/533/insurance",
  "/insurance/plans/1?patplan=1",
];

export const begin = ({ patients }) => patterns(familyAnswers(patients, refuse));
