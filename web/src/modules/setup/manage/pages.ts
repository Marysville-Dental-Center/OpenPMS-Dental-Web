// SPDX-License-Identifier: AGPL-3.0-or-later
// The choices of Time Cards, Tasks, Inventory, Report Setup, E-mail and Show Features (FormTimeCardSetup.cs, FormTaskPreferences.cs,
// FormInventorySetup.cs, FormReportSetup.cs, FormEmailAddresses.cs, FormShowFeatures.cs), as pages of settings like those of Preferences.
import { choice, codes, def, number, onOff, type Page, type Row, type See, words } from "../preferences/rows";

const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const timeCardsPage: Page = {
  id: "time-cards",
  name: "Time Cards",
  title: "Time Card Setup",
  groups: [
    {
      title: "Options",
      rows: [
        choice("TimeCardOvertimeFirstDayOfWeek", "Time Card first day of week for overtime", days, { without: "0" }),
        onOff("TimeCardsUseDecimalInsteadOfColon", "Use decimal format rather than colon format"),
        onOff("TimeCardShowSeconds", "Use seconds on time card when using colon format"),
        onOff("LocalTimeOverridesServerTime", "Time Cards use local time"),
        onOff("ClockEventAllowBreak", "Allow paid 30 minute breaks", {
          without: "1",
          hint: "Before you change this, clock everyone out and make the time card adjustments. On: up to 30 minutes of break count as paid, and unpaid breaks are clocked as Lunch. Off: every break is unpaid",
        }),
        onOff("TimeCardsMakesAdjustmentsForOverBreaks", "Calc Daily makes adjustments if breaks over 30 minutes"),
      ],
    },
    {
      title: "ADP",
      rows: [
        words("ADPCompanyCode", "ADP Company Code", {
          letters: 6,
          maxLength: 3,
          fault: (value) =>
            value === "" || /^[a-z0-9]{2,3}$/i.test(value)
              ? null
              : "ADP Company Code must be two or three alpha-numeric characters.",
        }),
        words("ADPRunIID", "ADPRunIID", { letters: 12 }),
        onOff("TimeCardADPExportIncludesName", "ADP export includes employee name"),
      ],
    },
  ],
};

export const tasksPage: Page = {
  id: "tasks",
  name: "Tasks",
  title: "Tasks Preferences",
  groups: [
    {
      title: "Global Settings",
      rows: [
        onOff("TasksUseRepeating", "Show legacy repeating tasks"),
        onOff("TaskListAlwaysShowsAtBottom", "Always show task list", {
          hint: "In the Windows app. Here each person chooses it in My settings",
        }),
        onOff("TasksNewTrackedByUser", "New/Viewed status tracked by individual user"),
        onOff("TasksShowOpenTickets", "Show open tasks for user"),
        onOff("TaskSortApptDateTime", "Default to sorting appointment type task lists by AptDateTime"),
        onOff("TasksForApptAllowMultiple", "Allow multiple Tasks attached to one Appointment", { without: "1" }),
        onOff("TaskCategoryShow", "Show task category"),
        onOff("EnterpriseManualRefreshMainTaskLists", "Tasks, 'Main' and 'Reminders' tabs require manual refresh", {
          hint: "In the Windows app",
        }),
        def("TaskAttachmentCategory", "Image category folder for attachments", "ImageCats", {
          none: "none",
          only: ({ ItemValue }) => ItemValue.includes("Y"),
        }),
        choice(
          "TasksGlobalFilterType",
          "Default Filter for Tasks in Lists",
          [
            ["0", "Disabled"],
            ["2", "None"],
            ["3", "Clinic"],
            ["4", "Region"],
          ],
          {
            without: "0",
            fault: (value, { hasClinics }) =>
              hasClinics || (value !== "3" && value !== "4") ? null : "This one needs clinics, which are turned off.",
          },
        ),
      ],
    },
  ],
};

export const inventoryPage: Page = {
  id: "inventory",
  name: "Inventory",
  title: "Inventory Setup",
  groups: [
    {
      title: "Stock",
      rows: [
        onOff("InventoryTrackingEnabled", "Inventory tracking is on", {
          isOwn: true,
          without: "0",
          hint: "When a procedure whose code has default materials is completed, one is asked which materials were used, and what is confirmed is taken from stock. Turned on for the first time, groups with Supplier Edit may also adjust stock",
        }),
        number("InventoryExpiryAlertDays", "Expiring alert, days before the expiry date", 0, 3650, {
          isOwn: true,
          without: "30",
          hint: "0 turns it off",
        }),
      ],
    },
  ],
};

