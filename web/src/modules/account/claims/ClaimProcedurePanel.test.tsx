// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Claim Procedure: what one types is estimated by the API, and both are saved together.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { PracticeTime } from "../../../app/clock";
import { newMemory } from "../../../app/data";
import { NoticeProvider } from "../../../app/notice";
import { SidePanelProvider } from "../../../app/panel";
import { AskProvider } from "../../../ui/Dialog";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { ClaimProcedure } from "./ClaimProcedurePanel";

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
const row = {
  ClaimProcNum: 5,
  ProcNum: 11,
  PatNum: 912,
  PlanNum: 61,
  InsSubNum: 71,
  ProvNum: 91,
  Status: "Estimate",
  AllowedOverride: -1,
  CopayAmt: -1,
  CopayOverride: -1,
  DedEst: 50,
  DedEstOverride: -1,
  Percentage: 80,
  PercentOverride: -1,
  PaidOtherIns: -1,
  PaidOtherInsOverride: -1,
  BaseEst: 160,
  InsEstTotal: 120,
  InsEstTotalOverride: -1,
  WriteOffEst: -1,
  WriteOffEstOverride: -1,
  ETag: '"r1"',
};
let data: Record<string, unknown>;
let sent: { name: string; body: unknown; etag: string | null; key: string | null }[];
let granted: string[];

