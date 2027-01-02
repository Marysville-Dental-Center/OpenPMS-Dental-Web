// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup > Manage: what its rows can't be saved with, and the pages against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults } from "../../ui/testing";
import type { Code } from "./codes";
import {
  actionsFor,
  automationFault,
  comparisonsFor,
  conditionFault,
  conditionWith,
  type Draft,
  fieldsFor,
} from "./manage/automation";
import { inCategories, ownName, placesChanged, type Report, toggled } from "./manage/reportRules";
import {
  hoursIn,
  type Making,
  make,
  makingFault,
  nextPeriod,
  type Period,
  periodFault,
  type Rule,
  ruleFault,
  rulesAtOdds,
  worksIn,
} from "./manage/timeRules";
import { openAt } from "./testing";

const codes = [{ ProcCode: "EX001", Descript: "Example", LaymanTerm: "" }] as Code[];
const draft = (more: Partial<Draft>): Draft => ({
  Description: "A",
  Autotrigger: "ApptBreak",
  ProcCodes: "",
  AutoAction: "PatRestrictApptSchedTrue",
  SheetDefNum: null,
  CommType: null,
  MessageContent: "",
  AppointmentTypeNum: null,
  PatStatus: "Patient",
  conditions: [],
  ...more,
});

test("an automation needs what its trigger and its action take", () => {
  const fault = (more: Partial<Draft>) => automationFault(draft(more), codes);
  expect(fault({})).toBeNull();
  expect(fault({ Description: " " })).toMatch(/not allowed to be blank/);
  expect(actionsFor("ApptBreak")).not.toContain("SetApptType");
  expect(actionsFor("ApptCreate")).toContain("SetApptType");
  expect(actionsFor("RxCreate")).toContain("PrintRxInstruction");
  expect(fault({ AutoAction: "SetApptASAP" })).toMatch(/Action/);
  expect(fault({ Autotrigger: "ProcSchedule" })).toMatch(/enter valid procedure/);
  expect(fault({ Autotrigger: "ProcSchedule", ProcCodes: "EX001,EX9" })).toMatch(/not valid: EX9/);
  expect(fault({ AutoAction: "PopUp" })).toMatch(/message/);
  expect(fault({ AutoAction: "CreateCommlog" })).toMatch(/commlog type/);
  expect(fault({ AutoAction: "ShowConsentForm" })).toMatch(/sheet definition/);
  expect(fault({ conditions: [conditionWith(null, "CarriersMatch")] })).toMatch(
    /"Carriers Match" only works with the DoNotBillInsuranceCheck trigger/,
  );
});

test("a condition compares with what its field can be", () => {
  const fault = (field: Parameters<typeof conditionWith>[1], CompareString: string, more = {}) =>
    conditionFault({ ...conditionWith(null, field), CompareString, ...more }, codes);
  expect(fieldsFor("ApptBreak")).not.toContain("PatientProcedureClinicMismatch");
  expect(fieldsFor("ApptBreak", "CarriersMatch")).toContain("CarriersMatch");
  expect(comparisonsFor("InsuranceNotEffective")).toEqual([]);
  expect(comparisonsFor("Problem")).toHaveLength(2);
  expect(fault("InsuranceNotEffective", "")).toBeNull();
  expect(fault("Age", "17", { Comparison: "GreaterThan" })).toBeNull();
  expect(fault("Age", "old")).toMatch(/does not make sense/);
  expect(fault("Problem", "x", { Comparison: "LessThan" })).toMatch(/does not make sense/);
  expect(fault("Gender", "m")).toBeNull();
  expect(fault("Gender", "x")).toMatch(/M or F/);
  expect(fault("ClaimContainsProcCode", "EX9")).toMatch(/not valid/);
  expect(fault("CarriersMatch", "")).toMatch(/pick a carrier/);
});