const withClinics = ({ hasClinics }: See) => hasClinics;
export const reportsPage: Page = {
  id: "reports",
  name: "Reports",
  title: "Report Setup",
  groups: [
    {
      title: "Production and Income",
      rows: [
        choice(
          "ReportsPPOwriteoffDefaultToProcDate",
          "Default selected date for PPO write-offs",
          ["Insurance Pay Date", "Procedure Date", "Initial Claim Date/Ins Pay Date"],
          { without: "0" },
        ),
        onOff("ReportPandIschedProdSubtractsWO", "Monthly P&I scheduled production subtracts PPO write-offs"),
        onOff("ReportPandIhasClinicInfo", "Default to showing clinic info on Daily P&I report", {
          isShown: withClinics,
        }),
        onOff("ReportPandIhasClinicBreakdown", "Default to showing clinic breakdown on P&I reports", {
          without: "1",
          isShown: withClinics,
        }),
        onOff("ProviderPayrollAllowToday", "Allow using today's date in Provider Payroll report", { without: "1" }),
        onOff(
          "NetProdDetailUseSnapshotToday",
          "Calculate write-offs by claim snapshot for today's date in Net Production Detail report",
          { without: "1" },
        ),
      ],
    },
    {
      title: "Incomplete Procedure Notes",
      rows: [
        onOff("ReportsIncompleteProcsNoNotes", "Include procedures without a note"),
        onOff("ReportsIncompleteProcsAllNoNotes", "Include all procedures with no notes", { isOwn: true }),
        onOff("ReportsIncompleteProcsUnsigned", "Include procedures with a note that is unsigned"),
        codes("ReportsIncompleteProcsExcludeCodes", "Excluded Codes", { without: "D9986,D9987", anyCode: true }),
      ],
    },
    {
      title: "All reports",
      rows: [
        onOff("ReportsShowPatNum", "Show PatNum: Aging, OutstandingIns, ProcsNotBilled"),
        onOff("ReportsWrapColumns", "Wrap columns when printing"),
        onOff("ReportsShowHistory", "Show a verbose history when previewing reports", { hint: "In the Windows app" }),
      ],
    },
    {
      title: "Single reports",
      rows: [
        onOff(
          "TreatFinderProcsAllGeneral",
          "Treatment Finder: assume all procedures are in the General benefit category",
          { without: "1" },
        ),
        onOff("OutstandingInsReportDateFilterTab", "Outstanding Insurance: begin with the 'Date Range' tab"),
        onOff("ReportsDoShowHiddenTPPrepayments", "Payments: include hidden treatment planned prepayments"),
        onOff("UserQueryDefaultRaw", "User Query: begin with the 'Raw' format"),
      ],
    },
  ],
};

export const emailPage: Page = {
  id: "email",
  name: "E-mail",
  title: "Email Addresses",
  groups: [
    {
      title: "For all addresses",
      rows: [
        number("EmailInboxCheckInterval", "The server checks the inboxes every so many minutes", 1, 60, {
          without: "5",
        }),
        onOff("EmailDisclaimerIsOn", "Include Opt-Out Statement", { without: "1" }),
      ],
    },
  ],
};

/** The box is on where the setting hides nothing. */
const shows = (name: string, text: string, more: Parameters<typeof onOff>[2] = {}): Row =>
  onOff(name, text, { on: "0", off: "1", ...more });

