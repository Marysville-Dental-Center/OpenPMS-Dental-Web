// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import { Frame } from "../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import type { ChartView } from "./lists";
import type { Chart } from "./rows";
import { codes, makeChart, makeReference, other, PatNum, procedure } from "./testing";

giveSizes();

const view = (ChartViewNum: number, Description: string, more: Partial<ChartView> = {}): ChartView => ({
  ChartViewNum,
  Description,
  ItemOrder: ChartViewNum,
  ProcStatuses: ["All"],
  ObjectTypes: ["All"],
  ShowProcNotes: true,
  IsAudit: false,
  SelectedTeethOnly: false,
  DatesShowing: "All",
  IsTpCharting: true,
  ...more,
});
const ChartViews = [view(41, "All of it"), view(42, "Planned", { ProcStatuses: ["TP"], ObjectTypes: [] })];

const note = { ProcNoteNum: 1, EntryDateTime: "2026-05-04T10:00:00", UserNum: 2, Note: "Shade A2" };
const done = procedure(codes.filling, "C", { ToothNum: "3", Surf: "MO", Notes: [note] });
const planned = procedure(codes.crown, "TP", { ToothNum: "14" });
const group = procedure(codes.group, "EC", {
  GroupProcNums: [done.ObjectNum],
  Notes: [{ ...note, Note: "One visit" }],
});
const call = other("Commlog", { Note: "Called back", Commlog: { CommType: 422, CommSource: "User" } });
const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Front Desk" },
  EndsAt: "2027-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "MADE-UP", IsShared: false, HasHelper: false },
  Version: "0",
};

type Answers = (
  query: URLSearchParams,
  number: number,
) => Chart | { status: number; code: string; Permissions?: string[] };
let chart: Answers;
let health: object | undefined;
let stream: EventTarget | undefined;
const asked: { method: string; path: string; query: URLSearchParams; isBackground: boolean }[] = [];
// The header reads the alerts by themselves.
const charts = () =>
  asked.filter(({ path }) => path.startsWith("/api/v1/chartmodules/") && !path.endsWith("/HealthHistory"));

async function serve(address: string, { method = "GET", headers }: { method?: string; headers: Headers }) {
  const { pathname: path, searchParams: query } = new URL(address, "http://localhost");
  asked.push({ method, path, query, isBackground: headers.has("Openpms-Background") });
  const say = (status: number, answer?: unknown) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  if (path === "/app/session") return say(200, session);
  if (path === "/api/v1/referencedata") return say(200, makeReference({ ChartViews }));
  if (path === "/api/v1/patients/Search") return say(200, { Items: [], HasMore: false, ServerDateTime: "" });
  if (path === "/api/v1/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (path === "/api/v1/auth/me")
    return say(200, { UserNum: 1, UserName: "Front Desk", Permissions: [{ PermType: "ChartModule" }] });
  if (path.endsWith("/HealthHistory")) return health ? say(200, health) : say(204);
  const number = /chartmodules\/(\d+)/.exec(path)?.[1];
  if (!number) return say(204);
  const answer = chart(query, Number(number));
  return "status" in answer
    ? say(answer.status, { type: "about:blank", title: "Refused", ...answer })
    : say(200, answer);
}

beforeEach(() => {
  asked.length = 0;
  health = undefined;
  chart = () => makeChart({ ProgressNotes: [done, planned, group, call] });
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      constructor() {
        super();
        stream = this;
      }
      close() {}
    },
  );
  history.replaceState(null, "", `/patients/${PatNum}/chart`);
});
afterEach(() => {
  cleanup();
  setSession(null);
  localStorage.clear();
  vi.unstubAllGlobals();
});

const list = () => screen.getByRole("treegrid", { name: "Progress Notes" });
const words = () =>
  within(list())
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.textContent ?? "");
const start = async () => {
  render(<Frame />);
  await screen.findByRole("treegrid", { name: "Progress Notes" });
};
const key = (name: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key: name });

test("opening is asked once, for what shows, and nothing is sent that writes", async () => {
  await start();
  expect(words()).toHaveLength(4);
  expect(charts()).toHaveLength(1);
  expect(charts()[0]?.isBackground).toBe(false);
  expect(charts()[0]?.query.get("Parts")).not.toMatch(/TreatPlans|Images/);
  expect(asked.every(({ method, path }) => method === "GET" || path === "/api/v1/patients/Search")).toBe(true);
  expect(document.title).toBe(`Chart ${PatNum}`);
  await expectNoAxeFaults();
});

