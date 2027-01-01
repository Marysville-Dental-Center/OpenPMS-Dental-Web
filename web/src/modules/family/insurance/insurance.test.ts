// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Schemas } from "../../../api/types";
import { familyOf, listsOf } from "../testing";
import { dateTime } from "../words";
import { amountsOf, coveragesOf, dayOrNever, serviceLimits } from "./coverages";
import { changesOf, type Dates, datesOf, isDoneHere } from "./history-dates";
import {
  carriersLike,
  convertedText,
  type Entry,
  entryOf,
  faultOf,
  isSame,
  plansLike,
  sameInsurance,
  tidy,
} from "./pending";

// ---- Coverages ----

const item = (Ordinal: number, more: object = {}) => ({
  PatPlan: { PatPlanNum: Ordinal + 10, PatNum: 912, Ordinal, IsPending: false, Relationship: "Self" as const },
  InsSub: { InsSubNum: Ordinal + 20, PlanNum: Ordinal, Subscriber: 912, SubscriberID: `SI-${Ordinal}` },
  InsPlan: { PlanNum: Ordinal, GroupName: `Plan ${Ordinal}`, GroupNum: "1001", PlanType: "", MonthRenew: 0 },
  Carrier: { CarrierNum: 1, CarrierName: "Sample Insurance" },
  Employer: null,
  ...more,
});
const benefit = (more: object) => ({
  PlanNum: 1,
  PatPlanNum: null,
  CovCatNum: null,
  CodeNum: null,
  CodeGroupNum: null,
  Percent: -1,
  MonetaryAmt: -1,
  Quantity: 0,
  QuantityQualifier: "None",
  TimePeriod: "CalendarYear",
  CoverageLevel: "Individual",
  YearlyMaximum: "AsPlan",
  ...more,
});
const lists = listsOf({
  CovCats: [{ CovCatNum: 2, Description: "Fillings", CovOrder: 0, IsHidden: false }],
  CodeGroups: [
    { CodeGroupNum: 1, GroupName: "Exam", ItemOrder: 0, ShowInHistory: true },
    { CodeGroupNum: 3, GroupName: "Sealant", ItemOrder: 1, ShowInHistory: false },
  ],
});
const covered = (Items: object[], more: object = {}) =>
  familyOf({
    Insurance: [{ PatNum: 912, Items }],
    Benefits: [
      benefit({ BenefitNum: 1, BenefitType: "Limitations", MonetaryAmt: 1500 }),
      benefit({ BenefitNum: 2, BenefitType: "CoInsurance", CovCatNum: 2, Percent: 80, CoverageLevel: "None" }),
      benefit({
        BenefitNum: 3,
        BenefitType: "WaitingPeriod",
        CovCatNum: 2,
        Quantity: 6,
        QuantityQualifier: "Months",
        TimePeriod: "None",
      }),
    ],
    InsHistory: [{ PatPlanNum: 11, CodeGroupNum: 1, Quadrant: "", Dates: ["2026-11-12"] }],
    ...more,
  } as never);
const summary = (Ordinal: number, more: object = {}) =>
  ({ ...item(Ordinal), IsTerminated: false, ...more }) as unknown as Schemas["PatPlanSummaryItem"];

test("a coverage has its facts, its benefits as figures and as sentences, and its history, each of them once", () => {
  const [one, ...others] = coveragesOf(covered([item(1)]), undefined, lists, "2027-03-10");
  expect(others).toEqual([]);
  expect(one).toMatchObject({ PatPlanNum: 11, PlanNum: 1, InsSubNum: 21, title: "Plan 1", marks: ["Primary"] });
  expect(one?.period).not.toBe("");
  expect(one?.figures.map(({ value }) => value).toSorted()).toEqual(["$1,500", "80%"]);
  expect(one?.limits).toHaveLength(1);
  expect(one?.history.map(({ label }) => label)).toEqual(["Exam"]);
  const labels = one?.facts.map(({ label }) => label) ?? [];
  expect(labels).toContain("Subscriber ID");
  for (const elsewhere of ["Benefit Period", "Exam", "Pending"]) expect(labels).not.toContain(elsewhere);
  // Without the amounts nothing is said about them.
  expect([one?.left, one?.amounts]).toEqual([undefined, []]);
});

test("the coverages stand in the patient's order, and say which has ended or only waits", () => {
  const pending = item(1);
  pending.PatPlan.IsPending = true;
  const all = coveragesOf(covered([item(2), pending]), [summary(2, { IsTerminated: true })], lists, "2027-03-10");
  expect(all.map((one) => one.marks)).toEqual([
    ["Primary", "Pending"],
    ["Secondary", "Ended"],
  ]);
  expect(coveragesOf(familyOf(), [], lists, "2027-03-10")).toEqual([]);
});

