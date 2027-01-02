// SPDX-License-Identifier: AGPL-3.0-or-later
// The page of a payment plan: what each step sends, what is asked first, and what can't be done. Everything in it is invented.
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  useParams,
} from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { PracticeTime } from "../../../app/clock";
import { newMemory } from "../../../app/data";
import { NoticeProvider } from "../../../app/notice";
import { SidePanelProvider, useSidePanel } from "../../../app/panel";
import { AskProvider } from "../../../ui/Dialog";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { adjusted, windowOf, work } from "../payments/testing";
import { freshPlan, storedPlan } from "../plans/testing";
import type { PlanWindow } from "../plans/usePlanWindow";
import { rowsOf } from "../testing";
import PaymentPlan from "./payment-plan";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Fran Dummy" },
  EndsAt: "2027-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};
let granted: string[];
let prefs: Record<string, string>;
/** Rows of GroupPermissions. */
let denies: object[];
let window: PlanWindow;
let isGone: boolean;
let sent: { name: string; body: Record<string, unknown> | undefined; etag: string | null; key: string | null }[];
let refusals: Record<string, object[]>;
let answers: Record<string, object>;

async function serve(address: string, { method = "GET", body, headers }: RequestInit = {}) {
  const say = (status: number, answer?: unknown) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag: '"x1"' },
    });
  const url = new URL(address, "http://x");
  const path = url.pathname.replace("/api/v1", "");
  if (path === "/app/session") return say(200, session);
  if (path === "/auth/me")
    return say(200, {
      User: { UserNum: 1, UserGroupNums: [5] },
      Permissions: granted.map((PermType) => ({ PermType })),
    });
  if (path === "/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (path === "/referencedata") {
    const rows = { ...rowsOf({ prefs }), GroupPermissions: denies } as unknown as Record<string, unknown[]>;
    return say(200, {
      Items: (url.searchParams.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: rows[Name] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  }
  if (path === "/patients/1" && method === "GET") return say(200, { PatNum: 1, EstBalance: 300 });
  if (path === "/patients/1/InsPlansToChoose") return say(200, insurances);
  if (path === "/payplancharges/71" && method === "GET") return say(200, window.Charges[0]);
  if (path === "/payplans/NewEdit") return say(200, window);
  if (path === "/payplans/7/Edit")
    return isGone ? say(404, { title: "Gone", status: 404, code: "not_found" }) : say(200, window);
  if (path === "/accountmodules/1/Charges") {
    const Charges = [work(21, 38.8, { Date: "2026-09-15" }), adjusted(22, 14.35)];
    return say(200, { ...windowOf().AccountCharges, IsTransfer: true, Charges });
  }
  if (path === "/payplantemplates")
    return say(200, {
      Items: [{ PayPlanTemplateNum: 1, PayPlanTemplateName: "Four months", NumberOfPayments: 4, DownPayment: 10 }],
      Next: null,
    });
  if (method === "GET") return say(204);
  const name = `${method} ${path}`;
  const given = new Headers(headers);
  sent.push({
    name,
    body: body ? JSON.parse(String(body)) : undefined,
    etag: given.get("If-Match"),
    key: given.get("Idempotency-Key"),
  });
  const refusal = refusals[name]?.shift() as { status: number } | undefined;
  if (refusal) return say(refusal.status, { type: "about:blank", title: "Refused", ...refusal });
  if (method === "DELETE") return say(204);
  return say(200, { PayPlan: { PayPlanNum: 7 }, Charges: [], Links: [], LedgerSaveNum: 1, ...answers[name] });
}

class Stream extends EventTarget {
  close() {}
}

beforeEach(() => {
  granted = ["AccountModule", "PayPlanEdit"];
  prefs = {};
  denies = [];
  window = freshPlan();
  isGone = false;
  sent = [];
  refusals = {};
  answers = {
    "POST /payplans/7/RemoveProduction": { NotRemoved: [] },
    "POST /payplancharges/Delete": { Deleted: [71], NotDeleted: [] },
  };
  vi.stubGlobal("fetch", vi.fn(serve));
  vi.stubGlobal("EventSource", Stream);
  setSession(session as never);
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});

function Shown() {
  const { which } = useParams({ strict: false }) as { which: string };
  const number = /^\d+$/.test(which) ? Number(which) : undefined;
  const { panel } = useSidePanel();
  return (
    <>
      <PaymentPlan number={number} page={number ? undefined : which} />
      {panel}
    </>
  );
}

function open(address = "/payment-plans/7") {
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: "/payment-plans/$which",
    component: () => (
      <PracticeTime>
        <AskProvider>
          <NoticeProvider>
            <SidePanelProvider>
              <Shown />
            </SidePanelProvider>
          </NoticeProvider>
        </AskProvider>
      </PracticeTime>
    ),
  });
  const account = createRoute({
    getParentRoute: () => root,
    path: "/patients/1/account",
    component: () => <p>Account of 1</p>,
  });
  const history = createMemoryHistory({ initialEntries: [address] });
  const router = createRouter({ routeTree: root.addChildren([page, account]), history });
  const memory = newMemory();
  render(
    <QueryClientProvider client={memory}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  return Object.assign(history, { invalidateQueries: memory.invalidateQueries.bind(memory) });
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => fireEvent.click(button(name));
const isOff = (name: string) => button(name).getAttribute("aria-disabled") === "true";
const type = (label: string | RegExp, value: string) => {
  const field = screen.getByLabelText(label);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};
const answer = async (name: string) =>
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));
const choose = async (from: string | RegExp, name: string) => {
  press(from);
  fireEvent.click(await screen.findByRole("menuitem", { name }));
};
const names = () => sent.map(({ name }) => name);
const schedule = () => screen.findByRole("table", { name: "Charges Due" });
const production = () => screen.findByRole("table", { name: "Production" });

