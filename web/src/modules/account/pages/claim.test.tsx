// SPDX-License-Identifier: AGPL-3.0-or-later
// The page of a claim: what one sees, what each button sends, and the payment with its check.
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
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
import type { Data } from "../claims/claim-rows";
import type { Making } from "../claims/making";
import { keepMaking } from "../claims/saves";
import { dataOf, row } from "../claims/testing";
import Claim from "./claim";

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
const all = [
  "ClaimView",
  "ClaimSend",
  "ClaimSentEdit",
  "ClaimDelete",
  "InsPayCreate",
  "InsPayEdit",
  "ClaimProcReceivedEdit",
  "UpdateCustomTracking",
  "InsWriteOffEdit",
];
let granted: string[];
let prefs: Record<string, string>;
let claim: Data;
let sent: { name: string; body: Record<string, unknown> | undefined; etag: string | null; key: string | null }[];
/** What a save answers instead, by its path. */
let refusals: Record<string, { status: number; code: string }>;
/** Who has the claim open, and what was asked about it. */
let holder: string | null;
let holds: string[];
/** What is read or asked besides, by its path. */
let others: Record<string, unknown>;
/** The claims that a release of the seat hold writes. */
let released: number[];
const saves = () => sent.map(({ name, body }) => [name, body]);

async function serve(address: string, { method = "GET", body, headers }: RequestInit = {}) {
  const say = (status: number, answer?: unknown, ETag = '"check 1"') =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag },
    });
  const url = new URL(address, "http://x");
  const path = url.pathname.replace("/api/v1", "");
  if (path in others) return say(200, others[path]);
  if (path === "/app/session") return say(200, session);
  if (path === "/auth/me")
    return say(200, { User: { UserNum: 1 }, Permissions: granted.map((PermType) => ({ PermType })) });
  if (path === "/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (path === "/referencedata") {
    const rows: Record<string, unknown[]> = {
      Prefs: Object.entries(prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
      Carriers: [{ CarrierNum: 1, CarrierName: "Sample Insurance" }],
      Providers: [{ ProvNum: 91, Abbr: "EXAM", LName: "Example", FName: "", ItemOrder: 1, IsHidden: false }],
      Userods: [{ UserNum: 1, UserName: "FD" }],
      Defs: [
        { DefNum: 5, Category: "ClaimCustomTracking", ItemName: "Called the insurance", ItemOrder: 1, IsHidden: false },
        {
          DefNum: 7,
          Category: "ClaimErrorCode",
          ItemName: "E7",
          ItemValue: "Sent twice",
          ItemOrder: 1,
          IsHidden: false,
        },
        { DefNum: 6, Category: "InsurancePaymentType", ItemName: "Check", ItemOrder: 1, IsHidden: false },
      ],
      ProcedureCodes: [
        { CodeNum: 1, ProcCode: "EX001", Descript: "Desensitizing" },
        { CodeNum: 2, ProcCode: "EX002", Descript: "Repair of filling" },
      ],
    };
    return say(200, {
      Items: (url.searchParams.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: rows[Name] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  }
  if (path === "/claims/14/Edit") return say(200, claim);
  if (path === "/app/papers/Claims") return new Response("%PDF-1.7 made up");
  if (path === "/etranss") {
    const one = (EtransNum: number, Etype: string, day: string) => ({
      EtransNum,
      Etype,
      DateTimeTrans: `${day}T08:00:00-08:00`,
    });
    const Items = [
      one(81, "ClaimSent", "2027-01-02"),
      one(82, "ClaimSent", "2027-01-08"),
      one(83, "ClaimStatus_277", "2027-01-09"),
    ];
    return say(200, { Items, Next: null });
  }
  if (path.endsWith("EditLock")) {
    holds.push(path.slice("/claims/14/".length));
    if (body) expect(JSON.parse(String(body))).toEqual({ ComputerName: "Web, FRONT-1" });
    const refusal = refusals[`${method} ${path}`];
    if (refusal) return say(refusal.status, { type: "about:blank", title: "Refused", ...refusal });
    if (path.endsWith("ReleaseEditLock")) holder = null;
    const Holder = holder && {
      LockNum: holder === "Dr. Example" ? 3 : 4,
      UserNum: 9,
      UserName: holder,
      ComputerName: "FRONT-2",
      DateTimeTaken: "2027-01-12T08:30:00-08:00",
    };
    return say(200, { ClaimNum: 14, Holder, KeepSeconds: 30, FreeMinutes: 5, IsMine: !holder });
  }
  if (path === "/eobattaches" && url.searchParams.get("ClaimPaymentNum") === "9")
    return say(200, { Items: [{ EobAttachNum: 5, ClaimPaymentNum: 9, FileName: "scan.png" }], Next: null });
  if (method === "GET" && path === "/eobattaches") {
    const Items = claim.HasPreAuthEob ? [{ EobAttachNum: 5, DateTCreated: "2027-01-12T08:30:00-08:00" }] : [];
    return say(200, url.searchParams.get("ClaimNumPreAuth") === "14" ? { Items, Next: null } : undefined);
  }
  if (method === "GET" && path.startsWith("/claimprocs/"))
    return say(
      200,
      claim.ClaimProcs.find((one) => path === `/claimprocs/${one.ClaimProcNum}`) ?? {},
      `"row ${path.slice("/claimprocs/".length)}"`,
    );
  if (method === "GET" && path === "/claimtrackings/4")
    return say(200, { ClaimTrackingNum: 4, TrackingDefNum: 5, TrackingErrorDefNum: 0, Note: "Before" }, '"t1"');
  if (method === "GET" && path === "/claims") return say(200, { Items: [{ ClaimNum: 13, ClaimType: "P" }] });
  if (method === "GET" && path === "/claimprocs") return say(200, { Items: [{ ClaimPaymentNum: 9, PatNum: 1 }] });
  if (method === "GET" && path === "/claimpayments")
    return say(200, { Items: [{ ClaimPaymentNum: 9, CarrierName: "Sample Insurance", CheckDate: "2026-12-20" }] });
  if (path === "/eobattaches/5/File") return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]));
  if (method === "GET") return say(204);
  const given = new Headers(headers);
  const name = `${method} ${path}`;
  sent.push({
    name,
    body: body && !(body instanceof FormData) ? JSON.parse(String(body)) : undefined,
    etag: given.get("If-Match"),
    key: given.get("Idempotency-Key"),
  });
  const refusal = refusals[name];
  if (refusal?.status === 0) throw new TypeError("Failed to fetch");
  if (refusal) return say(refusal.status, { type: "about:blank", title: "Refused", ...refusal });
  if (method === "PUT" && path.startsWith("/claimprocs/")) {
    const received = (one: Data["ClaimProcs"][number]) =>
      path === `/claimprocs/${one.ClaimProcNum}` ? { ...one, Status: "Received" as const } : one;
    claim = { ...claim, ClaimProcs: claim.ClaimProcs.map(received) };
  }
  if (path === "/claims/14/ReleaseSeatHold") return say(200, { Claims: released.map((ClaimNum) => ({ ClaimNum })) });
  if (path === "/eobattaches/Files") {
    claim = dataOf({ claim: { ClaimType: "PreAuth" }, HasPreAuthEob: true });
    return say(201, { EobAttachNum: 5, ClaimNumPreAuth: 14 });
  }
  // The estimate as it was typed.
  if (path === "/claimprocs/Preview") return say(200, { Items: [{ ProcIndex: 0, ...JSON.parse(String(body)) }] });
  if (path === "/claimattaches/Files") return say(200, { ActualFileName: "f1.png" });
  if (path === "/claims/14/ReceivePayment") {
    const paid = { Status: "Received" as const, ClaimPaymentNum: null };
    claim = dataOf({
      claim: { ClaimStatus: "R", DateReceived: "2027-01-12", ETag: '"c2"' },
      ClaimProcs: [row(1, 11, { ...paid, InsPayAmt: 51.4 }), row(2, 12, { ...paid, InsPayAmt: 76 })],
    });
    return say(200, { ClaimNum: 14, ClaimStatus: "R" });
  }
  if (path === "/claims/FromProcedures") return say(200, { Claims: [{ ClaimNum: 15 }], Messages: ["Made-up word."] });
  if (path === "/claimpayments/Batch")
    return say(201, { ClaimPaymentNum: 70, CheckAmt: 127.4, CheckNum: "", CheckDate: "2027-01-12", IsPartial: true });
  return say(200, { ClaimNum: 14 });
}

class Stream extends EventTarget {
  close() {}
}

