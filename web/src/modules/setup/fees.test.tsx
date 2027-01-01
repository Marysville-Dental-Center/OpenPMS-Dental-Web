// SPDX-License-Identifier: AGPL-3.0-or-later
// Fee schedules: their order, groups of clinics, what an increase makes, the file, insurance plans, and the pages against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { changesOf, endText, fileName, fileOf, increased, linesOf, type Run } from "./fee-schedules/feeTools";
import { beginsAnew, faultOf as groupFault, questionOf, takenIn } from "./fee-schedules/groupRules";
import { blueBookOf, type Plan, queryOf, schedFault, schedText, toChange } from "./fee-schedules/planRules";
import { byTypeAndName, draftOf, type FeeSched, faultOf, placesOf, schedsIn } from "./fee-schedules/sched";
import { orderIn } from "./order";
import { countWithoutFee, type Fee, indexOf } from "./procedure-codes/fees";
import { openAt } from "./testing";

giveSizes();

const sched = (FeeSchedNum: number, Description: string, more: object = {}) =>
  ({
    FeeSchedNum,
    Description,
    FeeSchedType: "Normal",
    ItemOrder: FeeSchedNum,
    IsHidden: false,
    IsGlobal: false,
    ...more,
  }) as FeeSched;
const scheds = [
  sched(0, "Standard"),
  sched(1, "Copay", { FeeSchedType: "CoPay" }),
  sched(2, "Basic"),
  sched(3, "Old", { IsHidden: true }),
  sched(4, "Blue", { FeeSchedType: "ManualBlueBook" }),
  sched(5, "Fixed", { FeeSchedType: "FixedBenefit" }),
];

test("which schedules show, and their order", () => {
  const names = (more: object) =>
    schedsIn(scheds, { type: null, withHidden: false, hasBlueBook: false, ...more }).map((one) => one.Description);
  expect(names({})).toEqual(["Standard", "Copay", "Basic", "Fixed"]);
  expect(names({ withHidden: true, hasBlueBook: true })).toHaveLength(6);
  expect(names({ type: "ManualBlueBook" })).toEqual(["Blue"]);
  expect(byTypeAndName(scheds)).toEqual([2, 3, 0, 1, 5, 4]);
  // Two that show are changed; the others keep their places.
  expect(orderIn([0, 1, 2, 3], [2, 0])).toEqual([2, 1, 0, 3]);
  expect(placesOf([2, 1, 0, 3, 4, 5], scheds)).toEqual([
    { FeeSchedNum: 2, ItemOrder: 0 },
    { FeeSchedNum: 0, ItemOrder: 2 },
  ]);
});

test("what a schedule can't be saved with", () => {
  const draft = { ...draftOf(undefined, null), Description: "New" };
  const how = { isNew: true, hasBlueBook: false, hasGroups: false };
  expect(draft.IsGlobal).toBe(true);
  expect(faultOf(draft, how)).toBeNull();
  expect(faultOf({ ...draft, Description: "" }, how)).toMatch(/blank/);
  expect(faultOf(draft, { ...how, hasGroups: true })).toMatch(/Group exists/);
  expect(faultOf({ ...draft, FeeSchedType: "ManualBlueBook" }, how)).toMatch(/Blue Book feature/);
});

test("a group: clinics of other groups, and when all get their fees anew", () => {
  const groups = [
    { key: 1, name: "One", sched: 52, clinics: [71, 72] },
    { key: 2, name: "Two", sched: 52, clinics: [73] },
  ];
  const [one] = groups;
  const draft = { name: "One", sched: 52, clinics: [71, 72], from: 0 };
  const taken = takenIn(groups, 1, 52);
  expect([...taken]).toEqual([73]);
  const fault = (more: object) => groupFault({ ...draft, ...more }, taken, String);
  expect(fault({})).toBeNull();
  expect(fault({ name: " " })).toMatch(/description/);
  expect(fault({ sched: null })).toMatch(/fee schedule/);
  expect(fault({ clinics: [71, 73] })).toMatch(/: 73$/);
  expect(fault({ clinics: [] })).toMatch(/no clinics/);
  expect(beginsAnew(undefined, draft)).toBe(true);
  expect(beginsAnew(one, { ...draft, sched: 51 })).toBe(true);
  expect(questionOf(one, { ...draft, name: "Other" })).toBeNull();
  expect(questionOf(one, { ...draft, clinics: [71] })).toMatch(/Clinics added/);
});

