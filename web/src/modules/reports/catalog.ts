// SPDX-License-Identifier: AGPL-3.0-or-later
// Which reports there are, in the groups and the order of the practice's list (Setup > Manage > Reports), and who may open which.
import type { Lists } from "../../app/lists";
import { isPrefOn } from "../../app/lists";
import { type Permission, permissionName, type Rights } from "../../app/rights";
import { type Blocked, blockedText } from "../../ui/Button";

export const catalogLists = ["DisplayReports", "PatFieldDefs", "Prefs"] as const;
type Needed = Lists<(typeof catalogLists)[number]>;

/** The reports that this app knows: the last part of the address, and a second permission that the report asks for. */
const known: Readonly<Record<string, readonly [slug: string, also?: Permission]>> = {
  ODToday: ["today"],
  ODYesterday: ["yesterday"],
  ODThisMonth: ["this-month"],
  ODLastMonth: ["last-month"],
  ODThisYear: ["this-year"],
  ODMoreOptions: ["production-and-income"],
  ODMonthlyProductionGoal: ["monthly-production-goal"],
  ODProviderPayrollSummary: ["provider-payroll-summary"],
  ODProviderPayrollDetailed: ["provider-payroll-detailed"],
  ODAdjustments: ["adjustments"],
  ODPayments: ["payments"],
  // The name that the daily Procedures had in older databases; both open the same one.
  ODProcedures: ["procedures"],
  ODProceduresIndividual: ["procedures"],
  ODProductionByProcedure: ["production-by-procedure"],
  ODWriteoffs: ["write-offs"],
  ODIncompleteProcNotes: ["incomplete-procedure-notes"],
  ODRoutingSlips: ["routing-slips"],
  ODNetProdDetailDaily: ["net-production-detail-daily"],
  ODUnfinalizedInsPay: ["unfinalized-insurance-payments"],
  ODPatPortionUncollected: ["patient-portion-uncollected"],
  ODAgingAR: ["aging"],
  ODClaimsNotSent: ["claims-not-sent"],
  ODCapitation: ["capitation-utilization"],
  ODFinanceCharge: ["finance-charge-report"],
  ODOutstandingInsClaims: ["outstanding-insurance-claims"],
  ODProcsNotBilled: ["procedures-not-billed-to-insurance"],
  ODPPOWriteoffs: ["ppo-write-offs"],
  ODPaymentPlans: ["payment-plans"],
  ODReceivablesBreakdown: ["receivables-breakdown"],
  ODUnearnedIncome: ["unearned-income"],
  ODInsuranceOverpaid: ["insurance-overpaid"],
  ODPresentedTreatmentProd: ["presented-treatment-production"],
  ODTreatmentPresentationStats: ["treatment-presentation-statistics"],
  ODInsurancePayPlansPastDue: ["insurance-payment-plans-past-due"],
  ODInsAging: ["insurance-aging"],
  ODCustomAging: ["custom-aging"],
  ODProcOverpaid: ["procedures-overpaid"],
  ODDynamicPayPlanOvercharged: ["payment-plans-overcharged"],
  ODActivePatients: ["active-patients"],
  ODAppointments: ["appointments"],
  ODBirthdays: ["birthdays"],
  ODBrokenAppointments: ["broken-appointments"],
  ODInsurancePlans: ["insurance-plans"],
  ODNewPatients: ["new-patients"],
  ODPatientsRaw: ["patients-raw", "UserQuery"],
  ODPatientNotes: ["patient-notes", "UserQuery"],
  ODPrescriptions: ["prescriptions"],
  ODProcedureCodes: ["procedure-codes"],
  ODReferralsRaw: ["referrals-raw", "UserQuery"],
  ODReferralAnalysis: ["referral-analysis"],
  ODReferredProcTracking: ["referred-procedure-tracking"],
  ODTreatmentFinder: ["treatment-finder"],
  ODDiscountPlan: ["discount-plans"],
  ODHiddenPaySplits: ["hidden-payment-splits"],
  ODEraAutoProcessed: ["eras-automatically-processed"],
  ODInsPendingSupplementals: ["insurance-pending-supplementals"],
  ODRawScreeningData: ["raw-screening-data", "UserQuery"],
  ODRawPopulationData: ["raw-population-data", "UserQuery"],
  ODDentalSealantMeasure: ["dental-sealant-measure"],
  ODUdsPlus: ["uds-plus"],
  ODEligibilityFile: ["eligibility-file", "PatientDOBView"],
  ODEncounterFile: ["encounter-file", "PatientDOBView"],
};

/** It listed appointments of a service that has ended. Its row stays in the database, and no program shows it. */
const ended = "ODWebSchedAppointments";

/** Ours, which are in no list of the practice. They take their place by the alphabet among the Lists. */
const ownInLists = [
  { id: "SupplyUsage", name: "Supply Usage", slug: "supply-usage" },
  {
    id: "PatientsSharingEmail",
    name: "Patients Sharing an Email Address",
    slug: "patients-sharing-an-email-address",
    needs: "Reports",
  },
] as const;

const ofAccounting = [
  { slug: "balance-sheet", name: "Balance Sheet" },
  { slug: "general-ledger", name: "General Ledger" },
  { slug: "profit-and-loss", name: "Profit and Loss" },
] as const;