beforeEach(() => {
  works.here = 0;
  granted = all;
  prefs = { EasyNoClinics: "1", ClaimEditShowPatResponsibility: "1" };
  claim = dataOf();
  sent = [];
  refusals = {};
  holder = null;
  holds = [];
  others = {};
  released = [14];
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
  const { panel } = useSidePanel();
  return (
    <>
      <Claim number={14} page={undefined} />
      {panel}
    </>
  );
}

function open(address = "/claims/14", making?: Making) {
  const memory = newMemory();
  if (making) keepMaking(memory, making);
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: "/claims/14",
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
  const router = createRouter({
    routeTree: root.addChildren([page, account]),
    history: createMemoryHistory({ initialEntries: [address] }),
  });
  render(
    <QueryClientProvider client={memory}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  return Object.assign(router, { invalidateQueries: memory.invalidateQueries.bind(memory) });
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (field: HTMLElement, value: string) => {
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};
const choose = async (name: RegExp) => {
  press("More actions");
  fireEvent.click(await screen.findByRole("menuitem", { name }));
};
const list = () => screen.findByRole("grid", { name: "Procedures" });

test("where it stands, its procedures with the sums of the API, and what is expected", async () => {
  open();
  const grid = await list();
  expect(screen.getByRole("list").textContent).toContain("Sent");
  expect(document.querySelector("[aria-current=step]")?.textContent).toContain("Sent");
  expect(grid.textContent).toContain("Desensitizing");
  expect(grid.textContent).toContain("Totals");
  expect(grid.textContent).toContain("159.25");
  expect(screen.getByText(/^127\.40 is expected/)).toBeTruthy();
  expect(screen.getByText("Nothing was noted yet.")).toBeTruthy();
  await expectNoAxeFaults();
});

test("without the permission it names it, and nothing of the claim is asked for", async () => {
  granted = ["AccountModule"];
  open();
  expect(await screen.findByText(/Claim View/)).toBeTruthy();
  expect(vi.mocked(fetch).mock.calls.filter(([address]) => String(address).includes("/claims/"))).toEqual([]);
});

test("Enter Payment: by procedure with what is expected, then the check behind it", async () => {
  open();
  await list();
  press("Enter Payment");
  const table = await screen.findByRole("table", { name: "Payment by procedure" });
  const paid = within(table).getByRole("textbox", { name: /^Ins Pay, EX001/ }) as HTMLInputElement;
  expect(paid.value).toBe("51.40");
  expect(document.activeElement).toBe(paid);
  type(paid, "50");
  expect(table.textContent).toContain("126.00");
  expect(screen.getByText("Difference").nextSibling?.textContent).toBe("-1.40");
  await expectNoAxeFaults();
  press("Save Payment");
  const panel = await screen.findByRole("complementary", { name: "Finalize Payment" });
  const [receive] = sent;
  expect(receive).toMatchObject({ name: "POST /claims/14/ReceivePayment", etag: '"c1"' });
  expect(receive?.key).toBeTruthy();
  expect(receive?.body).toMatchObject({ Mode: "ByProcedure", Procedures: [{ InsPayAmt: 50 }, { InsPayAmt: 76 }] });
  // What the API has now, and not what the page had before.
  await waitFor(() => expect((within(panel).getByLabelText("Amount") as HTMLInputElement).value).toBe("127.40"));
  type(within(panel).getByLabelText("Check #"), "88213");
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Finalize Payment" })).toBe(null));
  expect(saves().slice(1)).toEqual([
    // First what the patient paid too much on the claim, as both write to the account.
    ["POST /payments/IncomeTransfer", { PatNum: 1, ClaimNum: 14, Logic: "ClaimReceived", ClinicNum: 0 }],
    ["POST /claimpayments/Batch", { FinalizeClaimNum: 14, ThisClaimOnly: true, Source: "EditClaim" }],
    [
      "PUT /claimpayments/70",
      expect.objectContaining({ CheckNum: "88213", CarrierName: "Sample Insurance", PayType: 6, IsPartial: false }),
    ],
    ["POST /claimpayments/70/FinalizeDates", { OnlyClaimNum: 14 }],
  ]);
  expect(sent[3]?.etag).toBe('"check 1"');
});

test("procedures that stay open after By Procedure: one is asked whether they are received as well", async () => {
  open();
  const rows = await list();
  fireEvent.click(within(rows).getByText("EX001"), { detail: 1 });
  press("Enter Payment");
  await screen.findByRole("table", { name: "Payment by procedure" });
  press("Save Payment");
  const question = await screen.findByRole("dialog", { name: "Mark all as received?" });
  expect(question.textContent).toContain("Not all claim procedures on the claim are marked received.");
  fireEvent.click(within(question).getByRole("button", { name: "Mark all" }));
  await waitFor(() => expect(sent.length).toBeGreaterThan(1));
  expect(sent[1]).toMatchObject({
    name: "PUT /claimprocs/2",
    etag: '"row 2"',
    body: { Status: "Received" },
  });
});

test("the EOB of a preauthorization belongs to the claim: added as a file and looked at there", async () => {
  claim = dataOf({ claim: { ClaimType: "PreAuth" } });
  open();
  await list();
  press("Add EOB");
  const panel = await screen.findByRole("complementary", { name: "EOB" });
  await within(panel).findByText("No EOB is scanned yet.");
  const file = new File(["made up"], "answer.pdf");
  fireEvent.change(within(panel).getByLabelText("File of the EOB"), { target: { files: [file] } });
  await within(panel).findByRole("button", { name: "Delete this EOB" });
  expect(sent.map(({ name }) => name)).toEqual(["POST /eobattaches/Files"]);
  expect(await screen.findByRole("button", { name: "View EOB" })).toBeTruthy();
});

test("a total payment that was entered is changed, with only what is different, and deleted", async () => {
  const entered = { Status: "Received" as const, ClaimPaymentNum: null, DateEntry: "2027-01-12", DateCP: "2027-01-12" };
  const total = row(7, 0, { ...entered, InsPayAmt: 40, DedApplied: 10, ProvNum: 91 });
  claim = dataOf({ claim: { ClaimStatus: "R" }, ClaimProcs: [row(1, 11, entered), total] });
  open();
  await list();
  await choose(/^Total Payment of 01\/12\/2027, \$40\.00/);
  const paid = (await screen.findByLabelText("Insurance Paid")) as HTMLInputElement;
  const panel = screen.getByRole("complementary", { name: "Total Payment" });
  expect(paid.value).toBe("40.00");
  await expectNoAxeFaults();
  type(paid, "35.5");
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Total Payment" })).toBe(null));
  expect(sent[0]).toMatchObject({ name: "POST /claimprocs/7/Save", etag: '"row 7"' });
  expect(sent[0]?.body).toEqual({ InsPayAmt: 35.5, Answers: {} });
  await choose(/^Total Payment of/);
  await screen.findByLabelText("Insurance Paid");
  press("Delete");
  const question = await screen.findByRole("dialog", { name: "Delete this total payment?" });
  fireEvent.click(within(question).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]).toMatchObject({ name: "DELETE /claimprocs/7", etag: '"row 7"' });
});

test("a total payment on a check keeps its amount and its day", async () => {
  const entered = { Status: "Received" as const, DateEntry: "2027-01-12", DateCP: "2027-01-12" };
  const total = row(7, 0, { ...entered, InsPayAmt: 40, ClaimPaymentNum: 70 });
  claim = dataOf({ claim: { ClaimStatus: "R" }, ClaimProcs: [row(1, 11, entered), total] });
  open();
  await list();
  await choose(/^Total Payment of/);
  expect(((await screen.findByLabelText("Insurance Paid")) as HTMLInputElement).readOnly).toBe(true);
  expect(screen.getByRole("button", { name: "Delete" }).getAttribute("aria-disabled")).toBe("true");
});

test("Add Status: a status has to be chosen, None asks, and the practice may want an error code", async () => {
  prefs = { ...prefs, ClaimTrackingRequiresError: "1" };
  open();
  await list();
  press("Add");
  const panel = async () => await screen.findByRole("complementary", { name: "Add Status" });
  const pick = async (label: string, option: string) => {
    fireEvent.click(within(await panel()).getByLabelText(label));
    fireEvent.click(await screen.findByRole("option", { name: option }));
  };
  const save = async () => fireEvent.click(within(await panel()).getByRole("button", { name: "Save" }));
  await panel();
  await save();
  await screen.findByText("You must specify a Custom Track Status.");
  await pick("Status *", "None");
  await save();
  await screen.findByText("You must specify an error code.");
  await pick("Error", "E7");
  expect(screen.getByText("Sent twice")).toBeTruthy();
  await save();
  const question = await screen.findByRole("dialog", { name: "Set the status to none?" });
  expect(question.textContent).toContain("will disable filtering in the Outstanding Claims Report");
  expect(sent).toEqual([]);
  fireEvent.click(within(question).getByRole("button", { name: "OK" }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toEqual({ ClaimNums: [14], TrackingDefNum: 0, TrackingErrorDefNum: 7, Note: "" });
});

test("a line of the Status History is changed by its own permission, with its version", async () => {
  const Trackings = [
    { ClaimTrackingNum: 4, TrackingDefNum: 5, Note: "Before", DateTimeEntry: "2027-01-11T09:00:00-08:00" },
  ];
  claim = dataOf({ Trackings });
  open();
  await list();
  const row = () => within(screen.getByRole("grid", { name: "Status History" })).getByText("Before");
  fireEvent.doubleClick(row());
  await screen.findByText(/You need the permission/);
  cleanup();
  granted = [...all, "ClaimHistoryEdit"];
  open();
  await list();
  fireEvent.doubleClick(row());
  fireEvent.change(await screen.findByLabelText("Log Note"), { target: { value: "After" } });
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({
    name: "PUT /claimtrackings/4",
    etag: '"t1"',
    // Beside the status, which the claim takes from it, only what was changed.
    body: { TrackingDefNum: 5, Note: "After" },
  });
});

test("a check that can't be written: Save goes on from there, and Later takes the payment back", async () => {
  claim = dataOf({
    claim: { ClaimStatus: "R" },
    ClaimProcs: [row(1, 11, { Status: "Received", InsPayAmt: 51.4, ClaimPaymentNum: null })],
  });
  refusals = { "PUT /claimpayments/70": { status: 422, code: "invalid" } };
  open();
  await list();
  await choose(/^Finalize Payment/);
  const panel = await screen.findByRole("complementary", { name: "Finalize Payment" });
  const save = () => fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  save();
  expect(await screen.findByText(/The insurance payment is there already/)).toBeTruthy();
  save();
  await waitFor(() => expect(sent).toHaveLength(3));
  // One insurance payment is made, whatever follows.
  expect(saves().filter(([name]) => name === "POST /claimpayments/Batch")).toHaveLength(1);
  await waitFor(() => expect(within(panel).getByRole("button", { name: "Save" })).toBeTruthy());
  fireEvent.click(within(panel).getByRole("button", { name: "Later" }));
  await waitFor(() => expect(saves().at(-1)?.[0]).toBe("DELETE /claimpayments/70"));
});

/** What Edit Claim Procedure reads beside a row. */
const besideRow = () => ({
  PatNum: 1,
  Claim: claim.Claim,
  Procedure: null,
  OtherClaimProcsOfClaim: [],
  People: [],
  PatPlans: [],
  InsSubs: [],
  InsPlans: [],
  Benefits: [],
  SubstitutionLinks: [],
  Fees: null,
  OtherInsurance: { Paid: 0, BaseEst: 0, WriteOff: 0 },
  PayPlans: [],
  IsOrthoLinked: false,
});
const rowForm = async () => {
  // While it is read a panel stands there that the form takes the place of.
  await screen.findByLabelText("Insurance Paid");
  return screen.getByRole("complementary", { name: "Edit Claim Procedure" });
};

test("Enter Payment: a row opens Edit Claim Procedure, which stores nothing and gives back what was changed", async () => {
  granted = [...all, "ClaimProcFieldsBilledToInsEdit"];
  const [first] = claim.ClaimProcs;
  others = {
    "/claimprocs/1/EditData": {
      ...besideRow(),
      ClaimProcNum: 1,
      ClaimProc: { ...first, ETag: '"r1"' },
      Procedure: claim.Procedures[0],
      InsBlueBookLogs: [],
      NextInsBlueBookLog: null,
    },
  };
  open();
  await list();
  press("Enter Payment");
  const table = await screen.findByRole("table", { name: "Payment by procedure" });
  const paid = () => (within(table).getByRole("textbox", { name: /^Ins Pay, EX001/ }) as HTMLInputElement).value;
  type(within(table).getByRole("textbox", { name: /^Ins Pay, EX001/ }), "50");
  fireEvent.click(within(table).getByRole("button", { name: /Desensitizing/ }));
  const form = await rowForm();
  const field = (label: string) => within(form).getByLabelText(label) as HTMLInputElement;
  expect(field("Insurance Paid").value).toBe("50.00");
  await expectNoAxeFaults();
  press("Save Payment");
  await screen.findByText(/^Edit Claim Procedure is still open\./);
  type(field("Insurance Paid"), "40");
  type(field("Code Sent to Ins"), "EX009");
  fireEvent.click(within(form).getByRole("button", { name: "Take into the payment" }));
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Edit Claim Procedure" })).toBe(null));
  expect(paid()).toBe("40.00");
  expect(saves().filter(([name]) => name !== "POST /claimprocs/Preview")).toEqual([]);
  press("Save Payment");
  await screen.findByRole("complementary", { name: "Finalize Payment" });
  const body = sent.find(({ name }) => name === "POST /claims/14/ReceivePayment")?.body;
  const [changed, other] = (body?.Procedures ?? []) as Record<string, unknown>[];
  expect(changed).toMatchObject({ ClaimProcNum: 1, Status: "Received", InsPayAmt: 40, CodeSent: "EX009" });
  expect(other).not.toHaveProperty("CodeSent");
  expect(changed).not.toHaveProperty("FeeBilled");
});

test("As Total: the total payment opens as well, and without it the procedures are received with no payment", async () => {
  others = { "/claimprocs/NewEditData": { ...besideRow(), AptProvNum: null, BlueBookText: null } };
  open("/claims/14?enter=payment");
  await screen.findByRole("table", { name: "Payment by procedure" });
  fireEvent.click(screen.getByRole("radio", { name: "As Total" }));
  fireEvent.click(await screen.findByRole("button", { name: "Total Payment" }));
  const form = await rowForm();
  fireEvent.click(within(form).getByRole("button", { name: "Delete" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  await screen.findByText(/^The total payment was deleted\./);
  press("Save Payment");
  await waitFor(() =>
    expect(sent.find(({ name }) => name === "POST /claims/14/ReceivePayment")?.body).toEqual({
      Mode: "ByTotal",
      InsPayAmt: 0,
      WriteOff: 0,
      DedApplied: 0,
      Procedures: [],
      Answers: {},
    }),
  );
});

test("as a total that is spread over the procedures", async () => {
  prefs = { ...prefs, ClaimPayByTotalSplitsAuto: "1" };
  open("/claims/14?enter=payment");
  await screen.findByRole("table", { name: "Payment by procedure" });
  fireEvent.click(screen.getByRole("radio", { name: "As Total" }));
  type(screen.getByLabelText("Please enter an amount"), "120");
  const paid = (name: RegExp) => (screen.getByRole("textbox", { name }) as HTMLInputElement).value;
  await waitFor(() => expect([paid(/^Ins Pay, EX001/), paid(/^Ins Pay, EX002/)]).toEqual(["51.40", "68.60"]));
  // Cancel asks first, as an amount was typed.
  press("Cancel");
  await screen.findByRole("dialog", { name: "Leave without saving?" });
  press("Stay");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect([paid(/^Ins Pay, EX001/), paid(/^Ins Pay, EX002/)]).toEqual(["51.40", "68.60"]);
  press("Cancel");
  await screen.findByRole("dialog", { name: "Leave without saving?" });
  press("Leave without saving");
  expect(await list()).toBeTruthy();
  expect(sent).toEqual([]);
});

test("another total or another way asks first, where the rows have something of Edit Claim Procedure or it is open", async () => {
  prefs = { ...prefs, ClaimPayByTotalSplitsAuto: "1" };
  granted = [...all, "ClaimProcFieldsBilledToInsEdit"];
  const [first] = claim.ClaimProcs;
  others = {
    "/claimprocs/1/EditData": {
      ...besideRow(),
      ClaimProcNum: 1,
      ClaimProc: { ...first, ETag: '"r1"' },
      Procedure: claim.Procedures[0],
      InsBlueBookLogs: [],
      NextInsBlueBookLog: null,
    },
  };
  open("/claims/14?enter=payment");
  await screen.findByRole("table", { name: "Payment by procedure" });
  fireEvent.click(screen.getByRole("radio", { name: "As Total" }));
  const total = () => screen.getByLabelText("Please enter an amount") as HTMLInputElement;
  const paid = () => (screen.getByRole("textbox", { name: /^Ins Pay, EX001/ }) as HTMLInputElement).value;
  const typeTotal = (value: string) => {
    total().focus();
    fireEvent.change(total(), { target: { value } });
  };
  typeTotal("40");
  await waitFor(() => expect(paid()).toBe("40.00"));
  const openRow = () => fireEvent.click(screen.getByRole("button", { name: /Desensitizing/ }));
  const answer = async (name: string) =>
    fireEvent.click(
      within(await screen.findByRole("dialog", { name: "Begin the rows anew?" })).getByRole("button", { name }),
    );
  openRow();
  let form = await rowForm();
  // Only an amount is taken over here: that goes as well when the rows begin anew.
  type(within(form).getByLabelText("Insurance Paid"), "30");
  fireEvent.click(within(form).getByRole("button", { name: "Take into the payment" }));
  await waitFor(() => expect(paid()).toBe("30.00"));
  typeTotal("50");
  await answer("Cancel");
  await waitFor(() => expect(total().value).toBe("40.00"));
  expect(paid()).toBe("30.00");
  fireEvent.click(screen.getByRole("radio", { name: "By Procedure" }));
  await answer("Cancel");
  expect((screen.getByRole("radio", { name: "As Total" }) as HTMLInputElement).checked).toBe(true);
  typeTotal("50");
  await answer("Begin anew");
  await waitFor(() => expect(paid()).toBe("50.00"));
  openRow();
  form = await rowForm();
  typeTotal("45");
  await answer("Begin anew");
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Edit Claim Procedure" })).toBe(null));
  await waitFor(() => expect(paid()).toBe("45.00"));
  expect(form.isConnected).toBe(false);
  // Nothing of it is left, so nobody is asked.
  typeTotal("51");
  await waitFor(() => expect(paid()).toBe("51.00"));
  expect(screen.queryByRole("dialog")).toBe(null);
  expect(sent.filter(({ name }) => name !== "POST /claimprocs/Preview")).toEqual([]);
});

test("a claim that waits is sent, and a sent one again after a question", async () => {
  claim = dataOf({ claim: { ClaimStatus: "W", DateSent: null, DateSentOrig: null } });
  open();
  await list();
  expect(screen.queryByRole("button", { name: "Enter Payment" })).toBe(null);
  press("Send");
  await waitFor(() =>
    expect(saves()).toMatchObject([["POST /claims/Send", { ClaimNums: [14], Context: "EditClaim" }]]),
  );
  cleanup();
  claim = dataOf();
  sent = [];
  open();
  await list();
  press("Resend");
  fireEvent.click(await screen.findByRole("button", { name: /^The claim was accepted/ }));
  await waitFor(() => expect(saves()).toMatchObject([["POST /claims/14/Resend", { AsReplacement: true }]]));
});

test("Edit sends only what was changed", async () => {
  open();
  await list();
  press("Edit Misc");
  type(await screen.findByLabelText("Prior Authorization"), "PA-77");
  press("Save");
  await waitFor(() =>
    expect(saves()).toEqual([["POST /claims/14/Save", { Claim: { PriorAuthorizationNumber: "PA-77" }, Answers: {} }]]),
  );
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Edit Claim" })).toBe(null));
});

test("Place of Service goes to the claim's procedures first, and back when the claim isn't taken", async () => {
  refusals = { "POST /claims/14/Save": { status: 409, code: "made_up" } };
  open();
  await list();
  press("Edit General");
  const place = (await screen.findByLabelText("Place of Service")) as HTMLSelectElement;
  const home = within(place).getByRole("option", { name: "Patient's Home" }) as HTMLOptionElement;
  fireEvent.change(place, { target: { value: home.value } });
  press("Save");
  const toProcedures = { ProcNums: [11, 12], Source: "EditClaim" };
  await waitFor(() =>
    expect(saves()).toMatchObject([
      ["POST /procedurelogs/EditAll", { ...toProcedures, PlaceService: "PatientsHome" }],
      ["POST /claims/14/Save", { Claim: { PlaceService: "PatientsHome" } }],
      ["POST /procedurelogs/EditAll", { ...toProcedures, PlaceService: "Office" }],
    ]),
  );
});

test("Edit Attachments and Edit Misc: what is sent separately, and the fields of a medical claim", async () => {
  open();
  await list();
  press("Edit Attachments");
  const panel = within(await screen.findByRole("complementary", { name: "Edit Claim: Attachments" }));
  type(panel.getByLabelText("Radiographs"), "300");
  expect(panel.getByText("Enter a whole number up to 255.")).toBeTruthy();
  type(panel.getByLabelText("Radiographs"), "2");
  fireEvent.click(panel.getByRole("checkbox", { name: "Perio Chart" }));
  await expectNoAxeFaults(document.body);
  press("Save");
  await waitFor(() =>
    expect(saves()).toMatchObject([
      ["POST /claims/14/Save", { Claim: { Radiographs: 2, AttachedFlags: "Perio,Mail" } }],
    ]),
  );
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Edit Claim: Attachments" })).toBe(null));
  press("Edit Misc");
  const misc = within(await screen.findByRole("complementary", { name: "Edit Claim: Misc" }));
  expect(misc.queryByLabelText("Type of Bill (3 digit)")).toBe(null);
  fireEvent.change(misc.getByLabelText("Med/Dent"), { target: { value: "2" } });
  type(misc.getByLabelText("Type of Bill (3 digit)"), "831");
  type(misc.getByLabelText("Condition code 1"), "C1");
  await expectNoAxeFaults(document.body);
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(saves()[1]).toMatchObject([
    "POST /claims/14/Save",
    { Claim: { MedType: "Institutional", UniformBillType: "831" }, ConditionCodes: { Code0: "C1" } },
  ]);
});

const reasons = async () =>
  (await screen.findByLabelText("Reasons underpaid (shows on patient bill)")) as HTMLTextAreaElement;

test("Reasons underpaid is saved by itself, where the payments stand", async () => {
  // Received with a row that is still open: a save of the note leaves that row alone.
  claim = dataOf({ claim: { ClaimStatus: "R", DateReceived: "2026-12-20", ReasonUnderPaid: "Made-up reason" } });
  open();
  expect((await reasons()).value).toBe("Made-up reason");
  expect(screen.queryByRole("button", { name: "Save the reasons" })).toBe(null);
  type(await reasons(), "Other reason");
  press("Save the reasons");
  await waitFor(() =>
    expect(saves()).toEqual([["POST /claims/14/Save", { Claim: { ReasonUnderPaid: "Other reason" }, Answers: {} }]]),
  );
  expect(sent[0]?.etag).toBe('"c1"');
  await waitFor(() => expect(screen.queryByRole("button", { name: "Save the reasons" })).toBe(null));
});

test("Reasons underpaid: changed by somebody else, what was typed stays; without the permission it is only read", async () => {
  refusals = { "POST /claims/14/Save": { status: 412, code: "precondition_failed" } };
  open();
  type(await reasons(), "Other reason");
  claim = dataOf({ claim: { ReasonUnderPaid: "Their reason", ETag: '"c2"' } });
  press("Save the reasons");
  await waitFor(() => expect(document.body.textContent).toMatch(/Someone else changed this claim/));
  await waitFor(() => expect(document.body.textContent).toContain("They are now: Their reason"));
  expect((await reasons()).value).toBe("Other reason");
  refusals = {};
  press("Save the reasons");
  await waitFor(() => expect(sent.at(-1)?.etag).toBe('"c2"'));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Save the reasons" })).toBe(null));
  expect((await reasons()).value).toBe("Their reason");
  cleanup();
  granted = all.filter((one) => one !== "ClaimSentEdit");
  open();
  expect((await reasons()).readOnly).toBe(true);
});

test("Reasons underpaid: a colleague saves while somebody types, and the page has heard of it: the version goes on which one began", async () => {
  for (const theirs of [{ ReasonUnderPaid: "Their reason" }, { ClaimNote: "Their note" }]) {
    sent = [];
    claim = dataOf();
    const memory = open();
    type(await reasons(), "Other reason");
    claim = dataOf({ claim: { ...theirs, ETag: '"c2"' } });
    await act(() => memory.invalidateQueries({ queryKey: ["getClaimEdit"] }));
    press("Save the reasons");
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ etag: '"c1"', body: { Claim: { ReasonUnderPaid: "Other reason" } } });
    cleanup();
  }
});

test("Ins Overpaid: what a colleague has entered for the same procedure is said before it is changed", async () => {
  const paid = { Status: "Received" as const };
  const ClaimProcs = [row(1, 11, { ...paid, InsPayAmt: 51.4 }), row(2, 12, { ...paid, InsPayAmt: 76 })];
  claim = dataOf({ claim: { ClaimStatus: "R" }, ClaimProcs });
  open();
  await list();
  await choose(/^Ins Overpaid or Underpaid/);
  const field = async (at: number) =>
    (await screen.findAllByRole("textbox", { name: /^Ins Underpaid,/ }))[at] as HTMLElement;
  type(await field(0), "7.5");
  const waits = (ClaimProcNum: number, ProcNum: number) =>
    row(ClaimProcNum, ProcNum, { Status: "NotReceived", IsOverpay: true, InsEstTotalOverride: 3 });
  const panel = screen.getByRole("complementary", { name: "Pending Supplemental Payments" });
  const save = () => fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  claim = dataOf({ claim: { ClaimStatus: "R", ETag: '"c2"' }, ClaimProcs: [...ClaimProcs, waits(8, 11)] });
  save();
  await screen.findByText(/^Someone else changed this meanwhile: EX001 underpaid 3\.00/);
  expect(sent).toEqual([]);
  save();
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ name: "POST /claimprocs/8/PendingSupplemental", body: { InsUnderpay: 7.5 } });
});

test("Ins Overpaid waits on the claim, and To Supplemental asks first", async () => {
  claim = dataOf({
    claim: { ClaimStatus: "R" },
    ClaimProcs: [
      row(1, 11, { Status: "Received", InsPayAmt: 51.4 }),
      row(2, 12, { Status: "Received", InsPayAmt: 76 }),
      row(3, 12, { IsOverpay: true, InsEstTotalOverride: -20 }),
    ],
  });
  open();
  await list();
  await choose(/^Ins Overpaid or Underpaid/);
  const panel = await screen.findByRole("complementary", { name: "Pending Supplemental Payments" });
  await expectNoAxeFaults();
  press("To Supplemental");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
  expect(sent).toEqual([]);
  type(within(panel).getAllByRole("textbox", { name: /^Ins Underpaid,/ })[0] as HTMLElement, "7.5");
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(screen.queryByRole("complementary", { name: "Pending Supplemental Payments" })).toBe(null),
  );
  expect(saves()).toEqual([
    ["POST /claimprocs/1/PendingSupplemental", { InsUnderpay: 7.5, Context: "OverpaidUnderpaid" }],
  ]);
});

test("a file is stored as it is added, and is on the claim with Save", async () => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:made-up");
  open();
  await list();
  press("Attachments");
  const panel = await screen.findByRole("complementary", { name: "Claim Attachments" });
  await within(panel).findByText("Nothing is attached.");
  await expectNoAxeFaults();
  const input = panel.querySelector("input[type=file]") as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File(["<html>"], "page.pdf")] } });
  await within(panel).findByText(/page.pdf isn't attached/);
  expect(sent).toEqual([]);
  fireEvent.change(input, { target: { files: [new File(["%PDF-1.7 made up"], "letter.pdf")] } });
  await within(panel).findByText("1 attachment");
  expect(sent.map(({ name }) => name)).toEqual(["POST /claimattaches/Files"]);
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Claim Attachments" })).toBe(null));
  expect(sent[1]).toMatchObject({
    name: "POST /claims/14/Save",
    etag: '"c1"',
    body: { Claim: { Radiographs: 1 }, Attachments: [{ DisplayedFileName: "letter.pdf", ActualFileName: "f1.png" }] },
  });
});