test("a new plan: what it is for, its terms, and Save sends both", async () => {
  const history = open("/payment-plans/new?patient=1");
  await production();
  fireEvent.click(await screen.findByRole("checkbox", { name: /^EX001 · 19 Made-up filling/ }));
  type(/^Amount Override, EX001/, "x");
  press("Save");
  expect(await screen.findByText("Please fix data entry errors.")).toBeTruthy();
  type(/^Amount Override, EX001/, "");
  expect((screen.getByLabelText("Total Principal Amount") as HTMLInputElement).value).toBe("38.80");
  press("Save");
  expect(await screen.findByText("Please enter a term or payment amount first.")).toBeTruthy();
  expect(sent).toEqual([]);
  type("Number of Payments", "4");
  await expectNoAxeFaults(document.body);
  window = storedPlan();
  press("Save");
  await waitFor(() => expect(names()).toEqual(["POST /payplans/SaveDynamic"]));
  expect(sent[0]).toMatchObject({ etag: null, key: expect.any(String) });
  expect(sent[0]?.body).toMatchObject({
    PatNum: 1,
    Guarantor: 1,
    NumberOfPayments: 4,
    ChargeFrequency: "Monthly",
    Links: [{ LinkType: "Procedure", FKey: 21, AmountOverride: 0 }],
  });
  await waitFor(() => expect(history.location.pathname).toBe("/payment-plans/7"));
  await schedule();
});

test("a template fills in the terms; the amount takes the number away", async () => {
  open("/payment-plans/new?patient=1");
  await production();
  await choose("Templates", "Four months");
  const count = () => screen.getByLabelText("Number of Payments") as HTMLInputElement;
  await waitFor(() => expect(count().value).toBe("4"));
  expect((screen.getByLabelText("Down Payment") as HTMLInputElement).value).toBe("10.00");
  type("Payment Amount", "25");
  expect(count().value).toBe("");
  type(/^APR/, "abc");
  press("Save");
  expect(await screen.findByText("Please fix data entry errors.")).toBeTruthy();
  expect(sent).toEqual([]);
});

test("a stored plan shows its charges and payments, and nothing can be saved before something changes", async () => {
  window = storedPlan();
  open();
  const table = await schedule();
  expect(within(table).getByText("Charge 2 of 3")).toBeTruthy();
  expect(screen.getByRole("region", { name: "Figures" }).textContent).toContain("Balance$200.00");
  // Which of them is paid, and how many, is for the API to say.
  expect(document.body.textContent).not.toContain("Payments made");
  expect(isOff("Save")).toBe(true);
  await expectNoAxeFaults(document.body);
  fireEvent.click(screen.getByRole("checkbox", { name: "Hide past activity" }));
  expect(within(table).queryByText("Charge 1 of 3")).toBeNull();
});

test("changed terms are saved with the version that was read; the down payment and the first day stay", async () => {
  window = storedPlan();
  open();
  await schedule();
  press("Edit");
  expect((screen.getByLabelText("Down Payment") as HTMLInputElement).readOnly).toBe(true);
  expect((screen.getByLabelText(/^Date of First Payment/) as HTMLInputElement).readOnly).toBe(true);
  type("Payment Amount", "50");
  refusals["POST /payplans/SaveDynamic"] = [{ status: 412, code: "precondition_failed" }];
  press("Save");
  expect(await screen.findByText(/^Someone else changed this plan meanwhile/)).toBeTruthy();
  expect(sent[0]).toMatchObject({ etag: '"w1"', body: { PayPlanNum: 7, PayAmt: 50 } });
  expect((screen.getByLabelText("Payment Amount") as HTMLInputElement).value).toBe("50.00");
});

