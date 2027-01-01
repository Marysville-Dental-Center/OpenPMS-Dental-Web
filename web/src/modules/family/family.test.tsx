// SPDX-License-Identifier: AGPL-3.0-or-later
// The page as a person meets it, within the whole frame: reading, going to a member of the family and back, and what it says without an answer.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import { Frame } from "../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
// The frame loads it when it is needed; here it is there from the beginning, so that no test waits for it.
import "./pages/family";
import { familyOf, person, rowsOf } from "./testing";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });

const rows = rowsOf({
  prefs: {
    RecallTypeSpecialProphy: "1",
    ShowFeatureSuperfamilies: "1",
    ShowFeaturePatientClone: "1",
  },
  RecallTypes: [{ RecallTypeNum: 1, Description: "Prophy" }],
});
const members = [person(912, "Anna", { SSN: "xxxxx0001" }), person(913, "Ben")];
const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Front Desk" },
  EndsAt: "2027-03-10T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};

type Say = (status: number, body?: unknown) => Response;
/** What the module's own request answers. */
let module: (PatNum: number, say: Say) => Response;
let asked: { name: string; query: URLSearchParams }[] = [];
let granted: string[];

const family = (PatNum: number) =>
  familyOf(
    {
      PatNum,
      Recalls: [{ RecallNum: 1, PatNum: 912, RecallTypeNum: 1, DateDue: "2020-01-01", Note: "Prefers mornings" }],
    },
    members,
  );

