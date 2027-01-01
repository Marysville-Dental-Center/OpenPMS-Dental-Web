// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import "../pages/account";
import { accountOf, person, procedure, rowsOf } from "../testing";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });

let sent: { name: string; body: Record<string, unknown>; key: string | null }[];
let answers: { status: number; body: unknown }[];
let granted: string[];
let prefs: Record<string, string>;

const Defs = [
  { DefNum: 70, Category: "AccountQuickCharge", ItemName: "Mouth rinse", ItemValue: "EX005,EX404", ItemOrder: 0 },
  { DefNum: 71, Category: "AccountQuickCharge", ItemName: "Filling set", ItemValue: "EX005, EX001", ItemOrder: 1 },
  { DefNum: 72, Category: "AccountQuickCharge", ItemName: "Old thing", ItemValue: "EX005,EX006", ItemOrder: 2 },
  { DefNum: 80, Category: "ProcCodeCats", ItemName: "Gone", IsHidden: true, ItemOrder: 0 },
];
const ProcedureCodes = [
  { CodeNum: 1, ProcCode: "EX001", Descript: "Made-up filling", TreatArea: "Tooth", ProcCat: 1 },
  { CodeNum: 5, ProcCode: "EX005", Descript: "Made-up rinse", TreatArea: "Mouth", ProcCat: 1 },
  { CodeNum: 6, ProcCode: "EX006", Descript: "Made-up old", TreatArea: "Mouth", ProcCat: 80 },
  { CodeNum: 9, ProcCode: "EXTAX", Descript: "Made-up tax", TreatArea: "Mouth", ProcCat: 1 },
];