test("the amounts are the API's, and what the plan doesn't have stays empty: it isn't zero", () => {
  const amounts = amountsOf(
    summary(1, {
      AnnualMax: 1500,
      InsUsed: 322.6,
      PendingInsEst: 127.4,
      Remaining: 1177.4,
      RemainingAfterPending: 1050,
      Deductible: 50,
      DeductibleRemaining: 0,
      FamilyAnnualMax: null,
    }),
  );
  expect(Object.fromEntries(amounts.map(({ label, value }) => [label, value]))).toEqual({
    "Annual Max": "$1,500.00",
    "Ins Used": "$322.60",
    Pending: "$127.40",
    Remaining: "$1,050.00",
    Deductible: "$50.00",
    "Ded Remain": "$0.00",
    "Fam Annual Max": "",
    "Fam Ded": "",
  });
});

test("no fewer than no services are left", () => {
  const ServiceLimits = [
    { BenefitNum: 1, CovCatNum: 2, Quantity: 2, Used: 1 },
    { BenefitNum: 2, CovCatNum: 9, Quantity: 1, Used: 3 },
  ];
  expect(serviceLimits(summary(1, { ServiceLimits }), lists)).toEqual([
    { key: 1, category: "Fillings", quantity: 2, used: 1, left: 1 },
    { key: 2, category: "", quantity: 1, used: 3, left: 0 },
  ]);
});

test("a day before 1880 is none, and a stamp shows the practice's time of day", () => {
  expect([dayOrNever(null), dayOrNever("0001-01-01")]).toEqual(["Never", "Never"]);
  expect(dayOrNever("2026-12-29")).toMatch(/12\/29\/2026/);
  expect(dateTime("2026-12-29T16:05:09")).toMatch(/12\/29\/2026 0?4:05/);
  expect(dateTime(null)).toBe("");
});

// ---- History ----

const on = (ProcNum: number, ProcDate: string, ProcStatus: "C" | "EO" = "EO") =>
  ({ ProcNum, ProcDate, ProcStatus, MayChange: true, MayRemove: true }) as never;
const history = [
  { CodeGroupNum: 1, Quadrant: "", Description: "Exam", HistProcCode: "", HasValidHistProcCode: true, Dates: [] },
  {
    CodeGroupNum: 2,
    Quadrant: "UR",
    Description: "Scaling UR",
    HistProcCode: "",
    HasValidHistProcCode: true,
    Dates: [on(8, "2026-05-14"), on(7, "2025-05-14")],
  },
] satisfies Schemas["ProcedureInsuranceHistoryRow"][];
const withDates = (more: Dates): Dates => ({ ...datesOf(history), ...more });

test("only the dates that were changed are sent: new, moved, removed", () => {
  expect(changesOf(history, datesOf(history))).toEqual({ items: [] });
  const changed = withDates({
    "1 ": [{ value: "2026-11-12" }, { value: null }],
    "2 UR": [{ value: "2026-06-01" }, { value: null }],
  });
  expect(changesOf(history, changed)).toEqual({
    items: [
      { CodeGroupNum: 1, Quadrant: "", ProcDate: "2026-11-12" },
      { CodeGroupNum: 2, Quadrant: "UR", ProcNum: 8, ProcDate: "2026-06-01" },
      { CodeGroupNum: 2, Quadrant: "UR", ProcNum: 7, ProcDate: null },
    ],
  });
});

test("work that was done here keeps its date, whatever the field says", () => {
  const done = [{ ...history[1], Dates: [on(8, "2026-05-14", "C")] }] as typeof history;
  expect(isDoneHere(done[0]?.Dates[0])).toBe(true);
  expect(isDoneHere(undefined)).toBe(false);
  expect(changesOf(done, { "2 UR": [{ value: null }, { value: null }] })).toEqual({ items: [] });
});

test("a date that is none, one that can't be, and the same one twice are named with their row", () => {
  const fault = (first: Dates[string][0], second: Dates[string][1] = { value: null }) =>
    changesOf(history, withDates({ "1 ": [first, second] }));
  expect(fault({ value: null, isWrong: true })).toEqual({ fault: "Exam: Invalid date", key: "1 " });
  expect(fault({ value: "1879-12-31" })).toEqual({ fault: "Exam: Valid dates between 1880 and 2100", key: "1 " });
  expect(fault({ value: "2026-01-05" }, { value: "2026-01-05" })).toEqual({
    fault: "Exam: the two dates can't be the same.",
    key: "1 ",
  });
});