test("a chart view by its key, and a box changed by hand", async () => {
  await start();
  key("F2");
  await waitFor(() => expect(words()).toHaveLength(1));
  expect(words()[0]).toContain("Treatment 2");
  expect(location.search).toBe("?view=42");
  fireEvent.click(screen.getByRole("button", { name: "Boxes" }));
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Completed" }));
  await waitFor(() => expect(words()).toHaveLength(2));
  expect(screen.getByText("Custom View")).toBeTruthy();
  key("F1");
  await waitFor(() => expect(words()).toHaveLength(4));
  expect(screen.queryByText("Custom View")).toBeNull();
});

test("the search waits a moment and looks into the notes", async () => {
  await start();
  fireEvent.change(screen.getByRole("searchbox", { name: "Search the progress notes" }), {
    target: { value: "a2 mo" },
  });
  await waitFor(() => expect(words()).toHaveLength(1), { timeout: 2000 });
  expect(words()[0]).toContain("Shade A2");
  expect(screen.getByText(/1 found/)).toBeTruthy();
  expect(location.search).toBe("");
});

/** One that leads nowhere any more: it is only looked at. */
const goneOf = (Note: string) =>
  ({
    ...other("Sheet", { Note, Sheet: { Description: "Made-up form", IsDeleted: true } as never }),
    ObjectNum: 77,
  }) as const;

test("a group note marks its procedures, and a double click opens a row", async () => {
  const answer = chart;
  chart = (query, number) => {
    const before = answer(query, number) as ReturnType<typeof makeChart>;
    return { ...before, ProgressNotes: [...(before.ProgressNotes ?? []), goneOf("Called about it")] };
  };
  await start();
  list().focus();
  const row = within(list()).getByText("Group Note");
  fireEvent.pointerDown(row, { pointerType: "mouse", button: 0 });
  expect(screen.getByText("2 selected")).toBeTruthy();
  fireEvent.doubleClick(within(list()).getByText(/Called about it/));
  const panel = await screen.findByRole("complementary", { name: "Sheet" });
  expect(panel.textContent).toContain("Called about it");
  await expectNoAxeFaults();
  key("Escape");
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
});

test("older entries come behind the first answer, as no second opening", async () => {
  const old = other("Commlog", {
    Date: "2010-01-04",
    Note: "Long ago",
    Commlog: { CommType: 422, CommSource: "User" },
  });
  chart = (query) =>
    query.get("NotesBefore") === "2020-01-01"
      ? makeChart({ ProgressNotes: [old], NotesNext: null })
      : makeChart({ ProgressNotes: [done], NotesNext: "2020-01-01" });
  await start();
  await waitFor(() => expect(words()).toHaveLength(2));
  expect(words()[0]).toContain("Long ago");
  expect(charts().map(({ isBackground }) => isBackground)).toEqual([false, true]);
});

test("the treatment plans are read when they are shown", async () => {
  const TreatPlans = [
    {
      TreatPlanNum: 1,
      TPStatus: "Active" as const,
      Heading: "First way",
      Note: "",
      Rows: [{ ProcNum: planned.ObjectNum, Priority: 401 }],
    },
  ];
  chart = (query) =>
    makeChart({ ProgressNotes: [done, planned], ...(query.get("Parts")?.includes("TreatPlans") && { TreatPlans }) });
  await start();
  fireEvent.click(screen.getByRole("radio", { name: /^Treatment Plans/ }));
  const plan = await screen.findByRole("grid", { name: "Procedures of the marked treatment plans" });
  expect(within(plan).getAllByRole("row")).toHaveLength(2);
  expect(charts().map(({ isBackground }) => isBackground)).toEqual([false, true]);
  await expectNoAxeFaults();
});

test("who may not see the Chart is told which permission it takes", async () => {
  chart = () => ({ status: 403, code: "not_granted", Permissions: ["ChartModule"] });
  render(<Frame />);
  expect((await screen.findByRole("alert")).textContent).toContain('"Chart Module"');
  cleanup();
  chart = () => ({ status: 403, code: "patient_archived", Permissions: ["ArchivedPatientSelect"] });
  render(<Frame />);
  expect((await screen.findByRole("alert")).textContent).toContain("This patient is archived");
});