test("an automation is saved with its conditions", async () => {
  const { last } = openAt("/setup/manage/automation", { has: ["Setup"] });
  fireEvent.click(await screen.findByRole("button", { name: "Missed, adults" }));
  const find = () => screen.findByRole("complementary", { name: /Edit Automation/ });
  await waitFor(async () => within(await find()).getByRole("group", { name: "Age" }));
  const panel = await find();
  const age = await within(panel).findByRole("group", { name: "Age" });
  await expectNoAxeFaults();
  fireEvent.change(within(age).getByLabelText("Text"), { target: { value: "18" } });
  fireEvent.click(within(panel).getByRole("button", { name: "Add a condition" }));
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  expect((await within(panel).findByRole("alert")).textContent).toMatch(/Problem: Text not allowed to be blank/);
  const problem = within(panel).getByRole("group", { name: "Problem" });
  fireEvent.change(within(problem).getByLabelText("Text"), { target: { value: "Made-up diabetes" } });
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(last("POST /api/v1/automations/Save")?.body).toMatchObject({
      AutomationNum: 8301,
      Autotrigger: "ApptBreak",
      Conditions: [
        { AutomationConditionNum: 8401, CompareField: "Age", Comparison: "GreaterThan", CompareString: "18" },
        { CompareField: "Problem", Comparison: "Equals", CompareString: "Made-up diabetes" },
      ],
    }),
  );
  expect(last("POST /api/v1/automations/Save")?.ifMatch).toBeTruthy();
});

/* Time cards */

const period = (DateStart: string, DateStop: string, DatePaycheck: string): Period => ({
  DateStart,
  DateStop,
  DatePaycheck,
});
const making = (more: Partial<Making>): Making => ({
  start: "2027-01-03",
  interval: "BiWeekly",
  count: "2",
  payDay: 0,
  daysAfter: "5",
  withoutWeekends: false,
  isBefore: false,
  first: "15",
  second: "",
  isLast: true,
  isPayDate: false,
  ...more,
});

test("a pay period has its dates in order, and none of its days in another one", () => {
  const there = [period("2027-01-03", "2027-01-16", "2027-01-21")];
  expect(periodFault(period("2027-01-17", "2027-01-30", "2027-02-04"), there)).toBeNull();
  expect(periodFault(period("2027-01-16", "2027-01-30", "2027-02-04"), there)).toMatch(/overlaps/);
  expect(periodFault(period("2027-01-01", "2027-02-01", "2027-02-04"), there)).toMatch(/overlaps/);
  expect(periodFault(period("2027-01-30", "2027-01-17", "2027-02-04"), [])).toMatch(/End Date/);
  expect(periodFault(period("2027-01-17", "2027-01-30", "2027-01-29"), [])).toMatch(/Paycheck Date/);
  expect(nextPeriod(there, "2027-05-05")).toEqual(period("2027-01-17", "2027-01-30", "2027-02-03"));
});

test("many pay periods are made by weeks and by months", () => {
  expect(make(making({}))).toEqual([
    period("2027-01-03", "2027-01-16", "2027-01-21"),
    period("2027-01-17", "2027-01-30", "2027-02-04"),
  ]);
  // A Friday; never the last day itself.
  expect(make(making({ interval: "Weekly", payDay: 6, count: "1" }))).toEqual([
    period("2027-01-03", "2027-01-09", "2027-01-15"),
  ]);
  expect(make(making({ interval: "Weekly", payDay: 7, count: "1" }))).toEqual([
    period("2027-01-03", "2027-01-09", "2027-01-16"),
  ]);
  expect(make(making({ interval: "Monthly", start: "2027-01-01" })).map(({ DateStop }) => DateStop)).toEqual([
    "2027-01-31",
    "2027-02-28",
  ]);
  // The 16th is a Saturday, a day after the period is a Sunday.
  const weekend = (isBefore: boolean, daysAfter: string) =>
    make(making({ count: "1", daysAfter, withoutWeekends: true, isBefore }))[0]?.DatePaycheck;
  expect(weekend(false, "1")).toBe("2027-01-18");
  expect(weekend(true, "1")).toBe("2027-01-18");
  expect(weekend(true, "7")).toBe("2027-01-22");
});

