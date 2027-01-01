// SPDX-License-Identifier: AGPL-3.0-or-later
// Patient Form Options (FrmSheetSetup), as a page of settings like those of Preferences.
import { onOff, type Page } from "../preferences/rows";

export const patientFormsPage: Page = {
  id: "patient-forms",
  name: "Patient Form Options",
  title: "Patient Form Options",
  groups: [
    {
      title: "Forms of a patient",
      rows: [
        onOff("PatientFormsShowConsent", "Patient Forms window show consent forms", {
          hint: "On: a patient's consents stand among the forms, and one can be added there. The Chart and the Treatment Plan have them either way",
        }),
      ],
    },
  ],
};

export const formsPages: readonly { page: Page; address: string }[] = [
  { page: patientFormsPage, address: "/setup/forms?view=options" },
];
