// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../api/client";
import { expectNoAxeFaults, giveSizes } from "../ui/testing";
import { useCount } from "./counts";
import { Frame } from "./Frame";
// Here it comes at once: in a browser it is there a moment after the first page.
import "./SelectPatientPanel";
import { useHear } from "./hear";
import { menu } from "./pages.data";
import { addressFor, isBuilt, placeOf } from "./places";
import { useWhose } from "./whose";

giveSizes();

const people = [
  { PatNum: 912, LName: "Sample", FName: "Anna", PatStatus: "Patient", Guarantor: 912, Age: 41 },
  { PatNum: 913, LName: "Sample", FName: "Ben", PatStatus: "Inactive", Guarantor: 912, Age: 12 },
  { PatNum: 914, LName: "Example", FName: "Carla", PatStatus: "Patient", Guarantor: 914, MayOpen: false },
];
const users = [
  { UserNum: 1, UserName: "Fran Dummy" },
  { UserNum: 2, UserName: "Dr. Example" },
];

/** A web server that knows only what these tests need. */
let signedIn: (typeof users)[number] | null = null;
let isAway = false;
/** Rows of the lists that a test gives. Without any the lists are refused, as everything that isn't here. */
let lists: Record<string, readonly object[]> | null = null;
const asked: { name: string; body: Record<string, unknown> | undefined; headers: Headers }[] = [];
const sessionOf = (user: (typeof users)[number]) => ({
  SessionId: `s${user.UserNum}`,
  CsrfToken: "secret",
  User: user,
  EndsAt: "2027-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
});
async function serve(
  address: string,
  { method = "GET", headers, body }: { method?: string; headers: Headers; body?: string },
) {
  const name = `${method} ${address}`;
  const sent = body ? JSON.parse(body) : undefined;
  asked.push({ name, body: sent, headers });
  if (isAway) throw new TypeError("Failed to fetch");
  const say = (status: number, answer?: unknown) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  if (name === "GET /app/signin") return say(200, { Ways: ["Trial"], IsNameTyped: false, Users: users });
  if (name === "POST /app/signin/trial") {
    signedIn = users.find((user) => user.UserNum === sent.UserNum) ?? null;
    return say(200, signedIn && sessionOf(signedIn));
  }
  if (!signedIn) return say(401, { type: "about:blank", title: "", status: 401, code: "not_signed_in" });
  if (name === "GET /app/session") return say(200, { ...sessionOf(signedIn), ReadingOnly: isReadingOnly });
  if (name === "POST /app/signout") {
    signedIn = null;
    return say(204);
  }
  if (name === "POST /api/v1/patients/Search") {
    const fits = people.filter((one) =>
      sent.PatNums
        ? sent.PatNums.includes(one.PatNum)
        : sent.LName
          ? one.LName.toLowerCase().startsWith(sent.LName.toLowerCase())
          : false,
    );
    return say(200, { Items: fits, HasMore: false, ServerDateTime: "2027-01-12T10:00:00Z" });
  }
  if (name === "GET /api/v1/auth/me") return say(200, { User: signedIn, Permissions: [{ PermType: "PatientEdit" }] });
  if (name === "GET /api/v1/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (lists && name.startsWith("GET /api/v1/referencedata?")) {
    const names = (new URL(address, "http://x").searchParams.get("Lists") ?? "").split(",");
    const Items = names.map((Name) => ({ Name, Version: "1", Rows: lists?.[Name] ?? [] }));
    return say(200, { Items, ServerDateTime: "2027-01-12T10:00:00Z" });
  }
  // No read is answered with nothing: what isn't here is refused, as the API does.
  return name.startsWith("GET ")
    ? say(404, { type: "about:blank", title: "", status: 404, code: "not_found" })
    : say(204);
}

class Stream extends EventTarget {
  static last: Stream | undefined;
  constructor(readonly url: string) {
    super();
    Stream.last = this;
  }
  close() {}
  say(name: string, data: unknown) {
    act(() => void this.dispatchEvent(new MessageEvent(name, { data: JSON.stringify(data) })));
  }
}

