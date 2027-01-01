// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance Verification Setup, Predeterminations and what stands below the clearinghouses (FormInsVerificationSetup.cs,
// FormPredeterminationSetup.cs, FormClearinghouses.cs), as pages of settings like those of Preferences.
import { preAuthOf } from "../lists/carrier";
import { number, onOff, type Page, type Row, type See, time, words } from "../preferences/rows";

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

const isByService = ({ now }: See) => now("ClaimReportReceivedByService") === "1";
const hasInterval = ({ now }: See) => Number(now("ClaimReportReceiveInterval") || 0) > 0;

/** Below the list of clearinghouses (FormClearinghouses.cs). */
export const reportsPage: Page = {
  id: "clearinghouses",
  name: "Clearinghouses",
  title: "Clearinghouses",
  groups: [
    {
      title: "Claims",
      rows: [
        time("ClaimCreationTime", "Make each day's claims at", { isOwn: true, without: "19:00:00", isPlain: true }),
      ],
    },
    {
      title: "Automatic Report Settings",
      rows: [
        onOff("ClaimReportReceivedByService", "Receive Reports by Service", {
          hint: "Turned off: Open PMS has to be started again on the computer that then receives them",
        }),
        words("ClaimReportComputerName", "Computer To Receive Reports Automatically", {
          why: (see) => (isByService(see) ? "The service receives them." : undefined),
          hint: "Open PMS has to be started again on that computer",
          fault: (value) =>
            ["localhost", "127.0.0.1"].includes(value.trim().toLowerCase())
              ? "Computer name to fetch new reports from cannot be localhost or 127.0.0.1 or any other loopback address."
              : null,
        }),
        number("ClaimReportReceiveInterval", "Receive at an interval of so many minutes", 5, 60, {
          blank: "0",
          hint: "Blank: at a set time",
        }),
        time("ClaimReportReceiveTime", "Receive at a set time", { isShown: (see) => !hasInterval(see) }),
      ],
    },
  ],
};

export const predeterminationPage: Page = {
  id: "predeterminations",
  name: "Predeterminations",
  title: "Predeterminations",
  groups: [
    {
      title: "Sending",
      rows: [
        words("PredetCandidateCodes", "Candidate procedure codes", {
          isOwn: true,
          isLong: true,
          lines: 2,
          hint: "Codes and ranges with commas between them, without spaces",
          fault: (value) => preAuthOf(value, () => true).fault,
        }),
        number("PredetQuietMinutes", "Quiet time before sending, in minutes", 1, 240, {
          isOwn: true,
          without: "15",
          hint: "1 to 240, since the provider's last decision for the patient",
        }),
      ],
    },
  ],
};

export const insurancePages: readonly { page: Page; address: string }[] = [
  { page: predeterminationPage, address: "/setup/insurance/predeterminations" },
  { page: reportsPage, address: "/setup/insurance/clearinghouses" },
  { page: verificationPage, address: "/setup/insurance/insurance-verification" },
];