test("from the account: with a picture from Imaging, with what was copied, or with what is there, once", async () => {
  const read = vi.fn().mockRejectedValue(new Error("not allowed"));
  vi.spyOn(navigator, "clipboard", "get").mockReturnValue({ read } as unknown as Clipboard);
  const router = open("/claims/14?enter=paste");
  const panel = await screen.findByRole("complementary", { name: "Claim Attachments" });
  await within(panel).findByText(/Press Ctrl\+V here instead/);
  expect(read).toHaveBeenCalledTimes(1);
  expect(router.history.location.href).toBe("/claims/14");
  cleanup();
  open("/claims/14?enter=attachments");
  await screen.findByText("Nothing is attached.", { selector: "aside *, [role=complementary] *" });
  expect(read).toHaveBeenCalledTimes(1);
  cleanup();
  open("/claims/14?enter=image");
  const picking = await screen.findByRole("complementary", { name: "Claim Attachments" });
  await waitFor(() => expect(within(picking).queryByRole("button", { name: "Paste Image" })).toBe(null));
  expect(sent).toEqual([]);
  vi.restoreAllMocks();
});

test("from the account without the permission for a claim that was sent: it is named, and nothing opens", async () => {
  granted = ["ClaimView"];
  const router = open("/claims/14?enter=attachments");
  await waitFor(() => expect(router.history.location.href).toBe("/claims/14"));
  await screen.findByText(/^Note:/);
  const said = screen.getAllByRole("status").map((one) => one.textContent);
  expect(said.join()).toContain('You need the permission "Claim Sent Edit".');
  expect(screen.queryByRole("complementary", { name: "Claim Attachments" })).toBe(null);
});

