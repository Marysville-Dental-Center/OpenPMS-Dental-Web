// SPDX-License-Identifier: AGPL-3.0-or-later
// A practice's list of reports, for the tests: some of each group, one that is hidden, one that has ended, one that nobody knows.
import type { ListRows } from "../../app/lists";

type Row = ListRows["DisplayReports"];

const row = (
  DisplayReportNum: number,
  InternalName: string,
  Category: Row["Category"],
  ItemOrder: number,
  Description: string,
  more: Partial<Row> = {},
): Row => ({
  DisplayReportNum,
  InternalName,
  Category,
  ItemOrder,
  Description,
  IsHidden: false,
  IsVisibleInSubMenu: false,
  ...more,
});

export const displayReports: readonly Row[] = [
  row(3, "ODThisMonth", "ProdInc", 2, "This Month", { IsVisibleInSubMenu: true }),
  row(1, "ODToday", "ProdInc", 0, "Today", { IsVisibleInSubMenu: true }),
  row(44, "ODProviderPayrollSummary", "ProdInc", 7, "Provider Payroll Summary", { IsHidden: true }),
  row(8, "ODPayments", "Daily", 1, "Payments"),
  row(13, "ODAgingAR", "Monthly", 0, "Aging of A/R", { IsVisibleInSubMenu: true }),
  row(24, "ODActivePatients", "Lists", 0, "Active Patients"),
  row(30, "ODPatientsRaw", "Lists", 6, "Patients - Raw", { IsVisibleInSubMenu: true }),
  row(32, "ODPrescriptions", "Lists", 8, "Prescriptions"),
  row(37, "ODTreatmentFinder", "Lists", 13, "Treatment Finder"),
  row(51, "ODWebSchedAppointments", "Lists", 14, "Web Sched Appointments"),
  row(90, "ODSomethingNew", "Lists", 15, "Something New"),
  row(39, "ODRawPopulationData", "PublicHealth", 1, "Raw Population Data"),
  row(40, "ODEligibilityFile", "ArizonaPrimaryCare", 0, "Eligibility File"),
];

export const fields = (...names: string[]): ListRows["PatFieldDefs"][] =>
  names.map((FieldName, at) => ({
    PatFieldDefNum: at + 1,
    FieldName,
    FieldType: "Text",
    ItemOrder: at,
    IsHidden: false,
  }));
