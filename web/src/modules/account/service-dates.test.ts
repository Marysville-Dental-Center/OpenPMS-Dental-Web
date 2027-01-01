// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, test } from "vitest";
import { type ServiceItem, type ServiceRow, serviceColumns, serviceRows } from "../../app/service-dates";
import { shortDate } from "../../ui/dates";
import { ledgerRows } from "./ledger-rows";
import { settingsFor } from "./options";
import { entryRowOf, entryRowsOf, folded, openingOfService } from "./service-dates";
import { claim, entry, everyKind, listsOf, person, procedure } from "./testing";

const people = new Map([person(1, "Anna")].map((one) => [one.PatNum ?? 0, one]));
const total = (ServiceDate: string, Charge: number, Credit: number, InsBal: number, AcctBal: number): ServiceItem => ({
  RowType: "DayTotal",
  ServiceDate,
  Charge,
  Credit,
  InsBal,
  AcctBal,
});
const part = (more: Partial<ServiceItem>): ServiceItem => ({
  RowType: "Attached",
  ServiceDate: "2026-09-15",
  TransDate: "2026-09-29",
  PatNum: 1,
  ProvNum: 91,
  Charge: 0,
  Credit: 0,
  ...more,
});

/** A filling with something left, a settled charge of a plan, a fee for records, and the account. */
const items: readonly ServiceItem[] = [
  part({
    RowType: "Procedure",
    Type: "Procedure",
    PrimaryKey: 11,
    ProcNum: 11,
    Description: "EX001-#19-MO-Filling",
    Charge: 320,
    InsBal: 0,
    AcctBal: 38.8,
  }),
  part({ Type: "InsPayment", PrimaryKey: 1, ParentNum: 14, Description: "InsPay", Credit: 195.2 }),
  part({ Type: "WriteOff", PrimaryKey: 1, ParentNum: 14, Description: "WriteOff", Credit: 26 }),
  part({ Type: "PaySplit", PrimaryKey: 2, ParentNum: 13, Description: "PatPay", Credit: 60 }),
  total("2026-09-15", 320, 281.2, 0, 38.8),
  part({
    RowType: "Unattached",
    Type: "PayPlanCharge",
    PrimaryKey: 16,
    ParentNum: 15,
    ServiceDate: "2026-10-10",
    Charge: 70,
  }),
  part({
    RowType: "Unattached",
    Type: "PaySplit",
    PrimaryKey: 3,
    ParentNum: 99,
    ServiceDate: "2026-10-10",
    Credit: 70,
  }),
  total("2026-10-10", 70, 70, 0, 0),
  part({
    RowType: "Unattached",
    Type: "Adjustment",
    PrimaryKey: 12,
    ServiceDate: "2026-11-05",
    TransDate: "2026-11-05",
    Description: "Adjust",
    Charge: 14.35,
  }),
  total("2026-11-05", 14.35, 0, 0, 14.35),
  { RowType: "OverallTotal", Charge: 404.35, Credit: 351.2, InsBal: 0, AcctBal: 53.15 },
];

const texts = (rows: readonly ServiceRow[], id: string, how: Partial<Parameters<typeof serviceColumns>[0]> = {}) => {
  const columns = serviceColumns({ lists: listsOf(), people, isFamily: false, hasDetails: true, ...how });
  return rows.map((row) => columns.find((one) => one.id === id)?.text(row));
};

test("days that are settled show only their total, until somebody opens them", () => {
  const rows = serviceRows(items);
  const shown = folded(rows, new Set());
  expect(texts(shown, "Reference")).toEqual([
    "EX001-#19-MO-Filling",
    "InsPay",
    "WriteOff",
    "PatPay",
    "Total for Date",
    "Total for Date",
    "Unallocated Trans",
    "Adjust",
    "Total for Date",
    "Patient Total:",
  ]);
  expect(shown.filter(({ isFolded }) => isFolded).map(({ day }) => day)).toEqual(["2026-10-10"]);
  expect(folded(rows, new Set(["2026-10-10"]))).toHaveLength(rows.length);
  // The other way too: one that isn't settled can be closed.
  expect(
    folded(rows, new Set(["2026-09-15"]))
      .slice(0, 2)
      .map(({ day }) => day),
  ).toEqual(["2026-09-15", "2026-10-10"]);
});

test("a day on which insurance still owes something isn't settled", () => {
  const rows = serviceRows([part({ RowType: "Procedure", ProcNum: 1 }), total("2026-09-15", 100, 0, 100, 0)]);
  expect(folded(rows, new Set())).toHaveLength(2);
});

test("amounts are the API's; what is open stands at a procedure only with the details", () => {
  const rows = folded(serviceRows(items), new Set());
  expect(texts(rows, "AcctBal")).toEqual(["38.80", "", "", "", "38.80", "0.00", "", "", "14.35", "53.15"]);
  expect(texts(rows, "AcctBal", { hasDetails: false }).slice(0, 5)).toEqual(["", "", "", "", "38.80"]);
  expect(texts(rows, "Production").slice(0, 7)).toEqual(["0.00", "195.20", "26.00", "60.00", "281.20", "70.00", ""]);
});