test("from the account to the claim on its form", async () => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:made-up");
  open("/claims/14?enter=paper");
  await within(await screen.findByRole("complementary", { name: "Claim" })).findByTitle("Claim on paper");
  vi.restoreAllMocks();
});

test("a file that is still being read counts already: Save waits, closing asks, and after that nothing is stored", async () => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:made-up");
  let goOn = () => {};
  const held = new Promise<void>((resolve) => {
    goOn = resolve;
  });
  const digest = crypto.subtle.digest.bind(crypto.subtle);
  const spy = vi.spyOn(crypto.subtle, "digest").mockImplementation(async (...given) => {
    await held;
    return digest(...given);
  });
  open();
  await list();
  press("Attachments");
  const panel = await screen.findByRole("complementary", { name: "Claim Attachments" });
  await within(panel).findByText("Nothing is attached.");
  const files = ["one.pdf", "two.pdf"].map((name) => new File(["%PDF-1.7 made up"], name));
  fireEvent.change(panel.querySelector("input[type=file]") as HTMLInputElement, { target: { files } });
  expect(await within(panel).findAllByText("Reading it")).toHaveLength(2);
  await waitFor(() => expect(spy).toHaveBeenCalled());
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await within(panel).findByText("One moment: not every file is stored yet.");
  fireEvent.click(within(panel).getByRole("button", { name: "Close" }));
  fireEvent.click(await screen.findByRole("button", { name: "Leave without saving" }));
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Claim Attachments" })).toBe(null));
  goOn();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(sent).toEqual([]);
  spy.mockRestore();
});