test("pay periods twice a month follow each other without a gap", () => {
  const made = make(making({ interval: "SemiMonthly", start: "2027-01-20", count: "4" }));
  expect(made.map(({ DateStart, DateStop }) => [DateStart, DateStop])).toEqual([
    ["2027-01-16", "2027-01-31"],
    ["2027-02-01", "2027-02-15"],
    ["2027-02-16", "2027-02-28"],
    ["2027-03-01", "2027-03-15"],
  ]);
  expect(made[0]?.DatePaycheck).toBe("2027-02-05");
  // The days are those of pay: the 15th of January pays for what ended five days before.
  expect(make(making({ interval: "SemiMonthly", isPayDate: true, count: "1" }))).toEqual([
    period("2026-12-27", "2027-01-10", "2027-01-15"),
  ]);
  // Paid on the Friday before, the period ends so much earlier, and the next one begins there.
  const before = make(
    making({
      interval: "SemiMonthly",
      start: "2027-02-20",
      count: "2",
      daysAfter: "6",
      withoutWeekends: true,
      isBefore: true,
    }),
  );
  expect(before).toEqual([
    period("2027-02-16", "2027-02-27", "2027-03-05"),
    period("2027-02-28", "2027-03-13", "2027-03-19"),
  ]);
  expect(makingFault(making({ interval: "SemiMonthly", first: "3" }))).toMatch(/at least 5 days/);
  expect(makingFault(making({ interval: "SemiMonthly", isLast: false, second: "10" }))).toMatch(/later than the first/);
  expect(makingFault(making({ count: "0" }))).toMatch(/1 to 200/);
  expect(makingFault(making({}))).toBeNull();
});

test("a rule needs something in it, and hours don't go with times of day", () => {
  const rule = { employees: [], hours: "", before: null, after: null, clockIn: null, IsOvertimeExempt: false };
  expect(ruleFault({ ...rule, HasWeekendRate3: false })).toMatch(/At least one/);
  expect(ruleFault({ ...rule, HasWeekendRate3: true })).toBeNull();
  expect(ruleFault({ ...rule, HasWeekendRate3: true, hours: "25" })).toMatch(/invalid/);
  expect([hoursIn("8:30").value, hoursIn("8.5").value]).toEqual([510, 510]);
  const stored = (EmployeeNum: number | null, more: object) =>
    ({
      EmployeeNum,
      OverHoursPerDay: "00:00:00",
      AfterTimeOfDay: "00:00:00",
      BeforeTimeOfDay: "00:00:00",
      ...more,
    }) as Rule;
  const hours = { OverHoursPerDay: "08:00:00" };
  const late = { AfterTimeOfDay: "17:00:00" };
  const nameOf = (one: number) => `Nr. ${one}`;
  expect(rulesAtOdds([stored(null, hours), stored(7, late), stored(8, hours)], nameOf)).toEqual(["Nr. 7"]);
  expect(rulesAtOdds([stored(null, hours), stored(null, late), stored(7, late)], nameOf)).toEqual(["All Employees"]);
});

test("pay periods are generated, looked at and saved with the choices", async () => {
  const { last } = openAt("/setup/manage/time-cards", { has: ["Setup"] });
  await screen.findByRole("table", { name: "Pay periods" });
  expect(screen.queryByText("01/04/2026")).toBeNull();
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("button", { name: "Generate Many" }));
  const panel = await screen.findByRole("complementary", { name: "Pay Period Manager" });
  fireEvent.change(within(panel).getByLabelText("Pay Periods to Generate"), { target: { value: "2" } });
  fireEvent.change(within(panel).getByLabelText("Days After Pay Period"), { target: { value: "5" } });
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  expect(await within(panel).findByText("Pay periods must be generated first.")).toBeTruthy();
  fireEvent.click(within(panel).getByRole("button", { name: "Generate" }));
  expect(await within(panel).findByRole("table", { name: "Generated" })).toBeTruthy();
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(last("POST /api/v1/payperiods/CreateMany")?.body).toMatchObject({
      Items: [
        { DateStart: "2027-01-17", DateStop: "2027-01-23", DatePaycheck: "2027-01-28" },
        { DateStart: "2027-01-24", DateStop: "2027-01-30", DatePaycheck: "2027-02-04" },
      ],
      Settings: { PayPeriodIntervalSetting: "Weekly", PayPeriodPayAfterNumberOfDays: 5 },
    }),
  );
});

/* Reports, tasks and inventory */