test("the answer to one's own save got lost: the newer plan is not called somebody else's, and Save may be pressed again", async () => {
  window = storedPlan();
  const memory = open();
  await schedule();
  press("Edit");
  type("Payment Amount", "50");
  refusals["POST /payplans/SaveDynamic"] = [{ status: 503, code: "save_in_doubt" }];
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  // It was saved, and the page hears of it.
  window = { ...storedPlan(), WholeETag: '"w2"' } as typeof window;
  await act(() => memory.invalidateQueries({ queryKey: ["getPayPlanEdit"] }));
  await screen.findByText(/^The plan has changed since you saved it\. That was probably your own save/);
  expect(screen.queryByText(/Someone else/)).toBe(null);
  expect(isOff("Save")).toBe(false);
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]).toEqual(sent[0]);
});

test("a lost save, and then a refusal: it may be one's own, nobody else is named, and the way to what is stored stands there", async () => {
  window = storedPlan();
  const memory = open();
  await schedule();
  press("Edit");
  type("Payment Amount", "50");
  // The server takes the next one for another save.
  refusals["POST /payplans/SaveDynamic"] = [
    { status: 503, code: "save_in_doubt" },
    { status: 412, code: "precondition_failed" },
  ];
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  window = { ...storedPlan(), WholeETag: '"w2"' } as typeof window;
  await act(() => memory.invalidateQueries({ queryKey: ["getPayPlanEdit"] }));
  await screen.findByText(/^The plan has changed since you saved it/);
  press("Save");
  await screen.findByText(/^This plan has changed since you opened it\. It may be your own save from a moment ago/);
  expect(screen.queryByText(/Someone else/)).toBe(null);
  expect(isOff("Save")).toBe(true);
  expect(screen.getByRole("button", { name: "Show it as it is now" })).toBeTruthy();
});

test("Close Plan asks first, and a closed plan is opened again", async () => {
  window = storedPlan();
  open();
  await schedule();
  press("Close Plan");
  expect((await screen.findByRole("dialog")).textContent).toContain("make them due immediately");
  await answer("Cancel");
  expect(sent).toEqual([]);
  press("Close Plan");
  await answer("Close Plan");
  await waitFor(() => expect(sent[0]?.body).toMatchObject({ PayPlanNum: 7, Close: true }));
  cleanup();
  sent = [];
  window = storedPlan({}, { IsClosed: true });
  open();
  await schedule();
  expect(isOff("Edit")).toBe(true);
  press("Reopen");
  await waitFor(() => expect(sent[0]?.body).toMatchObject({ PayPlanNum: 7, IsClosed: false }));
});

test("production comes off with Remove, and one with a payment stays and is named", async () => {
  window = storedPlan();
  answers["POST /payplans/7/RemoveProduction"] = { NotRemoved: [70] };
  open();
  await schedule();
  press("Add");
  await production();
  press(/^Remove EX001/);
  await answer("Remove");
  await waitFor(() => expect(sent[0]).toMatchObject({ body: { PayPlanLinkNums: [70] }, etag: '"w1"' }));
  expect(await screen.findByText(/^Some production was not able to be removed/)).toBeTruthy();
});

test("a charge without a payment is deleted after a question", async () => {
  window = storedPlan({ Splits: [] });
  open();
  await schedule();
  await choose(/^More: 12\/20\/2026/, "Delete Charge");
  await answer("Delete");
  await waitFor(() => expect(sent[0]?.body).toEqual({ PayPlanChargeNums: [71] }));
});

test("a colleague changes the plan while the question stands: no charge is deleted", async () => {
  window = storedPlan({ Splits: [] });
  open();
  await schedule();
  await choose(/^More: 12\/20\/2026/, "Delete Charge");
  await screen.findByRole("dialog");
  window = { ...window, WholeETag: '"w2"' } as typeof window;
  await answer("Delete");
  await screen.findByText(/^Someone else changed the plan while the question stood here/);
  expect(sent).toEqual([]);
});

