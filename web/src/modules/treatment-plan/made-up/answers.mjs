// SPDX-License-Identifier: AGPL-3.0-or-later
// Treatment Plan for the made-up web server (dev/world.mjs).
import { patterns, refuse } from "../../../../dev/world.mjs";
import { treatmentPlanAnswers, treatmentPlanLists } from "./plans.mjs";

export const lists = treatmentPlanLists;
export const rights = [
  "ArchivedPatientSelect",
  "PredeterminationDecide",
  "ProcTPEditFee",
  "TPModule",
  "TreatPlanEdit",
  "TreatPlanPresenterEdit",
  "TreatPlanSign",
];
export const features = [
  ["/procedurelogs", "ProcedurePicks"],
  ["/treatplans", "SaveAsShown"],
];
export const without = {
  "Fran Dummy": ["ArchivedPatientSelect", "PredeterminationDecide", "ProcTPEditFee", "TreatPlanPresenterEdit"],
};
export const looks = [
  ...[912, 913, 914, 915].map((number) => `/patients/${number}/treatment-plan`),
  "/treatment-plans/5522/sign",
  "/treatment-plans/5510/sign",
];

export const begin = ({ patients }) => patterns(treatmentPlanAnswers(patients, refuse));