test("the label has the carrier of the claim's plan", async () => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:made-up");
  open();
  await list();
  await choose(/^Label/);
  await waitFor(() => expect(sent.map(({ name }) => name)).toContain("POST /app/papers/Sheets"));
  expect(sent.find(({ name }) => name === "POST /app/papers/Sheets")?.body).toEqual({
    BuiltIn: "LabelCarrier",
    CarrierNum: 1,
  });
  // Until that is noted too: otherwise it is among what the next test sees.
  await waitFor(() => expect(sent.map(({ name }) => name)).toContain("POST /audit/trail/Printing"));
});

test("Delete asks, and leads back to the account", async () => {
  open();
  await list();
  await choose(/^Delete/);
  const question = await screen.findByRole("dialog");
  expect(question.textContent).toContain("Delete Claim?");
  fireEvent.click(within(question).getByRole("button", { name: "Delete" }));
  expect(await screen.findByText("Account of 1")).toBeTruthy();
  expect(sent[0]).toMatchObject({ name: "POST /claims/14/Delete", etag: '"c1"' });
});

test("changed by somebody else: the page says so and keeps what was typed", async () => {
  refusals = { "POST /claims/14/ReceivePayment": { status: 412, code: "precondition_failed" } };
  open("/claims/14?enter=payment");
  const table = await screen.findByRole("table", { name: "Payment by procedure" });
  type(within(table).getByRole("textbox", { name: /^Ins Pay, EX001/ }), "50");
  press("Save Payment");
  await waitFor(() => expect(sent).toHaveLength(1));
  await waitFor(() => expect(document.body.textContent).toMatch(/changed/i));
  expect((within(table).getByRole("textbox", { name: /^Ins Pay, EX001/ }) as HTMLInputElement).value).toBe("50.00");
});

const making: Making = {
  first: { PatNum: 1, ProcNums: [11, 12], ClaimType: "P", Step: "Lead", PickMedicalClaim: true, Source: "Account" },
  waiting: [14],
  lead: null,
  isUnearnedDone: false,
  hasOthers: true,
  unearned: 25,
};

test("a new claim: Save keeps it, then the claims of the other plans are made, and one is back in the account", async () => {
  claim = dataOf({ claim: { ClaimStatus: "W", DateSent: null, DateSentOrig: null } });
  open("/claims/14", making);
  await list();
  expect(screen.getByText(/^This claim was made just now/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Send" })).toBe(null);
  press("Save");
  expect(await screen.findByText("Account of 1")).toBeTruthy();
  expect(saves()).toEqual([
    ["POST /claims/14/Save", { Claim: {}, IsNew: true, Answers: {} }],
    [
      "POST /claims/FromProcedures",
      {
        PatNum: 1,
        ProcNums: [11, 12],
        ClaimType: "P",
        Step: "Others",
        LeadClaimNum: 14,
        Source: "Account",
        Answers: {},
      },
    ],
  ]);
  expect(screen.queryByRole("dialog")).toBe(null);
});

test("a new claim with money paid ahead: Allocate Unearned comes before the claims of the other plans", async () => {
  prefs = { ...prefs, ShowAllocateUnearnedPaymentPrompt: "1" };
  claim = dataOf({ claim: { ClaimStatus: "W", DateSent: null, DateSentOrig: null } });
  const router = open("/claims/14", making);
  await list();
  press("Save");
  await waitFor(() => expect(router.state.location.href).toBe("/payments/new?patient=1&allocate=1"));
  expect(saves().map(([name]) => name)).toEqual(["POST /claims/14/Save"]);
});

test("a new claim: Cancel takes it back, and nothing more is made", async () => {
  open("/claims/14", making);
  await list();
  press("Cancel");
  expect(await screen.findByText("Account of 1")).toBeTruthy();
  expect(sent).toMatchObject([{ name: "POST /claims/14/CancelNew", etag: '"c1"' }]);
});

test.each([
  [{ status: 403, code: "permission_denied" }, undefined],
  [{ status: 409, code: "x", detail: "Made-up reason." }, /was not moved: .*Made-up reason/],
  [{ status: 0, code: "" }, /It isn't known whether the money that it left over was moved/],
])("the payment stays when its income transfer fails (%o), and the check is next", async (refusal, text) => {
  refusals = { "POST /payments/IncomeTransfer": refusal };
  open("/claims/14?enter=payment");
  await screen.findByRole("table", { name: "Payment by procedure" });
  press("Save Payment");
  await screen.findByRole("complementary", { name: "Finalize Payment" });
  if (text) expect(await screen.findByText(text)).toBeTruthy();
  else expect(screen.queryByText(/left over/)).toBe(null);
});

test.each([
  [3, [["POST /payments/IncomeTransfer", { ClaimNum: 14, ClinicNum: 3 }]], undefined],
  [undefined, [], /was not moved: The clinic that you work in isn't known/],
])(
  "the transfer after a claim's payment goes with the clinic one works in (%s); where nobody knows it, nothing is moved",
  async (here, moved, text) => {
    works.here = here;
    open("/claims/14?enter=payment");
    await screen.findByRole("table", { name: "Payment by procedure" });
    press("Save Payment");
    await screen.findByRole("complementary", { name: "Finalize Payment" });
    if (text) expect(await screen.findByText(text)).toBeTruthy();
    const transfers = saves().filter(([name]) => name === "POST /payments/IncomeTransfer");
    expect(transfers).toHaveLength(moved.length);
    expect(transfers).toMatchObject(moved);
  },
);

test("a new claim that can't be saved stays, and says why", async () => {
  refusals = { "POST /claims/14/Save": { status: 422, code: "invalid" } };
  open("/claims/14", making);
  await list();
  press("Save");
  await waitFor(() => expect(screen.queryByText(/^This claim was made just now/)).toBe(null));
  expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
  expect(saves()).toHaveLength(1);
});

test("a payment that was entered wrongly is corrected, and no check or transfer follows", async () => {
  const entered = { Status: "Received" as const, ClaimPaymentNum: null, DateEntry: "2027-01-12", DateCP: "2027-01-12" };
  claim = dataOf({
    claim: { ClaimStatus: "R" },
    ClaimProcs: [row(1, 11, { ...entered, InsPayAmt: 51.4 }), row(2, 12, { ...entered, InsPayAmt: 76 })],
  });
  open();
  await list();
  await choose(/^Correct Payment/);
  const table = await screen.findByRole("table", { name: "Payment by procedure" });
  type(within(table).getAllByRole("textbox", { name: /^Ins Pay,/ })[1] as HTMLElement, "0");
  press("Save Correction");
  await waitFor(() => expect(screen.queryByRole("table", { name: "Payment by procedure" })).toBe(null));
  expect(saves()).toEqual([
    [
      "POST /claims/14/ReceivePayment",
      expect.objectContaining({
        Mode: "InPlace",
        Procedures: [expect.objectContaining({ ClaimProcNum: 2, InsPayAmt: 0 })],
      }),
    ],
  ]);
  expect(screen.queryByRole("complementary", { name: "Finalize Payment" })).toBe(null);
});

test("a payment whose answer was lost is the same save when it is sent again, also when the claim has changed by then", async () => {
  prefs = { ...prefs, ClaimPayByTotalSplitsAuto: "0" };
  refusals = { "POST /claims/14/ReceivePayment": { status: 0, code: "" } };
  const memory = open("/claims/14?enter=payment");
  await screen.findByRole("table", { name: "Payment by procedure" });
  press("Save Payment");
  await screen.findByText(/^No answer came, so the payment may be entered already/);
  // It was entered, and the page hears of it.
  claim = dataOf({ claim: { ETag: '"c2"' } });
  await act(() => memory.invalidateQueries({ queryKey: ["getClaimEdit"] }));
  refusals = {};
  press("Save Payment");
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]?.key).toBe(sent[0]?.key);
  expect(sent[1]?.etag).toBe('"c1"');
  expect(sent[1]?.body).toEqual(sent[0]?.body);
});

test("a claim that somebody else has open is only shown, until they close it", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["setInterval", "clearInterval"] });
  holder = "Dr. Example";
  open();
  await list();
  await screen.findByText(/^Dr\. Example has this claim open since 8:30 AM \(FRONT-2\)/);
  const why = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-disabled");
  expect([why("Enter Payment"), why("Resend"), why("Recalculate Estimates")]).toEqual(["true", "true", "true"]);
  await expectNoAxeFaults();
  holder = null;
  await act(async () => void vi.advanceTimersByTime(30_000));
  await screen.findByText("Dr. Example has closed this claim.");
  // Not by itself: two who wait would race.
  expect(holds).toEqual(["TakeEditLock", "EditLock"]);
  press("Edit now");
  await waitFor(() => expect(screen.queryByText(/has closed this claim/)).toBe(null));
  expect(why("Enter Payment")).not.toBe("true");
  cleanup();
  await waitFor(() => expect(holds.at(-1)).toBe("GiveBackEditLock"));
  vi.useRealTimers();
});