test("Edit Charge: what was changed goes out, with the charge's version; a day on which one is to come is said", async () => {
  window = storedPlan({ Splits: [] });
  open();
  await schedule();
  await choose(/^More: 12\/20\/2026/, "Edit Charge");
  await screen.findByLabelText("Principal");
  await expectNoAxeFaults(document.body);
  type("Date", "01/20/2099");
  await screen.findByText(/^This charge date is the same as a future charge date/);
  type("Date", "12/22/2026");
  const panel = () => within(screen.getByRole("complementary", { name: "Payment Plan Charge" }));
  const note = (value: string) => fireEvent.change(panel().getByLabelText("Note"), { target: { value } });
  note("First Down Payment");
  fireEvent.click(panel().getByRole("button", { name: "Save" }));
  await screen.findByText("The phrase 'Down Payment' cannot be used in the notes.");
  expect(sent).toEqual([]);
  note("Later");
  fireEvent.click(panel().getByRole("button", { name: "Save" }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ name: "PUT /payplancharges/71", etag: expect.any(String) });
  expect(sent[0]?.body).toEqual({ ChargeDate: "2026-12-22", Note: "Later" });
});

test("a charge that is paid can't be edited", async () => {
  window = storedPlan();
  open();
  await schedule();
  press(/^More: 12\/20\/2026/);
  const entry = await screen.findByRole("menuitem", { name: /^Edit Charge/ });
  expect(entry.getAttribute("aria-disabled")).toBe("true");
});

test("Add Charge makes the next one that is to come, on the day that one chooses", async () => {
  const [first, second] = storedPlan().Projected;
  window = storedPlan({ Projected: [{ ...second }, { ...first, ProvNum: 91 }] });
  open();
  await schedule();
  await choose("More actions", "Add Charge");
  const field = (await screen.findByLabelText("Date")) as HTMLInputElement;
  expect(field.value).toBe("01/20/2099");
  type("Date", "01/05/2027");
  const panel = screen.getByRole("complementary", { name: "Add Charge" });
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({
    name: "POST /payplans/7/IssueNextCharge",
    body: { ChargeDate: "2027-01-05", Principal: 100, Interest: 0, Note: "", ProvNum: 91, ClinicNum: 0 },
    etag: '"w1"',
  });
});

test("Delete leads back to the account", async () => {
  window = storedPlan();
  const history = open();
  await schedule();
  await choose("More actions", "Delete");
  await answer("Delete");
  await waitFor(() => expect(sent[0]).toMatchObject({ name: "DELETE /payplans/7", etag: '"w1"' }));
  await waitFor(() => expect(history.location.pathname).toBe("/patients/1/account"));
});

test("what is due is charged once when the plan opens", async () => {
  window = storedPlan({ ChargesDue: true });
  refusals["POST /payplans/7/IssueCharges"] = [{ status: 409, code: "plan_busy" }];
  open();
  await schedule();
  expect(await screen.findByText(/^What is due by today could not be charged now/)).toBeTruthy();
  expect(names()).toEqual(["POST /payplans/7/IssueCharges"]);
});

test("a locked plan: nothing of it changes before Unlock, which needs its permission", async () => {
  window = storedPlan({}, { IsLocked: true });
  open();
  await schedule();
  expect(isOff("Add")).toBe(true);
  press("More actions");
  const unlock = await screen.findByRole("menuitem", { name: /^Unlock/ });
  expect(unlock.textContent).toContain("Pay Plan Unlock");
  cleanup();
  granted = [...granted, "PayPlanUnlock"];
  open();
  await schedule();
  await choose("More actions", "Unlock");
  press("Save");
  await waitFor(() => expect(sent[0]?.body).toMatchObject({ IsLocked: false }));
});

test("one that is gone says so", async () => {
  isGone = true;
  open();
  expect(await screen.findByText("This payment plan has been deleted by another user.")).toBeTruthy();
});

const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));
const insurances = {
  PatNum: 1,
  PatPlans: [{ PatPlanNum: 1, Ordinal: 1, InsSubNum: 71, Relationship: "Self" }],
  InsSubs: [
    {
      InsSubNum: 71,
      PlanNum: 61,
      SubscriberName: { LName: "Sample", FName: "Anna" },
      CarrierName: "Example Dental",
      DateEffective: null,
      DateTerm: null,
      IsOfPatient: true,
      IsPlanGone: false,
    },
  ],
};

