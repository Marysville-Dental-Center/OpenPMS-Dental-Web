// SPDX-License-Identifier: AGPL-3.0-or-later
// QuickBooks Online Setup against made-up answers. It was never tried with a real account at Intuit.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { PracticeTime } from "../../../app/clock";
import { newMemory } from "../../../app/data";
import { NoticeProvider } from "../../../app/notice";
import { SidePanelProvider } from "../../../app/panel";
import { AskProvider } from "../../../ui/Dialog";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { QuickBooksPanel } from "./QuickBooksPanel";

giveSizes();
interface Sent {
  name: string;
  body: Record<string, unknown> | undefined;
  ifMatch: string | null;
}
let sent: Sent[];
let connection: object | { status: number; code: string };
let settings: Record<string, string>;
let isEnabled: boolean;
/** Refusals of the next requests, by their names. */
let instead: Map<string, object[]>;
const has = ["AccountingEdit", "Setup", "ManageHighSecurityProgProperties"];
const connected = {
  State: "Connected",
  CompanyName: "Sample Dental",
  Environment: "Production",
  ExpiresAt: "2027-06-01T12:00:00-07:00",
};

const whole = () => ({
  ProgramNum: 55,
  ProgName: "QuickBooksOnline",
  Enabled: isEnabled,
  Properties: [
    ...Object.entries(settings).map(([PropertyDesc, Value]) => ({ PropertyDesc, Value, ClinicNum: 0, IsSet: true })),
    { PropertyDesc: "Client Secret", Value: null, ClinicNum: 0, IsSet: true, IsMasked: true },
  ],
});
const item = (ID: string, Name: string, IsStorable = true) => ({ ID, Name, IsStorable });

beforeEach(() => {
  sent = [];
  instead = new Map();
  isEnabled = true;
  connection = connected;
  settings = {
    Environment: "Production",
    "Client ID": "client1",
    "Redirect URI": "https://example.com/back",
    "Relay Port": "",
    "Deposit Accounts": "Bank,35",
    "Income Accounts": "",
    "Class Refs": "",
  };
  vi.stubGlobal("fetch", async (address: string, { method = "GET", body, headers }: RequestInit = {}) => {
    const { pathname, searchParams } = new URL(address, "http://localhost");
    const path = pathname.replace("/api/v1", "");
    const name = `${method} ${path}`;
    const say = (given: object, status = 200) =>
      new Response(JSON.stringify(given), {
        status,
        headers: { "Content-Type": "application/json", ETag: `"${sent.length}"` },
      });
    if (method !== "GET")
      sent.push({
        name,
        body: body ? JSON.parse(String(body)) : undefined,
        ifMatch: new Headers(headers).get("If-Match"),
      });
    const other = instead.get(name)?.shift();
    if (other) return say({ type: "", title: "Refused", status: 409, ...other }, 409);
    if (path === "/capabilities") return say({ TimeZone: "America/Los_Angeles" });
    if (path === "/auth/me") return say({ Permissions: has.map((PermType) => ({ PermType })) });
    if (path === "/referencedata") {
      const rows: Record<string, object[]> = {
        Programs: [{ ProgramNum: 55, ProgName: "QuickBooksOnline", Enabled: isEnabled }],
      };
      const names = (searchParams.get("Lists") ?? "").split(",");
      return say({ Items: names.map((Name) => ({ Name, Version: "1", Rows: rows[Name] ?? [] })) });
    }
    if (name === "GET /programs/55/Whole") return say(whole());
    if (name === "GET /quickbooksonline")
      return "code" in connection ? say({ type: "", title: "No", ...connection }, 409) : say(connection);
    if (name === "GET /quickbooksonline/Lists")
      return say({
        DepositAccounts: [item("35", "Bank:Main"), item("36", "Savings"), item("37", "Cash, old", false)],
        IncomeAccounts: [item("79", "Services")],
        Classes: [],
      });
    if (name === "POST /programs/Save") {
      const given = JSON.parse(String(body)) as {
        Enabled?: boolean;
        Properties?: { PropertyDesc: string; Value: string }[];
      };
      isEnabled = given.Enabled ?? isEnabled;
      for (const { PropertyDesc, Value } of given.Properties ?? []) settings[PropertyDesc] = Value;
      return say(whole());
    }
    if (name === "POST /quickbooksonline/SignIn")
      return say({
        AuthorizeUrl: "https://appcenter.intuit.com/connect/oauth2?client_id=client1&state=s1",
        State: "s1",
        RedirectUri: "https://example.com/back",
        RelayPort: null,
        ExpiresAt: "2027-01-12T10:00:00-08:00",
      });
    if (name === "POST /quickbooksonline/CompleteSignIn") {
      connection = connected;
      return say(connected);
    }
    if (name === "POST /quickbooksonline/Disconnect") {
      connection = { ...connected, State: "NotConnected", CompanyName: null, ExpiresAt: null };
      return say({ IsRevoked: false });
    }
    return say({});
  });
});

