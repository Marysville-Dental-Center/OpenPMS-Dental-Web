// SPDX-License-Identifier: AGPL-3.0-or-later
// A plan's page as a person meets it: reading, changing, another plan from the list, a new one, dropping and deleting.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import "../pages/insurance-plan";
import "../pages/patient-insurance";
import { familyOf, person, rowsOf } from "../testing";
import { noteMade } from "./opened";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });

const carriers = [
  { CarrierNum: 2, CarrierName: "Test Insurance", Phone: "(503)555-0120", ElectID: "EX001", IsHidden: false },
  { CarrierNum: 3, CarrierName: "Test Mutual", Phone: "", ElectID: "EX002", IsHidden: false },
].map((one) => ({ Address: "", Address2: "", City: "", State: "", Zip: "", NoSendElect: "SendElect" as const, ...one }));
const prefs = { EasyNoClinics: "1", InsurancePlansShared: "1", DefaultClaimForm: "1", OrthoEnabled: "1" };
const rows = rowsOf({
  prefs,
  Carriers: carriers,
  Employers: [{ EmployerNum: 1, EmpName: "Example Works" }],
  ElectIDs: [{ ElectIDNum: 1, PayorID: "EX001", CarrierName: "Test Insurance" }],
  ClaimForms: [{ ClaimFormNum: 1, Description: "Sample form", IsHidden: false }],
  FeeScheds: [
    { FeeSchedNum: 1, Description: "Sample fees", FeeSchedType: "Normal", ItemOrder: 0, IsHidden: false },
    { FeeSchedNum: 2, Description: "Sample fixed", FeeSchedType: "FixedBenefit", ItemOrder: 0, IsHidden: false },
  ],
  Defs: [{ DefNum: 7, Category: "BillingTypes", ItemName: "Sample billing", ItemOrder: 0, IsHidden: false }],
});
const names = (PatNum: number, FName: string) => ({ PatNum, LName: "Sample", FName, MiddleI: "", Preferred: "" });
const planOf = (PlanNum: number, GroupName: string, more = {}) => ({
  PlanNum,
  GroupName,
  GroupNum: "1001",
  PlanType: "p",
  CarrierNum: 2,
  ClaimFormNum: 1,
  ...more,
});
const editOf = (more: object = {}) => ({
  Plan: planOf(5, "Sample PPO"),
  Carrier: carriers[0],
  EmployerName: "Example Works",
  Benefits: [{ BenefitNum: 1, BenefitType: "CoInsurance", CoverageLevel: "None", CovCatNum: 1, Percent: 80 }],
  SubstitutionLinks: [],
  InsSub: { InsSubNum: 3, PlanNum: 5, Subscriber: 913, SubscriberID: "SI-1", AssignBen: true, SubscNote: "Card copied" },
  PatPlan: { PatPlanNum: 9, PatNum: 912, Ordinal: 1, Relationship: "Spouse", IsPending: false, PatID: "" },
  OtherSubscriptionCount: 2,
  OtherSubscribers: { Count: 2, Items: [{ InsSubNum: 8, PatNum: 801, LName: "Model", FName: "Carla" }], HasMore: true },
  Subscriber: names(913, "Ben"),
  SubscriberFamily: [names(912, "Anna"), names(913, "Ben")],
  Patient: names(912, "Anna"),
  Adjustments: [],
  DateLastBenefitRequest: null,
  DateBenefitsVerified: null,
  DateEligibilityVerified: null,
  Covers: [912, 913],
  ...more,
});

type Say = (status: number, body?: unknown, etag?: string) => Response;
let granted: string[];
let edit: object;
let others: Record<string, (say: Say, body?: Record<string, unknown>) => Response>;
let asked: { name: string; query: URLSearchParams; body?: Record<string, unknown>; headers: Headers }[];

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Front Desk" },
  EndsAt: "2027-03-10T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};
const members = [person(912, "Anna", { Birthdate: "1980-05-02" }), person(913, "Ben")];

