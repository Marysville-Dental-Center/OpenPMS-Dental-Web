// SPDX-License-Identifier: AGPL-3.0-or-later
// The patient's insurance as a person meets it: reading it, adding a plan, history, adjustments, pending insurance, a discount plan.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import "../pages/family";
import "../pages/patient-insurance";
import { familyOf, person, rowsOf } from "../testing";
import "../pages/insurance-plan";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });

const rows = rowsOf({
  prefs: { EasyNoClinics: "1" },
  Carriers: [
    { CarrierNum: 2, CarrierName: "Test Insurance", Phone: "(503)555-0120", IsHidden: false },
    { CarrierNum: 3, CarrierName: "Test Mutual", Phone: "", IsHidden: false },
  ],
  Employers: [{ EmployerNum: 1, EmpName: "Example Works" }],
  CodeGroups: [{ CodeGroupNum: 1, GroupName: "Exam", ItemOrder: 0, ShowInHistory: true, IsPerioFourQuads: false }],
  Defs: [{ DefNum: 961, Category: "AdjTypes", ItemName: "Plan Discount", ItemOrder: 0 }],
});
const members = [person(912, "Anna", { Birthdate: "1980-05-02" }), person(913, "Ben"), person(914, "Jo")];
const item = (at: number, GroupName: string) => ({
  PatPlan: { PatPlanNum: at, PatNum: 912, Ordinal: at, IsPending: false, Relationship: "Self" },
  InsSub: { InsSubNum: at, PlanNum: at, Subscriber: 912, SubscriberID: `SI-00${at}` },
  InsPlan: { PlanNum: at, GroupName, GroupNum: "1001", PlanType: "", MonthRenew: 0 },
  Carrier: { CarrierNum: 2, CarrierName: "Test Insurance" },
  Employer: null,
});
const amounts = { IsTerminated: false, AnnualMax: 1500, InsUsed: 300, PendingInsEst: 100, RemainingAfterPending: 1100 };
const pending = {
  InsPendingNum: 5,
  PatNum: 912,
  PatNumSubscriber: 913,
  Ordinal: 0,
  Relationship: "Spouse",
  SubscriberID: "SI-77",
  CarrierName: "Test Insurance",
  GroupNum: "1002",
  GroupName: "",
  Employer: "",
  Phone: "",
};

let granted: string[];
/** What Family knows of the patient. */
let own: object;
let others: Record<string, (say: Say) => Response>;
let asked: { name: string; query: URLSearchParams; body?: Record<string, unknown>; headers: Headers }[];
type Say = (status: number, body?: unknown) => Response;

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Front Desk" },
  EndsAt: "2027-03-10T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};