// ---- Pending insurance ----

const entered: Schemas["InsPending"] = {
  InsPendingNum: 1,
  PatNum: 533,
  PatNumSubscriber: 655,
  Ordinal: 1,
  Relationship: "Spouse",
  SubscriberID: "SI-004419",
  CarrierName: "Test Insurance",
  GroupNum: "10-02",
  Employer: "example works",
};
const entry = (more: Partial<Entry> = {}): Entry => ({ ...entryOf(entered), ...more });
const carrier = (CarrierNum: number, CarrierName: string, IsHidden = false) =>
  ({ CarrierNum, CarrierName, IsHidden }) as never;

test("what is saved has no spaces around it, and the ID no dashes: that alone is a change", () => {
  const typed = entry({ SubscriberID: " SI-004 419 ", CarrierName: " Test Insurance " });
  expect(tidy(typed)).toMatchObject({ SubscriberID: "SI004419", CarrierName: "Test Insurance" });
  expect(isSame(tidy(typed), tidy(entry()))).toBe(true);
  expect(isSame(tidy(entry({ Phone: "1" })), tidy(entry()))).toBe(false);
});

test("the subscriber, the ID and the relationship have to fit together", () => {
  expect(faultOf(entry(), 533)).toBeUndefined();
  expect(faultOf(entry({ PatNumSubscriber: null }), 533)).toMatch(/subscriber/);
  expect(faultOf(entry({ SubscriberID: " - " }), 533)).toBe("The subscriber ID is blank.");
  expect(faultOf(entry({ PatNumSubscriber: 533 }), 533)).toMatch(/must be Self/);
  expect(faultOf(entry({ Relationship: "Self" }), 533)).toMatch(/must be the patient/);
  expect(faultOf(entry({ PatNumSubscriber: 533, Relationship: "Self" }), 533)).toBeUndefined();
});

test("carriers of the same name come first, then those like it, and hidden ones never", () => {
  const all = [
    carrier(1, "Test Mutual"),
    carrier(2, "test insurance"),
    carrier(3, "Test Insurance", true),
    carrier(4, "Sample Insurance"),
    carrier(5, "New Test Insurance of Oregon"),
  ];
  const found = (name: string) => carriersLike(name, all).map(({ isExact, carrier: one }) => [one.CarrierNum, isExact]);
  expect(found("Test Insurance ")).toEqual([
    [2, true],
    [5, false],
    [1, false],
  ]);
  expect(found("")).toEqual([]);
});

test("of a carrier's plans those with the group and the employer that were entered, written as they may be", () => {
  const plans = [
    { PlanNum: 1, GroupNum: "1002", EmployerNum: 1 },
    { PlanNum: 2, GroupNum: "1002", EmployerNum: 2 },
    { PlanNum: 3, GroupNum: "1003", EmployerNum: 1 },
  ];
  const employers = [{ EmployerNum: 1, EmpName: "Example Works" }] as never;
  const found = (more: Partial<Entry>) => plansLike(entry(more), plans, employers).map((one) => one.PlanNum);
  expect(found({})).toEqual([1]);
  expect(found({ Employer: "" })).toEqual([1, 2]);
  expect(found({ Employer: "", GroupNum: "" })).toEqual([1, 2, 3]);
});

test("others of the family who entered the same insurance go along, and nobody else", () => {
  const other = (InsPendingNum: number, PatNum: number, more: object = {}) => ({
    InsPendingNum,
    PatNum,
    Ordinal: 1,
    CarrierName: "TEST INSURANCE",
    PatNumSubscriber: 655,
    SubscriberName: null,
    SubscriberID: "si004419",
    ...more,
  });
  const all = [
    other(1, 533),
    other(2, 655),
    other(3, 533),
    other(4, 656, { SubscriberID: "SI-1" }),
    other(5, 656, { CarrierName: "Other" }),
  ];
  expect(sameInsurance(entered, all).map((one) => one.InsPendingNum)).toEqual([2]);
});

test("afterwards it says what was made, and for how many", () => {
  const done = { CarrierNum: 2, PlanNum: 3, InsSubNum: 4, PatPlanNums: [5] };
  expect(convertedText(done)).toBe("Converted to insurance.");
  expect(
    convertedText({ ...done, IsCarrierCreated: true, IsPlanCreated: true, PatNumsChanged: [1, 2], Notes: ["Note."] }),
  ).toBe(
    "Converted to insurance.\nA new carrier was created.\nA new plan was created with default benefits.\nPatients with new coverage: 2\nNote.",
  );
});
