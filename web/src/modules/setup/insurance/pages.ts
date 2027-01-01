// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance Verification Setup (FormInsVerificationSetup.cs), as a page of settings like those of Preferences.
import { number, onOff, type Page, type Row } from "../preferences/rows";

const days = (end: string): readonly Row[] => [
  number(`InsVerifyBenefitEligibilityDays${end}`, "Plan benefits haven't been verified in so many days", 0, 99_999),
  number(`InsVerifyPatientEnrollmentDays${end}`, "Patient eligibility hasn't been verified in so many days", 0, 99_999),
  number(`InsVerifyAppointmentScheduledDays${end}`, "Scheduled appointment in so many days", 0, 99_999),
  number(`InsVerifyDaysFromPastDueAppt${end}`, "Past due appointments up to so many days", 1, 99_999),
];

export const verificationPage: Page = {
  id: "insurance-verification",
  name: "Insurance Verification",
  title: "Insurance Verification Setup",
  groups: [
    { title: "Show In Standard List When", rows: days("") },
    {
      title: "Show In Medicaid List When",
      rows: [
        ...days("Medicaid"),
        {
          kind: "filingCodes",
          name: "InsVerifyMedicaidFilingCodes",
          text: "Insurance filing code in",
          hint: "A plan with one of these belongs to the Medicaid list",
        },
      ],
    },
    {
      title: "The list",
      rows: [
        onOff("InsVerifyDefaultToCurrentUser", "Insurance Verification List defaults to the current user"),
        onOff("InsVerifyExcludePatVerify", "Exclude patients with insurance plans marked as Do Not Verify"),
        onOff("InsVerifyExcludePatientClones", "Exclude patient clones", {
          isShown: ({ now }) => now("ShowFeaturePatientClone") === "1",
        }),
        onOff("InsVerifyFutureDateBenefitYear", "Always reverify service year insurance benefits"),
        onOff("InsVerifyFutureDatePatEnrollmentYear", "Always reverify service year patient eligibility"),
      ],
    },
  ],
};

export const insurancePages: readonly { page: Page; address: string }[] = [
  { page: verificationPage, address: "/setup/insurance/insurance-verification" },
];