async function serve(address: string, { method = "GET", body, headers: sent }: RequestInit & { body?: string }) {
  const url = new URL(address, "http://x");
  const name = `${method} ${url.pathname.replace("/api/v1", "")}`;
  asked.push({ name, query: url.searchParams, headers: new Headers(sent), ...(body && { body: JSON.parse(body) }) });
  const say: Say = (status, answer) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag: '"1"' },
    });
  const other = others[name];
  if (other) return other(say);
  if (name === "GET /app/session") return say(200, session);
  if (name === "GET /capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (name === "GET /auth/me") return say(200, { Permissions: granted.map((PermType) => ({ PermType })) });
  if (name === "GET /referencedata")
    return say(200, {
      Items: (url.searchParams.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: rows[Name as keyof typeof rows] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  if (name === "GET /familymodules/912") return say(200, familyOf(own, members));
  if (name === "GET /patplans/Summary") {
    const { Insurance = [] } = own as Schemas["FamilyModule"];
    return say(200, { PatNum: 912, Items: (Insurance[0]?.Items ?? []).map((one) => ({ ...one, ...amounts })) });
  }
  if (/^GET \/insplans\/\d+\/Edit$/.test(name))
    return say(200, {
      Plan: {},
      Adjustments: [
        { ClaimProcNum: 31, ETag: '"a"', PlanNum: 1, ProcDate: "2027-01-05", InsPayAmt: 120, DedApplied: 50 },
      ],
      DateEligibilityVerified: null,
      DateBenefitsVerified: "2026-12-29",
      Covers: [912],
    });
  if (name === "POST /patients/Search") return say(200, { Items: [], HasMore: false });
  if (/^GET \/patients\/\d+\/InsPlansToChoose$/.test(name)) return say(200, { PatPlans: [], InsSubs: [] });
  if (name === "GET /discountplansubs") return say(200, { Items: [], Next: null });
  if (name === "GET /payortypes") return say(200, { Items: [] });
  return say(204);
}

class Stream extends EventTarget {
  close() {}
}

beforeEach(() => {
  asked = [];
  others = {};
  own = {};
  granted = ["FamilyModule", "PatientEdit", "InsPlanEdit", "InsuranceVerification", "CarrierCreate"];
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
  setSession(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const sent = (name: string) => asked.filter((one) => one.name === name);
const open = (address = "/patients/912/insurance") => {
  window.history.replaceState(null, "", address);
  render(<Frame />);
};
const insured = (...Items: object[]) => ({ Insurance: [{ PatNum: 912, Items }] });
const button = (name: RegExp | string) => screen.findByRole("button", { name });
const press = async (name: RegExp | string) => fireEvent.click(await button(name));
const card = async (title: string) => {
  const heading = await screen.findByRole("heading", { name: title, level: 2 });
  return heading.closest("section") as HTMLElement;
};
const pick = async (name: RegExp) => fireEvent.click(await screen.findByRole("radio", { name }));
const choose = async (label: string, text: string) => {
  const select = (await screen.findByLabelText(new RegExp(`^${label}`))) as HTMLSelectElement;
  const option = [...select.options].find((one) => one.textContent === text);
  fireEvent.change(select, { target: { value: option?.value } });
};
const isClosed = (label: string) => waitFor(() => expect(screen.queryByLabelText(label)).toBeNull());
const problem = (status: number, code: string, more = {}) => ({ title: "No", status, code, ...more });

test("one plan stands with what is left of it, its history and when it was verified beside it", async () => {
  own = insured(item(1, "Sample PPO"));
  open();
  const remaining = await card("Insurance remaining");
  expect(await within(remaining).findByText("$1,100 of $1,500 left")).toBeTruthy();
  const history = await card("Insurance history");
  expect(within(history).getByText("No History")).toBeTruthy();
  const verified = await card("Last verified");
  expect(await within(verified).findByText("Never")).toBeTruthy();
  const back = within(screen.getByRole("main")).getByRole("link", { name: "Family" });
  expect(back.getAttribute("href")).toBe("/patients/912/family");
  await expectNoAxeFaults();

  others["POST /insplans/Save"] = (say) => say(200, { Warnings: [] });
  fireEvent.click(within(verified).getByRole("button", { name: "Eligibility now" }));
  await waitFor(() => expect(sent("POST /insplans/Save")).toHaveLength(1));
  const [save] = sent("POST /insplans/Save");
  expect(save?.headers.get("If-Match")).toBe('"1"');
  expect(Object.keys(save?.body ?? {})).toEqual(["PlanNum", "PatPlanNum", "DateEligibilityVerified"]);
});

test("two plans stand side by side, each with its own history", async () => {
  own = insured(item(2, "Test Dental Plan"), item(1, "Sample PPO"));
  open();
  const first = await card("Sample PPO");
  expect(within(first).getByText("Primary")).toBeTruthy();
  expect(within(first).getByRole("button", { name: "Edit history" })).toBeTruthy();
  expect(within(await card("Test Dental Plan")).getByText("Secondary")).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Insurance remaining" })).toBeNull();
  await expectNoAxeFaults();
});

test("without insurance it says so; Add insurance begins with the patient as the subscriber", async () => {
  open();
  expect(await screen.findByText("No insurance.")).toBeTruthy();
  await press("Add insurance");
  expect(await screen.findByRole("radio", { name: /New plan/ })).toHaveProperty("disabled", false);
  await press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain("Please select a plan first.");
  await expectNoAxeFaults();
});

const choice = (InsSubNum: number, more = {}) => ({
  InsSubNum,
  PlanNum: InsSubNum,
  Subscriber: 913,
  SubscriberName: null,
  CarrierName: "Test Insurance",
  PatPlanCount: 1,
  IsPlanGone: false,
  ...more,
});

/** As far as the plan, with Ben as the subscriber. */
async function addAsSpouse() {
  own = insured(item(1, "Sample PPO"));
  others["GET /patients/913/InsPlansToChoose"] = (say) =>
    say(200, { InsSubs: [choice(1), choice(8), choice(9, { IsPlanGone: true }), choice(7, { Subscriber: 914 })] });
  others["GET /insplans"] = (say) =>
    say(200, { Items: [{ PlanNum: 8, GroupName: "Example Group", GroupNum: "1008" }], Next: null });
  others["POST /patplans/Add"] = (say) =>
    say(200, { Plan: { PlanNum: 8 }, PatPlan: { PatPlanNum: 40 }, Adjustments: [] });
  open();
  await press("Add insurance");
  fireEvent.click(await screen.findByRole("radio", { name: "No" }));
  await pick(/Ben Sample/);
  // What one has already, and what is gone, can't be chosen; the plans of others aren't there.
  expect(await screen.findByRole("radio", { name: /already has this plan/ })).toHaveProperty("disabled", true);
  expect(screen.getByRole("radio", { name: /no longer exists/ })).toHaveProperty("disabled", true);
  expect(screen.getAllByRole("radio", { name: /Test Insurance/ })).toHaveLength(3);
  await pick(/Example Group/);
  await press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain("Please select a relationship first.");
  expect(sent("POST /patplans/Add")).toEqual([]);
  await choose("Rel'ship to Sub", "Spouse");
  await choose("Order", "1 (Primary)");
  await expectNoAxeFaults();
}

test("a plan of somebody in the family is added with the relationship and the order that were chosen", async () => {
  await addAsSpouse();
  others["POST /insplans/Save"] = (say) => say(200, { Warnings: [] });
  await press("Save");
  await isClosed("Order");
  expect(sent("POST /patplans/Add")[0]?.body).toEqual({ PatNum: 912, Subscriber: 913, InsSubNum: 8 });
  expect(sent("POST /insplans/Save")[0]?.body).toMatchObject({
    PlanNum: 8,
    PatPlanNum: 40,
    IsNewPatPlan: true,
    PatPlan: { Relationship: "Spouse", Ordinal: 1 },
  });
  expect(sent("POST /patplans/40/CancelNew")).toEqual([]);
});

test("when the second step fails, the coverage that was begun goes again and the form stays", async () => {
  await addAsSpouse();
  others["POST /insplans/Save"] = (say) => say(422, problem(422, "validation", { title: "Not this way" }));
  others["POST /patplans/40/CancelNew"] = (say) => say(200, {});
  await press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain("Not this way");
  expect(sent("POST /patplans/40/CancelNew")).toHaveLength(1);
  expect(screen.getByLabelText(/^Order/)).toBeTruthy();
});

test("history: one date is typed and only that is sent, for the plan it belongs to", async () => {
  own = insured(item(1, "Sample PPO"));
  const date = { ProcNum: 61, ProcStatus: "C", ProcDate: "2026-11-12", MayChange: false, MayRemove: false };
  others["GET /procedurelogs/InsuranceHistory/Edit"] = (say) =>
    say(200, {
      CarrierName: "Test Insurance",
      GroupName: "Sample PPO",
      GroupNum: "1001",
      Rows: [
        { CodeGroupNum: 1, Quadrant: "", Description: "Exam", HasValidHistProcCode: true, Dates: [date] },
        { CodeGroupNum: 2, Quadrant: "", Description: "Scaling", HasValidHistProcCode: true, Dates: [] },
      ],
    });
  others["POST /procedurelogs/InsuranceHistory/Save"] = (say) => say(200, { Warnings: ["Scaling was not saved."] });
  open();
  fireEvent.click(within(await card("Insurance history")).getByRole("button", { name: "Edit" }));
  const exam = await screen.findByRole("region", { name: "Exam" });
  expect(within(exam).getByText(/From a completed procedure/)).toBeTruthy();
  expect(screen.getByText(/Adding a date creates an Existing Other procedure\./)).toBeTruthy();
  await expectNoAxeFaults();
  const scaling = screen.getByRole("region", { name: "Scaling" });
  const field = within(scaling).getByLabelText("Most Recent");
  fireEvent.change(field, { target: { value: "2/3/2026" } });
  fireEvent.blur(field);
  await press("Save");
  await waitFor(() => expect(sent("POST /procedurelogs/InsuranceHistory/Save")).toHaveLength(1));
  expect(sent("POST /procedurelogs/InsuranceHistory/Save")[0]?.body).toMatchObject({
    PatNum: 912,
    InsSubNum: 1,
    Items: [{ CodeGroupNum: 2, Quadrant: "", ProcDate: "2026-02-03" }],
  });
  // What wasn't saved stays to be read.
  expect(await screen.findByText("Scaling was not saved.")).toBeTruthy();
});

test("what was used elsewhere is added, changed and deleted where the remaining amounts stand", async () => {
  own = insured(item(1, "Sample PPO"));
  others["POST /claimprocs/Adjustment"] = (say) => say(200, {});
  others["DELETE /claimprocs/31"] = (say) => say(200, {});
  open();
  fireEvent.click(await within(await card("Insurance remaining")).findByRole("button", { name: "Details" }));
  await press("Add");
  const used = await screen.findByLabelText("Insurance Used");
  fireEvent.change(used, { target: { value: "75.5" } });
  fireEvent.blur(used);
  await expectNoAxeFaults();
  await press("Save adjustment");
  await waitFor(() => expect(sent("POST /claimprocs/Adjustment")).toHaveLength(1));
  expect(sent("POST /claimprocs/Adjustment")[0]?.body).toMatchObject({
    PatNum: 912,
    PlanNum: 1,
    InsSubNum: 1,
    InsPayAmt: 75.5,
    DedApplied: 0,
    InsEditLog: true,
  });
  await press(/^Edit the adjustment of/);
  await press("Delete");
  const question = await screen.findByRole("dialog", { name: "Delete?" });
  fireEvent.click(within(question).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(sent("DELETE /claimprocs/31")).toHaveLength(1));
  const [gone] = sent("DELETE /claimprocs/31");
  expect([gone?.headers.get("If-Match"), gone?.query.get("Context")]).toEqual(['"a"', "InsuranceAdjustment"]);
});

test("with two plans each one's adjustments have a name of their own, and a fault ends with one full stop", async () => {
  own = insured(item(1, "Sample PPO"), item(2, "Test Dental Plan"));
  others["GET /insplans/2/Edit"] = (say) =>
    say(404, { type: "about:blank", title: "No", status: 404, code: "operation_not_allowed" });
  open();
  await press("Insurance remaining");
  await screen.findByRole("button", { name: /^Edit the adjustment of/ });
  const names = screen
    .getAllByRole("region", { name: /^Adjustments to Insurance Benefits, / })
    .map((one) => within(one).getByRole("heading").textContent);
  expect(new Set(names).size).toBe(2);
  expect((await screen.findByText(/^The adjustments cannot be shown now\./)).textContent).toMatch(/[^.]\.$/);
  await expectNoAxeFaults();
});

/** The panel of what Anna entered. */
async function review() {
  own = { InsPendings: [pending] };
  others["GET /inspendings/5"] = (say) => say(200, pending);
  others["GET /insplans"] = (say) =>
    say(200, {
      Items: [
        { PlanNum: 8, GroupNum: "1002" },
        { PlanNum: 9, GroupNum: "1003" },
      ].map((one) => ({ ...one, CarrierNum: 2 })),
      Next: null,
    });
  others["GET /inssubs"] = (say) =>
    say(200, { Items: [{ InsSubNum: 50, PlanNum: 8, Subscriber: 913, SubscriberID: "SI77" }], Next: null });
  others["GET /patients/912/InsPlansToChoose"] = (say) =>
    say(200, { InsSubs: [], InsPendings: [{ ...pending }, { ...pending, InsPendingNum: 6, PatNum: 914 }] });
  open();
  await press("Review");
}

test("pending insurance: the carrier and the plan that fit are chosen, and it is saved before it is converted", async () => {
  await review();
  expect(await screen.findByRole("radio", { name: /^Test Insurance/ })).toHaveProperty("checked", true);
  await waitFor(() => expect(screen.getByRole("radio", { name: /group 1002/ })).toHaveProperty("checked", true));
  expect(screen.queryByRole("radio", { name: /group 1003/ })).toBeNull();
  expect(await screen.findByText(/existing one, ID SI77/)).toBeTruthy();
  expect(await screen.findByRole("checkbox", { name: "Jo Sample" })).toHaveProperty("checked", true);
  await expectNoAxeFaults();
  fireEvent.change(screen.getByLabelText("Group Name"), { target: { value: " Example Group " } });
  others["PUT /inspendings/5"] = (say) => say(200, pending);
  others["POST /inspendings/5/Convert"] = (say) => say(200, { IsPlanCreated: false, PatNumsChanged: [912, 914] });
  await press("Convert");
  expect(await screen.findByText(/Converted to insurance\./)).toBeTruthy();
  expect(sent("PUT /inspendings/5")[0]?.body).toEqual({ GroupName: "Example Group" });
  expect(sent("POST /inspendings/5/Convert")[0]?.body).toEqual({
    CarrierNum: 2,
    PlanNum: 8,
    Ordinal: 1,
    AlsoInsPendingNums: [6],
  });
});

test("the plan that came of pending insurance opens without a question about what was typed", async () => {
  await review();
  await waitFor(() => expect(screen.getByRole("radio", { name: /group 1002/ })).toHaveProperty("checked", true));
  fireEvent.change(screen.getByLabelText("Group Name"), { target: { value: "Example Group" } });
  others["PUT /inspendings/5"] = (say) => say(200, pending);
  others["POST /inspendings/5/Convert"] = (say) =>
    say(200, { IsPlanCreated: true, PlanNum: 40, PatPlanNums: [41], InsSubNum: 43, PatNumsChanged: [912] });
  await press("Convert");
  await press("Open plan");
  await waitFor(() => expect(window.location.pathname + window.location.search).toBe("/insurance/plans/40?patplan=41"));
});

test("pending insurance that somebody else has converted says so, and what can't be is said before it is sent", async () => {
  await review();
  const id = await screen.findByLabelText("Subscriber ID");
  fireEvent.change(id, { target: { value: " - " } });
  await press("Save changes");
  expect((await screen.findByRole("alert")).textContent).toContain("The subscriber ID is blank.");
  expect(sent("PUT /inspendings/5")).toEqual([]);
  fireEvent.change(id, { target: { value: "SI-78" } });
  others["PUT /inspendings/5"] = (say) => say(404, problem(404, "not_found"));
  await press("Save changes");
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("already converted or deleted"));
});

test("a colleague has changed the pending insurance meanwhile: what was typed stays, and the next save goes through", async () => {
  await review();
  const phone = await screen.findByLabelText("Phone");
  fireEvent.change(phone, { target: { value: "555-0199" } });
  others["GET /inspendings/5"] = (say) => say(200, { ...pending, GroupName: "Example Group" });
  others["PUT /inspendings/5"] = (say) => say(412, problem(412, "precondition_failed"));
  await press("Save changes");
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Somebody else has changed this"));
  expect(screen.getByLabelText("Phone")).toHaveProperty("value", "555-0199");
  expect(screen.getByLabelText("Group Name")).toHaveProperty("value", "Example Group");
  others["PUT /inspendings/5"] = (say) => say(200, pending);
  await press("Save changes");
  await isClosed("Group Name");
  expect(sent("PUT /inspendings/5").at(-1)?.body).toEqual({ Phone: "555-0199" });
});

const savings = {
  DiscountPlanNum: 1,
  Description: "Sample Savings",
  FeeSchedNum: null,
  DefNum: 961,
  PlanNote: "Yearly",
};

test("a discount plan is chosen with its dates; the plan's own note is sent only when it was changed", async () => {
  others["GET /discountplans"] = (say) =>
    say(200, { Items: [savings, { DiscountPlanNum: 2, Description: "Old Savings", IsHidden: true }], Next: null });
  others["POST /discountplansubs/Save"] = (say) => say(200, {});
  open();
  await press("More for insurance");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Discount Plan" }));
  await press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain("Please select another plan.");
  fireEvent.click(screen.getByLabelText(/^Discount Plan/));
  expect(screen.queryByRole("option", { name: "Old Savings" })).toBeNull();
  fireEvent.click(await screen.findByRole("option", { name: "Sample Savings" }));
  expect(screen.getByText("Plan Discount")).toBeTruthy();
  expect(screen.getByText("Discount Plan ID").nextElementSibling?.textContent).toBe(String(savings.DiscountPlanNum));
  expect(screen.getByLabelText("Plan Note")).toHaveProperty("value", "Yearly");
  await expectNoAxeFaults();
  await press("Save");
  await isClosed("Plan Note");
  expect(sent("POST /discountplansubs/Save")[0]?.body).toEqual({
    PatNum: 912,
    DiscountPlanNum: 1,
    DateEffective: null,
    DateTerm: null,
    SubNote: "",
  });
});

test("dropping a discount plan asks once, and may keep the note about the patient", async () => {
  const sub = { DiscountSubNum: 4, PatNum: 912, DiscountPlanNum: 1, SubNote: "Paid in cash" };
  own = { DiscountPlanSub: sub, DiscountPlan: { ...savings, ExamFreqLimit: 2 } };
  others["POST /discountplansubs/4/Drop"] = (say) => say(200, {});
  others["GET /discountplansubs"] = (say) => say(200, { Items: [sub], Next: null });
  open();
  expect((await button(/^Add insurance/)).getAttribute("aria-disabled")).toBe("true");
  await expectNoAxeFaults();
  fireEvent.click(within(await card("Sample Savings")).getByRole("button", { name: "Drop" }));
  const question = await screen.findByRole("dialog", { name: "Drop Discount Plan?" });
  fireEvent.click(within(question).getByRole("button", { name: "Save the note and drop" }));
  await waitFor(() => expect(sent("POST /discountplansubs/4/Drop")).toHaveLength(1));
  expect(sent("POST /discountplansubs/4/Drop")[0]?.body).toEqual({ SaveNote: true, SubNote: "Paid in cash" });
  expect(await screen.findByText("Dropped.")).toBeTruthy();
});

test("where the other program has the families too, a discount plan is shown and not changed", async () => {
  own = {
    DiscountPlanSub: { DiscountSubNum: 4, PatNum: 912, DiscountPlanNum: 1, SubNote: "" },
    DiscountPlan: { ...savings, ExamFreqLimit: 2 },
  };
  rows.HL7Defs = [{ HL7DefNum: 1, IsEnabled: true, InternalType: "HL7v2_6", ShowDemographics: "Hide" }] as never;
  try {
    open();
    const plan = within(await card("Sample Savings"));
    for (const name of ["Edit", "Drop"])
      expect(plan.getByRole("button", { name }).getAttribute("aria-disabled"), name).toBe("true");
    expect(plan.getAllByText("Patients come from the other program.")).toHaveLength(2);
    await expectNoAxeFaults();
  } finally {
    delete rows.HL7Defs;
  }
});

test("where the other program has the families too, a coverage is shown and not changed", async () => {
  rows.HL7Defs = [{ HL7DefNum: 1, IsEnabled: true, InternalType: "HL7v2_6", ShowDemographics: "Hide" }] as never;
  own = insured(item(1, "Sample PPO"));
  try {
    open();
    await screen.findByRole("button", { name: "Open plan" });
    expect((await button(/^Add insurance/)).getAttribute("aria-disabled")).toBe("true");
    for (const one of screen.getAllByRole("button", { name: /^(Edit|Eligibility now|Benefits now)$/ }))
      expect(one.getAttribute("aria-disabled"), one.textContent ?? "").toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "More for Sample PPO" }));
    const menu = within(await screen.findByRole("menu"));
    const isOff = (name: RegExp) => menu.getByRole("menuitem", { name }).getAttribute("aria-disabled");
    expect([/^Insurance history/, /^Changes of this/, /^Drop/].map(isOff)).toEqual(["true", null, "true"]);
    await expectNoAxeFaults();
  } finally {
    delete rows.HL7Defs;
  }
});

test("a discount plan that somebody else has changed since one was asked isn't dropped", async () => {
  const theirs = { DiscountSubNum: 4, PatNum: 912, DiscountPlanNum: 1, SubNote: "Paid by card" };
  own = { DiscountPlanSub: { ...theirs, SubNote: "" }, DiscountPlan: { ...savings, ExamFreqLimit: 2 } };
  others["GET /discountplansubs"] = (say) => say(200, { Items: [theirs], Next: null });
  open();
  fireEvent.click(within(await card("Sample Savings")).getByRole("button", { name: "Drop" }));
  const question = await screen.findByRole("dialog", { name: "Drop Discount Plan?" });
  fireEvent.click(within(question).getByRole("button", { name: "Drop" }));
  expect(await screen.findByText(/changed this discount plan meanwhile, so nothing was dropped/)).toBeTruthy();
  expect(sent("POST /discountplansubs/4/Drop")).toEqual([]);
});

test("without Insurance Plan Edit pending insurance can be read, and its buttons say what is missing", async () => {
  granted = ["FamilyModule"];
  await review();
  const convert = await button(/^Convert/);
  expect(convert.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(convert);
  expect(sent("POST /inspendings/5/Convert")).toEqual([]);
});

test("the page of a new plan opens with what was chosen, and nothing is stored for it", async () => {
  open();
  await press("Add insurance");
  await pick(/New plan/);
  await press("Save");
  await waitFor(() =>
    expect(window.location.pathname + window.location.search).toBe(
      "/insurance/plans/new?patient=912&subscriber=912&relation=Self&order=1",
    ),
  );
  expect(sent("POST /patplans/Add")).toEqual([]);
  expect(sent("POST /insplans/Save")).toEqual([]);
});

test("what was begun and never saved is no primary insurance: it says so, and can be finished or removed", async () => {
  const begun = { ...item(1, ""), InsPlan: { PlanNum: 1, GroupName: "", CarrierNum: null }, Carrier: {} };
  own = insured(begun);
  others["GET /insplans/1/Edit"] = (say) =>
    say(200, { Plan: { PlanNum: 1 }, PatPlan: begun.PatPlan, OtherSubscriptionCount: 0, Adjustments: [], Covers: {} });
  others["POST /patplans/1/CancelNew"] = (say) => say(200, {});
  open();
  const shown = within(await card("Insurance that was not finished"));
  expect(shown.getByText("Not finished")).toBeTruthy();
  expect(shown.queryByText("Primary")).toBeNull();
  await expectNoAxeFaults(document.body);
  fireEvent.click(shown.getByRole("button", { name: "Remove" }));
  fireEvent.click(await within(await screen.findByRole("dialog")).findByRole("button", { name: "Remove" }));
  await waitFor(() => expect(sent("POST /patplans/1/CancelNew").map((one) => one.body)).toEqual([{ IsNewPlan: true }]));
  fireEvent.click(shown.getByRole("button", { name: "Go on" }));
  await waitFor(() => expect(window.location.pathname + window.location.search).toBe("/insurance/plans/1?patplan=1"));
});

test("Open plan leads to its page, and Drop takes the coverage away after a question", async () => {
  own = insured(item(1, "Sample PPO"));
  others["GET /patplans/1"] = (say) => say(200, item(1, "").PatPlan);
  open();
  await press("More for Sample PPO");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Drop" }));
  fireEvent.click(await within(await screen.findByRole("dialog")).findByRole("button", { name: "Drop" }));
  await waitFor(() => expect(sent("DELETE /patplans/1")).toHaveLength(1));
  await press("Open plan");
  await waitFor(() => expect(window.location.pathname + window.location.search).toBe("/insurance/plans/1?patplan=1"));
});

const lost = () => {
  throw new TypeError("Failed to fetch");
};

test("added insurance whose last answer was lost stays, as it may be complete", async () => {
  await addAsSpouse();
  others["POST /insplans/Save"] = lost;
  await press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain("It may have been saved");
  expect(sent("POST /patplans/40/CancelNew")).toEqual([]);
  // The same again is the same save: nothing is added a second time.
  others["POST /insplans/Save"] = (say) => say(200, { Warnings: [] });
  await press("Save");
  await isClosed("Order");
  expect(sent("POST /patplans/Add")).toHaveLength(1);
  const [first, second] = sent("POST /insplans/Save").map((one) => one.headers.get("Idempotency-Key"));
  expect(second).toBe(first);
});

test("a colleague has changed the discount plan meanwhile: it is said, and only what was typed is put in place of theirs", async () => {
  const sub = { DiscountSubNum: 4, PatNum: 912, DiscountPlanNum: 1, SubNote: "Paid in cash", DateTerm: null };
  own = { DiscountPlanSub: sub, DiscountPlan: savings };
  others["GET /discountplans"] = (say) => say(200, { Items: [savings], Next: null });
  others["POST /discountplansubs/Save"] = (say) => say(200, {});
  open();
  fireEvent.click(within(await card("Sample Savings")).getByRole("button", { name: "Edit" }));
  fireEvent.change(await screen.findByLabelText("Subscriber Note"), { target: { value: "Paid by card" } });
  others["GET /discountplansubs"] = (say) => say(200, { Items: [{ ...sub, DateTerm: "2027-12-31" }], Next: null });
  await press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain("Somebody else has changed this meanwhile");
  expect(sent("POST /discountplansubs/Save")).toEqual([]);
  await press("Save");
  await isClosed("Subscriber Note");
  expect(sent("POST /discountplansubs/Save")[0]?.body).toMatchObject({
    DateTerm: "2027-12-31",
    SubNote: "Paid by card",
  });
});

test("what was used elsewhere and got no answer: the list is read again, so that nobody enters it twice", async () => {
  own = insured(item(1, "Sample PPO"));
  others["POST /claimprocs/Adjustment"] = lost;
  open();
  fireEvent.click(await within(await card("Insurance remaining")).findByRole("button", { name: "Details" }));
  await press("Add");
  const before = sent("GET /insplans/1/Edit").length;
  await press("Save adjustment");
  expect(await screen.findByText(/^No answer came, so the adjustment may be saved already/)).toBeTruthy();
  // Who leaves it there sees what is stored now.
  await press("Close the panel");
  await press("Leave");
  await waitFor(() => expect(sent("GET /insplans/1/Edit").length).toBeGreaterThan(before));
});

test("a discount plan whose save got no answer: the same goes again, and then it is done", async () => {
  others["GET /discountplans"] = (say) => say(200, { Items: [savings], Next: null });
  others["POST /discountplansubs/Save"] = lost;
  open();
  await press("More for insurance");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Discount Plan" }));
  fireEvent.click(await screen.findByLabelText(/^Discount Plan/));
  fireEvent.click(await screen.findByRole("option", { name: "Sample Savings" }));
  await press("Save");
  await screen.findByText(/^No answer came, so the discount plan may be saved already\./);
  others["POST /discountplansubs/Save"] = (say) => say(200, { DiscountSubNum: 4, DiscountPlanNum: 1 });
  await press("Save again");
  await isClosed("Plan Note");
  const [first, second] = sent("POST /discountplansubs/Save").map((one) => one.headers.get("Idempotency-Key"));
  expect(second).toBe(first);
});

test("a colleague has added the same insurance since the page was read: it isn't added a second time", async () => {
  await addAsSpouse();
  others["GET /patients/912/InsPlansToChoose"] = (say) => say(200, { PatPlans: [{ InsSubNum: 8 }], InsSubs: [] });
  await press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain("already has this plan attached");
  expect(sent("POST /patplans/Add")).toEqual([]);
});

test("a colleague has changed the same adjustment: theirs is named, and the next save goes with the new version", async () => {
  own = insured(item(1, "Sample PPO"));
  const { ClaimProcNum, ...row } = {
    ClaimProcNum: 31,
    PlanNum: 1,
    ProcDate: "2027-01-05",
    InsPayAmt: 120,
    DedApplied: 50,
  };
  let count = 0;
  others["PUT /claimprocs/31"] = (say) =>
    count++ === 0 ? say(412, problem(412, "precondition_failed")) : say(200, {});
  open();
  fireEvent.click(await within(await card("Insurance remaining")).findByRole("button", { name: "Details" }));
  await press(/^Edit the adjustment of/);
  const used = await screen.findByLabelText("Insurance Used");
  fireEvent.change(used, { target: { value: "60" } });
  fireEvent.blur(used);
  others["GET /insplans/1/Edit"] = (say) =>
    say(200, {
      Plan: {},
      Covers: [912],
      Adjustments: [{ ...row, ClaimProcNum, ETag: '"b"', InsPayAmt: 70, DedApplied: 25 }],
    });
  await press("Save adjustment");
  expect(await screen.findByText(/has changed the same meanwhile: Insurance Used \(theirs: \$70\.00\)/)).toBeTruthy();
  await press("Save adjustment");
  await waitFor(() => expect(sent("PUT /claimprocs/31")).toHaveLength(2));
  const again = sent("PUT /claimprocs/31")[1];
  expect(again?.headers.get("If-Match")).toBe('"b"');
  expect(again?.body).toEqual({ InsPayAmt: 60 });
});

test("a colleague has dropped the discount plan meanwhile: it is said, and no save gives it back", async () => {
  const sub = { DiscountSubNum: 4, PatNum: 912, DiscountPlanNum: 1, SubNote: "Paid in cash", DateTerm: null };
  own = { DiscountPlanSub: sub, DiscountPlan: savings };
  others["GET /discountplans"] = (say) => say(200, { Items: [savings], Next: null });
  open();
  fireEvent.click(within(await card("Sample Savings")).getByRole("button", { name: "Edit" }));
  fireEvent.change(await screen.findByLabelText("Subscriber Note"), { target: { value: "Paid by card" } });
  for (const _ of [1, 2]) {
    await press("Save");
    expect((await screen.findByRole("alert")).textContent).toContain("took this patient off the discount plan");
  }
  expect(sent("POST /discountplansubs/Save")).toEqual([]);
});

test("a colleague has given the patient a discount plan meanwhile: it is said, and none is written over it", async () => {
  others["GET /discountplans"] = (say) => say(200, { Items: [savings], Next: null });
  open();
  await press("More for insurance");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Discount Plan" }));
  fireEvent.click(await screen.findByLabelText(/^Discount Plan/));
  fireEvent.click(await screen.findByRole("option", { name: "Sample Savings" }));
  const theirs = { DiscountSubNum: 5, DiscountPlanNum: 2, SubNote: "", DateTerm: null };
  others["GET /discountplansubs"] = (say) => say(200, { Items: [theirs], Next: null });
  for (const _ of [1, 2]) {
    await press("Save");
    expect((await screen.findByRole("alert")).textContent).toContain("gave this patient a discount plan");
  }
  expect(sent("POST /discountplansubs/Save")).toEqual([]);
});

test("a colleague has changed the discount plan's own note meanwhile: theirs is named before one's own takes its place", async () => {
  const sub = { DiscountSubNum: 4, PatNum: 912, DiscountPlanNum: 1, SubNote: "", DateEffective: null, DateTerm: null };
  own = { DiscountPlanSub: sub, DiscountPlan: savings };
  others["GET /discountplans"] = (say) => say(200, { Items: [savings], Next: null });
  others["GET /discountplansubs"] = (say) => say(200, { Items: [sub], Next: null });
  others["POST /discountplansubs/Save"] = (say) => say(200, {});
  open();
  fireEvent.click(within(await card("Sample Savings")).getByRole("button", { name: "Edit" }));
  fireEvent.change(await screen.findByLabelText("Plan Note"), { target: { value: "Monthly" } });
  others["GET /discountplans"] = (say) => say(200, { Items: [{ ...savings, PlanNote: "Ask first" }], Next: null });
  await press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain("Plan Note (theirs: Ask first)");
  expect(sent("POST /discountplansubs/Save")).toEqual([]);
  await press("Save");
  await isClosed("Plan Note");
  expect(sent("POST /discountplansubs/Save")[0]?.body).toMatchObject({ PlanNote: "Monthly" });
});

const historyOf = (ProcDate: string) => ({
  CarrierName: "Test Insurance",
  GroupName: "Sample PPO",
  GroupNum: "1001",
  Rows: [
    {
      CodeGroupNum: 1,
      Quadrant: "",
      Description: "Exam",
      HasValidHistProcCode: true,
      Dates: [{ ProcNum: 61, ProcStatus: "EO", ProcDate, MayChange: true, MayRemove: true }],
    },
    { CodeGroupNum: 2, Quadrant: "", Description: "Scaling", HasValidHistProcCode: true, Dates: [] },
  ],
});
const typeDate = async (name: string, value: string) => {
  const input = within(await screen.findByRole("region", { name })).getByLabelText("Most Recent");
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};
test("history: a colleague has changed the same date meanwhile: it is said, and the next save puts one's own in its place", async () => {
  own = insured(item(1, "Sample PPO"));
  let stored = "2026-01-05";
  others["GET /procedurelogs/InsuranceHistory/Edit"] = (say) => say(200, historyOf(stored));
  others["POST /procedurelogs/InsuranceHistory/Save"] = (say) => say(200, { Warnings: [] });
  open();
  fireEvent.click(within(await card("Insurance history")).getByRole("button", { name: "Edit" }));
  await typeDate("Exam", "2/3/2026");
  stored = "2026-01-20";
  await press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain("Exam, Most Recent (theirs: 01/20/2026)");
  expect(sent("POST /procedurelogs/InsuranceHistory/Save")).toEqual([]);
  await press("Save");
  await waitFor(() => expect(sent("POST /procedurelogs/InsuranceHistory/Save")).toHaveLength(1));
  expect(sent("POST /procedurelogs/InsuranceHistory/Save")[0]?.body?.Items).toEqual([
    { CodeGroupNum: 1, Quadrant: "", ProcNum: 61, ProcDate: "2026-02-03" },
  ]);
});

test("history: a colleague has changed another date meanwhile: only one's own is sent", async () => {
  own = insured(item(1, "Sample PPO"));
  let stored = "2026-01-05";
  others["GET /procedurelogs/InsuranceHistory/Edit"] = (say) => say(200, historyOf(stored));
  others["POST /procedurelogs/InsuranceHistory/Save"] = (say) => say(200, { Warnings: [] });
  open();
  fireEvent.click(within(await card("Insurance history")).getByRole("button", { name: "Edit" }));
  await typeDate("Scaling", "2/3/2026");
  stored = "2026-01-20";
  await press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain("Somebody else has changed this meanwhile");
  await press("Save");
  await waitFor(() => expect(sent("POST /procedurelogs/InsuranceHistory/Save")).toHaveLength(1));
  expect(sent("POST /procedurelogs/InsuranceHistory/Save")[0]?.body?.Items).toEqual([
    { CodeGroupNum: 2, Quadrant: "", ProcDate: "2026-02-03" },
  ]);
});

test("pending insurance: only what was typed is sent, and one that a colleague has changed isn't converted unseen", async () => {
  await review();
  others["POST /inspendings/5/Convert"] = (say) => say(200, { IsPlanCreated: false, PatNumsChanged: [912] });
  await screen.findByText(/existing one, ID SI77/);
  others["GET /inspendings/5"] = (say) => say(200, { ...pending, SubscriberID: "SI-99" });
  await press("Convert");
  expect((await screen.findByRole("alert")).textContent).toContain("Somebody else has changed this meanwhile");
  expect(sent("POST /inspendings/5/Convert")).toEqual([]);
  expect(screen.getByLabelText("Subscriber ID")).toHaveProperty("value", "SI-99");
  others["PUT /inspendings/5"] = (say) => say(200, { ...pending, SubscriberID: "SI-99", GroupName: "Example Group" });
  fireEvent.change(screen.getByLabelText("Group Name"), { target: { value: "Example Group" } });
  await press("Save changes");
  await waitFor(() => expect(sent("PUT /inspendings/5")).toHaveLength(1));
  expect(sent("PUT /inspendings/5")[0]?.body).toEqual({ GroupName: "Example Group" });
});

/** What was typed or chosen in the panel goes only after a question: with Escape, and with its X. */
async function asksBeforeClosing(title: string) {
  const question = { name: "Leave without saving?" };
  fireEvent.keyDown(document.body, { key: "Escape" });
  fireEvent.click(within(await screen.findByRole("dialog", question)).getByRole("button", { name: "Stay" }));
  const panel = screen.getByRole("complementary", { name: title });
  fireEvent.click(within(panel).getByRole("button", { name: "Close" }));
  const leave = await screen.findByRole("dialog", question);
  expect(screen.getByRole("complementary", { name: title })).toBeTruthy();
  fireEvent.click(within(leave).getByRole("button", { name: "Leave without saving" }));
  await waitFor(() => expect(screen.queryByRole("complementary", { name: title })).toBeNull());
}

test("a typed adjustment goes only after a question: for another one, and when the panel closes", async () => {
  own = insured(item(1, "Sample PPO"));
  open();
  fireEvent.click(await within(await card("Insurance remaining")).findByRole("button", { name: "Details" }));
  const title = (await screen.findByRole("complementary")).querySelector("h2")?.textContent ?? "";
  await press(/^Edit the adjustment of/);
  const used = await screen.findByLabelText("Deductible Used");
  fireEvent.change(used, { target: { value: "60" } });
  fireEvent.blur(used);
  await press("Add");
  const question = await screen.findByRole("dialog", { name: "Leave without saving?" });
  fireEvent.click(within(question).getByRole("button", { name: "Stay" }));
  expect(screen.getByRole("group", { name: "Edit adjustment" })).toBeTruthy();
  await asksBeforeClosing(title);
});

test("a subscriber chosen for new insurance goes only after a question", async () => {
  others["GET /patients/913/InsPlansToChoose"] = (say) => say(200, { InsSubs: [choice(8)] });
  open();
  await press("Add insurance");
  const title = (await screen.findByRole("complementary")).querySelector("h2")?.textContent ?? "";
  fireEvent.click(await screen.findByRole("radio", { name: "No" }));
  await pick(/Ben Sample/);
  await asksBeforeClosing(title);
});

test("what pending insurance shall become goes only after a question too", async () => {
  await review();
  const title = (await screen.findByRole("complementary")).querySelector("h2")?.textContent ?? "";
  await pick(/New plan/);
  await asksBeforeClosing(title);
});

test("an adjustment sends only what was typed", async () => {
  own = insured(item(1, "Sample PPO"));
  others["PUT /claimprocs/31"] = (say) => say(200, {});
  open();
  fireEvent.click(await within(await card("Insurance remaining")).findByRole("button", { name: "Details" }));
  await press(/^Edit the adjustment of/);
  const used = await screen.findByLabelText("Deductible Used");
  fireEvent.change(used, { target: { value: "60" } });
  fireEvent.blur(used);
  await press("Save adjustment");
  await waitFor(() => expect(sent("PUT /claimprocs/31")).toHaveLength(1));
  expect(sent("PUT /claimprocs/31")[0]?.body).toEqual({ DedApplied: 60 });
  expect(sent("PUT /claimprocs/31")[0]?.headers.get("If-Match")).toBe('"a"');
});