test("a new insurance plan begins with what is owed; its schedule is made here and saved with the plan", async () => {
  const history = open("/payment-plans/new?patient=1&kind=insurance");
  expect(((await screen.findByLabelText("Total Amount")) as HTMLInputElement).value).toBe("300.00");
  await expectNoAxeFaults(document.body);
  save();
  await screen.findByText("An insurance plan must be selected.");
  fireEvent.click(screen.getByRole("combobox", { name: "Insurance Plan" }));
  fireEvent.click(await screen.findByRole("option", { name: /^Example Dental, Sample, Anna/ }));
  press("Create Schedule");
  await screen.findByText("Please enter a term or payment amount first.");
  type("Number of Payments", "2");
  save();
  await screen.findByText(/^The terms were changed\. Create the schedule/);
  type("Date of First Payment", "02/01/2099");
  press("Create Schedule");
  expect(within(await schedule()).getByText("03/01/2099")).toBeTruthy();
  expect((screen.getByLabelText("Note") as HTMLTextAreaElement).value).toMatch(
    /Total Amount: 300\.00, APR: 0, Total Cost/,
  );
  type("Tx Completed Amt", "300");
  window = storedPlan({ Type: "Insurance" });
  save();
  await waitFor(() => expect(names()).toEqual(["POST /payplans/SaveStatic"]));
  expect(sent[0]).toMatchObject({
    etag: null,
    body: {
      PatNum: 1,
      Guarantor: 0,
      PlanNum: 61,
      InsSubNum: 71,
      CompletedAmt: 300,
      NumberOfPayments: 2,
      PayAmt: 0,
      ProvNum: 91,
      IsNewSchedule: true,
      Charges: [
        { ChargeType: "Debit", ChargeDate: "2099-02-01", Principal: 150, Interest: 0, Note: "" },
        { ChargeType: "Debit", ChargeDate: "2099-03-01", Principal: 150, Interest: 0, Note: "" },
      ],
    },
  });
  await waitFor(() => expect(history.location.pathname).toBe("/payment-plans/7"));
});

test("a stored plan with a fixed schedule: a charge is changed and another deleted, and all are sent with the version", async () => {
  const Charges = [
    { PayPlanChargeNum: 71, ChargeType: "Debit" as const, ChargeDate: "2099-01-20", Principal: 100, ProvNum: 91 },
    { PayPlanChargeNum: 72, ChargeType: "Debit" as const, ChargeDate: "2099-02-20", Principal: 100, ProvNum: 91 },
  ];
  window = storedPlan({ Type: "Patient", Production: [], Projected: [], Splits: [], Charges });
  open();
  await schedule();
  await choose(/^More: 02\/20\/2099/, "Delete Charge");
  await waitFor(() => expect(screen.queryByRole("menuitem")).toBeNull());
  await choose(/^More: 01\/20\/2099/, "Edit Charge");
  const panel = await screen.findByRole("complementary", { name: "Payment Plan Charge" });
  type("Principal", "120");
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await waitFor(() => expect((screen.getByLabelText("Total Amount") as HTMLInputElement).value).toBe("120.00"));
  expect(sent).toEqual([]);
  const { PayPlan } = window;
  window = { ...window, WholeETag: '"w2"', PayPlan, Charges: [{ ...Charges[0], Principal: 120 }] } as typeof window;
  save();
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({
    name: "POST /payplans/SaveStatic",
    etag: '"w1"',
    body: { PayPlanNum: 7, Guarantor: 1, Charges: [{ PayPlanChargeNum: 71, Principal: 120 }] },
  });
  // What the page reads then is its own save, and nobody else's.
  await screen.findByRole("button", { name: "Close Plan" });
  expect(screen.queryByText(/^Someone else/)).toBeNull();
});

/** 300.00 in three charges of 100.00, the first of them past and paid twice over, for a filling. */
const oldPlan = () =>
  storedPlan(
    {
      ...{ Type: "Patient", Production: [], Projected: [] },
      Charges: [
        ...["2026-12-20", "2099-01-20", "2099-02-20"].map((ChargeDate, at) => ({
          ...{ PayPlanChargeNum: 71 + at, ChargeType: "Debit" as const, ChargeDate, Principal: 100, ProvNum: 91 },
        })),
        {
          ...{ PayPlanChargeNum: 75, ChargeType: "Credit" as const, ChargeDate: "2026-12-10", Principal: 300 },
          ...{ ProcNum: 11, ProvNum: 91, Note: "EX001: Made-up filling" },
        },
      ],
      Splits: [{ SplitNum: 1, SplitAmt: 200, DatePay: "2026-12-20", PayPlanNum: 7, PayPlanChargeNum: 71 }],
    },
    { NumberOfPayments: 3, PayAmt: 0 },
  );