test("Release is for the one that the question named: who has taken the claim since keeps it", async () => {
  granted = [...all, "SecurityAdmin"];
  holder = "Dr. Example";
  open();
  await list();
  fireEvent.click(await screen.findByRole("button", { name: "Release" }));
  const dialog = await screen.findByRole("dialog", { name: "Take the claim from Dr. Example?" });
  holder = "Pat Model";
  fireEvent.click(within(dialog).getByRole("button", { name: "Release" }));
  await screen.findByText(/^Pat Model has this claim open since/);
  expect(holds).not.toContain("ReleaseEditLock");
});

test("Release lets go whom the question named, and then the claim is one's own; refused, they keep it", async () => {
  granted = [...all, "SecurityAdmin"];
  holder = "Dr. Example";
  refusals = { "POST /claims/14/ReleaseEditLock": { status: 403, code: "refused" } };
  open();
  await list();
  const release = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Release" }));
    const dialog = await screen.findByRole("dialog", { name: "Take the claim from Dr. Example?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Release" }));
  };
  await release();
  await screen.findByText(/Refused/);
  expect(screen.getByText(/^Dr\. Example has this claim open since/)).toBeTruthy();
  expect(holds).toEqual(["TakeEditLock", "EditLock", "ReleaseEditLock"]);
  refusals = {};
  await release();
  await waitFor(() => expect(screen.queryByText(/has this claim open since/)).toBe(null));
  expect(holds.slice(3)).toEqual(["EditLock", "ReleaseEditLock", "TakeEditLock"]);
});

test("a claim that is open is kept from time to time; no answer changes nothing, and who has lost it reads that", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["setInterval", "clearInterval"] });
  open();
  await list();
  await waitFor(() => expect(holds).toEqual(["TakeEditLock"]));
  const later = () => act(async () => void (await vi.advanceTimersByTimeAsync(30_000)));
  refusals = { "POST /claims/14/KeepEditLock": { status: 503, code: "unavailable" } };
  await later();
  await waitFor(() => expect(holds).toEqual(["TakeEditLock", "KeepEditLock"]));
  expect(screen.queryByText(/no longer held for you/)).toBe(null);
  refusals = {};
  holder = "Pat Model";
  await later();
  await screen.findByText(/This claim is no longer held for you/);
  expect(holds).toEqual(["TakeEditLock", "KeepEditLock", "KeepEditLock"]);
  vi.useRealTimers();
});

test("who may not change the claim keeps nobody else from it", async () => {
  granted = all.filter((one) => one !== "ClaimSentEdit");
  open();
  await list();
  // Who may not change it doesn't keep others from it.
  expect(holds).toEqual([]);
});

test("who may not edit write-offs reads them in a payment", async () => {
  granted = all.filter((one) => one !== "InsWriteOffEdit");
  open("/claims/14?enter=payment");
  const table = await screen.findByRole("table", { name: "Payment by procedure" });
  const field = (name: RegExp) => within(table).getByRole("textbox", { name }) as HTMLInputElement;
  expect(field(/^Write-off, EX001/).readOnly).toBe(true);
  expect(field(/^Ins Pay, EX001/).readOnly).toBe(false);
  expect(screen.getByRole("button", { name: "Write-off" }).getAttribute("aria-disabled")).toBe("true");
});

test("the claim on its form: it says what it shows, and counts as sent once somebody says that it printed", async () => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:made-up");
  vi.spyOn(URL, "revokeObjectURL").mockReturnValue();
  open();
  await list();
  press("Print");
  const panel = await screen.findByRole("complementary", { name: "Claim" });
  await within(panel).findByTitle("Claim on paper");
  within(panel).getByText(/^Filled in from today's records\. It may differ from what was sent on/);
  vi.spyOn(HTMLIFrameElement.prototype, "contentWindow", "get").mockReturnValue({
    focus: () => {},
    print: () => {},
  } as unknown as Window);
  fireEvent.click(within(panel).getByRole("button", { name: "Print" }));
  fireEvent.click(await within(panel).findByRole("button", { name: "Yes, mark as sent" }));
  await screen.findByText("The claim is marked as sent.");
  const logged = (name: string) => saves().flatMap(([one, body]) => (one === name ? [body] : []));
  expect(logged("POST /claims/Printed")).toMatchObject([{ ClaimNums: [14] }]);
  expect(logged("POST /claims/14/LogForm")).toMatchObject([{ Kind: "Previewed" }, { Kind: "PrintedFromPreview" }]);
  expect(logged("POST /audit/trail/Printing")).toMatchObject([
    { Kind: "Claim", ClaimNum: 14, Action: "Previewed" },
    { Kind: "Claim", ClaimNum: 14, Action: "Printed" },
  ]);
  vi.restoreAllMocks();
});

test("History leads to what was sent last, and EOB and payment to their page", async () => {
  const paid = {
    ClaimPaymentNum: 70,
    CheckDate: "2027-01-10",
    PayType: 6,
    InsPayAmt: 127.4,
    CheckNum: "1",
    BankBranch: "",
    Note: "",
  };
  claim = { ...dataOf({ claim: { ClaimStatus: "R" } }), Payments: [{ ...paid, IsPartial: false, HasEob: true }] };
  const first = open();
  await list();
  press("View EOB");
  await waitFor(() => expect(first.history.location.href).toBe("/insurance/payments?payment=70&eob=1"));
  cleanup();
  const second = open();
  await list();
  await choose(/^History/);
  await waitFor(() => expect(second.history.location.href).toBe("/insurance/messages/82"));
});

test("Primary EOB: a scan of the first insurance's check goes along with a secondary claim", async () => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:made-up");
  const sending = { ...dataOf().Sending, CommBridge: "OpenPmsApi" as const };
  claim = dataOf({
    claim: { ClaimType: "S" },
    Sending: sending,
    OtherClaimProcs: [{ ClaimProcNum: 5, ProcNum: 11, ClaimNum: 13 }],
  });
  open();
  await list();
  press("Attachments");
  fireEvent.click(await screen.findByRole("button", { name: "Primary EOB" }));
  expect(await screen.findByText("Sample Insurance, 12/20/2026, $0.00")).toBeTruthy();
  press("Scan 1 of 1");
  expect(await screen.findByRole("img", { name: "PrimaryEOB_2026-12-20_1.png" })).toBeTruthy();
  await expectNoAxeFaults(document.body);
  press("Attach this scan");
  await waitFor(() => expect(sent.map(({ name }) => name)).toEqual(["POST /claimattaches/Files"]));
});