async function serve(address: string, { method = "GET", body, headers }: RequestInit = {}) {
  const say = (status: number, answer?: unknown) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag: '"r1"' },
    });
  const path = new URL(address, "http://x").pathname.replace("/api/v1", "");
  if (path === "/app/session") return say(200, session);
  if (path === "/auth/me")
    return say(200, { User: { UserNum: 1 }, Permissions: granted.map((PermType) => ({ PermType })) });
  if (path === "/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (path === "/claimprocs/5/EditData") return say(200, data);
  if (path === "/referencedata") {
    const rows: Record<string, unknown[]> = {
      Prefs: [{ PrefName: "EasyNoClinics", ValueString: "1" }],
      Carriers: [{ CarrierNum: 1, CarrierName: "Sample Insurance" }],
      Providers: [{ ProvNum: 91, Abbr: "EXAM", ItemOrder: 1 }],
      ProcedureCodes: [{ CodeNum: 1, ProcCode: "EX001", Descript: "Made-up filling" }],
      FeeScheds: [{ FeeSchedNum: 3, Description: "Made-up fees" }],
    };
    const names = new URL(address, "http://x").searchParams.get("Lists")?.split(",") ?? [];
    return say(200, {
      Items: names.map((Name) => ({ Name, Version: "1", Rows: rows[Name] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  }
  if (path === "/claimprocs/Preview") {
    const [typed] = JSON.parse(String(body)).ClaimProcs;
    const half = typed.PercentOverride === 50 ? { BaseEst: 100, InsEstTotal: 50 } : {};
    return say(200, { Items: [{ ProcIndex: 0, ClaimProcs: [{ ...(data.ClaimProc as object), ...typed, ...half }] }] });
  }
  if (method === "GET" && path === "/fees/40") return say(200, { FeeNum: 40, Amount: 150 });
  if (method === "GET") return say(204);
  const given = new Headers(headers);
  sent.push({
    name: `${method} ${path}`,
    body: body ? JSON.parse(String(body)) : undefined,
    etag: given.get("If-Match"),
    key: given.get("Idempotency-Key"),
  });
  if (path === "/fees/WindowOpened") return say(200, { FeeNum: 40 });
  return method === "DELETE" ? say(204) : say(200, row);
}
class Stream extends EventTarget {
  close() {}
}
const onClose = vi.fn();
beforeEach(async () => {
  sent = [];
  granted = ["InsWriteOffEdit", "InsPayCreate", "InsPayEdit", "ClaimProcFieldsBilledToInsEdit"];
  data = dataOf();
  onClose.mockClear();
  vi.stubGlobal("fetch", vi.fn(serve));
  vi.stubGlobal("EventSource", Stream);
  setSession(session as never);
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});
const dataOf = (of: object = {}, more: object = {}) => ({
  ClaimProcNum: 5,
  PatNum: 912,
  ClaimProc: { ...row, ...of },
  Claim: null,
  Procedure: { ProcNum: 11, CodeNum: 1, ToothNum: "19", ProcFee: 200, ProcStatus: "TP", ProcDate: "2026-12-01" },
  OtherClaimProcsOfClaim: [],
  People: [],
  PatPlans: [],
  InsSubs: [],
  InsPlans: [{ PlanNum: 61, PlanType: "", CarrierNum: 1 }],
  Benefits: [],
  SubstitutionLinks: [],
  Fees: { FeeSched: 3, PpoFeeSched: null, AllowedFeeSched: null, SubstCodeNum: null, CarrierAllowed: null },
  OtherInsurance: { Paid: 0, BaseEst: 0, WriteOff: 0 },
  PayPlans: [],
  InsBlueBookLogs: [],
  NextInsBlueBookLog: null,
  IsOrthoLinked: false,
  ...more,
});
async function open(from: "claim" | "procedure" = "procedure") {
  const root = createRootRoute({
    component: () => (
      <PracticeTime>
        <AskProvider>
          <NoticeProvider>
            <SidePanelProvider>
              <ClaimProcedure ClaimProcNum={5} from={from} onClose={onClose} />
            </SidePanelProvider>
          </NoticeProvider>
        </AskProvider>
      </PracticeTime>
    ),
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory() });
  render(
    <QueryClientProvider client={newMemory()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  await screen.findByText(/EX001 #19 Made-up filling/);
}
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string, value: string) => {
  const field = screen.getByLabelText(label);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};

test("an override is estimated while one types, and goes out with what was worked out from it", async () => {
  await open();
  await expectNoAxeFaults();
  const table = within(screen.getByRole("table", { name: "Estimate" }));
  expect(table.getByText("120.00")).toBeTruthy();
  type("Percentage %, override", "50");
  await table.findByText("100.00");
  press("Save");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(sent).toMatchObject([{ name: "POST /claimprocs/5/Save", etag: '"r1"' }]);
  expect(sent[0]?.body).toEqual({ PercentOverride: 50, BaseEst: 100, InsEstTotal: 50, Answers: {} });
});

test("nothing changed: nothing is saved", async () => {
  await open();
  press("Save");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(sent).toEqual([]);
});

test("on a claim the payer's amounts can be changed, from the procedure they are only read", async () => {
  data = dataOf({ ClaimNum: 14, Status: "NotReceived", InsPayEst: 120 }, { Claim: { ClaimNum: 14, ClaimStatus: "W" } });
  await open("claim");
  type("Insurance Paid", "75");
  press("Save");
  await waitFor(() => expect(sent).toMatchObject([{ body: { InsPayAmt: 75 } }]));
  cleanup();
  await open("procedure");
  expect((screen.getByLabelText("Insurance Paid") as HTMLInputElement).readOnly).toBe(true);
  expect(screen.getByText("What the claim has of it can only be changed from within the claim.")).toBeTruthy();
});

test("Delete asks, and goes with the version that the question was about", async () => {
  await open();
  press("Delete");
  const dialog = await screen.findByRole("dialog", { name: "Delete this claim procedure?" });
  data = dataOf({ ETag: '"r2"' });
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(sent).toMatchObject([{ name: "DELETE /claimprocs/5", etag: '"r1"' }]);
});

test("Edit Allowed Amt changes the fee of the code in the plan's schedule, and is saved by itself", async () => {
  data = dataOf({}, { InsPlans: [{ PlanNum: 61, PlanType: "", CarrierNum: 1, AllowedFeeSched: 3 }] });
  await open();
  const button = screen.getByRole("button", { name: "Edit Allowed Amt" });
  expect(button.getAttribute("aria-disabled")).toBe("true");
  cleanup();
  granted = [...granted, "FeeSchedEdit", "ProviderFeeEdit"];
  await open();
  press("Edit Allowed Amt");
  const dialog = within(await screen.findByRole("dialog", { name: "Edit Allowed Amt" }));
  expect(dialog.getByText(/in Made-up fees, for every patient/)).toBeTruthy();
  const fee = dialog.getByLabelText("Fee") as HTMLInputElement;
  expect(fee.value).toBe("150.00");
  fireEvent.change(fee, { target: { value: "165" } });
  fireEvent.blur(fee);
  await expectNoAxeFaults(document.body);
  fireEvent.click(dialog.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBe(null));
  expect(sent).toMatchObject([
    { name: "POST /fees/WindowOpened", body: { CodeNum: 1, FeeSched: 3, ClinicNum: 0, ProvNum: 0 } },
    { name: "PUT /fees/40", body: { Amount: 165 }, etag: '"r1"' },
  ]);
});