async function serve(
  address: string,
  { method = "GET", headers, body }: { method?: string; headers?: Record<string, string>; body?: BodyInit } = {},
) {
  const url = new URL(address, "http://x");
  const name = `${method} ${url.pathname}`;
  const say = (status: number, answer?: unknown) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  if (name === "GET /app/session")
    return say(200, {
      SessionId: "s1",
      CsrfToken: "secret",
      User: { UserNum: 1, UserName: "Front Desk" },
      EndsAt: "2099-03-10T22:00:00Z",
      IdleMinutes: 20,
      Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
      Version: "0",
    });
  if (name === "GET /api/v1/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (name === "GET /api/v1/auth/me") return say(200, { Permissions: granted.map((PermType) => ({ PermType })) });
  if (name === "GET /api/v1/referencedata") {
    const rows: Record<string, unknown> = { ...rowsOf({ prefs }), ProcedureCodes };
    rows.Defs = [...(rows.Defs as object[]), ...Defs];
    return say(200, {
      Items: (url.searchParams.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: rows[Name] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  }
  if (name === "POST /api/v1/patients/Search")
    return say(200, { Items: [], HasMore: false, ServerDateTime: new Date().toISOString() });
  if (name === "GET /api/v1/popups/ByFamily") return say(200, { Items: [] });
  if (name === "GET /api/v1/accountmodules/912")
    return say(
      200,
      accountOf({
        PatNum: 912,
        Family: { Guarantor: 912, SuperFamily: null, Members: [person(912, "Ines")] },
        Entries: [
          procedure(1, { ToothNum: "3", CodeNum: 1 }, { PatNum: 912, Date: "2026-05-04" }),
          procedure(2, { CodeNum: 5 }, { PatNum: 912, Date: "2026-05-04" }),
        ],
        Covers: { PatNums: [912] },
      }),
    );
  if (method === "POST" && /procedurelogs|adjustments/.test(name)) {
    sent.push({ name, body: JSON.parse(String(body)), key: new Headers(headers).get("Idempotency-Key") });
    const next = answers.shift();
    if (next) return say(next.status, next.body);
    const { Entries = [] } = JSON.parse(String(body)) as { Entries?: object[] };
    return say(200, { Items: Entries, Warnings: [], Skipped: [] });
  }
  return say(204);
}

class Stream extends EventTarget {
  close() {}
}

beforeEach(() => {
  sent = [];
  answers = [];
  granted = ["AccountModule", "AccountProcsQuickAdd", "ProcComplCreate"];
  prefs = { SalesTaxProcCode: "EXTAX" };
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
  setSession(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const open = async () => {
  window.history.replaceState(null, "", "/patients/912/account");
  render(<Frame />);
  return screen.findByRole("treegrid", { name: "Patient Account" });
};
const choose = async (name: RegExp) => {
  fireEvent.click(await screen.findByRole("button", { name: "More actions" }));
  fireEvent.click(await screen.findByRole("menuitem", { name }));
};
const mark = (grid: HTMLElement, text: RegExp) => {
  const row = within(grid).getByText(text).closest('[role="row"]') as HTMLElement;
  fireEvent.pointerDown(row, { pointerType: "mouse", button: 0 });
  fireEvent.pointerUp(window);
  fireEvent.click(row);
};
const problem = (status: number, code: string, more: object = {}) => ({
  status,
  body: { type: "about:blank", title: "No", status, code, ...more },
});

test("a code typed in is added as completed, and one that isn't there is said", async () => {
  await open();
  await choose(/^Quick Procs$/);
  const field = (await screen.findByLabelText("Procedure Code")) as HTMLInputElement;
  await expectNoAxeFaults(document.body);
  fireEvent.change(field, { target: { value: "ex404" } });
  fireEvent.submit(field);
  await screen.findByText("Invalid Procedure Code: ex404");
  expect(sent).toEqual([]);
  fireEvent.change(field, { target: { value: "ex005" } });
  fireEvent.submit(field);
  await screen.findByText("1 procedure added, completed today");
  expect(sent[0]?.body).toEqual({
    PatNum: 912,
    Source: "QuickCharge",
    Entries: [{ CodeNum: 5, ProcStatus: "C" }],
    EditedEntries: [{ IsQuickAdd: true, Answers: {} }],
  });
  await waitFor(() => expect(field.value).toBe(""));
});

test("the practice's entries: what isn't a code is left out and said, and a hidden one stops all", async () => {
  await open();
  await choose(/Mouth rinse$/);
  await screen.findByText(/1 procedure added, completed today\s+Invalid Procedure Code: EX404/);
  expect(sent).toHaveLength(1);
  await choose(/Old thing$/);
  await screen.findByText("Cannot add the following procedures because they are in a hidden category: EX006");
  expect(sent).toHaveLength(1);
});

test("a code that needs a tooth is asked for it first, and a better code is offered; then all go in one request", async () => {
  await open();
  await choose(/Filling set$/);
  const tooth = await screen.findByLabelText("Which tooth?");
  expect(sent).toEqual([]);
  const select = tooth as HTMLSelectElement;
  const at = [...select.options].find((one) => one.text === "3")?.value;
  fireEvent.change(select, { target: { value: at } });
  const question = { code: "auto_code", text: "Another code fits better.", choices: [] };
  answers.push(problem(409, "question", { Entry: 1, CodeNum: 9, question }));
  fireEvent.click(screen.getByRole("button", { name: "Enter 2 Procedures" }));
  fireEvent.click(await screen.findByRole("button", { name: "No" }));
  fireEvent.click(screen.getByRole("button", { name: "Enter 2 Procedures" }));
  await screen.findByText("2 procedures added, completed today");
  expect(sent[1]?.body).toMatchObject({
    Entries: [
      { CodeNum: 5, ProcStatus: "C" },
      { CodeNum: 1, ToothNum: "3", ProcStatus: "C" },
    ],
    EditedEntries: [
      { IsQuickAdd: true, Answers: {} },
      { IsQuickAdd: true, Answers: { auto_code: "No" } },
    ],
  });
});

test("without the permission to complete, a code can't be typed, but the entries are there", async () => {
  granted = ["AccountModule", "AccountProcsQuickAdd"];
  await open();
  await choose(/^Quick Procs$/);
  expect(((await screen.findByLabelText("Procedure Code")) as HTMLInputElement).readOnly).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Mouth rinse" }));
  await waitFor(() => expect(sent).toHaveLength(1));
});

test("Sales Tax as a procedure: for the selected ones, and a second tax is asked about", async () => {
  const grid = await open();
  await choose(/Quick Procs > Sales Tax$/);
  await screen.findByText("Please highlight the completed procedures to add sales tax for.");
  expect(sent).toEqual([]);
  mark(grid, /Made-up filling/);
  const question = {
    code: "sales_tax_exists",
    text: "Taxed twice?",
    choices: [
      { value: "Yes", label: "OK" },
      { value: "No", label: "Cancel" },
    ],
  };
  answers.push(problem(409, "question", { question }));
  await choose(/Quick Procs > Sales Tax$/);
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "OK" }));
  await screen.findByText("Sales tax added as a procedure");
  expect(sent[1]?.body).toEqual({
    PatNum: 912,
    Source: "SalesTax",
    SalesTaxProcNums: [1],
    Entries: [{ ProcStatus: "C" }],
    Edited: { IsQuickAdd: true, Answers: { sales_tax_exists: "Yes" } },
  });
});

test("Apply Sales Tax: an adjustment for each, and the one that has it already is named", async () => {
  const grid = await open();
  await choose(/Apply Sales Tax$/);
  await screen.findByText("Please select at least one procedure.");
  mark(grid, /Made-up filling/);
  answers.push({ status: 200, body: { Items: [], Skipped: [{ ProcNum: 1, Reason: "AlreadyTaxed" }] } });
  await choose(/Apply Sales Tax$/);
  const told = await screen.findByText(/^These procedures have a sales tax adjustment already, so none was added:/);
  expect(told.textContent).toContain("05/04/2026  EX001  #3  Made-up filling");
  expect(sent[0]).toMatchObject({ name: "POST /api/v1/adjustments/SalesTax", body: { ProcNums: [1] } });
});