const onClose = vi.fn();
const Page = () => (
  <AskProvider>
    <NoticeProvider>
      <SidePanelProvider>
        <QuickBooksPanel onClose={onClose} />
      </SidePanelProvider>
    </NoticeProvider>
  </AskProvider>
);
const routerOf = () =>
  createRouter({
    routeTree: createRootRoute({ component: Page, notFoundComponent: () => null }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
function start() {
  const router = routerOf();
  onClose.mockClear();
  render(
    <QueryClientProvider client={newMemory()}>
      <PracticeTime>
        <RouterProvider router={router as never} />
      </PracticeTime>
    </QueryClientProvider>,
  );
}
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const bodies = (name: string) => sent.filter((one) => one.name === name).map(({ body }) => body);

test("the accounts come from Intuit by their numbers, and only what was changed is saved, a new name there too", async () => {
  start();
  await screen.findByText(/^Connected to Sample Dental \(valid until /);
  // Renamed there meanwhile.
  await screen.findByText("Bank:Main");
  await expectNoAxeFaults();
  fireEvent.click(screen.getByLabelText("Deposit accounts: add"));
  fireEvent.click(await screen.findByRole("option", { name: "Cash, old" }));
  await screen.findByText(/commas or vertical bars cannot be used/);
  fireEvent.click(screen.getByLabelText("Income accounts: add"));
  fireEvent.click(await screen.findByRole("option", { name: "Services" }));
  press("Save");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(sent.map(({ name }) => name)).toEqual(["POST /programs/Save"]);
  expect(sent[0]?.ifMatch).toBeTruthy();
  expect(sent[0]?.body).toEqual({
    ProgramNum: 55,
    Properties: [
      { PropertyDesc: "Deposit Accounts", Value: "Bank:Main,35" },
      { PropertyDesc: "Income Accounts", Value: "Services,79" },
    ],
  });
});

test("Connect saves first, opens Intuit's page, and takes only the address that belongs to it", async () => {
  connection = { ...connected, State: "NotConnected", CompanyName: null, ExpiresAt: null };
  start();
  await screen.findByText("Not connected");
  type("Client Secret", "made up secret");
  press("Connect...");
  const link = await screen.findByRole("link", { name: "Open Intuit's page" });
  expect(link.getAttribute("href")).toMatch(/^https:\/\/appcenter\.intuit\.com\//);
  expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  expect(bodies("POST /programs/Save")).toEqual([
    { ProgramNum: 55, Secrets: [{ PropertyDesc: "Client Secret", Value: "made up secret" }] },
  ]);
  await expectNoAxeFaults();
  type(/^2\. The address/, "https://example.com/back?code=c1&state=other&realmId=4620");
  press("Finish connecting");
  await screen.findByText(/belongs to another attempt/);
  expect(bodies("POST /quickbooksonline/CompleteSignIn")).toEqual([]);
  // The company is another one than before.
  const question = { code: "confirm_required", Reason: "different_company", CompanyName: "Other Dental" };
  instead.set("POST /quickbooksonline/CompleteSignIn", [question]);
  type(/^2\. The address/, "https://example.com/back?code=c1&state=s1&realmId=4620");
  press("Finish connecting");
  const dialog = await screen.findByRole("dialog");
  within(dialog).getByText(/^Other Dental\. This connects a different/);
  fireEvent.click(within(dialog).getByRole("button", { name: "Continue" }));
  await screen.findByText(/^Connected to Sample Dental/);
  const back = { State: "s1", Code: "c1", RealmID: "4620" };
  expect(bodies("POST /quickbooksonline/CompleteSignIn")).toEqual([back, { ...back, Confirm: ["different_company"] }]);
});

test("a sign-in that is given up is ended on the server too, also where the other company isn't wanted", async () => {
  connection = { ...connected, State: "NotConnected", CompanyName: null, ExpiresAt: null };
  start();
  await screen.findByText("Not connected");
  press("Connect...");
  fireEvent.click(await screen.findByRole("button", { name: "Cancel the connection" }));
  await waitFor(() => expect(bodies("POST /quickbooksonline/CancelSignIn")).toEqual([{ State: "s1" }]));
  expect(screen.queryByRole("link", { name: "Open Intuit's page" })).toBeNull();

  press("Connect...");
  await screen.findByRole("link", { name: "Open Intuit's page" });
  instead.set("POST /quickbooksonline/CompleteSignIn", [
    { code: "confirm_required", Reason: "different_company", CompanyName: "Other Dental" },
  ]);
  type(/^2\. The address/, "https://example.com/back?code=c1&state=s1&realmId=4620");
  press("Finish connecting");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(bodies("POST /quickbooksonline/CancelSignIn")).toHaveLength(2));
  expect(bodies("POST /quickbooksonline/CompleteSignIn")).toHaveLength(1);
});

test("Disconnect asks first, and says when Intuit didn't confirm it", async () => {
  start();
  await screen.findByText(/^Connected to/);
  press("Disconnect");
  const dialog = await screen.findByRole("dialog");
  expect(bodies("POST /quickbooksonline/Disconnect")).toHaveLength(0);
  fireEvent.click(within(dialog).getByRole("button", { name: "Disconnect" }));
  await screen.findByText(/Intuit did not confirm it/);
  await screen.findByText("Not connected");
});

test("where the server isn't set to talk to Intuit, the page says so and connects nothing", async () => {
  connection = { status: 409, code: "not_by_server" };
  start();
  await screen.findByText(/^Not known: the server isn't set/);
  expect(screen.getByRole("button", { name: "Connect..." }).getAttribute("aria-disabled")).toBe("true");
});
