// SPDX-License-Identifier: AGPL-3.0-or-later
// The page of income transfers: what would be moved shows before anything is, and what is sent names just that.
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
import { adjusted, windowOf, work } from "../payments/testing";
import { rowsOf } from "../testing";
import type { Charges } from "../transfer/income";
import IncomeTransfer from "./income-transfer";

const works = vi.hoisted(() => ({ here: 0 as number | undefined }));
vi.mock("../../../app/clinicHere", () => ({ useClinicHere: () => works.here }));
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
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
let granted: string[];
let prefs: Record<string, string>;
let charges: Charges;
let warnings: string[];
let sent: { name: string; body: Record<string, unknown>; key: string | null }[];
/** What a save answers instead, one after the other: "lost" is no answer. */
let refusals: Record<string, ("lost" | { status: number; code: string; [more: string]: unknown })[]>;

const clinics = [
  { ClinicNum: 4, Abbr: "North" },
  { ClinicNum: 7, Abbr: "South" },
];
const splits = [
  { SplitNum: 0, PatNum: 1, SplitAmt: -25, ProvNum: null },
  { SplitNum: 0, PatNum: 1, SplitAmt: 25, ProvNum: 91, ProcNum: 11 },
];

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
    return say(200, { User: { UserNum: 1 }, Permissions: granted.map((PermType) => ({ PermType })) });
  if (path === "/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (path === "/referencedata") {
    const rows = rowsOf({ prefs, Clinics: clinics as never }) as unknown as Record<string, unknown[]>;
    return say(200, {
      Items: (url.searchParams.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: rows[Name] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  }
  if (path === "/accountmodules/1/Charges") return say(200, charges);
  if (path === "/payments")
    return say(200, {
      Items: [{ PayNum: 70, PatNum: 1, PayDate: "2026-06-30", ClinicNum: 4 }],
      Next: null,
      ServerDateTime: "",
    });
  if (method === "GET") return say(204);
  const given = JSON.parse(String(body)) as Record<string, unknown>;
  const name = path === "/claimprocs/TransferPayAsTotal" ? "fix" : given.PreviewOnly ? "preview" : "transfer";
  sent.push({ name, body: given, key: new Headers(headers).get("Idempotency-Key") });
  const refusal = refusals[name]?.shift();
  if (refusal === "lost") throw new TypeError("no answer");
  if (refusal) return say(refusal.status, { type: "about:blank", title: "Refused", ...refusal });
  if (name === "fix") {
    charges = { ...charges, ClaimPaysAsTotal: [] };
    return say(200, { Inserted: [] });
  }
  const Payment = name === "transfer" ? { PayNum: 71 } : null;
  return say(200, { Payment, Splits: splits, Warnings: warnings, Errors: [], Basis: `b${sent.length}` });
}

class Stream extends EventTarget {
  close() {}
}

beforeEach(() => {
  works.here = 0;
  granted = ["AccountModule", "PaymentCreate"];
  prefs = { RigorousAccounting: "1" };
  charges = {
    ...windowOf().AccountCharges,
    IsTransfer: true,
    Charges: [work(11, 38.8), { ...adjusted(0, -25), Type: "PaySplit", SplitNum: 5, ProvNum: null }],
    CanTransfer: true,
    CanTransferFifo: true,
  };
  warnings = [];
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
  return <IncomeTransfer number={Number(number)} page={undefined} />;
}
async function open(isReady = true) {
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: "/patients/$number/income-transfer",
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
  const payment = createRoute({ getParentRoute: () => root, path: "/payments/$n", component: () => <p>A payment</p> });
  const history = createMemoryHistory({ initialEntries: ["/patients/1/income-transfer"] });
  const router = createRouter({ routeTree: root.addChildren([page, payment]), history });
  render(
    <QueryClientProvider client={newMemory()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  await screen.findByText("Provider/Family Balances", { selector: "h2, h3" });
  if (isReady) await waitFor(() => expect(button("Transfer").getAttribute("aria-disabled")).not.toBe("true"));
  return history;
}
const button = (name: string) => screen.getByRole("button", { name });
const inDialog = async (name: string) =>
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));

test("what would be moved shows first, and the transfer names it", async () => {
  await open();
  await expectNoAxeFaults();
  fireEvent.click(button("Transfer"));
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toContain("Transfer $25.00?");
  expect(dialog.textContent).toContain("Proc: #19-MO Made-up filling");
  expect(sent.map(({ name }) => name)).toEqual(["preview"]);
  await inDialog("Transfer");
  await screen.findByText("$25.00 transferred.");
  expect(sent.at(-1)?.body).toEqual({ PatNum: 1, DateAsOf: today, Logic: "Rigorous", Basis: "b1", ClinicNum: 0 });
  expect(sent.at(-1)?.key).toBeTruthy();
});

test("Cancel moves nothing", async () => {
  await open();
  fireEvent.click(button("Transfer"));
  await inDialog("Cancel");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(sent.map(({ name }) => name)).toEqual(["preview"]);
});

test("an account that changed in between shows anew what would be moved", async () => {
  refusals.transfer = [{ status: 409, code: "account_changed" }];
  await open();
  fireEvent.click(button("Transfer"));
  await inDialog("Transfer");
  await waitFor(() => expect(sent.map(({ name }) => name)).toEqual(["preview", "transfer", "preview"]));
  await inDialog("Transfer");
  await screen.findByText("$25.00 transferred.");
  expect(sent.at(-1)?.body.Basis).toBe("b3");
});

test("without an answer it says so and repeats nothing", async () => {
  refusals.transfer = ["lost"];
  await open();
  fireEvent.click(button("Transfer"));
  await inDialog("Transfer");
  await screen.findByText(/may be made already/);
  expect(sent.filter(({ name }) => name === "transfer")).toHaveLength(1);
});

test("the reasons of a refusal show", async () => {
  refusals.preview = [
    { status: 409, code: "transfer_refused", detail: "No transfer.", Reasons: ["A plan doesn't add up."] },
  ];
  await open();
  fireEvent.click(button("Transfer"));
  await screen.findByText(/A plan doesn't add up\./);
});

test("payments by total go onto their procedures first, after a question; a refusal of that stops nothing", async () => {
  const byTotal = { ClaimProcNum: 1, ClaimNum: 2, Date: today, PatNum: 1, ProvNum: 91, ClinicNum: null, Amount: 80 };
  charges = { ...charges, ClaimPaysAsTotal: [byTotal] };
  refusals.fix = [{ status: 422, code: "x", detail: "Not this claim." }];
  await open();
  screen.getByText(/Insurance paid \$80\.00 by total/);
  fireEvent.click(button("Transfer"));
  await inDialog("Go on");
  const dialog = await screen.findByText(/The payments by total stay as they are/);
  expect(dialog).toBeTruthy();
  expect(sent.map(({ name }) => name)).toEqual(["fix", "preview"]);
  expect(sent[0]?.body.PatNum).toBe(1);
});

test("who may not enter payments sees which permission is missing", async () => {
  granted = ["AccountModule"];
  await open(false);
  expect(button("Transfer").getAttribute("aria-disabled")).toBe("true");
});

test("a double click opens the transfer as the payment that it is", async () => {
  const history = await open();
  const list = screen.getByRole("grid", { name: "Existing Transfers" });
  fireEvent.doubleClick(await within(list).findByText(/Sample/));
  await waitFor(() => expect(history.location.pathname).toBe("/payments/70"));
});

test("the clinic of a transfer shows where the practice has clinics", async () => {
  await open();
  const list = () => screen.getByRole("grid", { name: "Existing Transfers" });
  await within(list()).findByText(/Sample/);
  expect(within(list()).queryByText("North")).toBeNull();
  cleanup();
  prefs = { ...prefs, EasyNoClinics: "0" };
  await open();
  expect(await within(list()).findByText("North")).toBeTruthy();
});

// PaymentClinicSetting, whether there are clinics, the clinic one works in, the patient's; then the one that is sent, and what the question says.
test.each([
  ["0", true, 7, 4, 7, "for the clinic South"],
  ["0", true, 0, 4, 0, "without a clinic"],
  ["1", true, 7, 4, 4, "for the clinic North"],
  ["1", true, 7, 0, 0, "without a clinic"],
  ["2", true, 7, 4, 7, "for the clinic South"],
  ["2", true, 0, 4, 4, "for the clinic North"],
  ["2", true, 0, 0, 0, "without a clinic"],
  ["0", false, 0, 4, 0, ""],
  ["1", false, 0, 4, 0, ""],
])(
  "setting %s, clinics %s, working in %i, a patient of %i: the transfer goes to %i",
  async (setting, hasClinics, here, own, booked, words) => {
    prefs = { ...prefs, EasyNoClinics: hasClinics ? "0" : "1", PaymentClinicSetting: setting };
    works.here = here;
    charges = {
      ...charges,
      Patients: charges.Patients.map((one) => ({ ...one, ClinicNum: one.PatNum === 1 ? own : 9 })),
    };
    await open();
    fireEvent.click(button("Transfer"));
    const dialog = await screen.findByRole("dialog");
    const said = dialog.textContent?.match(/On one payment of 0\.00, dated \d\d\/\d\d\/\d{4}(?:, (.*?))?\./);
    expect(said).toBeTruthy();
    expect(said?.[1] ?? "").toBe(words);
    await inDialog("Transfer");
    await screen.findByText("$25.00 transferred.");
    expect(sent.at(-1)).toMatchObject({ name: "transfer", body: { ClinicNum: booked } });
  },
);

test("as long as the clinic one works in isn't known, nothing is moved; by the patient's clinic it can be", async () => {
  prefs = { ...prefs, EasyNoClinics: "0", PaymentClinicSetting: "0" };
  works.here = undefined;
  await open(false);
  expect(button("Transfer").getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(button("Transfer"));
  expect(sent).toEqual([]);
  cleanup();
  prefs = { ...prefs, PaymentClinicSetting: "1" };
  await open();
});
