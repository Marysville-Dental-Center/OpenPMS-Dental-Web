// SPDX-License-Identifier: AGPL-3.0-or-later
// What an address opens: the report of the API, its name, and what the entry of the menu has chosen already.
import { addDays, type Day, weekday } from "../../ui/dates";
import { periods, type Range } from "./period";

export interface Opening {
  /** Its name in the API. */
  report: string;
  title: string;
  /** The days of the entry itself, which no period from elsewhere changes. */
  days?: (today: Day) => Range;
  options?: Readonly<Record<string, unknown>>;
  /** The choices belong to the entry: whoever has the right for it alone may make no others. */
  isFixed?: boolean;
  /** It has a range of days, but not the one of the page of all reports: birthdays of next month. */
  keepsOwnDays?: boolean;
}

const named = (name: string) => periods.find((one) => one.name === name)?.range;
const fixed = (title: string, View: string, days: Opening["days"]): Opening => ({
  report: "ProductionIncome",
  title: `Production and Income: ${title}`,
  options: { View },
  isFixed: true,
  ...(days && { days }),
});
/** On a Monday the last working day was Friday. */
const yesterday = (today: Day): Range => {
  const day = addDays(today, weekday(today) === 1 ? -3 : -1);
  return { from: day, to: day };
};

export const openings: Readonly<Record<string, Opening>> = {
  today: fixed("Today", "Daily", named("Today")),
  yesterday: fixed("Yesterday", "Daily", yesterday),
  "this-month": fixed("This Month", "Monthly", named("This month")),
  "last-month": fixed("Last Month", "Monthly", named("Last month")),
  "this-year": fixed("This Year", "Annual", named("This year")),
  "production-and-income": { report: "ProductionIncome", title: "Production and Income" },
  "monthly-production-goal": { report: "MonthlyProductionGoal", title: "Monthly Production Goal" },
  "provider-payroll-summary": { report: "ProviderPayroll", title: "Provider Payroll Summary" },
  "provider-payroll-detailed": {
    report: "ProviderPayroll",
    title: "Provider Payroll Detailed",
    options: { IsDetailed: true },
  },
  adjustments: { report: "Adjustments", title: "Daily Adjustments" },
  payments: { report: "Payments", title: "Daily Payments" },
  procedures: { report: "Procedures", title: "Procedures" },
  "production-by-procedure": { report: "ProductionByProcedure", title: "Production by Procedure" },
  "write-offs": { report: "Writeoffs", title: "Daily Write-offs" },
  "incomplete-procedure-notes": { report: "IncompleteProcNotes", title: "Incomplete Procedure Notes" },
  "net-production-detail-daily": { report: "NetProductionDetail", title: "Net Production Detail Daily" },
  "unfinalized-insurance-payments": { report: "UnfinalizedInsPay", title: "Unfinalized Insurance Payments" },
  "patient-portion-uncollected": { report: "PatPortionUncollected", title: "Patient Portion Uncollected" },
  aging: { report: "AgingAR", title: "Aging of Accounts Receivable" },
  "claims-not-sent": { report: "ClaimsNotSent", title: "Claims Not Sent" },
  "capitation-utilization": { report: "Capitation", title: "Capitation Utilization" },
  "finance-charge-report": { report: "FinanceCharge", title: "Finance Charge Report" },
  "outstanding-insurance-claims": { report: "OutstandingInsClaims", title: "Outstanding Insurance Claims" },
  "procedures-not-billed-to-insurance": { report: "ProcsNotBilled", title: "Procedures Not Billed to Insurance" },
  "ppo-write-offs": { report: "PPOWriteoffs", title: "PPO Write-offs" },
  "payment-plans": { report: "PaymentPlans", title: "Payment Plans" },
  "receivables-breakdown": { report: "ReceivablesBreakdown", title: "Receivables Breakdown" },
  "unearned-income": { report: "UnearnedIncome", title: "Unearned Income" },
  "insurance-overpaid": { report: "InsuranceOverpaid", title: "Insurance Overpaid" },
  "presented-treatment-production": { report: "PresentedTreatmentProd", title: "Presented Treatment Production" },
  "treatment-presentation-statistics": {
    report: "TreatmentPresentationStats",
    title: "Treatment Presentation Statistics",
  },
  "insurance-payment-plans-past-due": {
    report: "InsurancePayPlansPastDue",
    title: "Insurance Payment Plans Past Due",
  },
  "insurance-aging": { report: "InsuranceAging", title: "Insurance Aging Report" },
  "custom-aging": { report: "CustomAging", title: "Custom Aging of Accounts Receivable" },
  "procedures-overpaid": { report: "ProcOverpaid", title: "Procedures Overpaid" },
  "payment-plans-overcharged": { report: "DynamicPayPlanOvercharged", title: "Payment Plans Overcharged" },
  "active-patients": { report: "ActivePatients", title: "Active Patients" },
  appointments: { report: "Appointments", title: "Appointments" },
  birthdays: { report: "Birthdays", title: "Birthdays", keepsOwnDays: true },
  "broken-appointments": { report: "BrokenAppointments", title: "Broken Appointments" },
  "insurance-plans": { report: "InsurancePlans", title: "Insurance Plan List" },
  "new-patients": { report: "NewPatients", title: "New Patients" },
  "patient-notes": { report: "PatientNotes", title: "Patient Notes" },
  "patients-sharing-an-email-address": {
    report: "PatientsSharingEmail",
    title: "Patients Sharing an Email Address",
  },
  prescriptions: { report: "Prescriptions", title: "Prescriptions" },
  "procedure-codes": { report: "ProcedureCodes", title: "Procedure Codes - Fee Schedules" },
  "referral-analysis": { report: "ReferralAnalysis", title: "Referral Analysis" },
  "treatment-finder": { report: "TreatmentFinder", title: "Treatment Finder" },
  "discount-plans": { report: "DiscountPlan", title: "Discount Plan List" },
  "hidden-payment-splits": { report: "HiddenPaySplits", title: "Hidden Payment Splits" },
  "insurance-pending-supplementals": {
    report: "InsPendingSupplementals",
    title: "Insurance Pending Supplementals",
  },
  "balance-sheet": { report: "BalanceSheet", title: "Balance Sheet" },
  "general-ledger": { report: "GeneralLedger", title: "General Ledger", keepsOwnDays: true },
  "profit-and-loss": { report: "ProfitLoss", title: "Profit and Loss", keepsOwnDays: true },
  "patients-raw": { report: "PatientsRaw", title: "Patients - Raw" },
  "referrals-raw": { report: "ReferralsRaw", title: "Referrals - Raw" },
  "patient-list": { report: "EhrPatientList", title: "Patient List" },
  "routing-slips": { report: "RoutingSlips", title: "Routing Slips" },
  "raw-screening-data": { report: "RawScreeningData", title: "Raw Screening Data" },
  "raw-population-data": { report: "RawPopulationData", title: "Raw Population Data" },
  "dental-sealant-measure": { report: "DentalSealantMeasure", title: "FQHC Dental Sealant Measure" },
  "uds-plus": { report: "UdsPlus", title: "FQHC UDS+ Dental Services" },
};

/** Whether the period of the page of all reports says anything for it. */
export const takesPeriod = (slug: string | undefined): boolean => {
  const opening = slug === undefined ? undefined : openings[slug];
  return !opening?.days && !opening?.keepsOwnDays;
};