/** The practice has the web app for looking only. */
let isReadingOnly = false;

beforeEach(() => {
  signedIn = users[0] ?? null;
  isReadingOnly = false;
  isAway = false;
  lists = null;
  asked.length = 0;
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
  history.replaceState(null, "", "/patients/912/account");
});
afterEach(() => {
  cleanup();
  setSession(null);
  localStorage.clear();
  window.name = "";
  vi.unstubAllGlobals();
});

const key = (name: string, more = {}) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key: name, ...more });
const bar = () => screen.getByRole("region", { name: "Patient" });
const start = async () => {
  render(<Frame />);
  await screen.findByRole("heading", { level: 1, name: "Account" });
  await within(bar()).findByText("Sample, Anna");
};

test("a page says whose record it is, and its title only the number", async () => {
  await start();
  expect(bar().textContent).toContain("41 years · #912");
  expect(document.title).toBe("Account 912");
  expect(screen.getByRole("link", { name: "Account" }).getAttribute("aria-current")).toBe("page");
  await expectNoAxeFaults();
});

test("the patient stays from tab to tab, and is one click or key away on other pages", async () => {
  await start();
  fireEvent.click(screen.getByRole("link", { name: "Chart" }));
  await screen.findByRole("heading", { level: 1, name: "Chart" });
  expect(location.pathname).toBe("/patients/912/chart");
  key("3", { altKey: true });
  await screen.findByRole("heading", { level: 1, name: "Tasks" });
  expect(screen.queryByRole("region", { name: "Patient" })).toBeNull();
  await screen.findByRole("link", { name: /^Patients\s*Sample, Anna\s*· 41$/ });
  await expectNoAxeFaults();
  key("2", { altKey: true });
  await screen.findByRole("heading", { level: 1, name: "Chart" });
  expect(location.pathname).toBe("/patients/912/chart");
});