test("a narrative that stands nowhere the payer reads it: copied into the note, and saved only with Save", async () => {
  claim = dataOf({ claim: { ClaimStatus: "W", ClaimNote: "Before.", Narrative: "The cusp \u2014 made up." } });
  open();
  await list();
  expect(screen.getByText(/^The narrative isn't in Claim Note yet/)).toBeTruthy();
  press("Copy the narrative into the note");
  const note = (await screen.findByLabelText(/^Claim Note/)) as HTMLTextAreaElement;
  expect(note.value).toBe("Before. The cusp - made up.");
  expect(sent).toEqual([]);
  await expectNoAxeFaults(document.body);
  press("Save");
  await waitFor(() =>
    expect(saves()).toEqual([
      ["POST /claims/14/Save", { Claim: { ClaimNote: "Before. The cusp - made up." }, Answers: {} }],
    ]),
  );
});

/** Its files go along with it. */
const withFiles = (one: typeof claim): typeof claim => ({
  ...one,
  Sending: { ...one.Sending, CommBridge: "OpenPmsApi", IsAttachmentSendAllowed: true },
});
test("as a file from the bar: how much of a note reaches the payer is said, and letters that the file can't show are asked about once", async () => {
  const Narrative = `${"made-up ".repeat(60)}\u0416`;
  claim = withFiles(dataOf({ claim: { ClaimStatus: "W", Narrative } }));
  open();
  await list();
  expect(screen.getByText(/With it the note would have 481 characters, and 400 are the most/)).toBeTruthy();
  press("Attach it as a file");
  const question = () => screen.findByRole("dialog");
  expect((await question()).textContent).toContain("The file can't show these letters: \u0416.");
  fireEvent.click(within(await question()).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.queryByRole("complementary", { name: /Attachments/ })).toBeNull();
  press("Attach it as a file");
  fireEvent.click(within(await question()).getByRole("button", { name: "Attach" }));
  await screen.findByRole("complementary", { name: /Attachments/ });
  expect(screen.queryByRole("dialog")).toBeNull();
  // The file is stored, the claim gets it with Save. Waited for, as it would come to the next test otherwise.
  await waitFor(() => expect(sent.map(({ name }) => name)).toEqual(["POST /claimattaches/Files"]));
});

test("Write Narrative: it is read and corrected beside the claim, and the claim's own Save keeps it in the note", async () => {
  granted = [...all, "ChartModule", "SpeechDictate"];
  claim = withFiles(dataOf({ claim: { ClaimStatus: "W", ClaimNote: "Before." } }));
  open();
  await list();
  // Without drafts there is none of it.
  expect(screen.queryByRole("button", { name: /^Write Narrative/ })).toBeNull();
  cleanup();
  const Procedure = { CodeNum: 1, ProcStatus: "C", ToothNum: "30" };
  const Text = "The cusp of tooth 30 \u2014 made up.";
  const Members = [{ PatNum: 1, LName: "Demo", FName: "Ines" }];
  const Features = ["Aftercare", "DocumentChange", "PlaceholderKinds"];
  others = {
    "/capabilities": { TimeZone: "America/Los_Angeles", Parts: [{ Resources: [{ Path: "/speech/jobs", Features }] }] },
    "/settings/values": { Part: "Speech", Values: { "Speech.Enabled": true, "Speech.DraftsEnabled": true } },
    "/chartmodules/1": {
      PatNum: 1,
      Family: { Guarantor: 1, Members },
      ProgressNotes: [{ ObjectType: "Procedure", ObjectNum: 11, Date: "2026-12-16", Procedure }],
      Covers: { PatNums: [1] },
    },
    "/speech/jobs": { JobNum: 71 },
    "/speech/jobs/71/Drafts": {
      Kind: "Document",
      Content: { Title: "", Text, Paragraphs: [{ Text, Verified: true, Quotes: [] }], Questions: [] },
    },
  };
  open();
  await list();
  fireEvent.click(await screen.findByRole("button", { name: "Write Narrative" }));
  const panel = () => within(screen.getByRole("complementary", { name: "Claim Narrative" }));
  await waitFor(() => expect(panel().getByRole("checkbox", { name: /EX001/ })).toBeTruthy());
  panel().getByText(/Claim of 12\/16\/2026 to Sample Insurance/);
  await waitFor(() =>
    expect(panel().getByRole("button", { name: "Write" }).getAttribute("aria-disabled")).not.toBe("true"),
  );
  fireEvent.click(panel().getByRole("button", { name: "Write" }));
  const field = (await panel().findByRole("textbox", { name: "Narrative" })) as HTMLTextAreaElement;
  expect(field.value).toBe(Text);
  panel().getByText("31 of 400 characters");
  await expectNoAxeFaults(document.body);
  // As a file it is asked about too, when letters would be missing there; without an answer nothing is attached.
  fireEvent.change(field, { target: { value: `${Text} \u0416` } });
  fireEvent.click(panel().getByRole("button", { name: /^Attach/ }));
  const missing = within(await screen.findByRole("dialog"));
  missing.getByText("The file can't show these letters: \u0416. A question mark stands in their place.");
  fireEvent.click(missing.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.queryByRole("complementary", { name: /Attachments/ })).toBeNull();
  fireEvent.change(field, { target: { value: Text } });
  fireEvent.click(panel().getByRole("button", { name: "Put in Claim Note" }));
  const question = within(await screen.findByRole("dialog"));
  fireEvent.click(question.getByRole("button", { name: "Add After Them" }));
  const note = (await screen.findByLabelText(/^Claim Note/)) as HTMLTextAreaElement;
  expect(note.value).toBe("Before. The cusp of tooth 30 - made up.");
  expect(saves()).toEqual([]);
  claim = dataOf({ claim: { ClaimStatus: "W", ClaimNote: note.value, ETag: '"c2"' } });
  press("Save");
  await waitFor(() =>
    expect(saves()[0]).toEqual(["POST /claims/14/Save", { Claim: { ClaimNote: note.value }, Answers: {} }]),
  );
  // What was written stays below until then, and now nobody is asked about it.
  await waitFor(() => panel().getByText("The claim has the narrative now."));
  fireEvent.click(
    panel()
      .getAllByRole("button", { name: /^(Close|Cancel)$/ })
      .at(-1) as HTMLElement,
  );
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Claim Narrative" })).toBeNull());
});

const hold = {
  ...{ HoldNum: 3, State: "Waiting" as const, Group: "Crowns", PrepDate: "2026-12-16", ProcNums: [11] },
  ...{ SeatCodes: ["EX002"], SeatBooked: { AptNum: 8, AptDateTime: "2027-01-20T09:00:00-08:00" } },
  DateTimeCreated: "2026-12-16T09:00:00Z",
};
const waiting = (more: Partial<Data> = {}) =>
  dataOf({ claim: { ClaimStatus: "U", DateSent: null, DateSentOrig: null, SeatHold: hold }, ...more });

test("a claim that waits for its seat says so, goes on waiting, and is sent on the preparation date only after a question", async () => {
  claim = waiting();
  open();
  await screen.findByText(
    /^Waiting for the seat: Crowns, EX002 on .*, prepared 12\/16\/2026; seat booked 01\/20\/2027\./,
  );
  await expectNoAxeFaults(document.body);
  press("Keep Waiting");
  await waitFor(() => expect(saves()).toEqual([["POST /claims/14/WaitForSeat", undefined]]));
  await screen.findByText("The claim goes on waiting for its seat.");
  press("Send on Prep Date");
  const dialog = within(await screen.findByRole("dialog"));
  expect(document.activeElement?.textContent).toBe("Cancel");
  fireEvent.click(dialog.getByRole("button", { name: "Send on Prep Date" }));
  await waitFor(() => expect(saves()[1]).toEqual(["POST /claims/14/ReleaseSeatHold", { On: "PrepDate" }]));
  expect(sent.every(({ etag, key }) => etag === '"c1"' && key)).toBe(true);
  press("Edit Claim");
  const panel = within(await screen.findByRole("complementary", { name: "Edit Claim" }));
  panel.getByText(/the status stays as it is until the claim is released/);
});

test("Date on Seat takes a completed seat procedure, and says when there is none", async () => {
  claim = waiting({ SeatProcedures: [] });
  open();
  await screen.findByText(/^Waiting for the seat/);
  press("Date on Seat...");
  await screen.findByText(/^No seat procedure of EX002 is completed for this patient/);
  const seat = { ProcNum: 21, ProcDate: "2027-01-11", CodeNum: 2, ToothNum: "4", ToothRange: "", ProvNum: 91 };
  claim = waiting({ SeatProcedures: [seat] });
  press("Date on Seat...");
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: "01/11/2027, EX002, 4, EXAM" }));
  await waitFor(() => expect(saves()).toEqual([["POST /claims/14/ReleaseSeatHold", { On: "Seat", SeatProcNum: 21 }]]));
});