test("the order of reports changes only within a category, and a right taken from all leaves the others", () => {
  const report = (DisplayReportNum: number, Category: Report["Category"], ItemOrder: number) =>
    ({ DisplayReportNum, Category, ItemOrder }) as Report;
  const all = inCategories([report(3, "Daily", 0), report(2, "ProdInc", 1), report(1, "ProdInc", 0)], false);
  expect(all.map(({ DisplayReportNum }) => DisplayReportNum)).toEqual([1, 2, 3]);
  expect(placesChanged(all, [2, 1, 3])).toEqual([
    { DisplayReportNum: 2, ItemOrder: 0 },
    { DisplayReportNum: 1, ItemOrder: 1 },
  ]);
  expect(placesChanged(all, [1, 3, 2])).toEqual([]);
  expect(ownName("ODIncompleteProcNotes")).toBe("Incomplete Proc Notes");
  expect(ownName("ODPPOWriteoffs")).toBe("PPO Writeoffs");
  expect(toggled({ isAll: true, keys: [] }, 2, [1, 2, 3])).toEqual({ isAll: false, keys: [1, 3] });
  expect(toggled({ isAll: false, keys: [1, 3] }, 2, [1, 2, 3])).toEqual({ isAll: true, keys: [] });
});

test("a favorite report isn't hidden", async () => {
  const { last } = openAt("/setup/manage/reports", { has: ["Setup"] });
  await screen.findByRole("table", { name: "Reports" });
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("switch", { name: "Favorite: Notes still missing" }));
  await waitFor(() =>
    expect(last("PUT /api/v1/displayreports")?.body).toEqual({
      Items: [{ DisplayReportNum: 8704, IsVisibleInSubMenu: true, IsHidden: false }],
    }),
  );
});

test("a user's inbox is one of the lists of the first row", async () => {
  const { last } = openAt("/setup/manage/tasks", { has: ["Setup"] });
  const table = await screen.findByRole("table", { name: "Inboxes" });
  expect(screen.getByText("Show task category")).toBeTruthy();
  const [field] = within(table).getAllByRole("combobox", { name: /^Inbox of/ });
  if (!field) throw new Error("no field");
  fireEvent.click(field);
  const list = await screen.findByRole("listbox");
  expect(within(list).queryByText("Inside billing")).toBeNull();
  expect(within(list).queryByText("Made-up old list")).toBeNull();
  fireEvent.click(within(list).getByText("Made-up billing"));
  await waitFor(() =>
    expect(last("POST /api/v1/userods/SetInboxes")?.body).toMatchObject({ Items: [{ TaskListInBox: 8802 }] }),
  );
});

test("the materials of a code are saved as a whole", async () => {
  const { last, lists } = openAt("/setup/manage/inventory", { has: ["Setup"] });
  const table = await screen.findByRole("table", { name: "Codes with materials" });
  await expectNoAxeFaults();
  const code = (lists.ProcedureCodes as Code[])[0];
  fireEvent.click(within(table).getByRole("button", { name: code?.ProcCode ?? "" }));
  const quantity = await screen.findByLabelText("Quantity of EX-100 Example gloves");
  fireEvent.change(quantity, { target: { value: "0" } });
  const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));
  save();
  expect(await screen.findByText("Please enter a quantity above 0.")).toBeTruthy();
  fireEvent.change(quantity, { target: { value: "1.5" } });
  fireEvent.change(screen.getByLabelText("Add a supply"), { target: { value: "cement" } });
  fireEvent.click(await screen.findByRole("button", { name: "EX-200 Example cement" }));
  save();
  await waitFor(() =>
    expect(last("POST /api/v1/supplyproccodes/ReplaceForCode")?.body).toEqual({
      CodeNum: code?.CodeNum,
      Items: [
        { SupplyNum: 8901, Quantity: 1.5 },
        { SupplyNum: 8902, Quantity: 1 },
      ],
    }),
  );
});

test("a rule doesn't lose its time of day because it was mistyped", async () => {
  const { last } = openAt("/setup/manage/time-cards", { has: ["Setup"] });
  const rules = await screen.findByRole("table", { name: "Rules" });
  fireEvent.click(within(rules).getAllByRole("button")[0] as HTMLElement);
  const panel = await screen.findByRole("complementary", { name: "Edit Time Card Rule" });
  fireEvent.change(within(panel).getByLabelText("Rate 2 after"), { target: { value: "99:99" } });
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await within(panel).findByText(/^Please fix data entry errors first\. Rate 2 after: /);
  expect(last("PUT /api/v1/timecardrules/1")).toBeUndefined();
});