test("Recalculate lays the charges to come out anew, and they are stored with the plan", async () => {
  const old = oldPlan();
  // Of a number of payments and an amount only one is left then.
  window = { ...old, PayPlan: { ...old.PayPlan, PayAmt: 100 } } as typeof old;
  open();
  await schedule();
  await choose("More actions", "Recalculate");
  const panel = within(await screen.findByRole("complementary", { name: "Payment Plan Recalculate" }));
  await expectNoAxeFaults(document.body);
  fireEvent.click(panel.getByRole("button", { name: "Recalculate" }));
  const row = (text: string) => within(screen.getByRole("table", { name: "Charges Due" })).getByText(text);
  await waitFor(() => expect(row("Recalculated based on prepayment")).toBeTruthy());
  expect(row("Charge 2 of 3 · Prepaid")).toBeTruthy();
  expect(sent).toEqual([]);
  save();
  await waitFor(() => expect(sent).toHaveLength(1));
  const body = sent[0]?.body as { Charges: { ChargeType: string; PayPlanChargeNum?: number; Principal: number }[] };
  expect(body).toMatchObject({
    IsNewSchedule: true,
    NumberOfPayments: 3,
    PayAmt: 0,
    Note: expect.stringContaining("Total Amount"),
  });
  expect(body.Charges.map((one) => [one.ChargeType, one.PayPlanChargeNum, one.Principal])).toEqual([
    ["Debit", 71, 100],
    ["Debit", undefined, 100],
    ["Debit", undefined, 0],
    ["Debit", undefined, 100],
    ["Credit", 75, 300],
  ]);
});

test("who keeps the interest hears before Recalculate that it falls away", async () => {
  const plan = oldPlan();
  window = {
    ...plan,
    PayPlan: { ...plan.PayPlan, APR: 12, DateInterestStart: "2100-04-01" },
    Charges: plan.Charges.map((one, at) => (at === 2 ? { ...one, Interest: 30 } : one)),
  } as typeof window;
  open();
  await schedule();
  await choose("More actions", "Recalculate");
  const panel = within(await screen.findByRole("complementary", { name: "Payment Plan Recalculate" }));
  expect(panel.queryByText(/falls away/)).toBeNull();
  fireEvent.click(panel.getByLabelText("Recalculate Interest"));
  panel.getByText(/^\$30\.00 of interest was still to come\. It falls away, .* begins on 04\/01\/2100\.$/);
  await expectNoAxeFaults(document.body);
});

test("a negative adjustment makes the last charge smaller, and goes to the account where somebody wants it there", async () => {
  granted = [...granted, "AdjustmentCreate"];
  prefs = { PayPlanAdjType: "31" };
  window = oldPlan();
  open();
  await schedule();
  await choose("More actions", "Negative Adjustment");
  const panel = within(await screen.findByRole("complementary", { name: "Negative Pay Plan Adjustment" }));
  // 300.00 less the 200.00 that are paid.
  expect(panel.getByText(/^\$100\.00 is still to be paid/)).toBeTruthy();
  const amount = (value: string) => {
    fireEvent.change(panel.getByLabelText("Amount"), { target: { value } });
    fireEvent.blur(panel.getByLabelText("Amount"));
  };
  amount("100.01");
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await panel.findByText("Cannot add an adjustment totaling more than remaining balance due.");
  amount("40");
  fireEvent.click(panel.getByLabelText("Also make line item in Account Module"));
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await screen.findByText("With Save -$40.00 goes to the account as an adjustment.");
  save();
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toMatchObject({
    Adjustments: [{ AdjAmt: -40 }],
    Note: expect.stringContaining("Adjustment: -40.00"),
    Charges: [
      { PayPlanChargeNum: 71 },
      { PayPlanChargeNum: 72 },
      { PayPlanChargeNum: 73, Principal: 100 },
      { ChargeType: "Debit", ChargeDate: "2099-02-20", Principal: -40 },
      { ChargeType: "Credit", PayPlanChargeNum: 75, Principal: 300 },
      { ChargeType: "Credit", Principal: -40, Note: "Adjustment", ProcNum: null },
    ],
  });
});