test("a claim that was dated on its seat says it, and offers nothing more", async () => {
  const Released = [
    { ...{ ProcNums: [11], On: "Seat" as const, SeatDate: "2027-01-11" }, ClaimNums: [14], DateTimeReleased: "" },
  ];
  claim = dataOf({ claim: { SeatHold: { ...hold, State: "Released", Released } } });
  open();
  await screen.findByText("Dated on the seat 01/11/2027 (prepared 12/16/2026).");
  expect(screen.queryByRole("button", { name: "Keep Waiting" })).toBeNull();
});

test("a part of the claim is seated: it is on a claim of its own, and the page leads there", async () => {
  const seat = { ProcNum: 21, ProcDate: "2027-01-11", CodeNum: 2, ToothNum: "4", ToothRange: "", ProvNum: 91 };
  claim = waiting({ SeatProcedures: [seat] });
  released = [41];
  open();
  await screen.findByText(/^Waiting for the seat/);
  press("Date on Seat...");
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: /^01\/11\/2027/ }));
  await screen.findByText(
    /^What was seated is on a claim of its own now, .* This claim goes on waiting for the rest\./,
  );
  expect(screen.getByRole("link", { name: "Open that claim" }).getAttribute("href")).toBe("/claims/41");
});

test("while a payment is typed the claim isn't released from its seat hold", async () => {
  claim = dataOf({ claim: { SeatHold: hold } });
  open("/claims/14?enter=payment");
  await screen.findByRole("table", { name: "Payment by procedure" });
  expect(screen.getByRole("button", { name: "Keep Waiting" }).getAttribute("aria-disabled")).toBe("true");
});

test("Add Adjustment is for the one marked procedure once it is completed, where the practice has it here", async () => {
  granted = [...all, "AdjustmentCreate"];
  open();
  await list();
  press("More actions");
  await screen.findByRole("menuitem", { name: /^Split Claim/ });
  expect(screen.queryByRole("menuitem", { name: /^Add Adjustment/ })).toBeNull();
  cleanup();
  prefs = { ...prefs, AllowProcAdjFromClaim: "1" };
  open();
  await list();
  press("More actions");
  const entry = await screen.findByRole("menuitem", { name: /^Add Adjustment/ });
  expect(entry.getAttribute("aria-disabled")).toBe("true");
  expect(entry.textContent).toContain("Select one procedure to add an adjustment.");
});

const consolidated = { OrthoInsPayConsolidated: "1", OrthoAutoProcCodeNum: "1" };
/** Auto Ortho's claim: only its own procedure stands on it. */
const autoClaim = (more: Partial<Data> = {}) =>
  dataOf({ ClaimProcs: [row(1, 11, { FeeBilled: 64.25, InsPayEst: 51.4 })], OrthoBanding: { ClaimNum: 40 }, ...more });
const goThere = async () => {
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: "Go to that claim" }));
};

test("an ortho payment that belongs to the claim with the banding: received here with 0.00, this claim as well, and entered there", async () => {
  prefs = { ...prefs, ...consolidated };
  claim = autoClaim();
  const router = open();
  await list();
  press("Enter Payment");
  await goThere();
  await waitFor(() => expect(router.history.location.href).toBe("/claims/40?enter=banding"));
  expect(sent.slice(0, 2).map(({ name, body }) => [name, body])).toEqual([
    ["PUT /claimprocs/1", { Status: "Received", InsPayAmt: 0 }],
    [
      "POST /claims/14/Save",
      expect.objectContaining({ Claim: { ClaimStatus: "R", DateReceived: expect.any(String) } }),
    ],
  ]);
});

test("a claim of the next insurance that waits is worked out anew and named, as nobody is asked about it then", async () => {
  prefs = { ...prefs, ...consolidated, PromptForSecondaryClaim: "1", ClaimPrimaryReceivedRecalcSecondary: "1" };
  others = { "/claims/15/Edit": dataOf({ claim: { ClaimNum: 15, ClaimStatus: "H", ETag: '"n1"' } }) };
  claim = autoClaim({
    PatPlans: [
      { PatPlanNum: 1, InsSubNum: 71, Ordinal: 1 },
      { PatPlanNum: 2, InsSubNum: 72, Ordinal: 2 },
    ],
    OtherClaimProcs: [row(9, 11, { ClaimNum: 15, InsSubNum: 72 })],
  });
  open();
  await list();
  press("Enter Payment");
  await goThere();
  await screen.findByText(/There is a claim of the next insurance for it: look at it in the account\./);
  const again = sent.find(({ name }) => name.startsWith("POST /claims/15/"));
  expect([again?.name, again?.body, again?.etag]).toEqual([
    "POST /claims/15/Save",
    { Claim: {}, Recalculate: true },
    '"n1"',
  ]);
});

test("a claim of the next insurance that went out already stays as it is, and isn't named", async () => {
  prefs = { ...prefs, ...consolidated, PromptForSecondaryClaim: "1", ClaimPrimaryReceivedRecalcSecondary: "1" };
  others = { "/claims/15/Edit": dataOf({ claim: { ClaimNum: 15, ClaimStatus: "S" } }) };
  claim = autoClaim({
    PatPlans: [
      { PatPlanNum: 1, InsSubNum: 71, Ordinal: 1 },
      { PatPlanNum: 2, InsSubNum: 72, Ordinal: 2 },
    ],
    OtherClaimProcs: [row(9, 11, { ClaimNum: 15, InsSubNum: 72 })],
  });
  const router = open();
  await list();
  press("Enter Payment");
  await goThere();
  await waitFor(() => expect(router.history.location.href).toBe("/claims/40?enter=banding"));
  expect(screen.queryByText(/claim of the next insurance/)).toBeNull();
  expect(sent.filter(({ name }) => name.startsWith("POST /claims/15/"))).toEqual([]);
});

test("with another procedure still open this claim isn't received yet", async () => {
  prefs = { ...prefs, ...consolidated };
  claim = dataOf({ OrthoBanding: { ClaimNum: 40 } });
  const router = open("/claims/14?enter=payment");
  await goThere();
  await waitFor(() => expect(router.history.location.href).toBe("/claims/40?enter=banding"));
  expect(sent.map(({ name }) => name)).toEqual(["PUT /claimprocs/1"]);
});

test("a row that is refused doesn't hold up the others: it is said which, with the way to the other claim", async () => {
  prefs = { ...prefs, ...consolidated };
  const second = row(3, 11, { CodeSent: "EX001", FeeBilled: 64.25 });
  claim = autoClaim({ ClaimProcs: [row(1, 11, { CodeSent: "EX001" }), { ...second, CodeSent: "EX009" }] });
  refusals = { "PUT /claimprocs/1": { status: 412, code: "precondition_failed" } };
  const router = open();
  await list();
  press("Enter Payment");
  await goThere();
  await screen.findByText(/^1 of 2 procedures is received with 0\.00\. EX001 is not received:/);
  expect(screen.getByRole("link", { name: "Go to the claim with the banding" }).getAttribute("href")).toBe(
    "/claims/40?enter=banding",
  );
  expect(router.history.location.href).toBe("/claims/14");
  expect(sent.map(({ name }) => name)).toEqual(["PUT /claimprocs/1", "PUT /claimprocs/3"]);
});

test("received with 0.00 before: Enter Payment still leads to the claim with the banding", async () => {
  prefs = { ...prefs, ...consolidated };
  claim = autoClaim({
    claim: undefined,
    ClaimProcs: [row(1, 11, { Status: "Received", InsPayAmt: 0 })],
  } as Partial<Data>);
  const router = open();
  await list();
  press("Enter Payment");
  await screen.findByText(/Here it is received with 0\.00 already\./);
  await goThere();
  await waitFor(() => expect(router.history.location.href).toBe("/claims/40?enter=banding"));
});

const bandingClaim = (more: Partial<Data["ClaimProcs"][number]> = {}) =>
  dataOf({
    claim: { ClaimStatus: "R", DateReceived: "2026-12-20", IsOrtho: true },
    ClaimProcs: [
      row(1, 11, { Status: "Received", InsPayAmt: 40, ClaimPaymentNum: 9, ...more }),
      // Another one that is still open: the payment isn't for it.
      row(2, 12, { FeeBilled: 95, InsPayEst: 76, CodeSent: "EX002" }),
    ],
  });
test("at the claim with the banding the payment begins as a supplemental one, on its banding procedure", async () => {
  prefs = { ...prefs, ...consolidated, OrthoAutoProcCodeNum: "7", OrthoPlacementProcsList: "1" };
  claim = bandingClaim();
  open("/claims/14?enter=banding");
  await screen.findByText("Enter Payment \u00b7 Supplemental");
  const fields = screen.getAllByRole("textbox", { name: /^Ins Pay,/ });
  expect(fields).toHaveLength(1);
  type(fields[0] as HTMLElement, "25");
  press("Save Payment");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(saves()[0]).toEqual([
    "POST /claims/14/ReceivePayment",
    expect.objectContaining({ Mode: "Supplemental", Procedures: [expect.objectContaining({ InsPayAmt: 25 })] }),
  ]);
});

test("where no payment can begin at the claim with the banding, it is said why", async () => {
  prefs = { ...prefs, ...consolidated, OrthoAutoProcCodeNum: "7", OrthoPlacementProcsList: "5" };
  claim = bandingClaim();
  open("/claims/14?enter=banding");
  await screen.findByText(/^This is only for additional payments on procedures already marked received/);
});
