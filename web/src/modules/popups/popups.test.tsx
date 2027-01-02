// SPDX-License-Identifier: AGPL-3.0-or-later
// The card over the page and the panel, against the made-up popups.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Quieted } from "../../app/automations/steps";
import { newer, savesMeanwhile } from "../../app/colleague";
import { Frame } from "../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { makePopups } from "./made-up/popups.mjs";

giveSizes();

/** What automations have said; how it comes and goes is tested with them. */
let quieted: readonly Quieted[] = [];
vi.mock(import("../../app/automations/useAutomations"), async (original) => ({
  ...(await original()),
  useQuieted: () => quieted,
}));
afterEach(() => {
  quieted = [];
});

const person = (PatNum: number, FName: string) => ({
  PatNum,
  Guarantor: 911,
  LName: "Demo",
  FName,
  MiddleI: "",
  Preferred: "",
  PatStatus: "Patient",
  Birthdate: "1979-03-14",
  Age: 47,
});
const people = [person(911, "Jay"), person(912, "Ines"), person(913, "Leo"), { ...person(920, "Eva"), Guarantor: 920 }];

function openAt(address: string, { has = [] as readonly string[], pref = "" } = {}) {
  cleanup();
  const made = makePopups({ today: "2027-01-12", people });
  const asked: { name: string; body: Record<string, unknown> | undefined; ifMatch: string | null }[] = [];
  const User = { UserNum: 1, UserName: "Fran Dummy" };
  const plain: Record<string, (body: { PatNums?: number[] }, query: URLSearchParams) => unknown> = {
    "GET /app/session": () => ({
      SessionId: "s1",
      CsrfToken: "c",
      User,
      EndsAt: "2030-01-01T00:00:00Z",
      IdleMinutes: 20,
      Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
      Version: "0",
    }),
    "GET /api/v1/auth/me": () => ({ User, Permissions: has.map((PermType) => ({ PermType })) }),
    "GET /api/v1/capabilities": () => ({ TimeZone: "America/Los_Angeles" }),
    "GET /api/v1/referencedata": (_body, query) => ({
      Items: (query.get("Lists") ?? "").split(",").map((Name) => ({
        Name,
        Version: "1",
        Rows:
          Name === "Userods"
            ? [User, { UserNum: 2, UserName: "Dr. Example" }, { UserNum: 5, UserName: "R. Muster" }]
            : Name === "Prefs"
              ? [{ PrefName: "PopupsDisableTimeSpan", ValueString: pref }]
              : Name === "Automations"
                ? [{ AutomationNum: 7, Autotrigger: "ApptComplete", MessageContent: "Give the made-up leaflet." }]
                : [],
      })),
      ServerDateTime: "2027-01-12T11:59:00-08:00",
    }),
    "POST /api/v1/patients/Search": ({ PatNums = [] }) => ({
      Items: people.filter((one) => PatNums.includes(one.PatNum)),
      HasMore: false,
      ServerDateTime: "2027-01-12T11:59:00-08:00",
    }),
    "GET /api/v1/patients/{}": () => ({ PatNum: 912, SuperFamily: null }),
  };
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener() {}
      close() {}
    },
  );
  vi.stubGlobal("fetch", async (to: string, how: { method?: string; headers?: HeadersInit; body?: string } = {}) => {
    const { method = "GET", body } = how;
    const { pathname, searchParams } = new URL(to, "http://localhost");
    const number = Number(/\/(\d+)(?=\/|$)/.exec(pathname)?.[1]) || undefined;
    const name = `${method} ${number ? pathname.replace(`/${number}`, "/{}") : pathname}`;
    const sent = body ? JSON.parse(body) : undefined;
    const ifMatch = new Headers(how.headers).get("If-Match");
    const say = (answer: unknown, status = 200) =>
      new Response(JSON.stringify(answer), { status, headers: { "Content-Type": "application/json" } });
    const own = plain[name];
    if (own) return say(own(sent ?? {}, searchParams));
    const route = made.routes[name];
    if (!route) return say({ type: "", title: `No ${name}`, status: 404, code: "operation_not_allowed" }, 404);
    asked.push({ name, body: sent, ifMatch });
    return say(route(1, sent ?? Object.fromEntries(searchParams), number, ifMatch));
  });
  window.history.replaceState(null, "", address);
  render(<Frame />);
  return { asked, last: (name: string) => asked.findLast((one) => one.name === name) };
}
const card = (name: RegExp) => screen.findByRole("dialog", { name });
/** With the times, as the window says them. */
const wrote = /Dr\. Example, 06\/14\/2026 \d+:\d\d [AP]M · changed 11\/03\/2026 \d+:\d\d [AP]M/;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