async function serve(address: string, { method = "GET", body }: { method?: string; body?: string }) {
  const url = new URL(address, "http://x");
  const name = `${method} ${url.pathname}`;
  asked.push({ name, query: url.searchParams });
  const say: Say = (status, answer) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  if (name === "GET /app/session") return say(200, session);
  if (name === "GET /api/v1/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (name === "GET /api/v1/auth/me") return say(200, { Permissions: granted.map((PermType) => ({ PermType })) });
  if (name === "GET /api/v1/referencedata")
    return say(200, {
      Items: (url.searchParams.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: rows[Name as keyof typeof rows] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  if (name === "POST /api/v1/patients/Search") {
    const { PatNums, LName = "" } = JSON.parse(body ?? "{}");
    const Items = members
      .filter((one) =>
        PatNums ? PatNums.includes(one.PatNum) : one.LName?.toLowerCase().startsWith(LName.toLowerCase()),
      )
      .map((one) => ({ ...one, Guarantor: 912, Age: 40 }));
    return say(200, { Items, HasMore: false, ServerDateTime: new Date().toISOString() });
  }
  const PatNum = /familymodules\/(\d+)$/.exec(name)?.[1];
  return PatNum ? module(Number(PatNum), say) : say(204);
}

class Stream extends EventTarget {
  static last: Stream | undefined;
  constructor() {
    super();
    Stream.last = this;
  }
  close() {}
  say(name: string, data: unknown) {
    act(() => void this.dispatchEvent(new MessageEvent(name, { data: JSON.stringify(data) })));
  }
}

beforeEach(() => {
  asked = [];
  granted = ["FamilyModule", "PatientEdit"];
  module = (PatNum, say) => say(200, family(PatNum));
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
  setSession(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const open = (address: string) => {
  window.history.replaceState(null, "", address);
  render(<Frame />);
};
const list = (name: string) => screen.findByRole("grid", { name });
const problem = (status: number, code: string, more = {}) => ({
  type: "about:blank",
  title: "No",
  status,
  code,
  ...more,
});
const reads = () => asked.filter(({ name }) => name.includes("familymodules"));

test("axe finds nothing in the whole page", async () => {
  open("/patients/912/family");
  await list("Recall");
  await expectNoAxeFaults();
});

test("one selects a patient, reads, goes to a member of the family and back", async () => {
  open("/appointments/book");
  fireEvent.click(await screen.findByRole("button", { name: "Select Patient" }));
  const panel = await screen.findByRole("complementary", { name: "Select Patient" });
  fireEvent.change(within(panel).getByRole("searchbox"), { target: { value: "samp" } });
  fireEvent.doubleClick(await within(panel).findByRole("gridcell", { name: "Anna" }));
  fireEvent.click(await screen.findByRole("link", { name: /^Family/ }));

  const information = await list("Patient Information");
  expect(within(information).getByText("912")).toBeTruthy();
  expect(within(information).getByText("xxx-xx-0001")).toBeTruthy();
  expect(within(await list("Recall")).getByText("Prefers mornings")).toBeTruthy();
  expect(screen.getByText("This patient is in no super family.")).toBeTruthy();

  fireEvent.click(within(await list("Family Members")).getByRole("link", { name: "Sample, Ben" }));
  await waitFor(() => expect(window.location.pathname).toBe("/patients/913/family"));
  expect(within(await list("Patient Information")).getByText("913")).toBeTruthy();
  expect(await screen.findByText("No recalls.")).toBeTruthy();

  act(() => window.history.back());
  await waitFor(() => expect(window.location.pathname).toBe("/patients/912/family"));
  await waitFor(() => expect(screen.getByRole("link", { name: "Sample, Ben" })).toBeTruthy());
  // Nothing but reading, and no name in the address or the title.
  expect(asked.filter(({ name }) => !name.startsWith("GET") && !name.endsWith("/Search"))).toEqual([]);
  expect(window.location.href + document.title).not.toMatch(/sample|anna|ben/i);
});

test("the menu of a row selects by keyboard; what comes later says so, and what one may not do names the permission", async () => {
  granted = ["FamilyModule"];
  open("/patients/912/family");
  const grid = await list("Family Members");
  grid.focus();
  fireEvent.keyDown(grid, { key: "ArrowDown" });
  fireEvent.contextMenu(within(grid).getByRole("link", { name: "Sample, Ben" }));
  const menu = await screen.findByRole("menu");
  await expectNoAxeFaults();
  expect(within(menu).getByRole("menuitem", { name: /Set as guarantor/ }).textContent).toContain("Patient Edit");
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Select this patient" }));
  await waitFor(() => expect(window.location.pathname).toBe("/patients/913/family"));

  await list("Recall");
  const recalls = screen.getByRole("button", { name: "Open recalls" });
  expect(recalls.getAttribute("aria-disabled")).toBe("true");
  expect(recalls.parentElement?.textContent).toContain("Not here yet");
  fireEvent.click(screen.getByRole("button", { name: "More for the super family" }));
  const remove = within(await screen.findByRole("menu")).getByRole("menuitem", { name: /Remove from super family/ });
  expect(remove.textContent).toContain("in no super family");
});

test("a colleague's change of the family is read again by itself; another family's isn't", async () => {
  open("/patients/912/family");
  await list("Recall");
  const count = reads().length;
  Stream.last?.say("change", {
    EventNum: 9,
    Type: "patient.updated",
    PatNum: 5000,
    ServerDateTime: "2027-03-10T10:00:00Z",
  });
  await act(() => new Promise((done) => setTimeout(done, 50)));
  expect(reads()).toHaveLength(count);
  const before = module;
  module = (_, say) => say(200, { ...family(912), Recalls: [] });
  Stream.last?.say("change", {
    EventNum: 10,
    Type: "patient.updated",
    PatNum: 913,
    ServerDateTime: "2027-03-10T10:00:00Z",
  });
  expect(await screen.findByText("No recalls.")).toBeTruthy();
  module = before;
});

test("who was deleted meanwhile, who is archived, and a module one may not open (37, 38)", async () => {
  module = (_, say) => say(404, problem(404, "not_found"));
  open("/patients/912/family");
  expect(await screen.findByText("Selected patient has been deleted by another workstation.")).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1, name: "Family" })).toBeTruthy();
  await expectNoAxeFaults();
  cleanup();

  module = (_, say) => say(403, problem(403, "patient_archived"));
  open("/patients/912/family");
  expect(await screen.findByText(/"Archived Patient Select"/)).toBeTruthy();
  cleanup();

  module = (_, say) => say(403, problem(403, "not_granted", { Permissions: ["FamilyModule"] }));
  open("/patients/912/family");
  expect(await screen.findByText('You need the permission "Family Module".')).toBeTruthy();
});

test("without an answer it says so, tries again by itself, and keeps what is there (39)", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  let isAway = true;
  module = (PatNum, say) => (isAway ? say(503, problem(503, "api_unreachable")) : say(200, family(PatNum)));
  open("/patients/912/family");
  await waitFor(() => expect(reads()).toHaveLength(1));
  await act(() => vi.advanceTimersByTimeAsync(6_000));
  expect(await screen.findByText("The patient cannot be shown now.")).toBeTruthy();
  expect(screen.getByText(/Open PMS keeps trying/)).toBeTruthy();
  isAway = false;
  await act(() => vi.advanceTimersByTimeAsync(11_000));
  await list("Recall");

  isAway = true;
  Stream.last?.say("change", {
    EventNum: 11,
    Type: "patient.updated",
    PatNum: 912,
    ServerDateTime: "2027-03-10T10:00:00Z",
  });
  await act(() => vi.advanceTimersByTimeAsync(6_000));
  expect(await screen.findByText(/What you see may have changed since/)).toBeTruthy();
  expect(screen.getByRole("grid", { name: "Recall" })).toBeTruthy();
  isAway = false;
  await act(() => vi.advanceTimersByTimeAsync(11_000));
  await waitFor(() => expect(screen.queryByText(/What you see may have changed since/)).toBeNull());
});

test("an answer for the patient before that comes late isn't shown (40)", async () => {
  let late: ((answer: Response) => void) | undefined;
  const now = module;
  vi.stubGlobal("fetch", (address: string, how: object) =>
    address.includes("familymodules/912") ? new Promise<Response>((done) => (late = done)) : serve(address, how),
  );
  open("/patients/912/family");
  await waitFor(() => expect(late).toBeTruthy());
  act(() => {
    window.history.pushState(null, "", "/patients/913/family");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  const information = await list("Patient Information");
  expect(within(information).getByText("913")).toBeTruthy();
  const headers = { "Content-Type": "application/json" };
  late?.(now(912, (status, body) => new Response(JSON.stringify(body), { status, headers })));
  await act(() => new Promise((done) => setTimeout(done, 50)));
  expect(within(await list("Patient Information")).queryByText("912")).toBeNull();
});