test("where the ways stand at the foot the selected patient has a line of their own, right after a search too", async () => {
  const list = { matches: true, addEventListener: () => {}, removeEventListener: () => {} };
  vi.stubGlobal("matchMedia", (query: string) => ({ ...list, matches: query.includes("max-width") }));
  window.history.replaceState(null, "", "/tasks");
  render(<Frame />);
  const line = within(await screen.findByRole("region", { name: "Selected patient" }));
  expect(line.queryByRole("button")).toBeNull();
  const search = async (words: string, name: RegExp) => {
    fireEvent.change(screen.getByRole("combobox", { name: /^Search/ }), { target: { value: words } });
    fireEvent.click(await screen.findByRole("option", { name }));
  };
  await search("Sample", /^Sample, Anna/);
  await line.findByText("Sample, Anna");
  line.getByText("41 years · #912");
  await search("Sample", /^Sample, Ben/);
  await line.findByText("Sample, Ben");
  expect(line.queryByText("Sample, Anna")).toBeNull();
  await expectNoAxeFaults(screen.getByRole("region", { name: "Selected patient" }));
  fireEvent.click(line.getByRole("button", { name: "Select Patient" }));
  await screen.findByRole("complementary", { name: "Select Patient" });
  // On the patient's own pages their header says it, and it stands there once.
  fireEvent.click(within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Patients" }));
  await within(await screen.findByRole("region", { name: "Patient" })).findByText("Sample, Ben");
  expect(screen.queryByRole("region", { name: "Selected patient" })).toBeNull();
});

test("Select Patient: typing, arrows and Enter; the module stays", async () => {
  await start();
  key("p", { ctrlKey: true });
  // The first time its code has to come.
  const field = await screen.findByRole("searchbox", {}, { timeout: 10_000 });
  const panel = screen.getByRole("complementary", { name: "Select Patient" });
  fireEvent.change(field, { target: { value: "samp" } });
  await within(panel).findByText("2 found");
  await expectNoAxeFaults();
  key("ArrowDown");
  key("Enter");
  await within(bar()).findByText("Sample, Ben");
  expect(bar().textContent).toContain("Inactive");
  expect(location.pathname).toBe("/patients/913/account");
  expect(screen.queryByRole("complementary")).toBeNull();
});

test("Enter never opens somebody from a list that is older than what is typed", async () => {
  await start();
  key("p", { ctrlKey: true });
  const panel = await screen.findByRole("complementary", { name: "Select Patient" });
  const field = await within(panel).findByRole("searchbox");
  fireEvent.change(field, { target: { value: "samp" } });
  await within(panel).findByText("2 found");
  fireEvent.change(field, { target: { value: "sampl" } });
  key("Enter");
  await within(panel).findByText("2 found");
  // Two fit, so it waits for a second Enter.
  expect(location.pathname).toBe("/patients/912/account");
});

test("a patient of a clinic without the right can't be chosen, and the page says why", async () => {
  await start();
  key("p", { ctrlKey: true });
  const panel = await screen.findByRole("complementary", { name: "Select Patient" });
  fireEvent.change(await within(panel).findByRole("searchbox"), { target: { value: "exam" } });
  await within(panel).findByText(/you are not authorized for/);
  key("Enter");
  expect(location.pathname).toBe("/patients/912/account");
});

test("somebody who isn't found is added with what was typed, and nothing of it is in the address", async () => {
  await start();
  key("p", { ctrlKey: true });
  const panel = await screen.findByRole("complementary", { name: "Select Patient" });
  fireEvent.change(await within(panel).findByRole("searchbox"), { target: { value: "trial, mona" } });
  const add = within(panel).getByRole("button", { name: "Add Pt" });
  await waitFor(() => expect(add.getAttribute("aria-disabled")).toBeNull());
  await act(async () => void fireEvent.click(add));
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Select Patient" })).toBeNull());
  expect(location.href).not.toMatch(/mona/i);
});

test("nobody is added by hand where another program sends the patients, in Select Patient and under New", async () => {
  const works = (PropertyValue: string) => ({
    Programs: [{ ProgramNum: 4, ProgName: "eClinicalWorks", Enabled: true }],
    ProgramProperties: [{ ProgramNum: 4, PropertyDesc: "eClinicalWorksMode", PropertyValue }],
  });
  const hl7 = (ShowDemographics: string, InternalType = "HL7v2_6") => ({
    HL7Defs: [{ HL7DefNum: 1, IsEnabled: true, InternalType, ShowDemographics }],
  });
  const why = "Patients come from the other program.";
  for (const [given, isHeld] of [
    [works("0"), true],
    [works("1"), false],
    [works("2"), true],
    [hl7("Show"), true],
    [hl7("ChangeAndAdd"), false],
    [hl7("Show", "MedLabv2_3"), false],
    // With a definition that lets one add, the mode of the other program doesn't count.
    [{ ...works("2"), ...hl7("ChangeAndAdd") }, false],
  ] as const) {
    cleanup();
    lists = given;
    await start();
    await waitFor(() => expect(asked.some(({ name }) => /referencedata.*HL7Defs/.test(name))).toBe(true));
    key("p", { ctrlKey: true });
    const panel = await screen.findByRole("complementary", { name: "Select Patient" });
    const off = isHeld ? "true" : null;
    for (const name of ["Add Pt", "Add Many"])
      await waitFor(() =>
        expect(within(panel).getByRole("button", { name }).getAttribute("aria-disabled"), name).toBe(off),
      );
    expect(within(panel).queryAllByText(why)).toHaveLength(isHeld ? 2 : 0);
    fireEvent.click(screen.getByRole("button", { name: /^New/ }));
    const entry = await screen.findByRole("menuitem", { name: /^New patient/ });
    expect(entry.getAttribute("aria-disabled")).toBe(off);
    if (isHeld) expect(entry.textContent).toContain(why);
  }
});

test("a number after /patients/ opens the patient, and a word that is no page says so", async () => {
  history.replaceState(null, "", "/patients/912");
  render(<Frame />);
  await within(await screen.findByRole("region", { name: "Patient" })).findByText("Sample, Anna");
  expect(location.pathname).toBe("/patients/912/overview");
  cleanup();
  history.replaceState(null, "", "/patients/no-such-word");
  render(<Frame />);
  await screen.findByRole("heading", { level: 1, name: "There is no such page" });
});

test("the search finds a page by its old name", async () => {
  await start();
  key("k", { ctrlKey: true });
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "requirements needed" } });
  const [first] = await screen.findAllByRole("option");
  expect(first?.textContent).toContain("Main menu > Setup > Advanced Setup > Requirements Needed");
  await expectNoAxeFaults();
  key("Enter");
  await waitFor(() => expect(location.pathname).toBe("/school"));
});