test("an increase rounds as the program does", () => {
  expect(increased(12_600, 5, 0)).toBe(13_200);
  expect(increased(1_000, 5, 0)).toBe(1_100);
  // To the even one, where it lies just between two: 2.50 and 5 % are 2.625, 1.50 and 5 % are 1.575.
  expect(increased(250, 5, 2)).toBe(262);
  expect(increased(150, 5, 2)).toBe(158);
  expect(increased(2_500, 1, 1)).toBe(2_520);
  expect(increased(10_000, -5, 0)).toBe(9_500);
  expect([increased(0, 5, 0), increased(-100, 5, 0)]).toEqual([0, -100]);
});

const fee = (FeeNum: number, CodeNum: number, Amount: number, more: Fee = {}): Fee => ({
  FeeNum,
  CodeNum,
  Amount,
  FeeSched: 51,
  ClinicNum: null,
  ProvNum: null,
  DateEffective: null,
  ...more,
});
const place = { sched: 51, clinic: 0, provider: 0 };
const today = "2027-01-12";

test("only the fees of just this clinic and provider are increased", () => {
  const index = indexOf([fee(1, 5, 100), fee(2, 5, 90, { ProvNum: 3 }), fee(3, 6, 0), fee(4, 7, -1)], today);
  expect(changesOf(index, place, 10, 0).map(({ now, next }) => [now, next])).toEqual([[10_000, 11_000]]);
  expect(changesOf(index, { ...place, provider: 3 }, 10, 0)).toHaveLength(1);
  expect(changesOf(index, { ...place, clinic: 9 }, 10, 0)).toHaveLength(0);
});

test("the file of a schedule, and reading it", () => {
  const codes = [
    { CodeNum: 6, ProcCode: "EX002", AbbrDesc: "B", Descript: "Second", ProcCat: 2 },
    { CodeNum: 5, ProcCode: "EX001", AbbrDesc: "A", Descript: "First", ProcCat: 1 },
  ];
  const fees = [fee(1, 5, 1180), fee(2, 5, 1200, { DateEffective: "2027-06-01" }), fee(3, 6, -1)];
  const how = { isGlobal: false, withFuture: false, today };
  expect(fileOf(codes, fees, place, how)).toBe("EX001\t1,180.00\tA\tFirst\r\nEX002\t\tB\tSecond\r\n");
  const text = fileOf(codes, fees, place, { ...how, withFuture: true });
  expect(text.split("\r\n")).toEqual([
    "EX001\t1,180.00\tA\tFirst\t",
    "EX001\t1,200.00\tA\tFirst\t2027-06-01",
    "EX002\t\tB\tSecond\t",
    "",
  ]);
  const read = linesOf(`${text}EX001\t5\nEX003\tmuch\nno tab\n`, null);
  expect(read.lines).toEqual([
    { ProcCode: "EX001", Amount: 1180, DateEffective: null },
    { ProcCode: "EX001", Amount: 1200, DateEffective: "2027-06-01" },
    { ProcCode: "EX002", Amount: null, DateEffective: null },
  ]);
  expect(read.wrong).toEqual(["EX003: much"]);
  expect(fileName("Made-up PPO, 2027")).toBe("FeesMadeup PPO 2027.txt");
});

test("how a tool went, in words", () => {
  const run = { State: "Done", FeeScheds: 2, Inserted: 3, Updated: 0, Deleted: 1, Unchanged: 0, Skipped: 0 } as Run;
  expect(endText("CopyCode", run)).toBe("2 fee schedules copied, 3 fees added, 1 fees deleted.");
  expect(endText("Clear", { ...run, Inserted: 0, Deleted: 0 })).toBe("Nothing was changed.");
  expect(endText("Copy", { ...run, State: "Cancelled" })).toMatch(/^Stopped/);
});

test("insurance plans: what is looked for, and what can be changed", () => {
  const plan = (PlanNum: number, more: object) =>
    ({
      PlanNum,
      PlanType: "",
      FeeSched: null,
      CopayFeeSched: null,
      AllowedFeeSched: null,
      ManualFeeSchedNum: null,
      IsBlueBookEnabled: false,
      ...more,
    }) as Plan;
  const sought = {
    type: "Normal",
    carrier: " Ex ",
    carrierNot: "",
    withSched: 0,
    withoutSched: 2,
    planType: "",
  } as const;
  expect(queryOf(sought, 1000)).toEqual({
    FeeSchedType: "Normal",
    CarrierName: "Ex",
    FeeSchedNumNot: 2,
    PlanType: "CategoryPercentage",
    Limit: 1000,
    Offset: 1000,
  });
  const fixed = plan(1, { PlanType: "p", CopayFeeSched: 5 });
  const plain = plan(2, { FeeSched: 2, CopayFeeSched: 1 });
  const book = plan(3, { IsBlueBookEnabled: true });
  const how = { scheds, hasBlueBook: false };
  expect(schedText(fixed, "CoPay", scheds)).toBe("");
  expect(schedText(fixed, "FixedBenefit", scheds)).toBe("Fixed");
  expect(schedText(plain, "CoPay", scheds)).toBe("Copay");
  expect(toChange([fixed, plain], "Normal", 2)).toEqual([fixed]);
  expect(schedFault([plain], "FixedBenefit", how)).toMatch(/Fixed Benefit PPO/);
  expect(schedFault([fixed], "CoPay", how)).toMatch(/CoPay/);
  expect(schedFault([plain], "ManualBlueBook", how)).toMatch(/turned off/);
  expect(schedFault([], "Normal", how)).toMatch(/already/);
  expect(schedFault([plain], "Normal", how)).toBeNull();
  expect(blueBookOf([book, plain], "Normal", 2)).toEqual({ isOn: false, count: 1 });
  expect(blueBookOf([book, plain], "Normal", 0)).toEqual({ isOn: true, count: 1 });
  expect(blueBookOf([fixed], "Normal", 0)).toBeNull();
});