export const featuresPage: Page = {
  id: "show-features",
  name: "Show Features",
  title: "Show Features",
  groups: [
    {
      title: "General",
      rows: [
        shows("EasyHideClinical", "Clinical (computers in operatories)", { without: "0" }),
        onOff("EasyBasicModules", "Basic Modules Only"),
        shows("EasyNoClinics", "Clinics (multiple office locations)", {
          hint: "It needs the permission Security Admin too",
          ask: {
            on: "Turning clinics on changes the whole program on every computer: schedules, reports, fees, setup windows and what each user can see are then by clinic, and everything entered so far belongs to no clinic until it is assigned to one.",
            off: "Turning clinics off changes the whole program on every computer: the clinics, and the settings, schedules and user limits made for each of them, are no longer used.",
          },
        }),
        onOff("ShowFeatureReactivations", "Reactivation List"),
      ],
    },
    {
      title: "Insurance",
      rows: [
        shows("EasyHideInsurance", "Use Insurance", { without: "0" }),
        onOff("ShowFeatureMedicalInsurance", "Medical Insurance"),
        shows("EasyHideCapitation", "Capitation"),
        shows("EasyHideMedicaid", "Medicaid"),
        onOff("EraShowControlIdFilter", "ERA Control ID Filter"),
      ],
    },
    {
      title: "Family Module",
      rows: [
        onOff("ShowFeatureSuperfamilies", "Super Families"),
        onOff("ShowFeaturePatientClone", "Patient Clone"),
        onOff("ShowFeatureGoogleMaps", "Google Maps in Edit Patient", { without: "1" }),
      ],
    },
    {
      title: "Charge Tools",
      rows: [
        shows("EasyHideRepeatCharges", "Repeating Charges"),
        choice("ShowFeatureLateCharges", "For balances that are overdue", ["Billing/Finance Charges", "Late Charges"], {
          without: "0",
        }),
      ],
    },
    {
      title: "Enterprise",
      rows: [onOff("ShowFeatureEnterprise", "Enterprise Setup"), onOff("ShowFeeSchedGroups", "Fee Schedule Groups")],
    },
    {
      title: "Special Use Only",
      rows: [
        shows("EasyHidePublicHealth", "Public Health"),
        shows("EasyHideDentalSchools", "Dental Schools"),
        shows("EasyHideHospitals", "Hospitals"),
        onOff("ShowFeatureEhr", "EHR", {
          ask: {
            on: "Turning EHR on changes how prescriptions, patient race, required fields and the Chart work, and it shows the EHR tools. This program is not certified EHR technology. Its measures cannot be used to attest or submit to any program.",
          },
        }),
      ],
    },
  ],
};

/** What the nightly check of insurance does with what the payers answer. */
export const insVerifyPage: Page = {
  id: "ins-verify",
  name: "Scheduled Processes",
  title: "Ins Verify Batch Preferences",
  groups: [
    {
      title: "Ins Verify Batch Preferences",
      rows: [
        onOff("InsBatchVerifyCreateAdjustments", "Create Adjustments"),
        onOff("InsBatchVerifyCheckDeductible", "Check Deductible"),
        onOff("InsBatchVerifyCheckAnnualMax", "Check Annual Max"),
        onOff("InsBatchVerifyChangeInsHist", "Change Ins History"),
        onOff("InsBatchVerifyChangeEffectiveDates", "Change Effective Dates"),
      ],
    },
  ],
};

const folder = (name: string, text: string, hint?: string): Row =>
  words(name, text, { isLong: true, lines: 1, ...(hint && { hint }) });
export const pathsPage: Page = {
  id: "data-paths",
  name: "Data Paths",
  title: "Data Paths",
  groups: [
    {
      title: "Folders of the Windows app",
      hint: "The web app gives files to the browser instead.",
      rows: [
        folder("ExportPath", "Export Path"),
        folder("LetterMergePath", "Letter Merge Path"),
        folder("ClaimAttachExportPath", "Claim attachment export path"),
        folder("DefaultImageImportFolder", "Default import folder"),
        folder("AutoImportFolder", "Default folder for automatic import"),
      ],
    },
  ],
};

/** With the entry of Setup that they belong to, for the search. */
export const managePages: readonly { page: Page; where: string; address: string }[] = [
  { page: timeCardsPage, where: "Setup > Manage > Time Cards", address: "/setup/manage/time-cards" },
  { page: tasksPage, where: "Setup > Manage > Tasks", address: "/setup/manage/tasks" },
  { page: inventoryPage, where: "Setup > Manage > Inventory", address: "/setup/manage/inventory" },
  { page: reportsPage, where: "Setup > Manage > Reports", address: "/setup/manage/reports?view=misc" },
  { page: emailPage, where: "Setup > Manage > E-mail", address: "/setup/manage/e-mail" },
  { page: featuresPage, where: "Setup > Advanced Setup > Show Features", address: "/setup/advanced/show-features" },
  {
    page: insVerifyPage,
    where: "Setup > Advanced Setup > Scheduled Processes",
    address: "/setup/advanced/scheduled-processes",
  },
  { page: pathsPage, where: "Setup > Advanced Setup > Data Paths", address: "/setup/advanced/data-paths" },
];