test("a page that isn't built yet says where it is in the Windows app", async () => {
  // Any one of those that are still to come: each has its turn.
  const [path = "", id = ""] =
    menu.find(([way = "", one = ""]) => way.startsWith("Setup > ") && !isBuilt(one) && addressFor(one)) ?? [];
  const place = placeOf(id);
  if (!place) return;
  history.replaceState(null, "", addressFor(id));
  render(<Frame />);
  await screen.findByText(`Main menu > ${path}`);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(place.title);
  await expectNoAxeFaults();
});

test("the old menus Setup, Lists and Tools are one page with a search, which says what is no longer needed", async () => {
  await start();
  fireEvent.click(screen.getByRole("link", { name: "Setup" }));
  const find = await screen.findByRole("searchbox", { name: "Find a setting" });
  fireEvent.change(find, { target: { value: "merge p" } });
  const names = within(screen.getByRole("main"))
    .getAllByRole("link")
    .map((link) => link.textContent);
  expect(names).toEqual(expect.arrayContaining(["Merge Patients", "Merge Providers"]));
  fireEvent.change(find, { target: { value: "zoom" } });
  expect(screen.getByText(/the browser zooms/)).toBeTruthy();
});

test("locking covers the page and ends the session; the same person finds everything as it was", async () => {
  await start();
  key("p", { ctrlKey: true });
  const field = await within(await screen.findByRole("complementary")).findByRole("searchbox");
  fireEvent.change(field, { target: { value: "half a na" } });
  key("l", { ctrlKey: true, altKey: true });
  const cover = await screen.findByRole("dialog", { name: "Sign in" });
  expect(within(cover).getByText("Locked.")).toBeTruthy();
  expect(field.closest("[hidden]")).not.toBeNull();
  await waitFor(() => expect(asked.some(({ name }) => name === "POST /app/signout")).toBe(true));
  fireEvent.click(await within(cover).findByRole("button", { name: "Fran Dummy" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(field.closest("[hidden]")).toBeNull();
  expect((field as HTMLInputElement).value).toBe("half a na");
});

test("the cover comes at once, also when the server can't be told that it is locked, and it stays until somebody signs in", async () => {
  await start();
  const before = globalThis.fetch;
  let isAway = true;
  vi.stubGlobal("fetch", (address: string, given: RequestInit) =>
    isAway && address === "/app/signout" ? Promise.reject(new TypeError("no line")) : before(address, given),
  );
  key("l", { ctrlKey: true, altKey: true });
  const cover = await screen.findByRole("dialog", { name: "Sign in" });
  await within(cover).findByText(/This page is covered, but the server could not be told/);
  expect(screen.queryByRole("main", { name: "" })?.closest("dialog")).toBe(cover);
  expect(within(cover).queryByRole("button", { name: /Go on as/ })).toBeNull();
  isAway = false;
  fireEvent.click(await within(cover).findByRole("button", { name: "Fran Dummy" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("another person begins with a clean page", async () => {
  await start();
  key("p", { ctrlKey: true });
  await screen.findByRole("complementary");
  key("l", { ctrlKey: true, altKey: true });
  const cover = await screen.findByRole("dialog", { name: "Sign in" });
  fireEvent.click(await within(cover).findByRole("button", { name: "Dr. Example" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.queryByRole("complementary")).toBeNull();
  await screen.findByRole("button", { name: "Dr. Example" });
});

test("the end of the session is announced and explained", async () => {
  await start();
  Stream.last?.say("session", { Is: "Ending", Seconds: 60 });
  fireEvent.click(screen.getByRole("button", { name: "Stay signed in" }));
  expect(asked.some(({ name }) => name === "POST /app/active")).toBe(true);
  signedIn = null;
  Stream.last?.say("session", { Is: "Ended", EndedReason: "Idle" });
  expect(await screen.findByText(/nobody used this page for a while/)).toBeTruthy();
});

test("a colleague's change of the patient shows by itself; that of another patient asks for nothing", async () => {
  await start();
  const searches = () => asked.filter(({ name }) => name.endsWith("/patients/Search"));
  Stream.last?.say("position", { Series: "a", EventNum: 1 });
  await waitFor(() => expect(searches()).toHaveLength(2));
  Stream.last?.say("change", { EventNum: 2, Type: "patient.updated", PatNum: 555, ServerDateTime: "" });
  Stream.last?.say("change", { EventNum: 3, Type: "patient.updated", PatNum: 912, ServerDateTime: "" });
  await waitFor(() => expect(searches()).toHaveLength(3));
  expect(searches().at(-1)?.headers.get("Openpms-Background")).toBe("true");
});

test("a web server that only reads says so above the page", async () => {
  await start();
  expect(screen.queryByText(/^Looking only/)).toBeNull();
  cleanup();
  setSession(null);
  isReadingOnly = true;
  await start();
  expect(screen.getByText(/^Looking only: nothing can be saved here/)).toBeTruthy();
  await expectNoAxeFaults(document.body);
});

test("without the server the page says so and tries again", async () => {
  isAway = true;
  render(<Frame />);
  const retry = await screen.findByRole("button", { name: "Retry" });
  expect(screen.getByRole("alert").textContent).toContain("Open PMS can't reach its server");
  await expectNoAxeFaults();
  isAway = false;
  fireEvent.click(retry);
  await screen.findByRole("heading", { level: 1, name: "Account" });
});

test("nothing about anybody is kept in the browser or stands in an address or title", async () => {
  await start();
  key("p", { ctrlKey: true });
  const panel = await screen.findByRole("complementary", { name: "Select Patient" });
  fireEvent.change(await within(panel).findByRole("searchbox"), { target: { value: "samp" } });
  await within(panel).findByText("2 found");
  expect(localStorage.length + sessionStorage.length).toBe(0);
  expect(asked.every(({ name }) => !/samp/i.test(name))).toBe(true);
  expect(`${location.href} ${document.title} ${window.name}`).not.toMatch(/samp/i);
});

function Hears({ onHear }: { onHear: (type: string) => void }) {
  useHear(["task.popup", "crm.*"], ({ Type }) => onHear(Type));
  useCount("tasks", 4);
  return null;
}

test("an event that is more than a change is heard, and a number stands beside its way in the header", async () => {
  await start();
  const heard: string[] = [];
  const { unmount } = render(<Hears onHear={(type) => heard.push(type)} />);
  await screen.findByRole("link", { name: /^Tasks\s*4$/ });
  await expectNoAxeFaults();
  Stream.last?.say("position", { Series: "a", EventNum: 1 });
  for (const [index, Type] of ["task.popup", "task.updated", "crm.message.created"].entries())
    Stream.last?.say("change", { EventNum: 2 + index, Type, ServerDateTime: "" });
  expect(heard).toEqual(["task.popup", "crm.message.created"]);
  unmount();
  await screen.findByRole("link", { name: "Tasks" });
});

function Belongs() {
  useWhose(913, "images");
  return null;
}

test("a page whose address names no patient can say whose it is", async () => {
  history.replaceState(null, "", "/no/such/page");
  render(<Frame />);
  await screen.findByRole("heading", { level: 1, name: "There is no such page" });
  expect(screen.queryByRole("region", { name: "Patient" })).toBeNull();
  const { unmount } = render(<Belongs />);
  await within(await screen.findByRole("region", { name: "Patient" })).findByText("Sample, Ben");
  expect(screen.getByRole("link", { name: "Imaging" }).getAttribute("aria-current")).toBe("page");
  unmount();
  await waitFor(() => expect(screen.queryByRole("region", { name: "Patient" })).toBeNull());
});