test("nothing of one patient is left for the next, but the view is", async () => {
  await start();
  key("F2");
  // The view goes into the address a moment later.
  await waitFor(() => expect(location.search).not.toBe(""));
  fireEvent.change(screen.getByRole("searchbox", { name: "Search the progress notes" }), { target: { value: "xyz" } });
  const another = procedure(codes.crown, "TP", {}, { Note: "" });
  chart = (_, number) => ({ ...makeChart({ ProgressNotes: [another, done] }), PatNum: number });
  history.pushState(null, "", "/patients/913/chart");
  fireEvent.popState(window);
  await waitFor(() => expect(charts().at(-1)?.path).toBe("/api/v1/chartmodules/913"));
  await waitFor(() => expect(words()).toHaveLength(1));
  expect((screen.getByRole("searchbox", { name: "Search the progress notes" }) as HTMLInputElement).value).toBe("");
});

test("what a colleague changes shows in the list and in the open panel, and the cursor stays where it is", async () => {
  chart = () => makeChart({ ProgressNotes: [goneOf("Shade A2"), planned] });
  await start();
  fireEvent.doubleClick(within(list()).getByText(/Shade A2/));
  const panel = await screen.findByRole("complementary", { name: "Sheet" });
  const field = screen.getByRole("searchbox", { name: "Search the progress notes" });
  field.focus();
  chart = () => makeChart({ ProgressNotes: [goneOf("Shade A3"), planned] });
  const change = { EventNum: 7, Type: "sheet.updated", PatNum, ServerDateTime: "2027-01-12T09:00:00" };
  act(() => void stream?.dispatchEvent(new MessageEvent("change", { data: JSON.stringify(change) })));
  await waitFor(() => expect(panel.textContent).toContain("Shade A3"));
  expect(words().join()).toContain("Shade A3");
  expect(charts().at(-1)?.isBackground).toBe(true);
  expect(document.activeElement).toBe(field);
});

test("who leaves the Chart and comes back opens it again; the older rows and another part never do", async () => {
  const old = other("Commlog", {
    Date: "2010-01-04",
    Note: "Long ago",
    Commlog: { CommType: 422, CommSource: "User" },
  });
  chart = (query) =>
    query.has("NotesBefore")
      ? makeChart({ ProgressNotes: [old], NotesNext: null })
      : makeChart({ ProgressNotes: [done], NotesNext: "2020-01-01", TreatPlans: [] });
  const openings = () => charts().filter(({ isBackground }) => !isBackground);
  await start();
  await waitFor(() => expect(words()).toHaveLength(2));
  expect(openings()).toHaveLength(1);
  fireEvent.click(screen.getByRole("link", { name: "Account" }));
  await screen.findByRole("heading", { level: 1, name: "Account" });
  fireEvent.click(screen.getByRole("link", { name: "Chart" }));
  await screen.findByRole("treegrid", { name: "Progress Notes" });
  await waitFor(() => expect(openings()).toHaveLength(2));
  await waitFor(() => expect(words()).toHaveLength(2));
  expect(openings().every(({ query }) => !query.has("NotesBefore"))).toBe(true);

  fireEvent.click(screen.getByRole("radio", { name: /^Treatment Plans/ }));
  await waitFor(() => expect(charts().some(({ query }) => query.get("Parts")?.includes("TreatPlans"))).toBe(true));
  await screen.findByRole("grid", { name: "Treatment Plans" });
  expect(openings()).toHaveLength(2);
});

test("on the Chart each alert's words stand in the patient's header, and never a number in their place", async () => {
  const MedUrgNote = "Made-up alert that must not be overlooked";
  const Allergies = [
    { Allergy: { AllergyNum: 1, Reaction: "Swelling", StatusIsActive: true }, AllergyDef: { Description: "Pollen" } },
    { Allergy: { AllergyNum: 2, Reaction: "", StatusIsActive: true }, AllergyDef: { Description: "Kiwi" } },
  ];
  health = { PatNum, Premed: true, MedUrgNote, Medical: "", Allergies, Problems: [], Medications: [] };
  const words = () =>
    [...document.querySelectorAll("section[aria-label=Patient] [data-alert] strong")].map((one) => one.textContent);
  const all = ["Premedicate", MedUrgNote, "Pollen (Swelling), Kiwi"];
  await start();
  await waitFor(() => expect(words()).toEqual(all));
  cleanup();
  // A box in which nothing has room.
  const height = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(10_000);
  const width = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(10_000);
  await start();
  await waitFor(() => expect(words()).toEqual(all));
  expect(screen.queryByRole("button", { name: /^\d+ alerts?$/ })).toBeNull();
  height.mockRestore();
  width.mockRestore();
});
