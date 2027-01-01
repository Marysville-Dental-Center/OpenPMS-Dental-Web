// SPDX-License-Identifier: AGPL-3.0-or-later
// The medical history for the made-up web server (dev/world.mjs).
import { byNumber, needs, refuse } from "../../../../dev/world.mjs";
import { medicalLists, medicalRoutes } from "./medical.mjs";

export const lists = medicalLists;
export const rights = [
  "ChartModule",
  "PatAllergyListEdit",
  "PatMedicationListEdit",
  "PatProblemListEdit",
  "AllergyDefEdit",
  "MedicationDefEdit",
  "ProblemDefEdit",
  "EhrMeasureEventEdit",
];
/** So that one sees what the page says then. */
export const without = {
  "Fran Dummy": [
    "PatAllergyListEdit",
    "PatMedicationListEdit",
    "PatProblemListEdit",
    "AllergyDefEdit",
    "MedicationDefEdit",
  ],
};
export const looks = ["/patients/912/medical", "/patients/913/medical"];

export const begin = ({ today, change, screen }) =>
  byNumber(
    medicalRoutes({ today, needs, problem: refuse, tell: change, beside: screen }),
    async (route, { session, given, answer, request }, number) => ({
      body: await route(session, given, answer, request, number),
    }),
  );