async function serve(address: string, { method = "GET", body, headers: sent }: RequestInit & { body?: string }) {
  const url = new URL(address, "http://x");
  const name = `${method} ${url.pathname.replace("/api/v1", "")}`;
  const given = body ? JSON.parse(body) : undefined;
  asked.push({ name, query: url.searchParams, headers: new Headers(sent), ...(given && { body: given }) });
  const say: Say = (status, answer, etag = '"1"') =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag: etag },
    });
  const other = others[name];
  if (other) return other(say, given);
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
  if (name === "GET /familymodules/912") return say(200, familyOf({}, members));
  if (name === "GET /patplans/Summary") return say(200, { PatNum: 912, Items: [] });
  if (name === "GET /insplans/5/Edit") return say(200, edit);
  if (name === "POST /insplans/Save")
    return say(200, { Edit: edit, Written: "Update", PatNumsRecomputed: [912], SetBillingType: null, Warnings: [] });
  if (name === "POST /patients/Search") return say(200, { Items: [], HasMore: false });
  if (/^GET \/(patplans|inssubs|insplans)\/\d+$/.test(name)) return say(200, {}, '"row"');
  return say(204);
}

class Stream extends EventTarget {
  close() {}
}

beforeEach(() => {
  asked = [];
  others = {};
  edit = editOf();
  granted = ["FamilyModule", "InsPlanEdit", "InsuranceVerification", "CarrierCreate", "CarrierEdit"];
  granted.push("InsPlanChangeSubsc", "InsPlanChangeAssign", "InsPlanPickListExisting", "InsPlanOrthoEdit");
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
  setSession(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const sent = (name: string) => asked.filter((one) => one.name === name);
const open = (address = "/insurance/plans/5?patplan=9") => {
  window.history.replaceState(null, "", address);
  render(<Frame />);
};
const button = (name: RegExp | string) => screen.findByRole("button", { name });
const press = async (name: RegExp | string) => fireEvent.click(await button(name));
const field = (name: RegExp | string) => screen.findByLabelText(name) as Promise<HTMLInputElement>;
/** The card has the same name as its first field. */
const carrier = () => screen.findByRole("textbox", { name: "Carrier" }) as Promise<HTMLInputElement>;
const typeCarrier = async (value: string) => fireEvent.change(await carrier(), { target: { value } });
const type = async (name: RegExp | string, value: string) =>
  fireEvent.change(await field(name), { target: { value } });
const choose = async (name: RegExp | string, text: string) => {
  const select = (await screen.findByLabelText(name)) as unknown as HTMLSelectElement;
  const option = [...select.options].find((one) => one.textContent === text);
  fireEvent.change(select, { target: { value: option?.value } });
};
const more = async (menu: RegExp, entry: string) => {
  await press(menu);
  fireEvent.click(await screen.findByRole("menuitem", { name: entry }));
};
const answer = async (name: string) =>
  fireEvent.click(await within(await screen.findByRole("dialog")).findByRole("button", { name }));
const saved = async (count = 1) => {
  await waitFor(() => expect(sent("POST /insplans/Save")).toHaveLength(count));
  return sent("POST /insplans/Save").at(-1);
};

test("the plan stands with its carrier, who is covered, and how many others are on it", async () => {
  open();
  expect(await screen.findByRole("heading", { name: "Sample PPO", level: 1 })).toBeTruthy();
  expect(sent("GET /insplans/5/Edit")[0]?.query.get("PatPlanNum")).toBe("9");
  expect(screen.getByText("3 subscribers")).toBeTruthy();
  expect((await field("Employer")).value).toBe("Example Works");
  expect((await carrier()).value).toBe("Test Insurance");
  expect(screen.getByRole("heading", { name: "Anna Sample", level: 2 })).toBeTruthy();
  expect(screen.getByText("Spouse")).toBeTruthy();
  const back = screen.getByRole("link", { name: "Insurance of Anna Sample" });
  expect(back.getAttribute("href")).toBe("/patients/912/insurance");
  await expectNoAxeFaults(document.body);
});

test("only what was typed is saved, for all subscribers as the practice has it, against the version that was read", async () => {
  open();
  await type("Group Num", "1002");
  await press("Save");
  const save = await saved();
  expect(save?.body).toEqual({ PlanNum: 5, PatPlanNum: 9, ForAll: true, Plan: { GroupNum: "1002" }, Answers: {} });
  expect(save?.headers.get("If-Match")).toBe('"1"');
  expect(await screen.findByText("Saved.")).toBeTruthy();
});

test("a plan of their own gets its address", async () => {
  others["POST /insplans/Save"] = (say) =>
    say(200, { Edit: editOf({ Plan: planOf(77, "Own") }), Written: "InsertCopy", PatNumsRecomputed: [], Warnings: [] });
  others["GET /insplans/77/Edit"] = (say) => say(200, editOf({ Plan: planOf(77, "Own") }));
  open();
  fireEvent.click(await screen.findByRole("radio", { name: "Create new Plan if needed" }));
  await type("Group Name", "Own");
  await press("Save");
  expect((await saved())?.body).toMatchObject({ ForAll: false });
  await waitFor(() => expect(window.location.pathname + window.location.search).toBe("/insurance/plans/77?patplan=9"));
  expect(await screen.findByRole("heading", { name: "Own", level: 1 })).toBeTruthy();
});

test("another type asks before the percentages go, and No leaves everything", async () => {
  open();
  await choose("Plan Type", "Medicaid or Flat Co-pay");
  await answer("No");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await choose("Plan Type", "Medicaid or Flat Co-pay");
  await answer("Yes");
  await waitFor(async () => expect((await field("Plan Type")).selectedOptions?.[0]?.textContent ?? "").toContain("Medicaid"));
  await press("Save");
  expect((await saved())?.body).toMatchObject({ Plan: { PlanType: "f" }, Benefits: [] });
});

test("what is missing is said, and nothing is sent", async () => {
  open();
  await typeCarrier("");
  await press("Save");
  expect(await screen.findByText("Carrier not allowed to be blank.")).toBeTruthy();
  await typeCarrier("Test Mu");
  await press("Test Mutual");
  expect((await field("Electronic ID")).value).toBe("EX002");
  expect(sent("POST /insplans/Save")).toEqual([]);
  await press("Save");
  const { Plan, Carrier } = (await saved())?.body as Record<string, unknown>;
  expect(Plan).toEqual({ CarrierNum: 3 });
  expect(Carrier).toBeUndefined();
});

test("without the permission the plan is only read, and the patient's part can still be saved", async () => {
  granted = ["FamilyModule"];
  open();
  expect(await screen.findByText(/^No Insurance Plan Edit permission\./)).toBeTruthy();
  expect((await field("Group Num")).readOnly).toBe(true);
  await press("Edit");
  await type(/^Subscriber ID/, "SI-2");
  await press("Save");
  expect((await saved())?.body).toMatchObject({ InsSub: { SubscriberID: "SI-2" } });
});

test("a question of the API is asked, and the save goes on with the answer", async () => {
  others["POST /insplans/Save"] = (say, body) =>
    (body?.Answers as Record<string, string>).hidden_fee_sched
      ? say(200, { Edit: edit, Written: "Update", PatNumsRecomputed: [], Warnings: ["One appointment was not updated."] })
      : say(409, {
          title: "Question",
          status: 409,
          code: "question",
          question: {
            code: "hidden_fee_sched",
            text: "The fee schedule is hidden. Continue?",
            choices: ["Yes", "No"].map((value) => ({ value, label: value })),
          },
        });
  open();
  await type("Plan Note", "New note");
  await press("Save");
  await answer("Yes");
  expect((await saved(2))?.body).toMatchObject({ Plan: { PlanNote: "New note" }, Answers: { hidden_fee_sched: "Yes" } });
  expect(await screen.findByText(/One appointment was not updated\./)).toBeTruthy();
});

test("somebody else's change meanwhile keeps what was typed", async () => {
  let version = 1;
  others["GET /insplans/5/Edit"] = (say) =>
    say(200, editOf(version === 1 ? {} : { Plan: planOf(5, "Renamed") }), `"${version}"`);
  others["POST /insplans/Save"] = (say) => {
    version = 2;
    return say(412, { title: "Changed", status: 412, code: "precondition_failed" });
  };
  open();
  await type("Group Num", "1002");
  await press("Save");
  expect(await screen.findByText(/^Somebody else has changed this meanwhile/)).toBeTruthy();
  expect((await field("Group Num")).value).toBe("1002");
  expect((await field("Group Name")).value).toBe("Renamed");
  await press("Save");
  const again = await saved(2);
  expect(again?.headers.get("If-Match")).toBe('"2"');
  expect(again?.body).toMatchObject({ Plan: { GroupNum: "1002" } });
});

test("another plan from the list takes the place of this one, and the subscriber stays", async () => {
  others["GET /insplans/Shown"] = (say) =>
    say(200, { Items: [{ ...carriers[1], PlanNum: 6, EmpName: "Test Works", GroupName: "Other", SubscriberCount: 1 }], Count: 1 });
  others["GET /insplans/6/Edit"] = (say) => say(200, editOf({ Plan: planOf(6, "Other") }), '"6"');
  open();
  await press("Pick From List");
  const cell = await screen.findByText("Other");
  fireEvent.pointerDown(cell, { pointerType: "mouse", button: 0 });
  await press("Use this plan");
  await answer("Use this plan");
  expect(await screen.findByRole("heading", { name: "Other", level: 1 })).toBeTruthy();
  await press("Save");
  const save = await saved();
  expect(save?.body).toEqual({ PlanNum: 6, PatPlanNum: 9, ForAll: true, Answers: {} });
  expect(save?.headers.get("If-Match")).toBe('"6"');
});

test("a new plan that is left without saving is taken back", async () => {
  edit = editOf({ Plan: { PlanNum: 5 }, Carrier: null, EmployerName: "", OtherSubscriptionCount: 0 });
  noteMade(9, { isNewPlan: true, given: { Relationship: null, Ordinal: 1 } });
  open();
  expect(await screen.findByRole("heading", { name: "New plan", level: 1 })).toBeTruthy();
  fireEvent.click(await screen.findByRole("link", { name: "Insurance of Anna Sample" }));
  await waitFor(() => expect(sent("POST /patplans/9/CancelNew")).toHaveLength(1));
  expect(sent("POST /patplans/9/CancelNew")[0]?.body).toEqual({ IsNewPlan: true });
});

test("a new plan is filled in and saved, and then it stays", async () => {
  edit = editOf({ Plan: { PlanNum: 5 }, Carrier: null, EmployerName: "", OtherSubscriptionCount: 0 });
  noteMade(9, { isNewPlan: true, given: { Relationship: null, Ordinal: 1 } });
  open();
  await typeCarrier("Brand New");
  await press("Save");
  expect(await screen.findByText("Relationship to Subscriber is not allowed to be blank.")).toBeTruthy();
  await choose(/^Relationship to Subscriber/, "Child");
  await press("Save");
  expect((await saved())?.body).toMatchObject({
    IsNewPlan: true,
    IsNewPatPlan: true,
    Carrier: { CarrierName: "Brand New" },
    PatPlan: { Relationship: "Child" },
  });
  fireEvent.click(await screen.findByRole("link", { name: "Insurance of Anna Sample" }));
  await waitFor(() => expect(window.location.pathname).toBe("/patients/912/insurance"));
  expect(sent("POST /patplans/9/CancelNew")).toEqual([]);
});

test("dropping asks first and leads back to the patient's insurance", async () => {
  open();
  await more(/^More for Anna/, "Drop");
  await answer("Drop");
  await waitFor(() => expect(sent("DELETE /patplans/9")).toHaveLength(1));
  expect(sent("DELETE /patplans/9")[0]?.headers.get("If-Match")).toBe('"row"');
  await waitFor(() => expect(window.location.pathname).toBe("/patients/912/insurance"));
});

test("with others on the plan Delete takes only this subscription, and a refusal is said", async () => {
  others["GET /insplans/5/Subscribers"] = (say) => say(200, { Items: [], Count: 2, HasMore: true });
  others["DELETE /inssubs/3"] = (say) =>
    say(409, { title: "Not allowed to delete", status: 409, code: "in_use", detail: "There are claims." });
  open();
  await more(/^More for this plan/, "Delete");
  const question = await screen.findByRole("dialog");
  expect(question.textContent).toContain("All patients attached to this subscription will be dropped");
  await answer("Delete");
  expect(await screen.findByText(/There are claims/)).toBeTruthy();
  expect(sent("DELETE /insplans/5")).toEqual([]);
});

test("another subscriber is refused while there are claims", async () => {
  others["GET /inssubs/3/Use"] = (say) =>
    say(200, { ClaimCount: 2, ClaimProcCount: 0, EtransCount: 1, PayPlanCount: 0, StopsChange: true, StopsDelete: true });
  open();
  await press("Edit");
  await press("Change");
  expect(await screen.findByText(/^Not allowed to change\. The subscriber has 2 claims and 1 electronic transaction/)).toBeTruthy();
});
