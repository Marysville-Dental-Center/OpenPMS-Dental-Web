// SPDX-License-Identifier: AGPL-3.0-or-later
// A plan's page as a person meets it: reading, changing, another plan from the list, a new one, dropping and deleting.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import "../pages/insurance-plan";
import "../pages/patient-insurance";
import { familyOf, person, rowsOf } from "../testing";
import { isFinished, noteMade } from "./opened";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });

const carriers = [
  { CarrierNum: 2, CarrierName: "Test Insurance", Phone: "(503)555-0120", ElectID: "EX001", IsHidden: false },
  { CarrierNum: 3, CarrierName: "Test Mutual", Phone: "", ElectID: "EX002", IsHidden: false },
].map((one) => ({
  Address: "",
  Address2: "",
  City: "",
  State: "",
  Zip: "",
  NoSendElect: "SendElect" as const,
  ...one,
}));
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
  InsSub: {
    InsSubNum: 3,
    PlanNum: 5,
    Subscriber: 913,
    SubscriberID: "SI-1",
    AssignBen: true,
    SubscNote: "Card copied",
  },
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
let others: Record<string, (say: Say, body?: Record<string, unknown>) => Response | Promise<Response>>;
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
  // As the API does: a save answers with the screens that it knows, and refuses another one whole.
  const wanted = new Headers(sent).get("Openpms-Screen")?.split("?")[0];
  if (wanted && !["getFamilyModule", "listInsPlansShown"].includes(wanted))
    return say(400, { title: "This save doesn't answer with that screen", status: 400, code: "bad_request" });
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
  const row = /^GET \/(patplans|inssubs|insplans)\/\d+$/.exec(name)?.[1];
  const { PatPlan, InsSub, Plan } = edit as ReturnType<typeof editOf>;
  if (row) return say(200, { patplans: PatPlan, inssubs: InsSub, insplans: Plan }[row], '"row"');
  return say(204);
}

class Stream extends EventTarget {
  static last: Stream | undefined;
  constructor() {
    super();
    Stream.last = this;
  }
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
const type = async (name: RegExp | string, value: string) => fireEvent.change(await field(name), { target: { value } });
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
  return sent("POST /insplans/Save").at(-1) as (typeof asked)[number];
};

test("the plan stands with its carrier, who is covered, and how many others are on it", async () => {
  open();
  expect(await screen.findByRole("heading", { name: "Sample PPO", level: 1 })).toBeTruthy();
  expect(sent("GET /insplans/5/Edit")[0]?.query.get("PatPlanNum")).toBe("9");
  expect(screen.getByText("3 subscriptions")).toBeTruthy();
  expect((await field("Employer")).value).toBe("Example Works");
  expect((await carrier()).value).toBe("Test Insurance");
  expect(screen.getByRole("heading", { name: "Anna Sample", level: 2 })).toBeTruthy();
  expect(screen.getByText("Spouse")).toBeTruthy();
  const back = screen.getByRole("link", { name: "Insurance of Anna Sample" });
  expect(back.getAttribute("href")).toBe("/patients/912/insurance");
  await expectNoAxeFaults(document.body);
});