const has = ["Setup", "FeeSchedEdit", "ProviderFeeEdit", "SecurityAdmin", "InsPlanEdit"];
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const answer = async (yes: string) =>
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: yes }));

test("a schedule is changed, with a note; hiding asks first", async () => {
  const { last } = openAt("/setup/fees", { has });
  await screen.findByRole("table", { name: "Fee schedules" });
  expect(screen.queryByText("Made-up PPO of old")).toBeNull();
  await expectNoAxeFaults();
  press("Made-up PPO");
  fireEvent.change(await screen.findByLabelText(/^Description/), { target: { value: "Made-up PPO 2" } });
  press("Add a note");
  fireEvent.change(screen.getByLabelText(/^Note/), { target: { value: "New fees came." } });
  press("Save the note");
  await waitFor(() =>
    expect(last("POST /api/v1/feeschednotes")?.body).toMatchObject({ FeeSchedNum: 52, Note: "New fees came." }),
  );
  await screen.findByText("New fees came.");
  fireEvent.click(screen.getByRole("switch", { name: /^Hidden/ }));
  await answer("Hide");
  await waitFor(() => expect(screen.getByRole("switch", { name: /^Hidden/ })).toHaveProperty("checked", true));
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() =>
    expect(last("PUT /api/v1/feescheds/{}")?.body).toEqual({ Description: "Made-up PPO 2", IsHidden: true }),
  );
});

test("a schedule that a patient has can't be hidden, and who it is is said", async () => {
  openAt("/setup/fees", { has });
  await screen.findByRole("table", { name: "Fee schedules" });
  press("Made-up copay");
  fireEvent.click(await screen.findByRole("switch", { name: /^Hidden/ }));
  await screen.findByText(/in use by the following non-deleted patients: Demo, Ines; Model, Carla$/);
  await answer("OK");
  expect(screen.getByRole("switch", { name: /^Hidden/ })).toHaveProperty("checked", false);
});

test("somebody restricted to clinics may only look at the groups", async () => {
  openAt("/setup/fees?view=groups", { has, clinics: { Enabled: true, IsRestricted: true, ClinicNums: [71] } });
  fireEvent.click(await screen.findByRole("button", { name: "North and West" }));
  await screen.findByRole("heading", { name: "Clinics in the group" });
  expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  expect(screen.queryByRole("button", { name: /^Take out/ })).toBeNull();
});

test("a group gets another clinic", async () => {
  const clinics = { Enabled: true, ClinicNums: [71, 72, 73] };
  const { last } = openAt("/setup/fees?view=groups", { has, clinics });
  fireEvent.click(await screen.findByRole("button", { name: "North and West" }));
  fireEvent.click(await screen.findByRole("button", { name: "Add South" }));
  await expectNoAxeFaults();
  press("Save");
  await answer("Continue");
  await waitFor(() =>
    expect(last("POST /api/v1/feeschedgroups/Save")?.body).toEqual({
      FeeSchedGroupNum: 1,
      Description: "North and West",
      FeeSchedNum: 52,
      ClinicNums: [71, 72, 73],
    }),
  );
});

test("an increase shows what it does, asks what the server wants to know, and is followed to its end", async () => {
  const { last } = openAt("/setup/fees?view=tools", { has });
  await screen.findByText("Select Fees");
  fireEvent.click(screen.getByRole("radio", { name: "Increase" }));
  fireEvent.change(screen.getByLabelText("Provider"), { target: { value: "1" } });
  press(/^Increase \d+ fees/);
  fireEvent.change(screen.getByLabelText("Percent"), { target: { value: "10" } });
  await screen.findByText("209.00");
  await expectNoAxeFaults();
  press("Increase 1 fees");
  await answer("Increase");
  await answer("Yes");
  await waitFor(() =>
    expect(last("POST /api/v1/fees/ToolRuns")?.body).toMatchObject({
      Kind: "Increase",
      FeeSched: 51,
      ProvNum: 1,
      Percent: 10,
      RoundTo: 0,
      Answers: { only_overrides: "Yes" },
    }),
  );
  await screen.findByText(/2 of 5/);
  await screen.findByText("5 fees changed.", {}, { timeout: 4_000 });
});