test("one after the other, until OK, and not again soon", async () => {
  openAt("/patients/912/chart");
  const first = await card(/^Popup for Ines Demo$/);
  expect(first.textContent).toMatch(/Needs a ride home after longer visits/);
  await waitFor(() => expect(first.textContent).toMatch(wrote));
  expect(within(first).getByText("1 more")).toBeTruthy();
  await expectNoAxeFaults();
  press("OK");
  const second = await card(/^Popup for the family of Jay Demo$/);
  fireEvent.click(within(second).getByRole("button", { name: "OK" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  // Leo has a note of his own; the family's stays away for a while.
  window.history.pushState(null, "", "/patients/913/chart");
  window.dispatchEvent(new PopStateEvent("popstate"));
  await card(/^Popup for Leo Demo$/);
  press("OK");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("disabling it", async () => {
  const { last } = openAt("/patients/912/chart");
  await card(/Ines/);
  press("Disable for");
  const forGood = await screen.findByRole("menuitem", { name: /^For good/ });
  expect(forGood.textContent).toMatch(/Popup Edit/);
  fireEvent.click(screen.getByRole("menuitem", { name: /^Another time/ }));
  press("Disable");
  expect(screen.getByText("Enter minutes between 1 and 1440.")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Minutes"), { target: { value: "30" } });
  press("Disable");
  await card(/family of Jay/);
  expect(last("PUT /api/v1/popups/{}")).toBeUndefined();

  const other = openAt("/patients/912/chart", { has: ["PopupEdit"] });
  await card(/Ines/);
  press("Disable for");
  fireEvent.click(await screen.findByRole("menuitem", { name: /^For good/ }));
  await screen.findByText(/^End the popup of .*Ines.* for good\?$/);
  press("Cancel");
  await card(/Ines/);
  expect(other.last("PUT /api/v1/popups/{}")).toBeUndefined();
  press("Disable for");
  fireEvent.click(await screen.findByRole("menuitem", { name: /^For good/ }));
  await screen.findByText(/for good\?$/);
  press("End it");
  await card(/family of Jay/);
  expect(other.last("PUT /api/v1/popups/{}")).toEqual({
    name: "PUT /api/v1/popups/{}",
    body: { DateTimeDisabled: expect.stringMatching(/^\d{4}-.*-0[78]:00$/) },
    ifMatch: expect.stringMatching(/^"/),
  });
  press("Undo");
  await waitFor(() => expect(other.last("PUT /api/v1/popups/{}")?.body).toEqual({ DateTimeDisabled: null }));
});

test("the panel: the family's, a new one, the audit trail", async () => {
  const { last } = openAt("/patients/920/chart", { has: ["PopupEdit"], pref: "1.00:00:00" });
  await screen.findByRole("heading", { level: 1 });
  press("More for this patient");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Popups" }));
  await screen.findByText("No popups in this family");
  press("New popup");
  await screen.findByLabelText("Text");
  press("Save");
  expect(screen.getByText("Please enter text first.")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Text"), { target: { value: "Bring the new insurance card." } });
  await expectNoAxeFaults();
  press("Save");
  await screen.findByText("Bring the new insurance card.");
  expect(last("POST /api/v1/popups")?.body).toMatchObject({
    PatNum: 920,
    PopupLevel: "Patient",
    // The practice lets them end after a day.
    DateTimeDisabled: expect.stringMatching(/^20/),
  });
  // Written just now, it doesn't come up at once.
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("changing and deleting one", async () => {
  const { last } = openAt("/patients/912/chart", { has: ["PopupEdit"] });
  await card(/Ines/);
  press("Edit");
  const text = await screen.findByLabelText("Text");
  // Who wrote it and when, and when its text was changed last.
  const form = text.closest("li") as HTMLElement;
  await within(form).findByText(wrote);
  press("Audit Trail");
  await screen.findByText("Needs a ride home.");
  fireEvent.change(text, { target: { value: "Needs a ride home, always." } });
  press("Save");
  await waitFor(() =>
    expect(last("PUT /api/v1/popups/{}")?.body).toEqual({ Description: "Needs a ride home, always." }),
  );
  await waitFor(() => expect(screen.queryByLabelText("Text")).toBeNull());
  // The one that came up says when; the one of Leo didn't.
  const lines = screen.getAllByRole("listitem").map((one) => one.textContent ?? "");
  expect(lines.find((one) => one.includes("Needs a ride home"))).toMatch(/last viewed \d+:\d\d [AP]M/);
  expect(lines.find((one) => one.includes("Afraid of the chair"))).not.toMatch(/last viewed/);
  press("Open the popup for Demo, Leo");
  await screen.findByLabelText("Text");
  press("Delete");
  const question = (await screen.findByText(/^Delete the popup of .*Leo/)).closest("dialog") as HTMLElement;
  fireEvent.click(within(question).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(last("PUT /api/v1/popups/{}")?.body).toEqual({ IsArchived: true }));
  await waitFor(() => expect(screen.queryByText(/Afraid of the chair/)).toBeNull());
  fireEvent.click(screen.getByLabelText("Show Deleted"));
  await screen.findByText(/Afraid of the chair/);
  // The choice of the sorting has it as a column too.
  expect(screen.getByText("Deleted", { ignore: "option" })).toBeTruthy();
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

test("what is typed in a popup goes only after a question: for another popup, and when the panel closes", async () => {
  openAt("/patients/912/chart", { has: ["PopupEdit"] });
  await card(/Ines/);
  press("Edit");
  const text = await screen.findByLabelText("Text");
  fireEvent.change(text, { target: { value: "Needs a ride home, always." } });
  press("Open the popup for Demo, Leo");
  const question = await screen.findByRole("dialog", { name: "Leave without saving?" });
  fireEvent.click(within(question).getByRole("button", { name: "Stay" }));
  expect(screen.getByLabelText("Text")).toHaveProperty("value", "Needs a ride home, always.");
  await asksBeforeClosing("Popups");
});

test("a new popup with nothing typed closes without a question", async () => {
  openAt("/patients/920/chart", { has: ["PopupEdit"] });
  await screen.findByRole("heading", { level: 1 });
  press("More for this patient");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Popups" }));
  await screen.findByText("No popups in this family");
  press("New popup");
  await screen.findByLabelText("Text");
  fireEvent.keyDown(document.body, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Popups" })).toBeNull());
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("sorted by a column, with what automations have said to the family", async () => {
  const at = Date.now();
  quieted = [
    { AutomationNum: 7, PatNum: 911, at },
    // Another family, and an automation that is gone.
    { AutomationNum: 7, PatNum: 920, at },
    { AutomationNum: 8, PatNum: 912, at },
  ];
  openAt("/patients/912/chart");
  await card(/Ines/);
  press("Edit");
  fireEvent.click(await screen.findByRole("button", { name: "Back" }));
  await screen.findByText("Give the made-up leaflet.");
  const list = screen.getByRole("list", { name: "Popups" });
  const lines = () => within(list).getAllByRole("listitem");
  const where = (text: string) => lines().findIndex((one) => one.textContent?.includes(text));
  // Two of the three are of no automation or of another family.
  expect(screen.getAllByText("Auto: ApptComplete")).toHaveLength(1);
  const line = lines()[where("made-up leaflet")] as HTMLElement;
  expect(line.textContent).toMatch(/Demo, Jay.*last viewed \d+:\d\d [AP]M/);
  expect(where("made-up leaflet")).toBe(lines().length - 2);
  expect(where("Moved to 12 Example Street")).toBe(lines().length - 1);
  const edit = within(line).getByRole("button", { name: /Open the automation's popup for Demo, Jay/ });
  expect(edit.getAttribute("aria-disabled")).toBe("true");
  // Without Show Deleted there is no such column.
  const sort = screen.getByLabelText("Sort");
  expect([...sort.querySelectorAll("option")].map((one) => one.textContent)).toEqual([
    "As they come up",
    "Patient",
    "Level",
    "Disabled",
    "Last Viewed",
    "Popup Message",
  ]);
  fireEvent.change(sort, { target: { value: "5" } });
  expect(where("Afraid of the chair")).toBe(0);
  fireEvent.click(screen.getByLabelText("Descending"));
  expect(where("Afraid of the chair")).toBe(lines().length - 1);
  await expectNoAxeFaults();
});

test("a popup that a colleague changes meanwhile isn't written over unseen", async () => {
  openAt("/patients/912/chart", { has: ["PopupEdit"] });
  await card(/Ines/);
  press("Edit");
  fireEvent.change(await screen.findByLabelText("Text"), { target: { value: "Mine" } });
  const sent = await savesMeanwhile({
    read: /^GET \/popups\/ByFamily$/,
    write: /^PUT \/popups\/\d+$/,
    change: (one) => ({
      ...one,
      Items: one.Items.map((row: object) => ({
        ...row,
        Description: "Theirs",
        PopupLevel: "SuperFamily",
        ETag: newer,
      })),
    }),
    seen: () => screen.getByText(/Stored now: Theirs/),
    save: () => press("Save"),
  });
  // Their level stays: nobody has touched it here.
  expect(sent).toEqual({ Description: "Mine" });
});