export interface Entry {
  /** The report's own name, which never changes. An old list can have it twice, under two names of the practice's. */
  id: string;
  /** Of this row alone. */
  key: string;
  /** As the practice calls it. */
  name: string;
  group: string;
  slug: string | undefined;
  /** One of the practice's favorites. */
  isFavorite: boolean;
  /** Why this person can't open it. */
  blocked: Blocked;
}

export interface Group {
  title: string;
  entries: readonly Entry[];
}

const groups = [
  ["ProdInc", "Production and Income"],
  ["Daily", "Daily"],
  ["Monthly", "Monthly"],
  ["Lists", "Lists"],
  ["PublicHealth", "Public Health"],
  ["ArizonaPrimaryCare", "Arizona Primary Care"],
] as const;

/** What the files for Arizona are made of. Each must be there exactly once, or the group doesn't show. */
const arizona = ["SPID#", "Eligibility Status", "Household Gross Income", "Household % of Poverty"];
const usesArizona = ({ PatFieldDefs }: Needed): boolean =>
  arizona.every(
    (name) =>
      PatFieldDefs.filter((one) => !one.IsHidden && one.FieldName.toLowerCase() === name.toLowerCase()).length === 1,
  );

const before = (one: string, other: string): boolean => one.localeCompare(other, "en-US", { sensitivity: "base" }) < 0;

/** Each of ours goes before the first that sorts after it; the practice's own order stays as it is. */
function withOwn(entries: readonly Entry[], own: readonly Entry[]): readonly Entry[] {
  const all = [...entries];
  for (const one of own.toSorted((a, b) => (before(a.name, b.name) ? -1 : 1))) {
    const at = all.findIndex((other) => !own.includes(other) && before(one.name, other.name));
    all.splice(at < 0 ? all.length : at, 0, one);
  }
  return all;
}

/** All groups that have something, each in the practice's order. Hidden reports are left out, locked ones say what is missing. */
export function groupsOf(lists: Needed, { missing }: Pick<Rights, "missing">): readonly Group[] {
  const shown = lists.DisplayReports.filter((one) => !one.IsHidden && one.InternalName !== ended).toSorted(
    (one, other) => one.ItemOrder - other.ItemOrder,
  );
  const made = groups.map(([category, title]): Group => {
    const entries = shown
      .filter((one) => one.Category === category)
      .map((one): Entry => {
        const [slug, also] = known[one.InternalName] ?? [];
        const own = missing("Reports", { key: one.DisplayReportNum });
        const needs = own.needs ? [own.needs].flat()[0] : undefined;
        return {
          // A list that is filled by hand may lack the name; the number is always there.
          id: one.InternalName || `#${one.DisplayReportNum}`,
          key: `#${one.DisplayReportNum}`,
          name: one.Description,
          group: title,
          slug,
          isFavorite: one.IsVisibleInSubMenu,
          blocked: needs
            ? { needs: `${permissionName("Reports")}: ${one.Description}` }
            : slug === undefined
              ? { why: "This app doesn't know this report." }
              : also
                ? missing(also)
                : {},
        };
      });
    const own = ownInLists.map(
      ({ id, name, slug, ...one }): Entry => ({
        id,
        key: id,
        name,
        slug,
        group: title,
        isFavorite: false,
        // It is in no list, so the right for any report will do.
        blocked: "needs" in one ? missing(one.needs) : {},
      }),
    );
    return { title, entries: category === "Lists" ? withOwn(entries, own) : entries };
  });
  const ehr: Group = {
    title: "EHR",
    entries: isPrefOn(lists.Prefs, "ShowFeatureEhr")
      ? [
          {
            id: "EhrPatientList",
            key: "EhrPatientList",
            name: "Patient List",
            group: "EHR",
            slug: "patient-list",
            isFavorite: false,
            blocked: missing("ChartModule"),
          },
          {
            id: "EhrPatientExport",
            key: "EhrPatientExport",
            name: "EHR Patient Export",
            group: "EHR",
            slug: "ehr-patient-export",
            isFavorite: false,
            blocked: {},
          },
        ]
      : [],
  };
  const accounting: Group = {
    title: "Accounting",
    // They belong to the Accounting window, so who can't open that one doesn't see them here.
    entries: blockedText(missing("Accounting"))
      ? []
      : ofAccounting.map(({ slug, name }) => ({
          id: slug,
          key: slug,
          name,
          group: "Accounting",
          slug,
          isFavorite: false,
          blocked: {},
        })),
  };
  return [...made, accounting, ehr].filter(
    ({ title, entries }) => entries.length > 0 && (title !== "Arizona Primary Care" || usesArizona(lists)),
  );
}

/** As the old window had them: by name, and only what this person may open. */
export const favoritesOf = (all: readonly Group[]): readonly Entry[] =>
  all
    .flatMap(({ entries }) => entries)
    .filter(({ isFavorite, blocked }) => isFavorite && !blocked.needs)
    .toSorted((one, other) => (before(one.name, other.name) ? -1 : 1));

/** Every word that is typed stands in the name or in the group. */
export function fits({ name, group }: Entry, typed: string): boolean {
  const text = `${name} ${group}`.toLowerCase().replaceAll("e-mail", "email");
  const words = typed.toLowerCase().replaceAll("e-mail", "email").split(/\s+/);
  return words.every((word) => text.includes(word));
}
