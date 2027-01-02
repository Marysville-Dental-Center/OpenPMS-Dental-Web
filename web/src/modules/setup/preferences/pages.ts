// SPDX-License-Identifier: AGPL-3.0-or-later
// The pages of Preferences as the Windows app has them (UserControls of FormPreferences.cs), in their order and under their names.
import { cultures } from "./languages";
import { adds, choice, codes, def, number, onOff, type Page, type See, subtracts, time, way, words } from "./rows";

const much = 2_147_483_647;
const clinics = { isShown: ({ hasClinics }: See) => hasClinics };
const hasFeature = (name: string) => (see: See) => see.now(name) === "1";
const isOff = (name: string, why: string) => (see: See) => (see.now(name) === "1" ? undefined : why);
const repeatingOff = (see: See) =>
  see.now("EasyHideRepeatCharges") === "1" ? "Repeating charges are turned off in Show Features." : undefined;

const group = /^((CO|PR|OA|PI|CR)-)?[A-Z0-9]{1,5}$/;
/** Claim adjustment reason codes, each alone or with its group before it. */
export function reasonFault(value: string): string | null {
  const wrong = value
    .split(",")
    .map((one) => one.trim())
    .find((one) => one && !group.test(one.toUpperCase().replace(/\s*-\s*/g, "-")));
  return wrong
    ? `Not a valid Claim Adjustment Reason Code entry: ${wrong}. Use 1 to 5 letters or digits, optionally preceded by CO, PR, OA, PI or CR and a dash, for example 97 or CO-97.`
    : null;
}

const isEnterprise = hasFeature("ShowFeatureEnterprise");
const warnOrBlock = ["Allow", "Warn", "Block"];
const percent = { decimals: 4 };

/** Black has to end before white begins. */
const darker = (black: string, white: string) =>
  Number(black) < Number(white) ? null : "Black has to be below white.";
const visitCodes = (value: string, see: See, other: string) =>
  value && value === see.now(other) ? "'Per Visit' Procedure Codes must be different." : null;