test("where the other program has the families, a patient's plan is shown and not saved, and one of the practice's list is", async () => {
  rows.HL7Defs = [{ HL7DefNum: 1, IsEnabled: true, InternalType: "HL7v2_6", ShowDemographics: "Hide" }] as never;
  const isOff = async (name: string) => (await button(name)).getAttribute("aria-disabled");
  try {
    open();
    await waitFor(async () => expect(await isOff("Save")).toBe("true"));
    expect(screen.getByText(/This insurance is only shown here, and not saved\./)).toBeTruthy();
    await expectNoAxeFaults(document.body);
    fireEvent.change(await field("Group Name"), { target: { value: "Other" } });
    fireEvent.keyDown(document.body, { key: "s", ctrlKey: true });
    await press("More for this plan");
    const entry = await screen.findByRole("menuitem", { name: /^Delete/ });
    expect(entry.getAttribute("aria-disabled")).toBe("true");
    expect(sent("POST /insplans/Save")).toEqual([]);
    cleanup();
    // The way from Insurance Verification stays open, as in the Windows app, and goes on to what the payer says.
    open("/insurance/plans/5?patplan=9&from=verification");
    expect(await isOff("Save")).toBeNull();
    expect(screen.queryByText(/only shown here/)).toBeNull();
    await press("Request benefits");
    await waitFor(() =>
      expect(window.location.pathname + window.location.search).toBe(
        "/patients/912/eligibility?patplan=9&from=verification",
      ),
    );
    cleanup();
    edit = editOf({ InsSub: null, PatPlan: null, Patient: null, Subscriber: null, SubscriberFamily: [] });
    open("/insurance/plans/5");
    expect(await isOff("Save")).toBeNull();
    expect(screen.queryByText(/only shown here/)).toBeNull();
  } finally {
    delete rows.HL7Defs;
  }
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

test("a save for all subscribers that takes long says what goes on", async () => {
  let end = () => {};
  const wait = new Promise<void>((done) => {
    end = done;
  });
  others["POST /insplans/Save"] = async (say) => {
    await wait;
    return say(200, { Edit: editOf(), Written: "Update", PatNumsRecomputed: [], Warnings: [] });
  };
  open();
  await type("Group Num", "1002");
  await press("Save");
  expect(await screen.findByText(/^Changing the plan for all its subscribers\./, {}, { timeout: 4000 })).toBeTruthy();
  end();
  expect(await screen.findByText("Saved.")).toBeTruthy();
  expect(screen.queryByText(/^Changing the plan for all/)).toBeNull();
});

test("a plan of their own gets its address", async () => {
  const now = editOf({ Plan: planOf(77, "Own"), InsSub: { ...editOf().InsSub, PlanNum: 77 } });
  others["POST /insplans/Save"] = (say) =>
    say(200, { Edit: now, Written: "InsertCopy", PatNumsRecomputed: [], Warnings: [] });
  others["GET /insplans/77/Edit"] = (say) => say(200, now);
  open();
  fireEvent.click(await screen.findByRole("radio", { name: "Create new Plan if needed" }));
  await type("Group Name", "Own");
  await press("Save");
  expect((await saved()).body).toMatchObject({ ForAll: false });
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
  await waitFor(async () =>
    expect(((await field("Plan Type")) as unknown as HTMLSelectElement).selectedOptions[0]?.textContent).toContain(
      "Medicaid",
    ),
  );
  await press("Save");
  expect((await saved()).body).toMatchObject({ Plan: { PlanType: "f" }, Benefits: [] });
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
  const { Plan, Carrier } = (await saved()).body as Record<string, unknown>;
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
  expect((await saved()).body).toMatchObject({ InsSub: { SubscriberID: "SI-2" } });
});

test("a question of the API is asked, and the save goes on with the answer", async () => {
  others["POST /insplans/Save"] = (say, body) =>
    (body as { Answers: Record<string, string> }).Answers.hidden_fee_sched
      ? say(200, {
          Edit: edit,
          Written: "Update",
          PatNumsRecomputed: [],
          Warnings: ["One appointment was not updated."],
        })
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
  expect((await saved(2))?.body).toMatchObject({
    Plan: { PlanNote: "New note" },
    Answers: { hidden_fee_sched: "Yes" },
  });
  expect(await screen.findByText(/One appointment was not updated\./)).toBeTruthy();
});

test("a carrier's phone number gets its brackets while one types, as in the Windows app", async () => {
  open();
  await type("Phone", "2065550144");
  expect((await field("Phone")).value).toBe("(206)555-0144");
  await press("Save");
  expect((await saved())?.body).toMatchObject({ Carrier: { Phone: "(206)555-0144" } });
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
    say(200, {
      Items: [{ ...carriers[1], PlanNum: 6, EmpName: "Test Works", GroupName: "Other", SubscriberCount: 1 }],
      Count: 1,
    });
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

test("the list of plans comes in the order that one chooses, and finds a plan by its number too", async () => {
  const plan = { ...carriers[1], GroupName: "Other", EmpName: null, SubscriberCount: 1, TrojanID: "T-7" };
  others["GET /insplans/Shown"] = (say) =>
    say(200, { Items: [{ ...plan, PlanNum: 6, NoSendElect: "NoSendElect", IsHidden: true }], Count: 1 });
  const last = () => Object.fromEntries(sent("GET /insplans/Shown").at(-1)?.query ?? []);
  const heads = () => screen.getAllByRole("columnheader").map((one) => one.textContent);
  open();
  expect(await screen.findByText("Insurance Plan ID")).toBeTruthy();
  expect(screen.queryByLabelText("Trojan ID")).toBeNull();
  await press("Pick From List");
  await screen.findByText("Other");
  expect(last()).toMatchObject({ OrderBy: "Employer", EmpName: "Example Works" });
  expect(heads()).toContain("noE");
  expect(heads()).not.toContain("Hidden");
  expect(heads()).not.toContain("TrojanID");
  expect(screen.queryByLabelText("Trojan ID")).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "By carrier" }));
  await type("Ins Plan ID", "6");
  fireEvent.click(await screen.findByLabelText("Show Hidden"));
  await waitFor(() => expect(last()).toMatchObject({ OrderBy: "Carrier", PlanNumHas: "6", WithHidden: "true" }));
  expect(heads()).toContain("Hidden");
  await expectNoAxeFaults(document.body);
});

test("the Trojan ID stands with the plan and in the list only where the practice uses Trojan", async () => {
  rows.Programs = [{ ProgramNum: 1, ProgName: "Trojan", Enabled: true }] as never;
  others["GET /insplans/Shown"] = (say) =>
    say(200, { Items: [{ ...carriers[1], PlanNum: 6, GroupName: "Other", TrojanID: "T-7" }], Count: 1 });
  try {
    open();
    await type("Trojan ID", "T-1");
    await press("Save");
    expect((await saved()).body).toMatchObject({ Plan: { TrojanID: "T-1" } });
    await press("Pick From List");
    expect(await screen.findByText("T-7")).toBeTruthy();
    await type("Trojan ID", "T-7");
    await waitFor(() => expect(sent("GET /insplans/Shown").at(-1)?.query.get("TrojanID")).toBe("T-7"));
    cleanup();
    edit = editOf({ PatPlan: null, InsSub: null, Patient: null });
    open("/insurance/plans/5");
    expect((await field("Trojan ID")).readOnly).toBe(true);
  } finally {
    rows.Programs = [] as never;
  }
});

test("Request benefits leads to the patient's eligibility with this coverage, and asks about what isn't saved", async () => {
  open();
  await type("Group Num", "1002");
  await press("Request benefits");
  expect(await screen.findByRole("dialog")).toBeTruthy();
  expect(window.location.pathname).toBe("/insurance/plans/5");
  cleanup();
  open();
  await press("Request benefits");
  await waitFor(() =>
    expect(window.location.pathname + window.location.search).toBe("/patients/912/eligibility?patplan=9"),
  );
  expect(asked.filter((one) => one.name.startsWith("POST /etranss"))).toEqual([]);
});

test("benefits can't be requested without a coverage, nor for insurance that is not saved yet", async () => {
  noteMade(9, { isNewPlan: false });
  open();
  expect((await button("Request benefits")).getAttribute("aria-disabled")).toBe("true");
  isFinished(9);
  cleanup();
  edit = editOf({ PatPlan: null, Patient: null });
  open("/insurance/plans/5?sub=3");
  expect((await button("Request benefits")).getAttribute("aria-disabled")).toBe("true");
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
  expect((await saved()).body).toMatchObject({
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

test("a plan that the payer calls ended: once it is dropped a popup is offered, begun on the next page and not stored", async () => {
  others["GET /popups/ByFamily"] = (say) => say(200, { Items: [] });
  others["GET /patients/912"] = (say) => say(200, { PatNum: 912, SuperFamily: 0 });
  const question = "Would you like to add a popup to collect new insurance information from patient?";
  open("/insurance/plans/5?patplan=9&ended=1");
  await more(/^More for Anna/, "Drop");
  await answer("Drop");
  expect(await screen.findByText(question)).toBeTruthy();
  expect(sent("DELETE /patplans/9")).toHaveLength(1);
  await answer("Add popup");
  expect(await screen.findByRole("complementary", { name: "Popups" })).toBeTruthy();
  expect(window.location.pathname).toBe("/patients/912/insurance");
  expect(await screen.findByLabelText("Text")).toHaveProperty(
    "value",
    "Insurance expired.  Collect new insurance information.",
  );
  await expectNoAxeFaults();
  expect(asked.filter((one) => one.name.startsWith("POST /popups"))).toEqual([]);
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(await screen.findByRole("dialog", { name: "Leave without saving?" })).toBeTruthy();
});

test("No to the popup only leads back", async () => {
  open("/insurance/plans/5?patplan=9&ended=1");
  await more(/^More for Anna/, "Drop");
  await answer("Drop");
  await answer("No");
  await waitFor(() => expect(window.location.pathname).toBe("/patients/912/insurance"));
  expect(screen.queryByRole("complementary", { name: "Popups" })).toBeNull();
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
    say(200, {
      ClaimCount: 2,
      ClaimProcCount: 0,
      EtransCount: 1,
      PayPlanCount: 0,
      StopsChange: true,
      StopsDelete: true,
    });
  open();
  await press("Edit");
  await press("Change");
  expect(
    await screen.findByText(/^Not allowed to change\. The subscriber has 2 claims and 1 electronic transaction/),
  ).toBeTruthy();
});

const categories = [
  "General",
  "Diagnostic",
  "DiagnosticXRay",
  "RoutinePreventive",
  "Restorative",
  "Endodontics",
  "Periodontics",
  "OralSurgery",
  "Crowns",
  "Prosthodontics",
  "MaxillofacialProsth",
  "Accident",
  "Orthodontics",
] as const;
const withCategories = () => {
  rows.CovCats = categories.map((EbenefitCat, at) => ({
    CovCatNum: at + 1,
    Description: EbenefitCat,
    EbenefitCat,
    CovOrder: at,
    IsHidden: false,
  }));
  const shown = { IsHidden: false, ShowInFrequency: true, ShowInAgeLimit: false };
  rows.CodeGroups = [
    { CodeGroupNum: 1, GroupName: "Exam", ItemOrder: 0, ...shown },
    { CodeGroupNum: 2, GroupName: "Sealant", ItemOrder: 1, ...shown, ShowInFrequency: false, ShowInAgeLimit: true },
  ];
};
const plain = { MonetaryAmt: null, Percent: null, Quantity: 0, QuantityQualifier: "None", TimePeriod: "CalendarYear" };
const max = { ...plain, BenefitNum: 1, BenefitType: "Limitations", CoverageLevel: "Individual", MonetaryAmt: 1500 };
const crowns = {
  ...plain,
  BenefitNum: 2,
  BenefitType: "CoInsurance",
  CoverageLevel: "None",
  CovCatNum: 9,
  Percent: 50,
};
const exclusion = { ...plain, BenefitNum: 3, BenefitType: "Exclusions", CoverageLevel: "None", CovCatNum: 12 };
const openBenefits = async (Benefits: object[]) => {
  withCategories();
  edit = editOf({ Benefits });
  open();
  await press("Benefits");
};

test("the benefits stand in boxes, and what is typed there is saved as the whole list", async () => {
  await openBenefits([max, crowns, exclusion]);
  expect((await field("Annual Max, individual")).value).toBe("1,500.00");
  expect((await field("Crowns, percent")).value).toBe("50");
  await expectNoAxeFaults(document.body);
  await type("Annual Max, individual", "2000");
  await type("Crowns, months to wait", "12");
  await type("Exam, number", "2");
  await choose("Exam, frequency", "# Per Benefit Year");
  await press("Save");
  const { Benefits } = (await saved()).body as { Benefits: object[] };
  expect(Benefits).toHaveLength(5);
  expect(Benefits[0]).toEqual({ ...max, MonetaryAmt: 2000 });
  expect(Benefits.slice(1, 3)).toEqual([crowns, exclusion]);
  expect(Benefits[3]).toMatchObject({ BenefitType: "WaitingPeriod", CovCatNum: 9, Quantity: 12 });
  expect(Benefits[4]).toMatchObject({ CodeGroupNum: 1, Quantity: 2, TimePeriod: "CalendarYear" });
});

test("one percentage goes into several categories, and the year changes every yearly benefit", async () => {
  await openBenefits([max]);
  await press("Quick %");
  await type("Quick %: Crowns, prosthodontics", "60");
  expect((await field("Prosthodontics, percent")).value).toBe("60");
  fireEvent.click(await screen.findByRole("radio", { name: "Service year" }));
  await choose("Starting month", "July");
  await press("Save");
  const body = (await saved()).body as { Plan: object; Benefits: { TimePeriod: string }[] };
  expect(body.Plan).toEqual({ MonthRenew: 7 });
  expect(body.Benefits.map((one) => one.TimePeriod)).toEqual(["ServiceYear", "ServiceYear", "ServiceYear"]);
});

test("a number that can't be keeps the save back", async () => {
  await openBenefits([max]);
  await type("Crowns, percent", "101");
  expect(await screen.findByText("Must be between 0 and 100.")).toBeTruthy();
  await press("Save");
  expect(await screen.findByText("Please fix data entry errors first.")).toBeTruthy();
  expect(sent("POST /insplans/Save")).toEqual([]);
});

test("a benefit without a box is opened from its row, checked, and deleted after a question", async () => {
  await openBenefits([max, exclusion]);
  const row = await screen.findByText("Exclusions");
  fireEvent.doubleClick(row);
  await type("Percent", "20");
  await press("OK");
  expect(await screen.findByText("Not allowed to enter a percentage unless type is CoInsurance.")).toBeTruthy();
  await choose("Type", "CoInsurance");
  await press("OK");
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Edit benefit" })).toBeNull());
  // It has a box now.
  expect((await field("Accident, percent")).value).toBe("20");
  fireEvent.click(await screen.findByRole("radio", { name: "All rows" }));
  fireEvent.doubleClick(await screen.findByText("Limitations"));
  await press("Delete");
  await answer("Delete");
  await press("Save");
  expect((await saved()).body).toMatchObject({
    Benefits: [{ BenefitNum: 3, BenefitType: "CoInsurance", Percent: 20 }],
  });
});

test("a plan that the boxes can't show has its rows, and says why", async () => {
  await openBenefits([max, { ...max, BenefitNum: 8, MonetaryAmt: 1000 }]);
  expect(await screen.findByText(/two different benefits for one box/)).toBeTruthy();
  expect(screen.queryByLabelText("Annual Max, individual")).toBeNull();
  expect(screen.getAllByText("Limitations")).toHaveLength(2);
});

test("a code that the practice substitutes gets a line of the plan's own once it is changed", async () => {
  rows.ProcedureCodes = [
    {
      CodeNum: 2,
      ProcCode: "EX002",
      AbbrDesc: "Ex2",
      Descript: "Example two",
      SubstitutionCode: "EX009",
      SubstOnlyIf: "Molar",
    },
    {
      CodeNum: 9,
      ProcCode: "EX009",
      AbbrDesc: "Ex9",
      Descript: "Example nine",
      SubstitutionCode: "",
      SubstOnlyIf: "Always",
    },
  ];
  open();
  await press("Subst Codes");
  expect((await field("EX002, code instead")).value).toBe("EX009");
  await expectNoAxeFaults(document.body);
  await choose("EX002, only if", "Posterior");
  expect(await button("Delete the substitution code for EX002")).toBeTruthy();
  await press("Save");
  expect((await saved()).body).toMatchObject({
    SubstitutionLinks: [{ CodeNum: 2, SubstitutionCode: "EX009", SubstOnlyIf: "Posterior" }],
  });
});

test("the audit trail has the changes of the last month", async () => {
  others["GET /insplans/5/Changes"] = (say) =>
    say(200, {
      Items: [
        {
          InsEditLogNum: 1,
          DateTStamp: "2026-12-30T10:00:00",
          UserNum: 7,
          LogType: "InsPlan",
          FKey: 5,
          ParentKey: 0,
          Description: "Sample PPO",
          FieldName: "GroupNum",
          OldValue: "1000",
          NewValue: "1001",
        },
      ],
      Count: 1,
    });
  open();
  await press("Audit Trail");
  expect(await screen.findByText("Group Num")).toBeTruthy();
  expect(screen.getByText("Unknown(7)")).toBeTruthy();
  expect(sent("GET /insplans/5/Changes")[0]?.query.get("DateFrom")).toMatch(/^\d{4}-\d\d-\d\d$/);
  await expectNoAxeFaults(document.body);
});

test("without a benefit note of their own, one of another subscriber can be read", async () => {
  others["GET /insplans/5/BenefitNotes"] = (say) => say(200, { InsSubNum: 8, BenefitNotes: "Imported note" });
  await openBenefits([max]);
  await press("Look at other subscribers");
  const note = await field("Benefit notes of another subscriber");
  expect([note.value, note.readOnly]).toEqual(["Imported note", true]);
  expect(sent("GET /insplans/5/BenefitNotes")[0]?.query.get("ExceptInsSubNum")).toBe("3");
});

// ---- After a lost answer, and beside a colleague ----

const lost = () => {
  throw new TypeError("Failed to fetch");
};
const isNew = () => {
  edit = editOf({ Plan: { PlanNum: 5 }, Carrier: null, EmployerName: "", OtherSubscriptionCount: 0 });
  noteMade(9, { isNewPlan: true, given: { Relationship: "Child", Ordinal: 1 } });
};

test("new insurance whose save got no answer is never taken back: it may be saved", async () => {
  isNew();
  others["POST /insplans/Save"] = lost;
  open();
  await typeCarrier("Brand New");
  await press("Save");
  expect(await screen.findByText(/It may have been saved/)).toBeTruthy();
  await press("Save");
  const [first, second] = [sent("POST /insplans/Save")[0], await saved(2)];
  expect(second.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
  fireEvent.click(await screen.findByRole("link", { name: "Insurance of Anna Sample" }));
  await answer("Leave without saving");
  await waitFor(() => expect(window.location.pathname).toBe("/patients/912/insurance"));
  expect(await screen.findByText(/Nobody knows yet whether the new insurance was saved/)).toBeTruthy();
  expect(sent("POST /patplans/9/CancelNew")).toEqual([]);
});

test("a plan that nobody else had when it was opened is never changed for somebody who came since", async () => {
  edit = editOf({ OtherSubscriptionCount: 0, OtherSubscribers: { Count: 0, Items: [], HasMore: false } });
  open();
  await type("Group Num", "1002");
  await press("Save");
  expect((await saved()).body).toMatchObject({ ForAll: false });
});

test("benefits that a colleague has added or changed meanwhile stay, beside one's own", async () => {
  let version = 1;
  withCategories();
  const own = { ...crowns, BenefitNum: 2 };
  const diagnostic = { ...crowns, BenefitNum: 4, CovCatNum: 2, Percent: 100 };
  const theirs = [max, { ...diagnostic, Percent: 90 }, own, { ...crowns, BenefitNum: 7, CovCatNum: 7, Percent: 70 }];
  others["GET /insplans/5/Edit"] = (say) =>
    say(200, editOf({ Benefits: version === 1 ? [max, diagnostic, own] : theirs }), `"${version}"`);
  others["POST /insplans/Save"] = (say) => {
    version = 2;
    return say(412, { title: "Changed", status: 412, code: "precondition_failed" });
  };
  open();
  await press("Benefits");
  await type("Crowns, percent", "60");
  await press("Save");
  expect(await screen.findByText(/^Somebody else has changed this meanwhile/)).toBeTruthy();
  await press("Save");
  const { Benefits } = (await saved(2)).body as { Benefits: { BenefitNum: number; Percent: number | null }[] };
  expect(Benefits.map((one) => [one.BenefitNum, one.Percent])).toEqual([
    [1, null],
    [4, 90],
    [2, 60],
    [7, 70],
  ]);
});

test("a coverage that is on another plan by now isn't moved back by a save", async () => {
  let isMoved = false;
  const { InsSub } = editOf();
  others["GET /insplans/5/Edit"] = (say) =>
    say(200, editOf(isMoved ? { InsSub: { ...InsSub, PlanNum: 77 } } : {}), isMoved ? '"2"' : '"1"');
  others["POST /insplans/Save"] = (say) => {
    isMoved = true;
    return say(412, { title: "Changed", status: 412, code: "precondition_failed" });
  };
  open();
  await type("Group Num", "1002");
  await press("Save");
  expect(await screen.findByText(/is on another plan by now/)).toBeTruthy();
  await press("Save");
  expect((await saved(2)).headers.get("If-Match")).toBe('"1"');
});

test("an old address of a coverage that has another plan since leads to that plan", async () => {
  const { InsSub } = editOf();
  const now = editOf({ Plan: planOf(77, "Own"), InsSub: { ...InsSub, PlanNum: 77 } });
  others["GET /insplans/5/Edit"] = (say) => say(200, editOf({ InsSub: { ...InsSub, PlanNum: 77 } }));
  others["GET /insplans/77/Edit"] = (say) => say(200, now);
  open();
  expect(await screen.findByRole("heading", { name: "Own", level: 1 })).toBeTruthy();
  expect(window.location.pathname + window.location.search).toBe("/insurance/plans/77?patplan=9");
});

test("what is typed while a save is under way stays", async () => {
  let arrive = () => {};
  const arrived = new Promise<void>((done) => {
    arrive = done;
  });
  others["POST /insplans/Save"] = (say) =>
    arrived.then(() =>
      say(200, {
        Edit: editOf({ Plan: planOf(5, "Sample PPO", { GroupNum: "1002" }) }),
        Written: "Update",
        PatNumsRecomputed: [],
        Warnings: [],
      }),
    ) as unknown as Response;
  open();
  await type("Group Num", "1002");
  await press("Save");
  await saved();
  await type("Plan Note", "Typed meanwhile");
  arrive();
  expect(await screen.findByText("Saved.")).toBeTruthy();
  expect((await field("Plan Note")).value).toBe("Typed meanwhile");
  expect((await field("Group Num")).value).toBe("1002");
});

test("a drop whose answer was lost: the page finds out by itself that it is done, and goes on", async () => {
  others["DELETE /patplans/9"] = () => {
    others["DELETE /patplans/9"] = (again) => again(404, { title: "Not found", status: 404, code: "not_found" });
    return lost();
  };
  open();
  await more(/^More for Anna/, "Drop");
  await answer("Drop");
  await waitFor(() => expect(window.location.pathname).toBe("/patients/912/insurance"), { timeout: 10_000 });
  const [first, second] = sent("DELETE /patplans/9").map((one) => one.headers.get("Idempotency-Key"));
  expect(second).toBe(first);
});

test("a coverage that is gone already is done: nothing is left to ask about", async () => {
  others["GET /patplans/9"] = (say) => say(404, { title: "Not found", status: 404, code: "not_found" });
  open();
  await more(/^More for Anna/, "Drop");
  await waitFor(() => expect(window.location.pathname).toBe("/patients/912/insurance"));
  expect(sent("DELETE /patplans/9")).toEqual([]);
});

test("what a colleague changes while one is asked isn't what is dropped or deleted", async () => {
  others["GET /insplans/5/Subscribers"] = (say) => say(200, { Items: [], Count: 2, HasMore: true });
  const versions: Record<string, string> = { "/patplans/9": '"asked"', "/inssubs/3": '"asked"' };
  for (const path of Object.keys(versions)) {
    const { PatPlan, InsSub } = editOf();
    others[`GET ${path}`] = (say) => say(200, path === "/patplans/9" ? PatPlan : InsSub, versions[path]);
    others[`DELETE ${path}`] = (say) => say(412, { title: "Changed", status: 412, code: "precondition_failed" });
  }
  open();
  for (const [path, press] of [
    ["/patplans/9", () => more(/^More for Anna/, "Drop")],
    ["/inssubs/3", () => more(/^More for this plan/, "Delete")],
  ] as const) {
    await press();
    await screen.findByRole("dialog");
    versions[path] = '"later"';
    await answer(path === "/patplans/9" ? "Drop" : "Delete");
    await waitFor(() => expect(sent(`DELETE ${path}`)).toHaveLength(1));
    expect(sent(`DELETE ${path}`)[0]?.headers.get("If-Match")).toBe('"asked"');
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  }
});

test("without Carrier Edit a carrier is only picked, and the permission is named", async () => {
  granted = granted.filter((one) => one !== "CarrierEdit");
  open();
  expect(await screen.findByText(/"Carrier Edit"/)).toBeTruthy();
  expect((await field("Phone")).readOnly).toBe(true);
  fireEvent.click(await screen.findByRole("combobox", { name: "Carrier" }));
  fireEvent.click(await screen.findByRole("option", { name: /Test Mutual/ }));
  await press("Save");
  expect((await saved()).body).toMatchObject({ Plan: { CarrierNum: 3 } });
});

test("another subscriber may be anybody, not only one of the family", async () => {
  others["GET /inssubs/3/Use"] = (say) =>
    say(200, { ClaimCount: 0, ClaimProcCount: 0, EtransCount: 0, PayPlanCount: 0, StopsChange: false });
  edit = editOf({ SubscriberFamily: [names(913, "Ben")] });
  open();
  await press("Edit");
  await press("Change");
  await answer("Change");
  await press("More patients");
  expect(await screen.findByRole("combobox", { name: /^Subscriber/ })).toBeTruthy();
});

test("a plan that sets the patient's billing type sets off what the practice has for that", async () => {
  rows.Automations = [
    { AutomationNum: 1, Autotrigger: "BillingTypeSet", AutoAction: "PopUp", MessageContent: "Ask for the card." },
  ] as never;
  others["GET /automations/Due"] = (say) => say(200, { Items: [] });
  others["POST /insplans/Save"] = (say) =>
    say(200, { Edit: edit, Written: "Update", PatNumsRecomputed: [912], SetBillingType: 7, Warnings: [] });
  open();
  await type("Group Num", "1002");
  await press("Save");
  expect(await screen.findByText(/set the patient's billing type to Sample billing/)).toBeTruthy();
  await waitFor(() => expect(asked.some((one) => /automations/i.test(one.name))).toBe(true));
});

test("a benefit opens beside the plan: nobody is asked about what is typed there, and it finds its row also after a change of the list", async () => {
  await openBenefits([max, crowns, exclusion]);
  await type("Crowns, percent", "60");
  fireEvent.doubleClick(await screen.findByText("Exclusions"));
  expect(await screen.findByRole("complementary", { name: "Edit benefit" })).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  // The one before it goes meanwhile, so the rows move up.
  await type("Crowns, percent", "");
  await choose("Type", "CoInsurance");
  await type("Percent", "20");
  await expectNoAxeFaults();
  await press("OK");
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Edit benefit" })).toBeNull());
  await press("Save");
  const { Benefits } = (await saved()).body as { Benefits: { BenefitNum: number; Percent: number | null }[] };
  expect(Benefits.map((one) => [one.BenefitNum, one.Percent])).toEqual([
    [1, null],
    [3, 20],
  ]);
});

test("a plan that was picked and saved has its own address then, and the page goes on working", async () => {
  const { InsSub } = editOf();
  const other = editOf({ Plan: planOf(6, "Other"), InsSub: { ...InsSub, PlanNum: 6 } });
  let isSaved = false;
  others["GET /insplans/Shown"] = (say) =>
    say(200, {
      Items: [{ ...carriers[1], PlanNum: 6, EmpName: "Test Works", GroupName: "Other", SubscriberCount: 1 }],
      Count: 1,
    });
  others["GET /insplans/5/Edit"] = (say) =>
    say(200, editOf(isSaved ? { InsSub: { ...InsSub, PlanNum: 6 } } : {}), isSaved ? '"5b"' : '"5"');
  others["GET /insplans/6/Edit"] = (say) =>
    say(200, isSaved ? other : editOf({ Plan: planOf(6, "Other") }), isSaved ? '"6b"' : '"6"');
  others["POST /insplans/Save"] = (say) => {
    isSaved = true;
    return say(200, { Edit: other, Written: "None", PatNumsRecomputed: [], Warnings: [] }, '"6b"');
  };
  open();
  await press("Pick From List");
  fireEvent.pointerDown(await screen.findByText("Other"), { pointerType: "mouse", button: 0 });
  await press("Use this plan");
  await answer("Use this plan");
  await screen.findByRole("heading", { name: "Other", level: 1 });
  await press("Save");
  await waitFor(() => expect(window.location.pathname + window.location.search).toBe("/insurance/plans/6?patplan=9"));
  await type("Group Num", "1003");
  await press("Save");
  expect((await saved(2)).body).toMatchObject({ PlanNum: 6, Plan: { GroupNum: "1003" } });
});

test("both have changed the same: it says what, and what the other one has", async () => {
  let version = 1;
  others["GET /insplans/5/Edit"] = (say) =>
    say(200, editOf(version === 1 ? {} : { Plan: planOf(5, "Renamed", { PlanNote: "Theirs" }) }), `"${version}"`);
  others["POST /insplans/Save"] = (say) => {
    version = 2;
    return say(412, { title: "Changed", status: 412, code: "precondition_failed" });
  };
  open();
  await type("Group Name", "Mine");
  await press("Save");
  expect(
    await screen.findByText(/has changed the same meanwhile: Group Name \(theirs: Renamed\)\. Yours still stands here/),
  ).toBeTruthy();
  expect((await field("Group Name")).value).toBe("Mine");
  expect((await field("Plan Note")).value).toBe("Theirs");
});

test("a new limit on a part of the work is stored as counting toward the yearly maximum, and one that was there keeps what it has", async () => {
  const undecided = { ...max, BenefitNum: 4, CovCatNum: 12, MonetaryAmt: 700, YearlyMaximum: "Undecided" };
  await openBenefits([max, undecided]);
  await press("Add");
  await choose("Type", "Limitations");
  await type("Percent", "");
  await type("Amount", "900");
  fireEvent.click(await field("Category"));
  fireEvent.click(await screen.findByRole("option", { name: /^Crowns/ }));
  const choice = (await field("Yearly maximum")) as unknown as HTMLSelectElement;
  expect(choice.selectedOptions[0]?.textContent).toBe("Counts toward the yearly maximum");
  expect(
    screen.getByText(/^Limitation: \$900\.00, .*Category: Crowns, counts toward the yearly maximum$/),
  ).toBeTruthy();
  await press("OK");
  fireEvent.doubleClick(await screen.findByText("$700.00"));
  await type("Amount", "750");
  await press("OK");
  await press("Save");
  const { Benefits } = (await saved()).body as { Benefits: { MonetaryAmt: number; YearlyMaximum?: string }[] };
  expect(Benefits.find((one) => one.MonetaryAmt === 900)?.YearlyMaximum).toBe("Counts");
  expect(Benefits.find((one) => one.MonetaryAmt === 750)?.YearlyMaximum).toBe("Undecided");
});

test("Delete all asks, and takes what the list shows; what stands in the boxes stays, and only Save stores it", async () => {
  await openBenefits([max, crowns, exclusion, { ...exclusion, BenefitNum: 4, CovCatNum: 11 }]);
  await more(/^More for Other Benefits/, "Delete all");
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText("Delete all benefits in list?")).toBeTruthy();
  expect(dialog.getByRole("button", { name: "Cancel" }).hasAttribute("data-first")).toBe(true);
  await answer("Cancel");
  expect(screen.getAllByText("Exclusions")).toHaveLength(2);
  await more(/^More for Other Benefits/, "Delete all");
  await answer("Delete all");
  expect(await screen.findByText("No other benefits.")).toBeTruthy();
  expect(sent("POST /insplans/Save")).toEqual([]);
  await press("More for Other Benefits");
  const entry = await screen.findByRole("menuitem", { name: /^Delete all/ });
  expect(entry.getAttribute("aria-disabled")).toBe("true");
  await press("Save");
  const { Benefits } = (await saved()).body as { Benefits: { BenefitNum: number }[] };
  expect(Benefits.map((one) => one.BenefitNum)).toEqual([1, 2]);
});

test("the carrier has no version in the plan's: a colleague's phone number stays when one types another address", async () => {
  let isNewer = false;
  others["GET /insplans/5/Edit"] = (say) =>
    say(200, editOf(isNewer ? { Carrier: { ...carriers[0], Phone: "(503)555-0188" } } : {}));
  open();
  await type("Address", "9 Sample Road");
  isNewer = true;
  await press("Save");
  await screen.findByText(/Somebody else has changed this meanwhile/);
  expect(sent("POST /insplans/Save")).toEqual([]);
  expect((await field("Phone")).value).toBe("(503)555-0188");
  await press("Save");
  expect((await saved()).body).toMatchObject({ Carrier: { Phone: "(503)555-0188", Address: "9 Sample Road" } });
});

test("both have changed the carrier's address: theirs is named before one's own takes its place", async () => {
  let isNewer = false;
  others["GET /insplans/5/Edit"] = (say) =>
    say(200, editOf(isNewer ? { Carrier: { ...carriers[0], Address: "1 Theirs Street" } } : {}));
  open();
  await type("Address", "9 Sample Road");
  isNewer = true;
  await press("Save");
  await screen.findByText(/Address \(theirs: 1 Theirs Street\)/);
  expect(sent("POST /insplans/Save")).toEqual([]);
  await press("Save");
  expect((await saved()).body).toMatchObject({ Carrier: { Address: "9 Sample Road" } });
});

test("the plan is read again while one types: the save goes with the version on which one began", async () => {
  let version = 1;
  others["GET /insplans/5/Edit"] = (say) =>
    say(200, editOf(version === 1 ? {} : { Plan: planOf(5, "Renamed") }), `"${version}"`);
  open();
  await type("Group Num", "1002");
  version = 2;
  const before = sent("GET /insplans/5/Edit").length;
  const data = JSON.stringify({ EventNum: 9, Type: "insplan.updated", Objects: [], Data: { PlanNum: 5 } });
  act(() => void Stream.last?.dispatchEvent(new MessageEvent("change", { data })));
  await waitFor(() => expect(sent("GET /insplans/5/Edit").length).toBeGreaterThan(before));
  await press("Save");
  expect((await saved()).headers.get("If-Match")).toBe('"1"');
  expect((await saved()).body).toMatchObject({ Plan: { GroupNum: "1002" } });
});

test("a coverage that a colleague has changed since isn't dropped unseen: it says what, and the next Drop is about that", async () => {
  const shown = editOf();
  others["GET /patplans/9"] = (say) =>
    say(200, { ...shown.PatPlan, Ordinal: 2, SecDateTEdit: "2027-01-01T10:00:00Z" }, '"new"');
  open();
  await more(/^More for Anna/, "Drop");
  expect(await screen.findByText(/changed it meanwhile: Ordinal \(now: 2\)\. Nothing was deleted/)).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  await more(/^More for Anna/, "Drop");
  await answer("Drop");
  await waitFor(() => expect(sent("DELETE /patplans/9")).toHaveLength(1));
  expect(sent("DELETE /patplans/9")[0]?.headers.get("If-Match")).toBe('"new"');
});

test("a plan and a subscription that a colleague has changed since aren't deleted unseen either", async () => {
  const shown = editOf();
  others["GET /insplans/5/Subscribers"] = (say) => say(200, { Items: [], Count: 0, HasMore: false });
  others["GET /insplans/5"] = (say) => say(200, { ...shown.Plan, GroupNum: "1002" });
  open();
  await more(/^More for this plan/, "Delete");
  expect(await screen.findByText(/changed it meanwhile: Group Num \(now: 1002\)/)).toBeTruthy();
  others["GET /insplans/5/Subscribers"] = (say) => say(200, { Items: [], Count: 2, HasMore: true });
  others["GET /inssubs/3"] = (say) => say(200, { ...shown.InsSub, SubscriberID: "SI-9" });
  await more(/^More for this plan/, "Delete");
  expect(await screen.findByText(/Subscriber ID \(now: SI-9\)/)).toBeTruthy();
  expect(asked.filter((one) => one.name.startsWith("DELETE"))).toEqual([]);
});

test("Search IDs finds a payer by a part of its name, and puts the ID into the field", async () => {
  rows.ElectIDs = [{ ElectIDNum: 1, PayorID: "TEST2", CarrierName: "The Test Mutual" }];
  others["GET /clearinghouse/payers"] = (say) =>
    say(200, { Items: [{ PayerNum: 1, Name: "Mutual of Sample", PayerIds: ["SMPL9"] }] });
  open();
  await press("Search IDs");
  await type("Payer or ID", "mutual");
  expect(await screen.findByText("SMPL9")).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.doubleClick(await screen.findByText("TEST2"));
  await waitFor(async () => expect((await field("Electronic ID")).value).toBe("TEST2"));
  expect(screen.queryByRole("heading", { name: "Search IDs" })).toBeNull();
});

test("the codes of each frequency show when they are asked for", async () => {
  await openBenefits([max]);
  rows.ProcedureCodes = [{ CodeNum: 1, ProcCode: "X0120", AbbrDesc: "ExamA" }];
  const box = await screen.findByRole("checkbox", { name: "Show Procedure Codes" });
  expect(screen.queryByText("No codes")).toBeNull();
  fireEvent.click(box);
  expect((await screen.findAllByText("No codes")).length).toBeGreaterThan(0);
});

test("the history and the changes of the coverage open beside the plan, and what is typed there stays", async () => {
  others["GET /procedurelogs/InsuranceHistory/Edit"] = (say) =>
    say(200, { CarrierName: "Test", GroupName: "Sample PPO", GroupNum: "", Rows: [] });
  others["GET /patplans/9/Changes"] = (say) => say(200, { Items: [], HasMore: false });
  open();
  await type("Group Num", "1002");
  await more(/^More for Anna/, "Insurance history");
  expect(await screen.findByRole("heading", { name: "Insurance history" })).toBeTruthy();
  await more(/^More for Anna/, "Changes of this coverage");
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Insurance history" })).toBeNull());
  expect((await field("Group Num")).value).toBe("1002");
});

// ---- A new plan: nothing is stored before its first save ----

const fresh = "/insurance/plans/new?patient=912&subscriber=913&relation=Child&order=1";
const row = {
  BenefitType: "CoInsurance",
  CoverageLevel: "None",
  CovCatNum: 1,
  Percent: 80,
  TimePeriod: "CalendarYear",
};
const empty = { Plan: { PlanNum: 40 }, Carrier: null, EmployerName: "", OtherSubscriptionCount: 0 };
/** What the API makes for it: the numbers, and the practice's own benefits. */
const madeEdit = () =>
  editOf({
    ...empty,
    Benefits: [
      {
        BenefitNum: 71,
        ...row,
        Quantity: 0,
        QuantityQualifier: "None",
        ToothRange: "",
        TreatArea: "None",
        IsPatientOwn: false,
      },
    ],
    InsSub: { InsSubNum: 43, PlanNum: 40, Subscriber: 913, SubscriberID: "", AssignBen: true, ReleaseInfo: true },
    PatPlan: { PatPlanNum: 41, PatNum: 912, Ordinal: 1, Relationship: "Self", IsPending: false, PatID: "" },
  });
const beginNew = (address = fresh) => {
  rows.CovCats = [
    { CovCatNum: 1, Description: "Basic", DefaultPercent: 80, CovOrder: 0, IsHidden: false, EbenefitCat: "None" },
    { CovCatNum: 2, Description: "Old", DefaultPercent: 50, CovOrder: 1, IsHidden: true, EbenefitCat: "None" },
  ] as never;
  others["GET /patients/913/Family"] = (say) => say(200, { Guarantor: 912, SuperFamily: null, Members: members });
  others["POST /patplans/Add"] = (say) => say(200, madeEdit(), '"made"');
  others["POST /patplans/41/CancelNew"] = (say) => say(200, {});
  const savedEdit = { ...madeEdit(), Plan: planOf(40, "Brand New Group"), Carrier: carriers[0] };
  others["GET /insplans/40/Edit"] = (say) => say(200, savedEdit);
  others["POST /insplans/Save"] = (say) =>
    say(200, { Edit: savedEdit, Written: "Update", PatNumsRecomputed: [912], SetBillingType: null, Warnings: [] });
  open(address);
};
const fillNew = async () => {
  await typeCarrier("Brand New");
  await type(/^Subscriber ID/, "SI-9");
};
const writes = () => asked.filter((one) => /^(POST|PUT|DELETE) \/(patplans|insplans|inssubs)/.test(one.name));
const where = () => window.location.pathname + window.location.search;

test("a new plan's page writes nothing, and a page loaded anew is the same empty one", async () => {
  beginNew();
  expect(await screen.findByRole("heading", { name: "New plan", level: 1 })).toBeTruthy();
  expect(((await field(/^Relationship to Subscriber/)) as unknown as HTMLSelectElement).value).toBeTruthy();
  await type("Group Name", "Typed");
  cleanup();
  open(where());
  expect(await screen.findByRole("heading", { name: "New plan", level: 1 })).toBeTruthy();
  expect((await field("Group Name")).value).toBe("");
  await press("Benefits");
  expect((await screen.findAllByText(/80/)).length).toBeGreaterThan(0);
  await press("Audit Trail");
  expect(await screen.findByText("Nothing is stored yet.")).toBeTruthy();
  await expectNoAxeFaults(document.body);
  fireEvent.click(await screen.findByRole("link", { name: "Insurance of Anna Sample" }));
  await waitFor(() => expect(window.location.pathname).toBe("/patients/912/insurance"));
  expect(writes()).toEqual([]);
});

test("the first save of a new plan makes it and fills it, and its page goes on at its own address", async () => {
  beginNew();
  await fillNew();
  await press("Save");
  await waitFor(() => expect(where()).toBe("/insurance/plans/40?patplan=41"));
  expect(writes().map((one) => one.name)).toEqual(["POST /patplans/Add", "POST /insplans/Save"]);
  expect(sent("POST /patplans/Add")[0]?.body).toEqual({ PatNum: 912, Subscriber: 913 });
  const [{ body, headers } = { body: {}, headers: new Headers() }] = sent("POST /insplans/Save");
  expect(headers.get("If-Match")).toBe('"made"');
  expect(body).toMatchObject({
    PlanNum: 40,
    PatPlanNum: 41,
    IsNewPlan: true,
    IsNewPatPlan: true,
    Carrier: { CarrierName: "Brand New" },
    InsSub: { SubscriberID: "SI-9" },
    PatPlan: { Relationship: "Child" },
  });
  // The practice's benefits stand there already, with their numbers.
  expect(body).not.toHaveProperty("Benefits");
  fireEvent.click(await screen.findByRole("link", { name: "Insurance of Anna Sample" }));
  await waitFor(() => expect(window.location.pathname).toBe("/patients/912/insurance"));
  expect(sent("POST /patplans/41/CancelNew")).toEqual([]);
});

test("a new plan that can't be saved goes again at once, and what was typed stays", async () => {
  beginNew();
  const save = others["POST /insplans/Save"] as NonNullable<(typeof others)[string]>;
  others["POST /insplans/Save"] = (say) => say(422, { title: "Not this one", status: 422, code: "invalid" });
  await fillNew();
  await press("Save");
  expect(await screen.findByText(/Not this one/)).toBeTruthy();
  expect(sent("POST /patplans/41/CancelNew").map((one) => one.body)).toEqual([{ IsNewPlan: true }]);
  expect((await carrier()).value).toBe("Brand New");
  expect(window.location.pathname).toBe("/insurance/plans/new");
  others["POST /insplans/Save"] = save;
  await press("Save");
  await waitFor(() => expect(where()).toBe("/insurance/plans/40?patplan=41"));
  expect(sent("POST /patplans/Add")).toHaveLength(2);
  expect(sent("POST /patplans/41/CancelNew")).toHaveLength(1);
});

test("while a question about a new plan stands, no empty plan is with the patient", async () => {
  beginNew();
  const save = others["POST /insplans/Save"] as NonNullable<(typeof others)[string]>;
  others["POST /insplans/Save"] = (say, body) =>
    (body?.Answers as Record<string, string>)?.hidden_fee_sched
      ? save(say)
      : say(409, {
          title: "One question",
          status: 409,
          code: "question",
          question: {
            code: "hidden_fee_sched",
            text: "The fee schedule is hidden. Keep it?",
            choices: [
              { value: "Yes", label: "Yes" },
              { value: "No", label: "No" },
            ],
          },
        });
  await fillNew();
  await press("Save");
  expect(await screen.findByText("The fee schedule is hidden. Keep it?")).toBeTruthy();
  expect(writes().at(-1)?.name).toBe("POST /patplans/41/CancelNew");
  await answer("Yes");
  await waitFor(() => expect(where()).toBe("/insurance/plans/40?patplan=41"));
  expect((await saved(2)).body).toMatchObject({ Answers: { hidden_fee_sched: "Yes" } });
});

test("a new plan whose save got no answer is neither made twice nor taken back", async () => {
  beginNew();
  others["POST /insplans/Save"] = lost;
  await fillNew();
  await press("Save");
  expect(await screen.findByText(/It may have been saved/)).toBeTruthy();
  await press("Save");
  const second = await saved(2);
  expect(second.body).toEqual(sent("POST /insplans/Save")[0]?.body);
  expect(second.headers.get("Idempotency-Key")).toBe(sent("POST /insplans/Save")[0]?.headers.get("Idempotency-Key"));
  expect(sent("POST /patplans/Add")).toHaveLength(1);
  fireEvent.click(await screen.findByRole("link", { name: "Insurance of Anna Sample" }));
  await answer("Leave without saving");
  expect(await screen.findByText(/Nobody knows yet whether the new insurance was saved/)).toBeTruthy();
  expect(sent("POST /patplans/41/CancelNew")).toEqual([]);
});

test("a plan picked for a new one is used as it is, and only the save writes", async () => {
  beginNew();
  const picked = { ...editOf({ InsSub: null, PatPlan: null, Patient: null, Subscriber: null, SubscriberFamily: [] }) };
  others["GET /insplans/6/Edit"] = (say) => say(200, { ...picked, Plan: planOf(6, "Sample Shared") }, '"picked"');
  others["GET /insplans/Shown"] = (say) =>
    say(200, { Items: [{ ...carriers[1], PlanNum: 6, GroupName: "Sample Shared" }], Count: 1 });
  await press("Pick From List");
  fireEvent.pointerDown(await screen.findByText("Sample Shared"), { pointerType: "mouse", button: 0 });
  await press("Use this plan");
  expect(await screen.findByRole("heading", { name: "Sample Shared", level: 1 })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Anna Sample", level: 2 })).toBeTruthy();
  await type(/^Subscriber ID/, "SI-9");
  expect(writes()).toEqual([]);
  await press("Save");
  expect((await saved()).body).toMatchObject({ PlanNum: 6, PatPlanNum: 41, IsNewPlan: true, IsNewPatPlan: true });
  expect(sent("GET /insplans/6/Edit").at(-1)?.query.get("PatPlanNum")).toBe("41");
});

test("what was begun and never saved is said, and can be finished or removed", async () => {
  edit = editOf({ ...empty, Plan: { PlanNum: 5 } });
  open();
  expect(await screen.findByText(/This insurance was begun and never saved/)).toBeTruthy();
  await typeCarrier("Brand New");
  await type(/^Subscriber ID/, "SI-9");
  await press("Save");
  expect((await saved()).body).toMatchObject({ IsNewPlan: true, IsNewPatPlan: true });
  cleanup();
  others["POST /patplans/9/CancelNew"] = (say) => say(200, {});
  open();
  await press("Remove");
  await answer("Remove");
  await waitFor(() => expect(window.location.pathname).toBe("/patients/912/insurance"));
  expect(sent("POST /patplans/9/CancelNew").map((one) => one.body)).toEqual([{ IsNewPlan: true }]);
});

/** What somebody else began can't be taken back: the API says so. */
const ofSomebodyElse = (use: object = {}, PatPlanCount = 1) => {
  edit = editOf({ ...empty, Plan: { PlanNum: 5 } });
  const none = { ClaimCount: 0, ClaimProcCount: 0, EtransCount: 0, PayPlanCount: 0 };
  others["POST /patplans/9/CancelNew"] = (say) => say(409, { title: "In use", status: 409, code: "in_use" });
  others["GET /inssubs/3/Use"] = (say) => say(200, { ...none, StopsChange: false, StopsDelete: false, ...use });
  others["GET /patients/912/InsPlansToChoose"] = (say) =>
    say(200, { PatPlans: [], InsSubs: [{ InsSubNum: 3, PlanNum: 5, PatPlanCount }] });
  open();
};
const deletions = () => asked.filter((one) => one.name.startsWith("DELETE ")).map((one) => one.name);

test("a leftover of somebody else is dropped as any other, after it was said, and its empty plan goes too", async () => {
  ofSomebodyElse();
  await press("Remove");
  await answer("Remove");
  const question = await screen.findByText(/the coverage is dropped as any other.*Then the empty plan is deleted/);
  expect(question).toBeTruthy();
  expect(deletions()).toEqual([]);
  await answer("Drop");
  await waitFor(() => expect(window.location.pathname).toBe("/patients/912/insurance"));
  expect(deletions()).toEqual(["DELETE /patplans/9", "DELETE /insplans/5"]);
  expect(sent("DELETE /patplans/9")[0]?.headers.get("If-Match")).toBe('"row"');
  expect(await screen.findByText("Removed.")).toBeTruthy();
});

test("a plan without a carrier that has claims stays with all that belongs to it", async () => {
  ofSomebodyElse({ ClaimCount: 2, ClaimProcCount: 3, StopsChange: true, StopsDelete: true });
  await press("Remove");
  await answer("Remove");
  expect(
    await screen.findByText(/The subscriber has 2 claims with this insurance. So nothing was removed/),
  ).toBeTruthy();
  expect(deletions()).toEqual([]);
  expect(window.location.pathname).toBe("/insurance/plans/5");
});

test("the plan of a leftover stays when others are covered by it, or without the permission, and that is said before", async () => {
  ofSomebodyElse({}, 3);
  await press("Remove");
  await answer("Remove");
  expect(await screen.findByText(/The plan stays, as 2 other patients are covered by it/)).toBeTruthy();
  await answer("Drop");
  await waitFor(() => expect(deletions()).toEqual(["DELETE /patplans/9"]));
  cleanup();
  asked = [];
  granted = ["FamilyModule"];
  ofSomebodyElse();
  await press("Remove");
  await answer("Remove");
  expect(await screen.findByText(/The empty plan stays: to delete it you need the permission/)).toBeTruthy();
  await answer("Drop");
  expect(await screen.findByText(/^Dropped. The empty plan stays/)).toBeTruthy();
  expect(deletions()).toEqual(["DELETE /patplans/9"]);
});

test("an empty plan that can't be deleted after the drop is said to be there still", async () => {
  ofSomebodyElse();
  others["DELETE /insplans/5"] = (say) => say(409, { title: "Something refers to it", status: 409, code: "in_use" });
  await press("Remove");
  await answer("Remove");
  await answer("Drop");
  expect(await screen.findByText(/^Dropped. The empty plan is still there. Something refers to it/)).toBeTruthy();
});

test("what somebody has finished while the question stood is not removed", async () => {
  edit = editOf({ ...empty, Plan: { PlanNum: 5 } });
  open();
  await press("Remove");
  edit = editOf({ OtherSubscriptionCount: 0 });
  await answer("Remove");
  expect(await screen.findByText(/It was finished meanwhile/)).toBeTruthy();
  expect(sent("POST /patplans/9/CancelNew")).toEqual([]);
});