test("the day of service stands at the procedure, the heading and the total, the day of the entry at the others", () => {
  const rows = folded(serviceRows(items), new Set());
  expect(texts(rows, "Service Date").slice(0, 7)).toEqual([
    shortDate("2026-09-15"),
    "",
    "",
    "",
    shortDate("2026-09-15"),
    shortDate("2026-10-10"),
    shortDate("2026-11-05"),
  ]);
  expect(texts(rows, "Trans Date").slice(0, 3)).toEqual(["", shortDate("2026-09-29"), shortDate("2026-09-29")]);
  expect(texts(rows, "Patient").slice(3, 5)).toEqual(["Anna", ""]);
});

test("the words of the program", () => {
  const rows = serviceRows([
    { RowType: "BalanceForward", Charge: 5, Credit: 2, InsBal: 0, AcctBal: 3 },
    part({ RowType: "Unattached", Type: "PayPlanCredit", Description: "PayPlan Credit" }),
    { RowType: "OverallTotal" },
  ]);
  expect(texts(rows, "Reference", { isFamily: true })).toEqual([
    "Balance Forward",
    "Unallocated Trans",
    "PayPlan Production",
    "Family Total:",
  ]);
  expect(texts(rows, "Charge")[0]).toBe("");
  expect(texts(rows, "AcctBal")[0]).toBe("3.00");
  const fdi = { lists: listsOf({ prefs: { UseInternationalToothNumbers: "1" } }) };
  expect(texts(serviceRows(items), "Reference", fdi)[0]).toBe("EX001-#36-MO-Filling");
});

test("rows of one payment on several procedures have keys of their own", () => {
  const same = part({ Type: "PaySplit", PrimaryKey: 2, ParentNum: 13 });
  expect(new Set(serviceRows([same, same]).map(({ key }) => key)).size).toBe(2);
});

test("a row is the same record as in the ledger", () => {
  const ledger = ledgerRows(everyKind, { forward: null, hasOlder: false });
  const typeOf = (more: Partial<ServiceItem>) => entryRowOf(part(more), ledger)?.entry?.Type;
  expect(typeOf({ RowType: "Procedure", ProcNum: 11 })).toBe("Procedure");
  expect(typeOf({ Type: "Adjustment", PrimaryKey: 12 })).toBe("Adjustment");
  expect(typeOf({ Type: "PaySplit", PrimaryKey: 1, ParentNum: 13 })).toBe("Payment");
  // What insurance paid is the payment, what it wrote off the claim.
  expect(typeOf({ Type: "InsPayment", ParentNum: 14 })).toBe("InsPayment");
  expect(typeOf({ Type: "WriteOff", ParentNum: 14 })).toBe("Claim");
  expect(typeOf({ Type: "PayPlanCharge", PrimaryKey: 16, ParentNum: 15 })).toBe("PayPlanCharge");
  expect(typeOf({ Type: "PayPlanCredit", ParentNum: 15 })).toBe("PayPlan");
  expect(typeOf({ Type: "PaySplit", ParentNum: 77 })).toBeUndefined();
});

test("what is chosen here is chosen in the ledger, each record once", () => {
  const ledger = ledgerRows([procedure(11), claim(14)], { forward: null, hasOlder: false });
  const rows = serviceRows(items);
  const all = new Set(rows.map(({ key }) => key));
  expect(entryRowsOf(all, rows, ledger).map(({ entry }) => entry?.Type)).toEqual(["Procedure", "Claim"]);
  expect(entryRowsOf(new Set(), rows, ledger)).toEqual([]);
});

test("a double click opens the record, also one outside the days of the ledger; totals open nothing", () => {
  const rows = serviceRows(items);
  const names = rows.map((row) => openingOfService(row, [])?.name);
  expect(names.slice(0, 6)).toEqual(["Procedure", "Claim", "Claim", "Payment", undefined, undefined]);
  expect(openingOfService(rows[0] as ServiceRow, [])?.panel).toEqual({ id: "procedure", ProcNum: 11 });
  expect(names.at(-1)).toBeUndefined();
  const stray = ledgerRows([entry("Adjustment", { Adjustment: { AdjNum: 12, AdjType: 31 } })], {
    forward: null,
    hasOlder: false,
  });
  expect(openingOfService(rows.at(-3) as ServiceRow, stray)?.name).toBe("Adjustment");
});

test("the choices of a person go where the Windows app keeps them", () => {
  expect(settingsFor({ isByServiceDate: true, hasServiceDetails: false })).toEqual([
    { FkeyType: "AcctProcBreakdown", Fkey: 1, ValueString: "0" },
    { FkeyType: "AcctProcBreakdown", Fkey: 2, ValueString: "1" },
  ]);
  expect(settingsFor({ hasBreakdown: true, ofAutomation: false })).toEqual([
    { FkeyType: "AcctProcBreakdown", Fkey: 0, ValueString: "1" },
    { FkeyType: "ShowAutomatedCommlog", Fkey: 0, ValueString: "0" },
  ]);
  // The API has no kind for these.
  expect(settingsFor({ showsCompletedPlans: true, ofFamily: true, hidesInactiveCases: true })).toEqual([]);
});
