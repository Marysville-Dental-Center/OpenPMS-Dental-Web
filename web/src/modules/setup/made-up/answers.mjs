// SPDX-License-Identifier: AGPL-3.0-or-later
// Settings for the made-up web server (dev/world.mjs).
import { byNumber } from "../../../../dev/world.mjs";
import { makeSetup } from "./setup.mjs";

const setup = makeSetup();
/** As they are now. The operatories and views are those of the appointment book, and the made-up practice has no clinics. */
export const lists = () => ({ ...setup.lists, Operatories: [], Clinics: [], ApptViews: [] });
export const rights = [
  "Setup",
  "DefEdit",
  "SecurityAdmin",
  "BadgeIdEdit",
  "InsPlanChangeAssign",
  "ProviderEdit",
  "ProviderAdd",
  "PatPriProvEdit",
  "ProcCodeEdit",
  "FeeSchedEdit",
  "ProviderFeeEdit",
  "InsPlanEdit",
  "AutoNoteQuickNoteEdit",
  "WorkflowSetup",
  "ReferralAdd",
  "ReferralEdit",
  "CarrierCreate",
  "CarrierEdit",
  "InsCarrierCombine",
  "ProblemDefEdit",
  "MedicationDefEdit",
  "AllergyDefEdit",
  "ClinicEdit",
];
export const looks = [
  "/setup",
  "/setup/definitions/appt-confirmed",
  "/setup/appointments/operatories",
  "/setup/appointments/appointment-types",
  "/setup/appointments/appointment-views",
  "/setup/appointments/recall",
  "/setup/appointments/confirmations",
  "/setup/appointments/reactivation",
  "/setup/preferences/appointment",
  "/setup/security",
  "/setup/practice",
  "/setup/program-links",
  "/setup/display-fields?view=AccountModule",
  "/setup/display-fields?view=OrthoChart",
  "/setup/imaging/devices",
  "/setup/imaging/mounts",
  "/setup/imaging/mounts/0",
  "/setup/patients/patient-field-defs",
  "/setup/patients/field-display",
  "/setup/patients/required-fields",
  "/setup/insurance/claim-forms",
  "/setup/insurance/clearinghouses",
  "/setup/insurance/clearinghouse-payers",
  "/setup/insurance/predeterminations",
  "/setup/insurance/insurance-blue-book",
  "/setup/insurance/insurance-categories",
  "/setup/insurance/insurance-filing-codes",
  "/setup/insurance/insurance-verification",
  "/setup/insurance/payer-ids",
  "/setup/account/allocations",
  "/setup/account/default-cc-procedures",
  "/setup/account/dunning-messages",
  "/setup/account/electronic-billing",
  "/setup/account/pay-plan-templates",
  "/setup/notes",
  "/setup/chart/auto-codes",
  "/setup/chart/code-groups",
  "/setup/chart/ortho",
  "/setup/chart/perio",
  "/setup/chart/prescriptions",
  "/setup/chart/procedure-buttons",
  "/setup/notes?view=quick",
  "/setup/forms",
  "/setup/forms?view=eforms",
  "/lists/providers",
  "/lists/contacts",
  "/lists/carriers",
  "/lists/referrals",
  "/lists/employees",
  "/lists/employers",
  "/lists/pharmacies",
  "/lists/places",
  "/lists/procedure-codes",
  "/setup/fees",
  "/setup/fees?view=tools",
  "/setup/fees?view=plans",
  "/setup/security?view=groups",
  "/lists/clinical?view=problems",
  "/lists/clinical?view=medications",
  "/lists/clinical?view=allergies",
  "/lists/clinics",
  "/lists/code-systems",
  "/setup/crm",
  "/setup/translation",
  "/setup/manage/automation",
];

export const begin = () => {
  const answer = byNumber(setup.routes, (route, { session, given, query, request }, number, key) => ({
    body: route(session.user.UserNum, given, number, request.headers["if-match"], Object.fromEntries(query)),
    etag: setup.etagOf(key, number),
  }));
  /** Setup has one job of the server. Of all others, and of all together, Workflow tells. */
  const isOfWorkflow = ({ path, query }) => {
    const [, number] = /^\/workflow\/jobs(?:\/(\d+)|$)/.exec(path) ?? [null, null];
    if (number === null) return false;
    return number ? number !== "5971" : query.get("JobType") !== "PredeterminationFollowUp";
  };
  // Workflow has settings of its own behind the same address.
  return (asked) => (asked.query.get("Part") === "Workflow" || isOfWorkflow(asked) ? undefined : answer(asked));
};
