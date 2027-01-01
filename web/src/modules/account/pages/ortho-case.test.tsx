// SPDX-License-Identifier: AGPL-3.0-or-later
// The page of an ortho case: a new one is entered step by step, a begun one keeps its amounts, and what is detached counts with Save.
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  useParams,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { PracticeTime } from "../../../app/clock";
import { newMemory } from "../../../app/data";
import { NoticeProvider } from "../../../app/notice";
import { SidePanelProvider } from "../../../app/panel";
import { AskProvider } from "../../../ui/Dialog";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { accountOf, rowsOf } from "../testing";
import OrthoCase from "./ortho-case";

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
let sent: { name: string; body: Record<string, unknown> | undefined; etag: string | null }[];
let refusals: Record<string, { status: number; code: string; [more: string]: unknown }>;
const done = (ProcNum: number, ProcLinkType: string, Fee: number, ProcDate: string) => ({
  OrthoProcLinkNum: ProcNum,
  ProcNum,
  ProcLinkType,
  Fee,
  ProcDate,
  ProcStatus: "C",
  CodeNum: 9,
  AptNum: null,
});
const stored = {
  PatNum: 1,
  OrthoCase: {
    OrthoCaseNum: 7,
    PatNum: 1,
    Fee: 4800,
    FeeInsPrimary: 1500,
    FeeInsSecondary: 0,
    FeePat: 3300,
    BandingDate: "2026-02-12",
    DebondDateExpected: "2028-02-12",
    IsTransfer: false,
    IsActive: true,
  },
  RowETag: '"row 1"',
  Schedule: { BandingAmount: 1200, DebondAmount: 480, VisitAmount: 130 },
  Procedures: [done(11, "Banding", 1200, "2026-02-12"), done(20, "Visit", 130, "2026-03-12")],
  PayPlanNum: null,
  PayPlan: null,
  HasSecondaryInsurance: false,
  Covers: {},
};

