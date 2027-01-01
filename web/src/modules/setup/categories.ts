// SPDX-License-Identifier: AGPL-3.0-or-later
// The categories of Definitions with the words of the Windows app about each (DefL.cs): what its value means, whether it has a color, and
// whether its rows can be hidden or deleted.
import type { Schemas } from "../../api/types";

/** What stands in `ItemValue`. `order`: the page shows the row's place instead. */
export type ValueKind =
  "text" | "short" | "codes" | "codesWithTeeth" | "choice" | "days" | "flags" | "parent" | "order";

export interface Category {
  category: Schemas["DefCat"];
  name: string;
  help: string;
  /** The head of the value's column; without it there is none. */
  value?: string;
  kind?: ValueKind;
  /** Rows that belong to the program: only their color changes. */
  isFixed?: true;
  hasColor?: true;
  mayHaveNoColor?: true;
  isNeverHidden?: true;
  mayDelete?: true;
  /** One has to stay that isn't hidden. */
  needsOne?: true;
}

export const categories: readonly Category[] = [
  {
    category: "AccountColors",
    name: "Account Colors",
    help: "Changes the color of text for different types of entries in Account Module",
    isFixed: true,
    hasColor: true,
  },
  {
    category: "AccountQuickCharge",
    name: "Account Procs Quick Add",
    help: "Account Proc Quick Add items. Each entry can be a series of procedure codes separated by commas (e.g. D0180,D1101,D8220). Used in the account module to quickly charge patients for items.",
    value: "Procedure Codes",
    kind: "codes",
    mayDelete: true,
  },
  {
    category: "AdjTypes",
    name: "Adj Types",
    help: "Plus increases the patient balance. Minus decreases it. Dp means discount plan. Not allowed to change value after creating new type since changes affect all patient accounts.",
    value: "+, -, or dp",
    kind: "choice",
    needsOne: true,
  },
  {
    category: "AppointmentColors",
    name: "Appointment Colors",
    help: "Changes colors of background in Appointments Module, and colors for completed appointments.",
    isFixed: true,
    hasColor: true,
  },
  {
    category: "ApptConfirmed",
    name: "Appt Confirmed",
    help: "Color shows on each appointment if Appointment View is set to show ConfirmedColor.",
    value: "Abbrev",
    kind: "text",
    hasColor: true,
    needsOne: true,
  },
  {
    category: "ApptProcsQuickAdd",
    name: "Appt Procs Quick Add",
    help: "These are the procedures that you can quickly add to the treatment plan from within the appointment editing window. Multiple procedures may be separated by commas with no spaces. They generally will not require a tooth number, but a single tooth number is allowed. Example: D1111#8. These definitions may be freely edited without affecting any patient records.",
    value: "Procedure Codes",
    kind: "codesWithTeeth",
    needsOne: true,
  },
  {
    category: "AutoDeposit",
    name: "Auto Deposit Account",
    help: "",
    value: "Account Number",
    kind: "text",
    mayDelete: true,
  },
  {
    category: "AutoNoteCats",
    name: "Auto Note Categories",
    help: "Each category can have a parent so that categories can be nested. Leave the Parent Category blank for categories at the root level. The order set here will only affect the order within the assigned Parent Category.",
    value: "Parent Category",
    kind: "parent",
    isNeverHidden: true,
    mayDelete: true,
  },
  {
    category: "BillingTypes",
    name: "Billing Types",
    help: "E=Email bill, C=Collection, CE=Collection Excluded. It is recommended to use as few billing types as possible. They can be useful when running reports to separate delinquent accounts, but can cause 'forgotten accounts' if used without good office procedures. Changes affect all patients.",
    value: "E, C, or CE",
    kind: "choice",
    needsOne: true,
  },
  {
    category: "BlockoutTypes",
    name: "Blockout Types",
    help: "Blockout types are used in the appointments module.",
    value: "Flags",
    kind: "flags",
    hasColor: true,
    needsOne: true,
  },
  {
    category: "CarrierGroupNames",
    name: "Carrier Group Names",
    help: "These are group names for Carriers.",
  },
  {
    category: "CertificationCategories",
    name: "Certification Categories",
    help: "Categories for employee certifications.",
  },
  {
    category: "ChartGraphicColors",
    name: "Chart Graphic Colors",
    help: "These colors will be used on the graphical tooth chart to draw restorations.",
    isFixed: true,
    hasColor: true,
  },
  {
    category: "ClaimCustomTracking",
    name: "Claim Custom Tracking",
    help: "Some offices may set up claim tracking statuses such as 'review', 'hold', 'riskmanage', etc.\nSet the value of 'Days Suppressed' to the number of days the claim will be suppressed from the Outstanding Claims Report when the status is changed to the selected status.",
    value: "Days Suppressed",
    kind: "days",
    mayDelete: true,
    needsOne: true,
  },
  {
    category: "ClaimErrorCode",
    name: "Claim Error Code",
    help: "Used to track error codes when entering claim custom statuses.",
    value: "Description",
    kind: "text",
    isNeverHidden: true,
    mayDelete: true,
  },
  {
    category: "ClaimPaymentGroups",
    name: "Claim Payment Groups",
    help: "Used to group claim payments in the daily payments report.",
    needsOne: true,
  },
  {
    category: "ClaimPaymentTracking",
    name: "Claim Payment Tracking",
    help: "EOB adjudication method codes to be used for insurance payments. Last entry cannot be hidden.",
    needsOne: true,
  },
  {
    category: "ClinicSpecialty",
    name: "Clinic Specialties",
    help: "You can add as many specialties as you want. Changes affect all current records.",
  },
  {
    category: "CommLogReferralTypes",
    name: "Commlog Referral Types",
    help: "Types of the commlog entries made for a referral source in the Edit Referral window, like Commlog Types for patient commlogs. A new entry starts with the first type in the list that is not hidden. Changes affect all current referral commlog entries. Types can be hidden but not deleted.",
    hasColor: true,
    mayHaveNoColor: true,
  },
  {
    category: "CommLogTypes",
    name: "Commlog Types",
    help: "Changes affect all current commlog entries. Optionally set Usage to one of the following: APPT, FIN, RECALL, MISC, TEXT, REACT, FHIR. Only one of each. This helps automate new entries.",
    value: "Usage",
    kind: "choice",
    hasColor: true,
    mayHaveNoColor: true,
    needsOne: true,
  },
  {
    category: "ContactCategories",
    name: "Contact Categories",
    help: "You can add as many categories as you want. Changes affect all current contact records.",
    needsOne: true,
  },
  {
    category: "Diagnosis",
    name: "Diagnosis Types",
    help: "The diagnosis list is shown when entering a procedure. Ones that are less used should go lower on the list. The abbreviation is shown in the progress notes. BE VERY CAREFUL. Changes affect all patients.",
    value: "1 or 2 letter abbreviation",
    kind: "text",
    needsOne: true,
  },
  {
    category: "EmployeeTitles",
    name: "Employee Titles",
    help: "Job titles that can be assigned to employees in Edit Employee. A title that an employee uses can be hidden but not deleted.",
    mayDelete: true,
  },
  {
    category: "FeeColors",
    name: "Fee Colors",
    help: "These are the colors associated to fee types.",
    isFixed: true,
    hasColor: true,
    isNeverHidden: true,
  },
  {
    category: "ImageCats",
    name: "Image Categories",
    help: "These are the categories that will be available in the image and chart modules. If you hide a category, nothing new can be filed in it. Images already in it stay in each patient's list, under its name marked as hidden. Multiple categories can be set to show in the Chart module, but only one category should be set for patient pictures, statements, and tooth charts. Selecting multiple categories for treatment plans will save the treatment plan in each category. Affects all patient records.",
    value: "Usage",
    kind: "flags",
    needsOne: true,
  },
  {
    category: "InsuranceFilingCodeGroup",
    name: "Insurance Filing Code Group",
    help: "",
    needsOne: true,
  },
  {
    category: "InsurancePaymentType",
    name: "Insurance Payment Types",
    help: "These are claim payment types for insurance payments attached to claims.",
    value: "N=Not selected for deposit",
    kind: "choice",
    mayDelete: true,
  },
  {
    category: "InsuranceVerificationStatus",
    name: "Insurance Verification Status",
    help: "These are statuses for the insurance verification list.",
  },
  {
    category: "LetterMergeCats",
    name: "Letter Merge Cats",
    help: "Categories for Letter Merge. You can safely make any changes you want.",
    needsOne: true,
  },
  {
    category: "MiscColors",
    name: "Misc Colors",
    help: "",
    isFixed: true,
    hasColor: true,
    mayHaveNoColor: true,
  },
  {
    category: "OperatoryTypes",
    name: "Operatory Types",
    help: "Types for the Operatory. This value is not normally used.",
    mayDelete: true,
  },
  {
    category: "PayPlanCategories",
    name: "Payment Plan Categories",
    help: "Assign payment plans to different categories",
  },
  {
    category: "PaymentTypes",
    name: "Payment Types",
    help: "Types of payments that patients might make. Any changes will affect all patients.",
    value: "N=Not selected for deposit",
    kind: "choice",
    needsOne: true,
  },
  {
    category: "PaySplitUnearnedType",
    name: "PaySplit Unearned Types",
    help: "Typically used when a payment is posted to an account with a credit or no balance. Any changes will affect all patients.",
    value: "Do Not Show on Account",
    kind: "choice",
    needsOne: true,
  },
  {
    category: "ProcButtonCats",
    name: "Proc Button Categories",
    help: "These are similar to the procedure code categories, but are only used for organizing and grouping the procedure buttons in the Chart module.",
    needsOne: true,
  },
  {
    category: "ProcCodeCats",
    name: "Proc Code Categories",
    help: "These are the categories for organizing procedure codes. They do not have to follow ADA categories. There is no relationship to insurance categories which are setup in the Ins Categories section. Does not affect any patient records.",
    needsOne: true,
  },
  {
    category: "ProgNoteColors",
    name: "Prog Notes Colors",
    help: "Changes color of text for different types of entries in the Chart Module Progress Notes.",
    isFixed: true,
    hasColor: true,
  },
  {
    category: "Prognosis",
    name: "Prognosis",
    help: "",
    needsOne: true,
  },
  {
    category: "ProviderSpecialties",
    name: "Provider Specialties",
    help: "Provider specialties cannot be deleted. Changes to provider specialties could affect e-claims.",
    needsOne: true,
  },
  {
    category: "RecallUnschedStatus",
    name: "Recall/Unsched Status",
    help: "Recall/Unsched Status. Abbreviation must be 7 characters or less. Changes affect all patients.",
    value: "Abbreviation",
    kind: "short",
    needsOne: true,
  },
  {
    category: "Regions",
    name: "Regions",
    help: "The region identifying the clinic it is assigned to.",
    isNeverHidden: true,
  },
  {
    category: "SupplyCats",
    name: "Supply Categories",
    help: "The categories for inventory supplies.",
    isNeverHidden: true,
    mayDelete: true,
  },
  {
    category: "TaskCategories",
    name: "Task Categories",
    help: "Categories that can be assigned to tasks. They show in the Task window and in task lists when Show task category is turned on in Tasks Preferences. A category's color shades its cell in task lists. Changes affect all tasks where the definition is used.",
    hasColor: true,
    mayHaveNoColor: true,
    mayDelete: true,
  },
  {
    category: "TaskPriorities",
    name: "Task Priorities",
    help: "Priorities available for selection within the task edit window. Task lists are sorted using the order of these priorities. They can have any description and color. At least one priority should be Default (D). If more than one priority is flagged as the default, the last default in the list will be used. If no default is set, the last priority will be used. Use (R) to indicate the initial reminder task priority to use when creating reminder tasks. Changes affect all tasks where the definition is used.",
    value: "D = Default, R = Reminder",
    kind: "choice",
    hasColor: true,
    needsOne: true,
  },
  {
    category: "TimeCardAdjTypes",
    name: "Time Card Adj Types",
    help: "These are PTO Adjustments Types used for tracking on employee time cards and ADP export.",
  },
  {
    category: "TxPriorities",
    name: "Treat Plan Priorities",
    help: "Displayed order should match order of priority of treatment. They are used in Treatment Plan and Chart modules. They can be simple numbers or descriptive abbreviations 7 letters or less. Changes affect all procedures where the definition is used. 'Internal Priority' does not show, but is used for list order and for automated selection of which procedures are next in a planned appointment.",
    value: "Internal Priority",
    kind: "order",
    hasColor: true,
    needsOne: true,
  },
];