test("several rules are deleted with one question", async () => {
  const { last } = openAt("/setup/manage/time-cards", { has: ["Setup"] });
  const rules = await screen.findByRole("table", { name: "Rules" });
  for (const box of within(rules).getAllByRole("checkbox", { name: /^Select the rule of/ })) fireEvent.click(box);
  fireEvent.click(screen.getByRole("button", { name: "Delete Selected" }));
  const question = await screen.findByRole("dialog", { name: "Delete all selected rules?" });
  expect(question.textContent).toMatch(/All Employees; /);
  fireEvent.click(within(question).getByRole("button", { name: "Delete" }));
  await waitFor(() =>
    expect(last("POST /api/v1/timecardrules/DeleteMany")?.body).toEqual({ TimeCardRuleNums: [8501, 8502] }),
  );
});

test("who is offered for a rule goes by the clinics of their users", () => {
  const user = (UserNum: number, EmployeeNum: number, ClinicNum: number | null) => ({
    UserNum,
    EmployeeNum,
    ClinicNum,
  });
  // 1 has no user, 2 one of the headquarters, 3 one who may work everywhere, 4 one for clinic 30 only.
  const users = [user(12, 2, null), user(13, 3, 31), user(14, 4, 30)];
  const own = [{ UserNum: 14, ClinicNum: 30 }];
  const inClinic = (clinic: number) => [1, 2, 3, 4].filter((one) => worksIn(one, clinic, users, own));
  expect(inClinic(0)).toEqual([1, 2, 3]);
  expect(inClinic(30)).toEqual([3, 4]);
  expect(inClinic(31)).toEqual([3]);
});

test("a rule offers those of the clinic one works in, its own employee too, and brings the usual times", async () => {
  const { last, lists } = openAt("/setup/manage/time-cards", {
    has: ["Setup"],
    clinics: { Enabled: true, IsRestricted: true, ClinicNums: [30] },
    lists: {
      Clinics: [{ ClinicNum: 30, Abbr: "North", Description: "North", IsHidden: false, ItemOrder: 0 }],
      Prefs: [{ PrefName: "EasyNoClinics", ValueString: "0" }],
      Employees: [{ EmployeeNum: 77, FName: "Nora", LName: "North", IsHidden: false }],
      Userods: [{ UserNum: 78, UserName: "nora", EmployeeNum: 77, ClinicNum: 30, IsHidden: false }],
      UserClinics: [{ UserClinicNum: 1, UserNum: 78, ClinicNum: 30 }],
    },
  });
  const rules = await screen.findByRole("table", { name: "Rules" });
  const own = (lists.TimeCardRules as Rule[]).find(({ EmployeeNum }) => EmployeeNum)?.EmployeeNum;
  const named = (lists.Employees as { EmployeeNum: number; FName: string }[]).find((one) => one.EmployeeNum === own);
  fireEvent.click(within(rules).getAllByRole("button", { name: new RegExp(`^${named?.FName}`) })[0] as HTMLElement);
  const panel = await screen.findByRole("complementary", { name: "Edit Time Card Rule" });
  fireEvent.click(within(panel).getByRole("combobox", { name: /^Employee/ }));
  const offered = within(await screen.findByRole("listbox")).getAllByRole("option");
  expect(
    offered.map(({ textContent }) => textContent).filter((one) => !/^(All Employees|None)/.test(one ?? "")),
  ).toEqual([`${named?.FName} Specimen`, "Nora North"]);
  fireEvent.click(offered.find(({ textContent }) => textContent === "Nora North") as HTMLElement);
  fireEvent.click(within(panel).getByRole("button", { name: "Before 6 AM" }));
  fireEvent.click(within(panel).getByRole("button", { name: "After 5 PM" }));
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(last("PUT /api/v1/timecardrules/{}")?.body).toMatchObject({
      EmployeeNum: 77,
      BeforeTimeOfDay: "06:00:00",
      AfterTimeOfDay: "17:00:00",
    }),
  );
});