test("Clear says how many fees go: of the chosen clinic and provider alone, also those to come", async () => {
  const { last, routes } = openAt("/setup/fees?view=tools", { has });
  const row = (FeeNum: number, ProvNum: number, DateEffective: string | null) => ({
    ...{ FeeNum, FeeSched: 51, CodeNum: FeeNum, ClinicNum: null, ProvNum, Amount: 10, DateEffective },
  });
  routes["GET /api/v1/fees"] = () => ({
    Items: [row(1, 1, null), row(2, 1, "2030-01-01"), row(3, 2, null)],
    Next: null,
  });
  await screen.findByText("Select Fees");
  fireEvent.click(screen.getByRole("radio", { name: "Clear" }));
  fireEvent.change(screen.getByLabelText("Provider"), { target: { value: "1" } });
  press("Clear");
  within(await screen.findByRole("dialog")).getByText(
    /including fees with a future effective date\. These are 2 fees\./,
  );
  await answer("Clear");
  await waitFor(() => expect(last("POST /api/v1/fees/ToolRuns")?.body).toMatchObject({ Kind: "Clear", ProvNum: 1 }));
});

test("Update Fees says which codes have no fee, as their procedures get $0.00", async () => {
  const { last, routes } = openAt("/setup/fees?view=tools", { has });
  const row = (CodeNum: number, Amount: number, DateEffective: string | null = null) => ({
    ...{ FeeNum: CodeNum, FeeSched: 51, CodeNum, ClinicNum: null, ProvNum: null, Amount, DateEffective },
  });
  routes["GET /api/v1/fees"] = () => ({ Items: [row(1, 10), row(2, 0), row(4, -1)], Next: null });
  await screen.findByText("Select Fees");
  fireEvent.click(screen.getByRole("radio", { name: "Global Updates" }));
  press("Update Fees");
  const question = within(await screen.findByRole("dialog"));
  question.getByText(
    /Up to \d+ codes have no fee in a provider's fee schedule \(\d+ in .*: planned procedures with these codes go to \$0\.00, also fees typed by hand\./,
  );
  expect(last("POST /api/v1/fees/ToolRuns")).toBeUndefined();
  fireEvent.click(question.getByRole("button", { name: "Continue" }));
  await waitFor(() => expect(last("POST /api/v1/fees/ToolRuns")?.body).toMatchObject({ Kind: "UpdateFees" }));
});

test("a code without a fee: none at all, one that says so, or one that is only to come", () => {
  const fee = (CodeNum: number, Amount: number, DateEffective: string | null = null) =>
    ({ FeeNum: CodeNum, FeeSched: 51, CodeNum, ClinicNum: null, ProvNum: null, Amount, DateEffective }) as Fee;
  const fees = [fee(1, 10), fee(2, 0), fee(3, -1), fee(4, 50, "2030-01-01")];
  expect(countWithoutFee([1, 2, 3, 4, 5], fees, "2027-01-12")).toBe(3);
});

test("marked plans get another fee schedule", async () => {
  const { last } = openAt("/setup/fees?view=plans", { has });
  await screen.findByText("3 plans");
  await screen.findByText("Example Works");
  press("Select All");
  press("Change fee schedule");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Made-up PPO" }));
  await answer("Change them");
  // One of them has Blue Book on, and the practice uses it.
  await answer("Yes");
  await waitFor(() =>
    expect(last("POST /api/v1/insplans/ChangeFeeSched")?.body).toEqual({
      PlanNums: [801, 802],
      FeeSchedType: "Normal",
      FeeSchedNum: 52,
      IsBlueBookEnabled: false,
    }),
  );
  await screen.findByText("Plans changed: 2");
  await expectNoAxeFaults();
});

test("fees aren't changed from a date that can't be read: blank would be at once", async () => {
  const { last } = openAt("/setup/fees?view=tools", { has });
  await screen.findByText("Select Fees");
  fireEvent.click(screen.getByRole("radio", { name: "Increase" }));
  fireEvent.change(screen.getByLabelText("Provider"), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText("Percent"), { target: { value: "10" } });
  await screen.findByText("209.00");
  fireEvent.change(screen.getByLabelText("New Effective Date"), { target: { value: "13/45/2026" } });
  press("Increase 1 fees");
  await answer("Increase");
  await screen.findByText(/^Please fix data entry errors first\. New Effective Date: /);
  expect(last("POST /api/v1/fees/ToolRuns")).toBeUndefined();
});