test("Tx Credits: what the plan is for can be changed, added and deleted, and is stored with the plan", async () => {
  window = oldPlan();
  open();
  const credits = async () => within(await screen.findByRole("table", { name: "Tx Credits" }));
  await waitFor(async () => expect((await credits()).getByText("Total Tx Amt")).toBeTruthy());
  await choose(/^More: 300\.00/, "Edit Credit");
  const panel = within(await screen.findByRole("complementary", { name: "Tx Credit" }));
  fireEvent.change(panel.getByLabelText("Amount"), { target: { value: "250" } });
  fireEvent.blur(panel.getByLabelText("Amount"));
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await waitFor(async () => expect((await credits()).getAllByText("250.00").length).toBeGreaterThan(1));
  await expectNoAxeFaults(document.body);
  save();
  await waitFor(() => expect(sent).toHaveLength(1));
  const body = sent[0]?.body as { Charges: object[] };
  expect(body.Charges.at(-1)).toEqual({
    ...{ PayPlanChargeNum: 75, ChargeType: "Credit", ChargeDate: "2026-12-10", Principal: 250 },
    ...{ Interest: 0, Note: "EX001: Made-up filling", ProcNum: 11 },
  });
  expect(body).not.toHaveProperty("IsNewSchedule");
});

test("a credit in a closed month stays, and none gets a day there", async () => {
  prefs = { SecurityLockDate: "2026-12-15" };
  window = oldPlan();
  open();
  await screen.findByRole("table", { name: "Tx Credits" });
  press(/^More: 300\.00/);
  for (const name of [/^Edit Credit/, /^Delete Credit/])
    expect((await screen.findByRole("menuitem", { name })).getAttribute("aria-disabled")).toBe("true");
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  prefs = { SecurityLockDate: "2026-12-15", RigorousAccounting: "1" };
  cleanup();
  open();
  await screen.findByRole("table", { name: "Tx Credits" });
  press("Add Unattached");
  const panel = within(await screen.findByRole("complementary", { name: "Tx Credit" }));
  const set = (label: string, value: string) => {
    fireEvent.change(panel.getByLabelText(label), { target: { value } });
    fireEvent.blur(panel.getByLabelText(label));
  };
  set("Amount", "20");
  set("Date", "12/15/2026");
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await panel.findByText("Locked by Administrator: the days until 12/15/2026 are closed.");
  set("Date", "12/16/2026");
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Tx Credit" })).toBeNull());
});

test("an old plan with an amount of no procedure: Save is held where accounting is enforced, Close Plan isn't", async () => {
  const old = oldPlan();
  const free = old.Charges.map((one) => (one.ChargeType === "Credit" ? { ...one, ProcNum: null } : one));
  window = { ...old, Charges: free, PayPlan: old.PayPlan && { ...old.PayPlan, CompletedAmt: 500 } };
  open();
  await schedule();
  // As it is stored, until the credits change.
  expect((screen.getByLabelText("Tx Completed Amt") as HTMLInputElement).value).toBe("500.00");
  type("Note", "Made up");
  save();
  await screen.findByText("All treatment credits (excluding adjustments) must have a procedure.");
  expect(sent).toEqual([]);
  type("Note", "");
  press("Close Plan");
  await answer("Close Plan");
  await waitFor(() => expect(sent[0]?.body).toMatchObject({ Close: true }));
});

test("who may not use the type of payment plans' adjustments is told before, and not by a refused plan", async () => {
  granted = [...granted, "AdjustmentCreate"];
  prefs = { PayPlanAdjType: "31" };
  denies = [{ GroupPermNum: 1, UserGroupNum: 5, PermType: "AdjustmentTypeDeny", FKey: 31 }];
  window = oldPlan();
  open();
  await schedule();
  await choose("More actions", "Negative Adjustment");
  const panel = within(await screen.findByRole("complementary", { name: "Negative Pay Plan Adjustment" }));
  expect(panel.getByText(/^You may not use the adjustment type/)).toBeTruthy();
  expect((panel.getByLabelText("Also make line item in Account Module") as HTMLInputElement).disabled).toBe(true);
});

test("Close Plan of an insurance plan asks, and closes with the same charges", async () => {
  window = storedPlan({ Type: "Insurance", Production: [], Projected: [], Splits: [] }, { PlanNum: 61, InsSubNum: 71 });
  open();
  await schedule();
  press("Close Plan");
  expect((await screen.findByRole("dialog")).textContent).toContain("match the amount insurance actually paid");
  await answer("Close Plan");
  await waitFor(() => expect(sent[0]?.body).toMatchObject({ PayPlanNum: 7, Close: true }));
  expect(((sent[0]?.body ?? {}) as { Charges: unknown[] }).Charges).toHaveLength(1);
});

test("a family with the collection agency, and somebody without the permission, make none here", async () => {
  window = freshPlan({ IsGuarantorInCollections: true });
  open("/payment-plans/new?patient=1");
  await production();
  expect(isOff("Save")).toBe(true);
  expect(screen.getAllByText(/^The guarantor of this family has been sent to TSI/)).not.toHaveLength(0);
  cleanup();
  granted = ["AccountModule"];
  open("/payment-plans/new?patient=1");
  expect(await screen.findByText(/"Pay Plan Edit"/)).toBeTruthy();
});