async function serve(address: string, { method = "GET", body, headers }: RequestInit = {}) {
  const say = (status: number, answer?: unknown) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag: '"window"' },
    });
  const url = new URL(address, "http://x");
  const path = url.pathname.replace("/api/v1", "");
  if (path === "/app/session") return say(200, session);
  if (path === "/auth/me")
    return say(200, {
      User: { UserNum: 1 },
      Permissions: ["AccountModule", "PayPlanEdit"].map((PermType) => ({ PermType })),
    });
  if (path === "/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (path === "/referencedata") {
    const ProcedureCodes = [{ CodeNum: 9, ProcCode: "EX010", AbbrDesc: "Bands", Descript: "Made-up bands" }];
    const rows = { ...rowsOf({ prefs: { OrthoBandingCodes: "EX010" } }), ProcedureCodes };
    return say(200, {
      Items: (url.searchParams.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: (rows as unknown as Record<string, unknown[]>)[Name] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  }
  if (path === "/accountmodules/1") return say(200, { ...accountOf(), PayPlans: plans });
  if (path === "/orthocases/7/Edit") return say(200, stored);
  if (path === "/procedurelogs")
    return say(200, {
      Items: [
        { ProcNum: 31, CodeNum: 9, ProcStatus: "TP", Discount: 0 },
        { ProcNum: 32, CodeNum: 8, ProcStatus: "TP", Discount: 0 },
      ],
    });
  if (method === "GET") return say(204);
  const name = `${method} ${path}`;
  sent.push({ name, body: body ? JSON.parse(String(body)) : undefined, etag: new Headers(headers).get("If-Match") });
  const refusal = refusals[name];
  if (refusal) return say(refusal.status, { type: "about:blank", title: "Refused", ...refusal });
  return method === "DELETE" ? say(204) : say(200, { OrthoCaseNum: 7 });
}

class Stream extends EventTarget {
  close() {}
}
beforeEach(() => {
  sent = [];
  refusals = {};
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
  const { number } = useParams({ strict: false }) as { number: string };
  return <OrthoCase number={Number(number)} page={undefined} />;
}
const plans = [{ PayPlanNum: 88, Type: "Dynamic", IsClosed: false, Date: "2027-01-12", TotalCost: 1330 }];
function open(search = "") {
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: "/patients/$number/ortho-case",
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
    path: "/patients/$number/account",
    component: () => <p>The account</p>,
  });
  const history = createMemoryHistory({ initialEntries: [`/patients/1/ortho-case${search}`] });
  const router = createRouter({ routeTree: root.addChildren([page, account]), history });
  render(
    <QueryClientProvider client={newMemory()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
}
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) => {
  fireEvent.change(field(label), { target: { value } });
  fireEvent.blur(field(label));
};

test("a percent or an amount that is none stays, and nothing is saved until it is right", async () => {
  open();
  fireEvent.click(await screen.findByLabelText("Is Transfer from another orthodontist"));
  type("Fee", "1000");
  for (const wrong of ["120", "half"]) {
    type("Debond Amount, percent", wrong);
    press("Save");
    await screen.findByText("What is typed in 'Debond Amount (%)' is not valid. Please correct it first.");
    expect(field("Debond Amount, percent").value).toBe(wrong);
  }
  type("Primary Insurance", "a lot");
  type("Debond Amount, percent", "10");
  press("Save");
  await screen.findByText("What is typed in 'Primary Insurance' is not valid. Please correct it first.");
  // Another fee works the patient's part out anew; what is no amount waits for somebody.
  type("Primary Insurance", "400");
  expect(field("Patient Portion").value).toBe("600.00");
  expect(sent).toEqual([]);
});

test("a transfer is entered: the rest of the fee, the visits and the steps follow, and Save sends all of it", async () => {
  open();
  fireEvent.click(await screen.findByLabelText("Is Transfer from another orthodontist"));
  type("Fee", "1000");
  type("Primary Insurance", "400");
  expect(field("Patient Portion").value).toBe("600.00");
  type("All Visits Amount", "900");
  type("Debond Amount, percent", "10");
  expect(field("Debond Amount").value).toBe("100.00");
  type("Visits Planned", "9");
  expect(field("Amount per Visit").value).toBe("100.00");
  type("Transfer Date", "01/05/2027");
  type("Expected Debond Date", "01/05/2028");
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toEqual({
    name: "POST /orthocases/Save",
    etag: null,
    body: {
      PatNum: 1,
      Fee: 1000,
      FeeInsPrimary: 400,
      FeeInsSecondary: 0,
      FeePat: 600,
      BandingDate: "2027-01-05",
      DebondDateExpected: "2028-01-05",
      IsTransfer: true,
      BandingAmount: 0,
      AllVisitsAmount: 900,
      VisitAmount: 100,
      DebondAmount: 100,
      BandingProcNum: null,
    },
  });
  expect(await screen.findByText("The account")).toBeTruthy();
});

test("without a banding procedure nothing is entered, and Save says what is missing", async () => {
  open();
  await screen.findByText(/Choose the banding procedure first/);
  expect(field("Fee").readOnly).toBe(true);
  press("Save");
  expect(await screen.findByText("All fields must be completed.")).toBeTruthy();
  expect(sent).toEqual([]);
});

test("once treatment has begun the amounts stay, and a visit that is detached goes with Save", async () => {
  open("?case=7");
  expect(await screen.findByText("2 of 26 done")).toBeTruthy();
  expect(screen.queryByLabelText("Fee")).toBe(null);
  expect(field("Banding Amount").readOnly).toBe(true);
  await expectNoAxeFaults();
  fireEvent.click(screen.getByText("03/12/2026"), { detail: 1 });
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Detach Selected" }).getAttribute("aria-disabled")).not.toBe("true"),
  );
  press("Detach Selected");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Detach" }));
  expect(await screen.findByText("1 of 26 done")).toBeTruthy();
  expect(sent).toEqual([]);
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({
    etag: '"row 1"',
    body: { OrthoCaseNum: 7, DetachedProcNums: [20], BandingProcNum: 11 },
  });
});

test("to detach the banding is to delete the case", async () => {
  open("?case=7");
  fireEvent.click(await screen.findByText("02/12/2026"), { detail: 1 });
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Detach Selected" }).getAttribute("aria-disabled")).not.toBe("true"),
  );
  press("Detach Selected");
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toContain("requires that the ortho case be deleted");
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(sent).toEqual([{ name: "DELETE /orthocases/7", body: undefined, etag: '"row 1"' }]));
  expect(await screen.findByText("The account")).toBeTruthy();
});

test("what the API refuses shows in its words", async () => {
  refusals["POST /orthocases/Save"] = { status: 409, code: "treatment_started", detail: "Treatment has started." };
  open("?case=7");
  await screen.findByText("2 of 26 done");
  type("Expected Debond Date", "03/01/2028");
  press("Save");
  expect(await screen.findByText(/Treatment has started\./)).toBeTruthy();
});

test("parts that don't add up are said while one types", async () => {
  open();
  fireEvent.click(await screen.findByLabelText("Is Transfer from another orthodontist"));
  type("Fee", "1000");
  type("All Visits Amount", "700");
  type("Debond Amount", "200");
  expect(screen.getByText("The amounts are 100.00 less than the fee.")).toBeTruthy();
  type("Debond Amount", "300");
  expect(screen.queryByText(/less than the fee/)).toBe(null);
});

test("a case is closed as soon as something of it is completed, also before the debond", async () => {
  open("?case=7");
  await screen.findByText("2 of 26 done");
  press("Close Case");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Close Case" }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ name: "POST /orthocases/Save", body: { OrthoCaseNum: 7, IsClosed: true } });
});

test("a payment plan for the case: made from what is completed, and back again it goes along with Save", async () => {
  open("?case=7");
  const link = await screen.findByRole("link", { name: "New payment plan" });
  expect(link.getAttribute("href")).toBe("/payment-plans/new?patient=1&ortho=7&procs=11,20");
  cleanup();
  open("?case=7&plan=88");
  await screen.findByText("2 of 26 done");
  await waitFor(() => expect(field("Plan that pays this case").textContent).toContain("1,330.00"));
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toMatchObject({ PayPlanNum: 88 });
});
