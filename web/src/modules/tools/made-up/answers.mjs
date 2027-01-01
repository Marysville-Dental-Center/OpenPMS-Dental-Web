// SPDX-License-Identifier: AGPL-3.0-or-later
// The Tools for the made-up web server (dev/world.mjs).
import { needs, pass, refuse, routes } from "../../../../dev/world.mjs";
import { makeTools } from "./tools.mjs";

export const features = [["/workflow/billingcharges/FamilyBalancer", "TransfersChecked"]];
export const rights = [
  "AuditTrail",
  "ViewAppointmentAuditTrail",
  "PatientMerge",
  "ProviderMerge",
  "ReferralMerge",
  "MedicationMerge",
  "AllergyMerge",
  "InsPlanMerge",
  "InsCarrierCombine",
  "ProblemDefEdit",
  "Backup",
  "InsPlanChangeSubsc",
  "PaymentCreate",
];
export const looks = [
  "/audit",
  "/audit?patient=912&rows=40",
  "/tools/merge",
  "/tools/close-payment-plans",
  "/tools/family-balancer",
  "/tools/move-subscribers?from=802&into=801",
  "/tools/patient-status-setter",
  "/tools/procedure-lock-tool",
  "/tools/telephone-numbers",
  "/tools/backup",
  "/tools/maintenance",
  "/tools/maintenance?view=tools",
  "/tools/maintenance?view=runs",
  "/tools/merge/patients",
  "/tools/merge/patients?from=287&into=912",
  "/tools/merge/insurance-plans?from=802&into=801",
];
export const opened = [
  {
    name: "An entry of the audit trail",
    address: "/audit",
    steps: [
      `document.querySelector('[role="row"][aria-rowindex="6"]')?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })) ?? false`,
    ],
  },
];

export function begin({ today }) {
  const all = makeTools({ today, needs, refuse });
  return routes(
    Object.fromEntries(Object.entries(all).map(([name, give]) => [name, (asked) => give({ ...asked, pass })])),
  );
}