const all: readonly Page[] = [
  {
    id: "main-window",
    name: "Main Window",
    title: "Main Window",
    groups: [
      {
        title: "Main Window Title",
        rows: [
          words("MainWindowTitle", "Title Text"),
          choice("ShowIDinTitleBar", "Show ID in title bar", [
            ["0", "None"],
            ["1", "Patient number"],
            ["3", "Birthdate"],
          ]),
          onOff("TitleBarShowSpecialty", "Show patient specialty in main title bar and Account, Select Patient area"),
          onOff("TitleBarShowSite", "Show Site (public health must also be turned on)"),
          onOff(
            "TitleBarClinicUseAbbr",
            "Use clinic abbreviation in main title bar (clinics must be turned on)",
            clinics,
          ),
        ],
      },
      {
        title: "Select Patient Window",
        rows: [
          onOff(
            "PatientSelectUsesSearchButton",
            "New computers default to ‘Refresh while typing’ in Select Patient window",
            {
              on: "0",
              off: "1",
            },
          ),
          onOff(
            "PatientSelectUseFNameForPreferred",
            "Search for preferred name in first name field in Select Patient window",
          ),
          onOff("PatientSelectShowInactive", "Show Inactive patients by default"),
          onOff("EnterpriseAllowRefreshWhileTyping", "Allow ‘Refresh while typing’ in Select Patient window"),
          onOff("PatientSelectWindowShowGetAll", "Show Get All button in Select Patient window"),
          onOff(
            "PatientSelectFilterRestrictedClinics",
            'Hide patients from restricted clinics when viewing "All" clinics',
            clinics,
          ),
        ],
      },
      {
        title: "Popups Disable Timespan",
        rows: [{ kind: "span", name: "PopupsDisableTimeSpan", text: "Until disabled" }],
      },
    ],
  },
  {
    id: "miscellaneous",
    name: "Miscellaneous",
    title: "Main Window - Miscellaneous",
    isPart: true,
    groups: [
      {
        title: "Signal Interval",
        hint: "For the Windows app. The web app hears at once what others change.",
        rows: [
          number("ProcessSigsIntervalInSecs", "Process signal interval in seconds", 1, 1_000_000, {
            blank: "0",
            hint: "Leave blank to disable",
          }),
          number(
            "SignalInactiveMinutes",
            "Disable signal interval after this many minutes of user inactivity",
            0,
            1_000_000,
            {
              blank: "0",
            },
          ),
          number("AlertCheckFrequencySeconds", "Check alert interval in seconds", 1, 1_000_000, { blank: "0" }),
          number(
            "AlertInactiveMinutes",
            "Disable alert interval after this many minutes of user inactivity",
            1,
            1_000_000,
            {
              blank: "0",
            },
          ),
        ],
      },
      {
        title: "Language",
        rows: [
          { kind: "languages", name: "LanguagesUsedByPatients", text: "Languages used by patients" },
          choice("LanguageAndRegion", "Language and region used by program", cultures, {
            hint: "For the Windows app, after it was restarted",
          }),
          onOff("ImeCompositionCompatibility", "Text boxes use foreign language Input Method Editor (IME) composition"),
        ],
      },
      {
        title: "Other",
        rows: [
          words("WebServiceServerName", "Update Server"),
          choice(
            "ClinicTrackLast",
            "Track Last Clinic By",
            [
              ["None", "None"],
              ["Workstation", "Workstation"],
              ["User", "User"],
            ],
            clinics,
          ),
          number("AuditTrailEntriesDisplayed", "Number of Audit Trail entries displayed", 1, 10_000),
          onOff("AuditTrailUseReportingServer", "Audit Trail uses Reporting Server", {
            isShown: (see) => see.now("ReportingServerCompName") !== "" || see.now("ReportingServerURI") !== "",
          }),
          onOff("BackupIndexesDisabled", "Disable indexes to speed up automatic backups"),
          onOff("BlurModuleOnLoad", "Blur when switching between modules to prevent accidental clicking"),
        ],
      },
    ],
  },
  {
    id: "appointment",
    name: "Appointment",
    title: "Appointment - General",
    groups: [
      {
        title: "Broken Appointment Automation",
        rows: [
          choice("BrokenApptProcedure", "Broken appointment procedure type", ["None", "Missed", "Cancelled", "Both"], {
            hint: "Asks for the code of a missed or a cancelled visit. The practice must have these codes.",
          }),
          onOff("BrokenApptCommLog", "Make broken appointment commlog"),
          onOff("BrokenApptAdjustment", "Make broken appointment adjustment"),
          def("BrokenAppointmentAdjustmentType", "Broken appt default adj type", "AdjTypes", { only: adds }),
          onOff("BrokenApptRequiredOnMove", "Force users to break scheduled appointments before rescheduling"),
        ],
      },
      {
        title: "Calendar Behavior",
        rows: [
          choice("AppointmentSearchBehavior", "Search Behavior", ["Provider Time", "Provider Time Operatory"], {
            hint: "Looks for free time of the provider and for space in the operatory",
          }),
          number("ApptAutoRefreshRange", "Number of days out to automatically refresh Appointments Module", -1, 600, {
            hint: "-1 for all; only for large offices with a slow book",
          }),
          onOff("AppointmentClinicTimeReset", "Reset calendar to today on Clinic select", clinics),
        ],
      },
      {
        title: "Appointment Behavior",
        rows: [
          onOff("AppointmentTimeIsLocked", "Appointment time locked by default"),
          onOff("ApptsRequireProc", "Appointments require procedures"),
          number(
            "AppointmentWithoutProcsDefaultLength",
            "Appointment without procedures default length in minutes",
            5,
            600,
            {
              blank: "",
              why: (see) => (see.now("ApptsRequireProc") === "1" ? "Appointments require procedures." : undefined),
            },
          ),
          onOff("ApptAllowFutureComplete", "Allow setting future appointments complete"),
          onOff("ApptAllowEmptyComplete", "Allow setting appointments without procedures complete"),
          onOff("ApptPreventChangesToCompleted", "Prevent changes to completed appointments with completed procedures"),
          onOff("ApptsAllowOverlap", "Appointments allow overlap"),
          choice("ApptModuleProviderPrompt", "Appointment provider change behavior", [
            "Prompt, default Yes",
            "Prompt, default No",
            "Don't prompt, change provider",
            "Don't prompt, don't change provider",
          ]),
          onOff("ApptMirrorSecondary", "New appointments mirror into the secondary provider's operatory"),
        ],
      },
      {
        title: "Production",
        rows: [
          onOff("ApptModuleAdjustmentsInProd", "Add daily adjustments to net production"),
          onOff("ApptModuleProductionUsesOps", "Appointments Module production uses operatories"),
        ],
      },
      {
        title: "Scheduling",
        rows: [
          { kind: "provider", name: "ScheduleProvUnassigned", text: "Default provider for unassigned operatories" },
          way("Recall has its own page", "Recall"),
        ],
      },
      {
        title: "Unscheduled List and Planned Tracker",
        hint: "The days that stand there when one opens them. Blank is without a limit.",
        rows: [
          number("UnschedDaysPast", "Unscheduled List: days past", 0, 10_000, { blank: "-1", hint: "For example 365" }),
          number("UnschedDaysFuture", "Unscheduled List: days future", 0, 10_000, {
            blank: "-1",
            hint: "For example 7",
          }),
          number("PlannedApptDaysPast", "Planned Tracker: days past", 0, 10_000, {
            blank: "-1",
            hint: "For example 365",
          }),
          number("PlannedApptDaysFuture", "Planned Tracker: days future", 0, 10_000, { blank: "-1" }),
        ],
      },
      {
        title: "Copy of the Schedule",
        hint: "For the Windows app, which keeps it on the computer. The web app keeps nothing there.",
        rows: [
          onOff("ScheduleCopyOn", "Keep a copy on each computer, to read while the server is away", {
            isOwn: true,
            without: "1",
          }),
          number("ScheduleCopyMinutes", "Minutes between two copies", 5, 240, { isOwn: true, without: "15" }),
          number("ScheduleCopyDaysAhead", "Working days after today", 1, 5, { isOwn: true, without: "1" }),
        ],
      },
    ],
  },
  {
    id: "appointment-appearance",
    name: "Appearance",
    title: "Appointment - Appearance",
    isPart: true,
    groups: [
      {
        title: "Appearance",
        rows: [
          { kind: "color", name: "AppointmentTimeLineColor", text: "Appointment time line color" },
          number("ApptFontSize", "Appointment font size", 1, 40, { decimals: 2 }),
          number("ApptProvbarWidth", "Width of provider time bar on left of each appointment", 0, 20),
          way("More of it is in", "Appointment Views"),
        ],
      },
      {
        title: "Appointment Bubble",
        rows: [
          number("AppointmentBubblesNoteLength", "Appointment bubble max note length", 0, much, {
            hint: "0 for no limit",
          }),
          onOff("AppointmentBubblesDisabled", "Default appointment bubble to 'disabled' for new appointment views"),
          onOff("ApptBubbleDelay", "Appointment bubble popup delay"),
        ],
      },
      {
        title: "Blockouts",
        rows: [
          onOff("SolidBlockouts", "Use solid blockouts instead of outlines on the Appointments Module"),
          onOff(
            "ReplaceExistingBlockout",
            "Allow 'Block appointment scheduling' blockouts to replace conflicting blockouts",
          ),
        ],
      },
      {
        title: "Waiting Room",
        rows: [
          def("AppointmentTimeArrivedTrigger", "Time Arrived trigger", "ApptConfirmed", { none: "None" }),
          def("AppointmentTimeSeatedTrigger", "Time Seated (in op) trigger", "ApptConfirmed", { none: "None" }),
          def("AppointmentTimeDismissedTrigger", "Time Dismissed trigger", "ApptConfirmed", { none: "None" }),
          onOff("WaitingRoomFilterByView", "Filter the waiting room based on the selected appointment view"),
          number("WaitingRoomAlertTime", "Waiting room alert time", 0, much, { hint: "Minutes; 0 for none" }),
          { kind: "color", name: "WaitingRoomAlertColor", text: "Waiting room alert color" },
        ],
      },
      {
        title: "Functionality",
        rows: [
          onOff("ApptSecondaryProviderConsiderOpOnly", "Force op's hygiene provider as secondary provider"),
          choice(
            "ApptSchedEnforceSpecialty",
            "Enforce clinic specialties",
            ["Don't Enforce", "Warn", "Block"],
            clinics,
          ),
          onOff(
            "ApptExclamationShowForUnsentIns",
            "Show ! on appts for ins not sent, if added to Appt View (might cause slowdown)",
          ),
          onOff("ApptModuleDefaultToWeek", "Appointments Module defaults to week view"),
          choice(
            "FormClickDelay",
            "Click delay after opening Appt Edit",
            Array.from({ length: 11 }, (_, tenth) => [
              tenth === 0 ? "0" : tenth === 10 ? "1" : `0.${tenth}`,
              tenth === 0 ? "No delay" : `${(tenth / 10).toFixed(1)} seconds`,
            ]),
          ),
          onOff("ApptModuleRefreshesEveryMinute", "Refresh every 60 seconds"),
          choice("ApptWeekViewStartDay", "Week View start day", ["Sunday", "Monday"]),
        ],
      },
      {
        title: "Time Bars",
        rows: [
          onOff("ApptProvbarShowOnOps", "Show provider time on the operatory background in the provider's color"),
          onOff("ApptUseSecProvTimeIfEmpty", "No provider time set: show the secondary provider color in the time bar"),
        ],
      },
    ],
  },
  {
    id: "family",
    name: "Family",
    title: "Family - General",
    groups: [
      {
        title: "Patient Edit",
        rows: [
          onOff("TextMsgOkStatusTreatAsNo", "Text Msg OK, assume default is 'No' for patients with no selection"),
          onOff(
            "TextOptOutSendNotification",
            "Text the patient once to confirm it when staff change 'Text OK' from 'Yes' to 'No'",
            { hint: "Not in the quiet hours, and not when the patient texted STOP, which is confirmed already." },
          ),
          onOff(
            "PriProvDefaultToSelectProv",
            "Pri Prov defaults to 'Select Provider' in Patient Edit and Add Family windows",
          ),
          onOff("ShowPreferedReferrals", "In Select Referral window, only show preferred referrals by default"),
          onOff(
            "AddFamilyInheritsEmail",
            "Autofill patient's email with the guarantor's when adding many new patients",
            {
              why: () => "Each patient has an e-mail address of their own, so it is never copied.",
            },
          ),
          onOff(
            "ClinicAllowPatientsAtHeadquarters",
            "Allow new patients to be added with an unassigned clinic",
            clinics,
          ),
          onOff(
            "SameForFamilyCheckboxesUnchecked",
            'In Patient Edit window, checks for "Same for Entire Family" default to unchecked',
          ),
          onOff("ShowPreferredPronounsForPats", "Show Preferred Pronouns for Patients"),
          onOff(
            "PatientPhoneUsePhonenumberTable",
            "Store patient phone numbers in a separate table for patient search",
          ),
          onOff("AddressVerifyWithUSPS", "Verify Addresses with USPS", {
            isShown: ({ isProgramOn }) => isProgramOn("USPSAddresses"),
          }),
        ],
      },
      {
        title: "HIPAA",
        rows: [
          onOff("FamPhiAccess", "Allow guarantor access to family health information in the Patient Portal"),
          onOff("PatientSSNMasked", "Mask patient Social Security Numbers"),
          onOff("PatientDOBMasked", "Mask patient date of birth"),
        ],
      },
      {
        title: "Super Family",
        isShown: hasFeature("ShowFeatureSuperfamilies"),
        rows: [
          choice("SuperFamSortStrategy", "Super family sorting strategy", [
            "Name Asc",
            "Name Desc",
            "PatNum Asc",
            "PatNum Desc",
          ]),
          onOff("PatientAllSuperFamilySync", "Allow syncing patient information to all super family members"),
          onOff("SuperFamNewPatAddIns", "Copy super guarantor's primary insurance to all new super family members"),
          onOff("CloneCreateSuperFamily", "New patient clones use super family instead of regular family"),
        ],
      },
      {
        title: "Claim Snapshot",
        rows: [
          onOff("ClaimSnapshotEnabled", "Claim Snapshot Enabled"),
          choice("ClaimSnapshotTriggerType", "Claim Snapshot Trigger", [
            ["ClaimCreate", "Claim Created"],
            ["Service", "Service - Specific Time"],
            ["InsPayment", "Insurance Payment Received"],
          ]),
          time("ClaimSnapshotRunTime", "Service Run Time", {
            day: "1881-01-01",
            fault: (value) => (value ? null : "Service Snapshot Run Time must be a valid time value."),
          }),
        ],
      },
      { title: "Google Maps in Edit Patient", rows: [way("It is turned on or off in", "Show Features")] },
    ],
  },
  {
    id: "family-insurance",
    name: "Insurance",
    title: "Family - Insurance",
    isPart: true,
    groups: [
      {
        title: "Insurance General",
        rows: [
          onOff("InsurancePlansShared", "InsPlan option at bottom, 'Change Plan for all subscribers', is default"),
          onOff("InsDefaultPPOpercent", "Default new insurance plans to PPO Percentage plan type"),
          onOff("CoPay_FeeSchedule_BlankLikeZero", "Copay fee schedules treat blank entries as zero"),
          onOff("FixedBenefitBlankLikeZero", "Fixed benefit fee schedules treat blank entries as zero"),
          onOff("InsOutOfNetworkBlankLikeZero", "Out of network fee schedules treat blank entries as zero"),
          onOff("InsDefaultAssignBen", "Insurance plans default to assignment of benefits"),
          onOff("InsPPOsecWriteoffs", "Calculate secondary insurance PPO write-offs"),
          onOff("PatInitBillingTypeFromPriInsPlan", "Adding new primary insurance plan to patient sets billing type"),
          onOff("InsDefaultShowUCRonClaims", "Insurance plans default to show standard provider fee on claims"),
        ],
      },
      {
        title: "Write-Offs for Non-Covered Services",
        rows: [
          onOff("InsPlanUseUcrFeeForExclusions", "Ins plans with exclusions use standard provider fee (no write-offs)"),
          onOff("InsPlanExclusionsMarkDoNotBillIns", "Ins plans with exclusions mark as Do Not Bill Ins"),
          onOff(
            "InsPlansZeroWriteOffsOnAnnualMax",
            "Ins plans use standard provider fee (no write-offs) when annual max is met",
          ),
          onOff(
            "InsPlansZeroWriteOffsOnFreqOrAging",
            "Ins plans use standard provider fee (no write-offs) at frequency or age limits",
          ),
        ],
      },
      {
        title: "Claims",
        rows: [
          onOff("ClaimPrintProcChartedDesc", "Use the description for the charted procedure code on printed claims"),
          onOff("ClaimTrackingRequiresError", "Require error code when adding claim custom tracking status"),
        ],
      },
      {
        title: "Coordination of Benefits (COB)",
        rows: [
          choice("InsDefaultCobRule", "Coordination of Benefits (COB) rule", [
            "Basic",
            "Standard",
            "CarveOut",
            "SecondaryMedicaid",
          ]),
          choice("ClaimCobInsPaidBehavior", "Send Paid By Other Insurance At", [
            ["1", "Claim Level"],
            ["2", "Procedure Level"],
            ["3", "Both"],
          ]),
        ],
      },
      {
        title: "Per Visit",
        rows: [
          codes("PerVisitPatAmountProcCode", "Patient copay procedure code", {
            isOne: true,
            fault: (value, see) => visitCodes(value, see, "PerVisitInsAmountProcCode"),
          }),
          codes("PerVisitInsAmountProcCode", "Insurance procedure code", {
            isOne: true,
            fault: (value, see) => visitCodes(value, see, "PerVisitPatAmountProcCode"),
          }),
        ],
      },
    ],
  },
  {
    id: "account",
    name: "Account",
    title: "Account - General",
    groups: [
      {
        title: "Commlogs",
        rows: [
          onOff("CommLogAutoSave", "Commlogs auto save"),
          onOff("ShowAccountFamilyCommEntries", "Show family commlog entries by default"),
        ],
      },
      {
        title: "Functionality",
        rows: [
          onOff("BalancesDontSubtractIns", "Balances don't subtract insurance estimates"),
          onOff("AccountShowPaymentNums", "Show payment and claim numbers"),
          onOff("InvoicePaymentsGridShowNetProd", "Invoice payments grid shows write-offs"),
          onOff("AgingProcLifo", "Transactions attached to a procedure offset each other before aging", {
            off: "2",
            without: "1",
          }),
          time("AgingServiceTimeDue", "Automated aging run time", { mayBeBlank: true, hint: "Leave blank to disable" }),
        ],
      },
      {
        title: "Future Dated Transactions",
        rows: [
          onOff("FutureTransDatesAllowed", "Allow future dated transactions", {
            hint: "Or enable one of the two options below",
          }),
          onOff("AllowFutureInsPayments", "Allow future dated insurance payments"),
          onOff("AccountAllowFutureDebits", "Allow future dated patient payments"),
        ],
      },
    ],
  },
  {
    id: "account-adjustments",
    name: "Adjustments",
    title: "Account - Adjustments",
    isPart: true,
    groups: [
      {
        title: "Adjustments",
        rows: [
          def("FinanceChargeAdjustmentType", "Finance charge adj type", "AdjTypes", { only: adds }),
          def("BillingChargeAdjustmentType", "Billing charge adj type", "AdjTypes", { only: adds }),
          def("LateChargeAdjustmentType", "Late charge adj type", "AdjTypes", { only: adds }),
          def("PayPlanAdjType", "Payment Plan adj type", "AdjTypes", { only: subtracts }),
          choice("AdjustmentBlockNegativeExceedingPatPortion", "Negative Adjustments", ["Warn", "Block", "Allow"]),
        ],
      },
      {
        title: "Sales Tax",
        rows: [
          number("SalesTaxPercentage", "Sales Tax percentage", 0, 100, percent),
          def("SalesTaxAdjustmentType", "Sales Tax adj type", "AdjTypes", { only: adds }),
          { kind: "provider", name: "SalesTaxDefaultProvider", text: "Sales Tax default provider", none: "Default" },
          onOff("SalesTaxDoAutomate", "Automate Sales Tax"),
          codes("SalesTaxProcCode", "Sales Tax procedure code", { isOne: true }),
        ],
      },
      {
        title: "Bad Debt Adjustments",
        rows: [
          { kind: "defs", name: "BadDebtAdjustmentTypes", text: "Current Bad Debt adj types", category: "AdjTypes" },
        ],
      },
    ],
  },
  {
    id: "account-claim-send",
    name: "Claim - Send",
    title: "Account - Claim - Send",
    isPart: true,
    groups: [
      {
        title: "Claims Send",
        rows: [
          onOff("InsPpoAlwaysUseUcrFee", "Use standard provider fee for billed fee even if PPO fee is higher"),
          onOff("EclaimsSeparateTreatProv", "On e-claims, send treating provider info for each separate procedure"),
          onOff("EclaimsSubscIDUsesPatID", "On e-claims, use Optional Patient ID instead of Subscriber ID"),
          choice("ClaimZeroDollarProcBehavior", "Creating claims with $0 procedures", warnOrBlock),
          onOff(
            "ClaimFormTreatDentSaysSigOnFile",
            "Claim form treating provider shows 'Signature On File' rather than name",
          ),
          onOff("ClaimsValidateACN", "Require ACN# in remarks on claims with ADDP group name"),
          onOff("PriClaimAllowSetToHoldUntilPriReceived", "Allow primary claim status to be 'Hold Until Pri Received'"),
          onOff("ClaimEditRequireNoMissingData", "Require claims to have no missing data"),
          words("ClaimIdPrefix", "Claim Identification Prefix", {
            hint: "With fields in brackets, for example [PatNum]/",
          }),
          words("InsWriteoffDescript", "PPO write-off description", { hint: 'Blank for "Write-off"' }),
        ],
      },
      {
        title: "Claims Medical",
        rows: [
          onOff(
            "ClaimMedTypeIsInstWhenInsPlanIsMedical",
            "Set medical claims to institutional when using medical insurance",
          ),
          onOff(
            "ClaimMedProvTreatmentAsOrdering",
            "On medical e-claims, send treating provider as ordering provider by default",
          ),
        ],
      },
      { title: "Folder for claim attachments", rows: [way("It is in", "Data Paths")] },
    ],
  },
  {
    id: "account-claim-receive",
    name: "Claim - Receive",
    title: "Account - Claim - Receive",
    isPart: true,
    groups: [
      {
        title: "Claims Receive",
        rows: [
          onOff("ClaimTrackingStatusExcludesNone", "Exclude 'None' as an option on Custom Tracking Status"),
          onOff("PromptForSecondaryClaim", "Prompt for claims of the next insurance"),
          onOff("InsEstRecalcReceived", "Recalculate estimates for received claim procedures"),
          onOff("ClaimEditShowPayTracking", "Show Payment Tracking column in the Edit Claim/Payment windows"),
          onOff(
            "ClaimEditShowPatResponsibility",
            "Show Patient Responsibility column in the Edit Claim/Payment windows",
          ),
          onOff(
            "ClaimPrimaryRecievedForceSecondaryStatus",
            "Remove 'Do Nothing' from the next insurance claims prompt",
          ),
          onOff("InsAutoReceiveNoAssign", "Auto receive claims with no assignment of benefits"),
          onOff("ClaimFinalizeWarning", "Warn users to finalize payments for received claims"),
          onOff(
            "ClaimPrimaryReceivedRecalcSecondary",
            "Auto update next insurance claim estimates when a claim is received",
          ),
        ],
      },
      {
        title: "Claims Payments",
        rows: [
          onOff("AllowProcAdjFromClaim", "Allow procedure adjustments from Edit Claim window"),
          choice("ClaimProcAllowCreditsGreaterThanProcFee", "Payment exceeds procedure balance", warnOrBlock),
          onOff("InsPayNoWriteoffMoreThanProc", "Disallow write-offs greater than the adjusted procedure fee"),
          onOff(
            "InsPayNoInitialPrimaryMoreThanProc",
            "Initial primary insurance payment and write-off cannot exceed adjusted proc fee",
          ),
          onOff("ClaimPaymentPickStatementType", "Claim payments prompt for Payment Type"),
        ],
      },
      {
        title: "Claims Medical",
        rows: [
          onOff("ClaimMedReceivedPromptForPrimaryClaim", "Prompt for primary claims"),
          onOff(
            "ClaimMedReceivedForcePrimaryStatus",
            "No 'Do Nothing' for primary claims with 'Hold Until Pri Received' or 'Unsent'",
          ),
          onOff("ClaimCheckForMedicalEOB", "Prompt for Medical EOB on primary claims"),
        ],
      },
      {
        title: "Secondary Claims",
        rows: [
          onOff("ClaimUpdateFeeForSecondary", "Update the fee on unsent secondary claims when a procedure fee changes"),
        ],
      },
      {
        title: "Edit Claim",
        rows: [
          number("ClaimEditLockFreeMinutes", "Free a stopped computer's hold (min)", 1, 60, {
            isOwn: true,
            without: "5",
          }),
        ],
      },
      { title: "Provider income transfer window", rows: [way("It is in", "Allocations")] },
    ],
  },
  {
    id: "account-payments",
    name: "Payments",
    title: "Account - Payments",
    isPart: true,
    groups: [
      {
        title: "Payments",
        rows: [
          onOff("StoreCCtokens", "Automatically store credit card tokens"),
          choice("PaymentClinicSetting", "Default Clinic for patient payments", [
            "Selected Clinic",
            "Patient Default Clinic",
            "Selected Except HQ",
          ]),
          onOff("PaymentsPromptForPayType", "Payments prompt for Payment Type"),
          onOff("AllowEmailCCReceipt", "Allow emailing credit card receipts"),
          onOff("PaymentsCompletedDisableMerchantButtons", "Disable merchant buttons for completed payments"),
          onOff("OnlinePaymentsMarkAsProcessed", "Mark online payments as processed"),
        ],
      },
      {
        title: "Pay Plans",
        rows: [
          onOff("PayPlansExcludePastActivity", "Payment Plans exclude past activity by default"),
          onOff("PayPlansUseSheets", "Pay Plans use Sheets for printing"),
          onOff("PayPlanHideDueNow", 'Hide "Due Now" in Payment Plans Grid', {
            isShown: (see) => see.now("PayPlansVersion") === "2",
          }),
          time("DynamicPayPlanRunTime", "Pay Plan run time", {
            fault: (value) => (value ? null : "Payment plan time must be a valid time."),
          }),
          def("DynamicPayPlanPrepaymentUnearnedType", "Payment plan unearned type", "PaySplitUnearnedType", {
            only: ({ ItemValue }) => ItemValue !== "",
          }),
          onOff("PayPlanRequireLockForAPR", "Require permanent lock to save a Payment Plan if there is an APR entered"),
          onOff("PayPlanItemDateShowProc", "Use date of production as date showing"),
          words("PayPlanTermsAndConditions", "Payment Plan Terms and Conditions", {
            isLong: true,
            hint: "With fields in brackets, for example [APR]",
          }),
        ],
      },
      { title: "Unearned income and income transfers", rows: [way("They are in", "Allocations")] },
    ],
  },
  {
    id: "account-recurring",
    name: "Recurring and Repeating",
    title: "Account - Recurring and Repeating Charges",
    isPart: true,
    groups: [
      {
        title: "Recurring Charges (payments)",
        rows: [
          onOff("RecurringChargesUsePriProv", "Recurring charges use primary provider instead of FIFO", {
            hint: "Only used when Paysplit allocations is set to 'Rigorous'",
          }),
          onOff("RecurringChargesUseTransDate", "Recurring charges use transaction date", {
            hint: "Otherwise, use the date the charge is scheduled to process",
          }),
          onOff("RecurringChargesShowInactive", "Recurring charges show inactive charges by default"),
          onOff("RecurringChargesAutomatedEnabled", "Recurring charges run automatically"),
          time("RecurringChargesAutomatedTime", "Recurring charges run time", {
            hint: "This should be set to run after Repeating charges",
            why: isOff("RecurringChargesAutomatedEnabled", "They don't run automatically."),
            mayBeBlank: true,
            fault: (value, see) =>
              value || see.now("RecurringChargesAutomatedEnabled") !== "1"
                ? null
                : "Recurring charge time must be a valid time.",
          }),
          def("RecurringChargesPayTypeCC", "Pay type for CC", "PaymentTypes", { none: "(default)" }),
          onOff(
            "RecurringChargesAllowedWhenNoPatBal",
            "Allow recurring charges to run even if no family balance present",
          ),
          onOff("RecurringChargesInactivateDeclinedCards", "Automatically inactivate declined cards", {
            hint: "Recommended",
          }),
          onOff("RecurringChargesFailEmailEnabled", "Email patients when a recurring charge fails"),
          words("RecurringChargesFailEmailSubject", "Subject of that e-mail", {
            hint: "Blank for the usual text",
          }),
          words("RecurringChargesFailEmailBody", "Text of that e-mail", {
            isLong: true,
            hint: "With [NameF], [Amount], [CardLast4] and other fields. Blank for the usual text",
          }),
        ],
      },
      {
        title: "Repeating Charges (procedures)",
        rows: [
          onOff("RepeatingChargesRunAging", "Run aging after posting charges", { why: repeatingOff }),
          onOff("RepeatingChargesAutomated", "Repeating charges run automatically", { why: repeatingOff }),
          time("RepeatingChargesAutomatedTime", "Repeating charges run time", {
            hint: "This should be set to run before Recurring charges",
            why: (see) => repeatingOff(see) ?? isOff("RepeatingChargesAutomated", "They don't run automatically.")(see),
            mayBeBlank: true,
            fault: (value, see) =>
              value || see.now("RepeatingChargesAutomated") !== "1"
                ? null
                : "Repeating charge time must be a valid time.",
          }),
          onOff("RepeatingChargesAllowBackdating", "Allow repeating charges to be backdated", { why: repeatingOff }),
        ],
      },
    ],
  },
  {
    id: "treat-plan",
    name: "Treat Plan",
    title: "Treat Plan - General",
    groups: [
      {
        title: "Default Note",
        rows: [words("TreatmentPlanNote", "Default Note", { isLong: true, maxLength: 32_767 })],
      },
      {
        title: "Treatment Plan",
        rows: [
          onOff("TreatPlanShowCompleted", "Show completed work on graphical tooth chart"),
          onOff("TreatPlanItemized", "Show itemized fees"),
          onOff("TreatPlanSaveSignedToPdf", "Save signed Treatment Plans to PDF"),
          onOff("TreatPlanPromptSave", "When saving Treatment Plans, prompt for name change"),
          choice("TreatPlanSortByTooth", "Sort procedures by", [
            ["1", "Tooth"],
            ["0", "Order Entered"],
          ]),
        ],
      },
      {
        title: "Discounts",
        rows: [
          def("TreatPlanDiscountAdjustmentType", "Procedure discount adj type", "AdjTypes", { only: subtracts }),
          number("TreatPlanDiscountPercent", "Default Procedure discount percentage", 0, 100, { decimals: 2 }),
        ],
      },
      {
        title: "Insurance History",
        rows: [way("Its rows and their procedure codes are in", "Code Groups")],
      },
    ],
  },
  {
    id: "treat-plan-frequency",
    name: "Frequency Limitations",
    title: "Treat Plan - Frequency Limitations",
    isPart: true,
    groups: [
      {
        title: "Insurance",
        rows: [
          onOff("InsChecksFrequency", "Enable Insurance Frequency Checking"),
          codes("InsHistPerioScalingCode", "Insurance History: Perio scaling procedure code", {
            isOne: true,
            hint: "Blank: each perio scaling code group uses its own History Proc Code",
          }),
        ],
      },
      {
        title: "Discount Plan Frequency Limitations",
        rows: [
          codes("DiscountPlanExamCodes", "Exam Codes"),
          codes("DiscountPlanProphyCodes", "Prophylaxis Codes"),
          codes("DiscountPlanFluorideCodes", "Fluoride Codes"),
          codes("DiscountPlanPerioCodes", "Perio Maintenance Codes"),
          codes("DiscountPlanLimitedCodes", "Limited Exam Codes"),
          codes("DiscountPlanXrayCodes", "X-Ray Codes"),
          codes("DiscountPlanPACodes", "Periapical X-Ray Codes"),
        ],
      },
    ],
  },
  {
    id: "chart",
    name: "Chart",
    title: "Chart - General",
    groups: [
      {
        title: "EHR Medical History",
        rows: [
          {
            kind: "record",
            name: "ProblemsIndicateNone",
            text: "Indicator patient has no problems",
            list: "DiseaseDefs",
          },
          {
            kind: "record",
            name: "MedicationsIndicateNone",
            text: "Indicator patient has no medications",
            list: "Medications",
          },
          {
            kind: "record",
            name: "AllergiesIndicateNone",
            text: "Indicator patient has no allergies",
            list: "AllergyDefs",
          },
        ],
      },
      {
        title: "Medical Codes",
        rows: [
          onOff("MedicalFeeUsedForNewProcs", "Use medical fee for new procedures"),
          onOff("DxIcdVersion", "Use ICD-10 Diagnosis Codes", { on: "10", off: "9", without: "10" }),
          words("ICD9DefaultForNewProcs", "Default ICD code for new procedures and when set complete", { letters: 12 }),
        ],
      },
      {
        title: "Appointments",
        rows: [
          onOff("ChartNonPatientWarn", "Non-Patient warning"),
          onOff("ShowPlannedAppointmentPrompt", "Prompt for Planned Appointment"),
        ],
      },
      {
        title: "Perio",
        rows: [
          onOff("PerioSkipMissingTeeth", "Perio exams always skip missing teeth"),
          onOff("PerioTreatImplantsAsNotMissing", "Perio exams treat implants as not missing"),
        ],
      },
      {
        title: "Functionality",
        rows: [
          onOff("ScreeningsUseSheets", "Screenings use Sheets"),
          number("MedDefaultStopDays", "Medication Order default days until stop date", 0, much),
          onOff("IsAlertRadiologyProcsEnabled", "Alerts for scheduled non-CPOE radiology procedures"),
          onOff("AutoResetTPEntryStatus", "Reset entry status to 'TreatPlan' when switching patients"),
          choice("UseInternationalToothNumbers", "Tooth Nomenclature", [
            "Universal (Common in the US, 1-32)",
            "FDI Notation (International, 11-48)",
            "Haderup (Danish)",
            "Palmer (Ortho)",
          ]),
          onOff("UseProviderColorsInChart", "Use provider color in chart"),
          choice("ProcCodeListSortOrder", "Procedure Code List sort", ["Category", "ProcCode"]),
          onOff(
            "ElectronicRxClinicUseSelected",
            "Rx use selected clinic from Clinics menu instead of selected patient's default clinic",
            clinics,
          ),
          onOff(
            "ChartOrthoTabAutomaticCheckboxes",
            "Automatically check and uncheck ortho mode and show grid checkboxes based on selection of Ortho tab",
          ),
          onOff("ToothChartShowCompletedExtractions", "Show completed extractions with an X on the tooth chart", {
            isOwn: true,
            without: "1",
          }),
        ],
      },
    ],
  },
  {
    id: "chart-procedures",
    name: "Procedures",
    title: "Chart - Procedures",
    isPart: true,
    groups: [
      {
        title: "Procedures",
        rows: [
          onOff("AllowSettingProcsComplete", "Allow setting procedures complete"),
          onOff("ProcLockingIsAllowed", "Procedure locking is allowed", {
            ask: {
              on: "This option is not normally used, because all notes are already locked internally, and all changes to notes are viewable in the audit mode of the Chart. It is only for offices that insist on locking each procedure. Turn it on?",
              off: "Turning off this option will not affect any procedures that are already locked or invalidated. Turn it off?",
            },
          }),
          onOff("ProcEditRequireAutoCodes", "Require use of suggested auto codes"),
          onOff("ClaimProcsAllowedToBackdate", "Allow estimates to be created for backdated completed procedures", {
            hint: "Turning it on needs the permission Security Admin too",
            ask: {
              on: "Insurance estimates are then also made for completed procedures with an earlier date. Changing or adding such a procedure can change what patients owe for visits that were settled long ago. Allow it?",
            },
          }),
          choice("ProcFeeUpdatePrompt", "Procedure fee update behavior", [
            "No prompt, don't change fee",
            "No prompt, always change fee",
            "Prompt, when patient portion changes",
            "Prompt, always",
          ]),
          onOff("ProcProvChangesClaimProcWithClaim", "Changing treating provider updates Claim Proc provider"),
        ],
      },
      {
        title: "Procedure Notes",
        rows: [
          onOff("ProcPromptForAutoNote", "Procedures Prompt For Auto Note"),
          onOff("SignatureAllowDigital", "Allow digital signatures"),
          onOff("ProcGroupNoteDoesAggregate", "When creating a Group Note, aggregate procedure notes"),
          onOff("ProcNoteConcurrencyMerge", "Procedure notes merge together when concurrency issues occur"),
          onOff("NotesProviderSignatureOnly", "Notes can only be signed by providers"),
          onOff(
            "ProcNoteSigsBlockedAutoNoteIncomplete",
            "Block procedure note signatures when there are uncompleted auto note prompts",
          ),
        ],
      },
      {
        title: "Chart Notes",
        rows: [
          onOff("GroupNoteShowSecondSignature", "Group notes: show a second signature box (co-signer)", {
            isOwn: true,
          }),
        ],
      },
    ],
  },
  {
    id: "imaging",
    name: "Imaging",
    title: "Imaging - General",
    groups: [
      {
        title: "Imports",
        rows: [
          def("ImageCategoryDefault", "Default Image Category", "ImageCats", { none: "None" }),
          def("VideoImageCategoryDefault", "Camera photo category", "ImageCats", { none: "None" }),
          {
            kind: "camera",
            name: "ImagingCameraButtonOpens",
            text: "Camera button opens",
            isOwn: true,
            without: "QuickPhotos",
          },
          way("Default and automatic import folders are in", "Data Paths"),
        ],
      },
      {
        title: "Functionality",
        rows: [
          onOff("PdfLaunchWindow", "PDF files always launch in a separate window"),
          onOff("ImagingOrderDescending", "Sort images by date descending"),
          onOff("ImagingAllowPdfJavascript", "Allow JavaScript when viewing PDFs", {
            hint: "For the Windows app. The web app never runs it.",
          }),
        ],
      },
      {
        title: "Default Measurement Scale",
        rows: [{ kind: "scale", name: "ImagingDefaultScaleValue", text: "Scale" }],
      },
      {
        title: "New Radiographs",
        hint: "The default pixel windowing, from 0 to 255: what is darker than the first is shown black, what is brighter than the second white.",
        rows: [
          number("ImageWindowingMin", "Black up to", 0, 255, {
            fault: (value, see) => darker(value, see.now("ImageWindowingMax")),
          }),
          number("ImageWindowingMax", "White from", 0, 255, {
            fault: (value, see) => darker(see.now("ImageWindowingMin"), value),
          }),
        ],
      },
    ],
  },
  {
    id: "manage",
    name: "Manage",
    title: "Manage - General",
    groups: [
      {
        title: "ERA",
        rows: [
          onOff("EraPrintOneClaimPerPage", "ERA prints one page per claim"),
          onOff("EraIncludeWOPercCoPay", "ERA posts write-offs for Category Percentage and Medicaid/Flat Copay"),
          onOff("EraAllowTotalPayments", "ERA allow total payments"),
          choice("EraAutoPostWriteOff", "Auto-processing posts write-offs on non-primary claims", [
            "Primary from ERA",
            "Always",
            "Primary from Plan",
          ]),
          choice("EraAutomationBehavior", "ERA Automation", [
            ["1", "Review All"],
            ["2", "Semi-automatic"],
            ["3", "Fully-automatic"],
          ]),
          def("EraChkPaymentType", "CHK payment type", "InsurancePaymentType", { none: "None" }),
          def("EraAchPaymentType", "ACH payment type", "InsurancePaymentType", { none: "None" }),
          def("EraFwtPaymentType", "FWT payment type", "InsurancePaymentType", { none: "None" }),
          def("EraDefaultPaymentType", "Default payment type", "InsurancePaymentType", { none: "None" }),
          words("EraNoAutoProcessCarcCodes", "Don't auto-process claims w/ these CARCs", {
            hint: "Claim Adjustment Reason Codes with commas, for example 97,16,B7. A code alone holds a claim back under any group code; CO-97 only that pair. Adjustments of $0.00 never do.",
            fault: reasonFault,
          }),
          onOff("EraAutoProcessSplitByCarcCodes", "Auto split ERAs with CARC denial codes listed above", {
            why: (see) => (see.now("EraNoAutoProcessCarcCodes").trim() ? undefined : "No codes are listed above."),
          }),
        ],
      },
      {
        title: "Claims",
        rows: [
          onOff("ClaimsSendWindowValidatesOnLoad", "Claims Send window validate on load (can cause slowness)"),
          number("ClaimPaymentNoShowZeroDate", "Show $0 claim payments in Batch Ins for number days", 1, 50_000, {
            add: 1,
            blank: "-1",
          }),
          onOff("ClaimPaymentBatchOnly", "Finalize claim payments in Batch Insurance window only"),
        ],
      },
      {
        title: "Prescriptions",
        rows: [
          onOff(
            "RxHideProvsWithoutDEA",
            "Hide providers without DEA number from making (non-electronic) prescriptions",
          ),
        ],
      },
      { title: "Deposits", rows: [onOff("ShowAutoDeposit", "Insurance payments create auto deposit")] },
      {
        title: "Schedules and time",
        rows: [
          onOff("ScheduleProvEmpSelectAll", "Automatically select all providers/employees when loading schedules"),
          way("Overtime week, paid breaks, local time and ADP export of time cards are in", "Time Cards"),
        ],
      },
    ],
  },
  {
    id: "manage-billing-statements",
    name: "Billing Statements",
    title: "Manage - Billing Statements",
    isPart: true,
    groups: [
      {
        title: "Statements",
        rows: [
          onOff("StatementShowReturnAddress", "Show return address"),
          onOff("StatementShowNotes", "Show notes for payments"),
          onOff("StatementShowAdjNotes", "Show notes for adjustments"),
          onOff("StatementShowProcBreakdown", "Show procedure breakdown"),
          choice("StatementAccountsUseChartNumber", "E-statement account numbers", ["PatNum", "ChartNumber"]),
          number("StatementsCalcDueDate", "Days to calculate due date", 0, 255, { blank: "-1" }),
          number("PayPlansBillInAdvanceDays", "Days in advance to bill payment plan amounts due", 0, 255),
        ],
      },
      {
        title: "Billing",
        rows: [
          onOff("IntermingleFamilyDefault", "Account Module statements default to intermingled mode"),
          number("BillingElectBatchMax", "Max number of statements per batch", 0, 255, { hint: "0 for no limit" }),
          onOff("PrintStatementsAlphabetically", "Print statements alphabetically", clinics),
        ],
      },
    ],
  },
  {
    id: "ortho",
    name: "Ortho",
    title: "Ortho",
    groups: [
      {
        title: "Ortho",
        rows: [
          onOff("OrthoShowInChart", "Show Ortho button and tab in Chart Module"),
          onOff("OrthoEnabled", "Show Auto Ortho in Account Module"),
          onOff("OrthoCaseInfoInOrthoChart", "Show Auto Ortho information in the Ortho Chart"),
          onOff("OrthoClaimMarkAsOrtho", "Mark claims as Ortho if they have Ortho procedures"),
          onOff("OrthoClaimUseDatePlacement", "Use the first ortho procedure date as Date of Placement"),
          onOff("OrthoDebondProcCompletedSetsMonthsTreat", "Completing Debond procedure overrides months treatment"),
          number("OrthoDefaultMonthsTreat", "Default months treatment", 0, 255),
          onOff("ApptModuleShowOrthoChartItem", "Show Ortho Chart in appointment options"),
          codes("OrthoAutoProcCodeNum", "Default Ortho Auto Proc", { isOne: true, byNumber: true }),
          onOff("OrthoInsPayConsolidated", "Consolidate Ortho Insurance Payments"),
          onOff("OrthoChartLoggingOn", "Turn on Logging (only use if instructed)"),
          way("Patient Clone is turned on or off in", "Show Features"),
        ],
      },
      {
        title: "Ortho Placement Procedures",
        rows: [
          codes("OrthoPlacementProcsList", "Current Procedures to Consider for Patients' Date Placement", {
            byNumber: true,
          }),
        ],
      },
      {
        title: "Ortho Case Procedures",
        rows: [
          codes("OrthoBandingCodes", "Banding Codes", { anyCode: true }),
          codes("OrthoVisitCodes", "Visit Codes", { anyCode: true }),
          codes("OrthoDebondCodes", "Debond Codes", { anyCode: true }),
        ],
      },
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    title: "Enterprise - General",
    isShown: isEnterprise,
    groups: [
      {
        title: "Patient Select",
        rows: [
          number(
            "PatientSelectSearchMinChars",
            "The number of characters entered into the search fields before filling the grid",
            1,
            10,
          ),
          number(
            "PatientSelectSearchPauseMs",
            "Wait time in milliseconds after a character is entered before grid is filled",
            1,
            10_000,
          ),
          onOff("PatientSelectSearchWithEmptyParams", "Search and fill grid with all empty search fields", {
            off: "2",
          }),
          onOff("EnterpriseExactMatchPhone", "Only match patients by exact phone number"),
          number("EnterpriseExactMatchPhoneNumDigits", "# of digits", 1, 25, {
            why: isOff("EnterpriseExactMatchPhone", "Phone numbers aren't matched exactly."),
          }),
        ],
      },
      {
        title: "Other",
        rows: [
          onOff("EnableEmailAddressAutoComplete", "Enable email address auto-complete"),
          onOff("EnterpriseCommlogOmitDefaults", "Commlog fields blank by default"),
          way("Super Families, Patient Clone and Fee Schedule Groups are in", "Show Features"),
          way("A separate reporting server is in", "Reports"),
        ],
      },
    ],
  },
  {
    id: "enterprise-account",
    name: "Account",
    title: "Enterprise - Account",
    isPart: true,
    isShown: isEnterprise,
    groups: [
      {
        title: "Account",
        rows: [
          onOff("AgingCalculateOnBatchClaimReceipt", "Aging calculated on receipt of batch claim payments"),
          way("Allocation of paysplits and adjustments, hiding paysplits is in", "Allocations"),
          way("When claim reports are received is in", "Clearinghouses"),
        ],
      },
    ],
  },
  {
    id: "enterprise-appointments",
    name: "Appointments",
    title: "Enterprise - Appointments",
    isPart: true,
    isShown: isEnterprise,
    groups: [
      {
        title: "Appointments",
        rows: [
          onOff("EnterpriseApptList", "Enterprise Appointment Lists"),
          onOff(
            "EnterpriseNoneApptViewDefaultDisabled",
            "Do not include 'None' Appointment View when other views are available",
          ),
          onOff("EnterpriseHygProcUsePriProvFee", "Hygiene procedures use primary provider PPO fee"),
        ],
      },
    ],
  },
  {
    id: "enterprise-manage",
    name: "Manage",
    title: "Enterprise - Manage",
    isPart: true,
    isShown: isEnterprise,
    groups: [
      {
        title: "ERAs",
        rows: [
          onOff("EraRefreshOnLoad", "ERA 835s window refresh data on load"),
          onOff("EraStrictClaimMatching", "ERA 835s use strict claim date matching"),
          onOff("EraShowStatusAndClinic", "ERA 835s window show status and clinic information"),
          way("Manual refresh of the task lists is in", "Tasks"),
        ],
      },
    ],
  },
];

/** Global Security Settings (FormGlobalSecurity.cs), made and saved like a page of Preferences. */
export const securityPage: Page = {
  id: "global-security",
  name: "Global Security Settings",
  title: "Global Security Settings",
  groups: [
    {
      title: "Signing in and off",
      rows: [
        number("SecurityLogOffAfterMinutes", "Automatic logoff time in minutes (0 to disable)", 0, much),
        onOff("SecurityLogOffAllowUserOverride", "Allow user override for automatic logoff"),
        onOff("SecurityLogOffWithWindows", "Log off user on Windows lock"),
        onOff("UserNameManualEntry", "Manually enter log on credentials", {
          hint: "Off: the names are shown to choose from",
        }),
        onOff("SecurityBadgesRequirePassword", "When logging in with a badge, require a password"),
        onOff("PatientMaintainedOnUserChange", "Maintain selected patient when changing users", clinics),
      ],
    },
    {
      title: "Time cards",
      rows: [
        onOff("TimecardSecurityEnabled", "Time card security enabled", {
          also: (isOn) => (isOn ? {} : { TimecardUsersDontEditOwnCard: "0", TimecardUsersCantEditPastPayPeriods: "0" }),
        }),
        onOff("TimecardUsersDontEditOwnCard", "Users cannot edit their own time card", {
          why: isOff("TimecardSecurityEnabled", "Time card security is off."),
          // One of the two, or none.
          also: (isOn) => (isOn ? { TimecardUsersCantEditPastPayPeriods: "0" } : {}),
        }),
        onOff(
          "TimecardUsersCantEditPastPayPeriods",
          "Users cannot edit their own time card except current pay period",
          {
            why: isOff("TimecardSecurityEnabled", "Time card security is off."),
            also: (isOn) => (isOn ? { TimecardUsersDontEditOwnCard: "0" } : {}),
          },
        ),
      ],
    },
    {
      title: "Others",
      rows: [
        { kind: "group", name: "DefaultUserGroup", text: "Default User Group" },
        onOff("AuditTrailPatientSelected", "Log each patient selection in the Audit Trail", { isOwn: true }),
        onOff("BackupReminderLastDateRun", "Disable monthly backup reminder", {
          on: "9999-11-30",
          off: "",
          ask: {
            on: "The program then no longer reminds anyone each month to make a backup, on any computer. Without a backup, everything since the last one is lost when the server fails. Turn the reminder off?",
          },
        }),
      ],
    },
    {
      title: "Domain Login",
      hint: "A wrong path would keep everybody out, so these are changed in the Windows app, which asks the domain first.",
      rows: [
        onOff("DomainLoginEnabled", "Domain Login Enabled", { why: () => "Changed in the Windows app" }),
        words("DomainLoginPath", "Domain Path", { why: () => "Changed in the Windows app" }),
        onOff("DomainLoginForSigBoxes", "Offer domain login in signature boxes' Change User", { without: "1" }),
      ],
    },
  ],
};

export const pages: readonly Page[] = all;
export const addressOfPage = ({ id }: { id: string }): string => `/setup/preferences/${id}`;

/** What is saved with the languages when theirs is gone. */
export const noLanguage = "LanguagesIndicateNone";