const standing = (more: object = {}) => ({
  ...{ PayPlanNum: 7, DateAsOf: "2026-12-31", Due: 50, PaidAhead: 0, Prepaid: 0, Remaining: 250, OverdueSince: null },
  ...{ AboveCharged: 0, ToMove: 0 },
  Installments: [
    {
      ...{ Date: "2026-12-20", IsDownPayment: false, IsToCome: false, Owed: 100, OwedInterest: 0 },
      ...{ Paid: 50, InterestPaid: 0, Left: 50 },
      Charges: [{ PayPlanChargeNum: 71, ProvNum: 91, ClinicNum: null, Paid: 50, Left: 50, InterestLeft: 0, ToMove: 0 }],
    },
  ],
  ...more,
});

test("the server says how the plan stands: what is paid of a charge, since when it is overdue, and what is paid ahead", async () => {
  const [paid] = standing().Installments;
  window = storedPlan({
    Standing: standing({
      ...{ OverdueSince: "2026-12-20", PaidAhead: 130 },
      Installments: [
        paid,
        { ...paid, Date: "2099-01-20", IsToCome: true, Paid: 100, Left: 0, Charges: [] },
        { ...paid, Date: "2099-02-20", IsToCome: true, Paid: 30, Left: 70, Charges: [] },
      ],
    }),
  });
  open();
  const rows = within(await schedule()).getAllByRole("row");
  expect(rows.find((one) => one.textContent?.includes("Charge 1 of 3"))?.textContent).toContain(
    "$50.00 paid, $50.00 left",
  );
  expect(rows.find((one) => one.textContent?.includes("Charge 2 of 3"))?.textContent).toContain("Paid ahead");
  expect(screen.getByText("Overdue since 12/20/2026")).toBeTruthy();
  expect(screen.getByText("Paid ahead: $130.00. Covers 01/20/2099 and $30.00 of 02/20/2099.")).toBeTruthy();
  await expectNoAxeFaults(document.body);
});

test("a charge that is paid in part goes after a question that says how much, whatever charge a payment names", async () => {
  window = storedPlan({ Standing: standing() });
  open();
  await schedule();
  await choose(/^More: 12\/20\/2026/, "Delete Charge");
  expect((await screen.findByRole("dialog")).textContent).toContain(
    "$50.00 of this installment is paid. That money goes on to the next one. Delete it?",
  );
  await answer("Delete");
  await waitFor(() =>
    expect(sent[0]?.body).toEqual({ PayPlanChargeNums: [71], Answers: { charge_partly_paid: "Yes" } }),
  );
});

test("a charge that is paid in full stays as it is, also when no payment names it", async () => {
  const [one] = standing().Installments;
  const whole = { ...one, Paid: 100, Left: 0, Charges: one?.Charges.map((of) => ({ ...of, Paid: 100, Left: 0 })) };
  window = storedPlan({ Splits: [], Standing: standing({ Installments: [whole] }) });
  open();
  await schedule();
  press(/^More: 12\/20\/2026/);
  for (const name of [/^Edit Charge/, /^Delete Charge/])
    expect((await screen.findByRole("menuitem", { name })).getAttribute("aria-disabled")).toBe("true");
});

test("money that was entered for another provider is moved after it was shown, with the basis of what was shown", async () => {
  granted = [...granted, "PaymentCreate"];
  window = storedPlan({ Standing: standing({ ToMove: 80 }) });
  const Splits = [
    { PatNum: 1, SplitAmt: -80, ProvNum: 91 },
    { PatNum: 1, SplitAmt: 80, ProvNum: 92 },
  ];
  const made = { Payment: null, Splits, Warnings: [], Errors: [], Basis: "b1" };
  answers = { ...answers, "POST /payments/IncomeTransfer": made };
  open();
  const move = await screen.findByRole("button", { name: /^Move to / });
  expect(screen.getByText(/^\$80\.00 was entered for .* and belongs to /)).toBeTruthy();
  fireEvent.click(move);
  await answer("Move");
  await screen.findByText("$80.00 moved.");
  const own = { PatNum: 1, PayPlanNum: 7, Logic: "PayPlan" };
  expect(sent.map(({ body }) => body)).toEqual([
    { ...own, PreviewOnly: true },
    { ...own, PreviewOnly: true },
    { ...own, Basis: "b1", ClinicNum: 0 },
  ]);
});
