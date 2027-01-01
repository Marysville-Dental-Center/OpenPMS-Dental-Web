// SPDX-License-Identifier: AGPL-3.0-or-later
// Graphic Reports: the tabs with their graphs, looking closer, and arranging them.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { savesMeanwhile } from "../../../app/colleague";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { graphReports, ownTabs, runGraph } from "../made-up/graphs.mjs";
import { type Answers, type Asked, refuse, serve } from "../testing";

giveSizes();

let asked: Asked[];
let answers: Answers;
let granted: string[];
const today = "2027-01-12";
const sent = (name: string) => asked.filter((one) => one.name === name).map(({ body }) => body);
const runs = (name: string) => sent(`POST /reports/Graph.${name}/Run`);
const group = "/dashboardlayouts/Groups/Default";

beforeEach(() => {
  cleanup();
  vi.restoreAllMocks();
  granted = ["GraphicalReports", "GraphicalReportSetup", "ReportProdIncAllProviders"];
  answers = { [`GET ${group}`]: () => ({ Items: [] }), [`PUT ${group}`]: (body) => body };
  for (const report of graphReports) answers[`POST /reports/${report}/Run`] = (body) => runGraph(report, body, today);
});

const start = async (address = "/reports/graphs") => {
  asked = serve(
    () => granted.map((PermType) => ({ PermType })),
    () => answers,
    {
      Prefs: [
        { PrefName: "EasyNoClinics", ValueString: "1" },
        { PrefName: "PracticeTitle", ValueString: "Example Dental" },
      ],
      Providers: [
        { ProvNum: 1, Abbr: "EX", ItemOrder: 0, ProvColor: -1 },
        { ProvNum: 2, Abbr: "SA", ItemOrder: 1, ProvColor: -16744448 },
        { ProvNum: 3, Abbr: "TE", ItemOrder: 2, ProvColor: 0 },
      ],
    },
  );
  history.replaceState(null, "", address);
  render(<Frame />);
  await screen.findByRole("heading", { level: 1, name: "Graphic Reports" });
  await screen.findByRole("navigation", { name: "Tabs of graphs" });
};
const card = (name: string) => screen.findByRole("region", { name });
const drawing = async (name: string) => within(await card(name)).findByRole("img");
const press = (name: string, area: HTMLElement = document.body) =>
  fireEvent.click(within(area).getByRole("button", { name }));
/** Opens the menu of a graph and chooses in it. */
const choose = async (graph: string, entry: string | RegExp) => {
  press(`What can be done with ${graph}`);
  fireEvent.click(await screen.findByRole("menuitem", { name: entry }));
};
const pick = (area: HTMLElement, name: string, words: string) => {
  const list = within(area).getByLabelText<HTMLSelectElement>(name);
  fireEvent.change(list, { target: { value: within(list).getByText<HTMLOptionElement>(words).value } });
};

test("a practice without tabs of its own has the usual ones; each report is asked once for all its graphs", async () => {
  await start();
  const production = await drawing("Production - Last 12 Months");
  expect(production.getAttribute("aria-label")).toMatch(
    /^Production - Last 12 Months: Jan 2026 to Dec 2026, at the end \$/,
  );
  await drawing("Broken Appointments - Last 12 Months");
  await drawing("Accounts Receivable - Last 12 Months");
  expect(screen.getAllByRole("link", { name: /Defaults$/ }).map(({ textContent }) => textContent)).toEqual([
    "Practice Defaults",
    "Provider Defaults",
  ]);
  expect(runs("CompletedProcs")).toEqual([{ DateFrom: "2026-01-01", DateTo: today, Wait: 2 }]);
  await expectNoAxeFaults();

  press("Refresh Data");
  await waitFor(() => expect(runs("CompletedProcs")).toHaveLength(2));
});

test("a graph as a table, its legend, and another tab at its address", async () => {
  await start("/reports/graphs?tab=2");
  const income = await card("Income - Last 12 Months");
  await within(income).findByRole("img");
  const legend = within(income).getAllByRole("button", { pressed: true });
  expect(legend.map(({ textContent }) => textContent).toSorted()).toEqual(["EX", "SA", "TE"]);
  press("SA", income);
  expect(within(income).getByRole("button", { name: "SA" }).getAttribute("aria-pressed")).toBe("false");
  await choose("Income - Last 12 Months", "Show as a Table");
  const table = within(income).getByRole("table");
  const heads = within(table).getAllByRole("columnheader");
  expect(heads.map(({ textContent }) => textContent)).not.toContain("SA");
  expect(within(table).getAllByRole("row")).toHaveLength(13);
  await expectNoAxeFaults();
});

test("one points at a day and reads all values", async () => {
  await start("/reports/graphs?tab=2");
  const income = await drawing("Income - Last 12 Months");
  fireEvent.pointerMove(income, { clientX: 60 });
  const told = income.nextElementSibling;
  expect(told?.textContent).toMatch(/^Jan 2026\$/);
  expect(told?.querySelectorAll("b")).toHaveLength(3);
  fireEvent.pointerLeave(income);
  expect(income.nextElementSibling).toBeNull();
});

test("without the right for all providers nothing is asked about accounts receivable", async () => {
  granted = ["GraphicalReports"];
  await start();
  await drawing("Production - Last 12 Months");
  expect(screen.getByText(/one sum for the whole practice/)).toBeTruthy();
  expect(screen.getByText("Only your own provider's numbers")).toBeTruthy();
  expect(runs("AccountsReceivable")).toEqual([]);
  press("Setup");
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
});

test("who works for some clinics alone isn't asked about the whole practice either", async () => {
  answers["GET /auth/me"] = () => ({
    User: { UserNum: 1, UserName: "Front Desk" },
    Permissions: granted.map((PermType) => ({ PermType })),
    Clinics: { Enabled: true, IsRestricted: true, ClinicNums: [1] },
  });
  await start();
  await drawing("Production - Last 12 Months");
  expect(screen.getByText(/one sum for the whole practice/)).toBeTruthy();
  expect(runs("AccountsReceivable")).toEqual([]);
});

test("a report that fails leaves the other graphs, and can be asked again", async () => {
  answers["POST /reports/Graph.NewPatients/Run"] = () => refuse(403, "clinic_restricted");
  await start();
  await drawing("Production - Last 12 Months");
  const broken = await card("New Patients - Last 12 Months");
  const again = await within(broken).findByRole("button", { name: /again|retry/i });
  answers["POST /reports/Graph.NewPatients/Run"] = (body) => runGraph("Graph.NewPatients", body, today);
  fireEvent.click(again);
  await within(broken).findByRole("img");
});

test("past months of accounts receivable are worked out anew after a question, and the graph is read again", async () => {
  answers["POST /graphs/AccountsReceivable/Reset"] = () => ({});
  await start();
  await drawing("Production - Last 12 Months");
  // It is a part of arranging the graphs.
  press("Setup");
  await screen.findByLabelText("Name of this tab");
  const count = (name: string) => asked.filter((one) => one.name === name).length;
  const run = "POST /reports/Graph.AccountsReceivable/Run";
  const before = count(run);
  const reset = async (button: string) => {
    press("More for this tab");
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Reset Accounts Receivable/ }));
    press(button, await screen.findByRole("dialog", { name: "Reset Accounts Receivable?" }));
  };
  await reset("Cancel");
  expect(count("POST /graphs/AccountsReceivable/Reset")).toBe(0);
  await reset("Reset");
  await waitFor(() => expect(count("POST /graphs/AccountsReceivable/Reset")).toBe(1));
  await waitFor(() => expect(count(run)).toBe(before + 1));
});

test("somebody looks at a graph another way, and nothing is saved", async () => {
  await start();
  await drawing("Income - Last 12 Months");
  await choose("Income - Last 12 Months", /^Look at It Another Way/);
  const panel = await screen.findByRole("complementary", { name: "Edit Graph" });
  await expectNoAxeFaults();
  pick(panel, "Quick Range", "Custom");
  expect(within(panel).getByLabelText<HTMLInputElement>("From").value).toBe("01/01/2026");
  pick(panel, "Quick Range", "Last 7 Days");
  pick(panel, "Group By", "Days");
  fireEvent.click(within(panel).getByLabelText("Pay Splits"));
  press("OK", panel);
  expect(await screen.findByText("Insurance payments, by day · changed for now")).toBeTruthy();
  await choose("Income - Last 12 Months", "As It Was");
  expect(screen.queryByText(/changed for now/)).toBeNull();
  expect(sent(`PUT ${group}`)).toEqual([]);
});

test("the practice's tabs are arranged and saved as a whole", async () => {
  const stored = ownTabs();
  answers[`GET ${group}`] = () => stored;
  await start();
  await drawing("Income by provider");
  press("Setup");
  expect(sent("POST /audit/trail/Lines")).toEqual([
    { Lines: [{ Kind: "WindowOpened", Window: "GraphicalReportSetup" }] },
  ]);
  press("Add a graph in row 2, column 1");
  fireEvent.click(await screen.findByRole("menuitem", { name: "New Patients" }));
  await drawing("New Patients");
  await expectNoAxeFaults();
  await choose("What is owed", "Move Left");
  await choose("New Patients", "Edit");
  const panel = await screen.findByRole("complementary", { name: "Edit Graph" });
  fireEvent.change(within(panel).getByLabelText(/^Chart Title/), { target: { value: " " } });
  press("OK", panel);
  expect(await within(panel).findByText("Enter a title.")).toBeTruthy();
  fireEvent.change(within(panel).getByLabelText(/^Chart Title/), { target: { value: "New faces" } });
  press("OK", panel);
  fireEvent.change(screen.getByLabelText("Name of this tab"), { target: { value: "Overview" } });

  // A second tab, whose name mustn't be taken already.
  press("Add Tab");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Empty Tab" }));
  await waitFor(() => expect(location.search).toBe("?tab=2"));
  fireEvent.change(screen.getByLabelText("Name of this tab"), { target: { value: "overview" } });
  press("Save");
  expect(await screen.findByText('Two tabs have the name "overview".')).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Name of this tab"), { target: { value: "Empty" } });
  press("Save");
  await waitFor(() => expect(sent(`PUT ${group}`)).toHaveLength(1));
  const { Items } = sent(`PUT ${group}`)[0] as unknown as {
    Items: { DashboardTabName: string; Cells: { CellRow: number; CellColumn: number; CellSettings: string }[] }[];
  };
  expect(Items.map(({ DashboardTabName }) => DashboardTabName)).toEqual(["Overview", "Empty"]);
  const at = (row: number, column: number) =>
    Items[0]?.Cells.find(({ CellRow, CellColumn }) => CellRow === row && CellColumn === column)?.CellSettings;
  expect(at(1, 0)).toContain("What is owed");
  expect(at(1, 1)).toContain("New faces");
  await waitFor(() => expect(screen.queryByLabelText("Name of this tab")).toBeNull());
});

test("what one changed is asked about before it is thrown away", async () => {
  await start();
  press("Setup");
  await choose("Income - Last 12 Months", "Delete This Column");
  fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
  await waitFor(() => expect(screen.queryByText("New Patients - Last 12 Months")).toBeNull());
  press("Cancel");
  fireEvent.click(await screen.findByRole("button", { name: "Discard" }));
  await card("New Patients - Last 12 Months");
  expect(sent(`PUT ${group}`)).toEqual([]);
});

test("the page on paper", async () => {
  const print = vi.fn();
  vi.stubGlobal("print", print);
  await start();
  await drawing("New Patients - Last 12 Months");
  await drawing("Accounts Receivable - Last 12 Months");
  press("Print Page");
  await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  const paper = document.querySelector("[data-paper]");
  expect(paper?.querySelectorAll("svg")).toHaveLength(6);
  expect(paper?.textContent).toContain("Graphic Reports - Practice Defaults");
  fireEvent(window, new Event("afterprint"));
  await waitFor(() => expect(document.querySelector("[data-paper]")).toBeNull());
});

test("an arrangement that a colleague saves meanwhile isn't written over unseen", async () => {
  const stored = ownTabs();
  answers[`GET ${group}`] = () => stored;
  await start();
  await drawing("Income by provider");
  press("Setup");
  fireEvent.change(screen.getByLabelText("Name of this tab"), { target: { value: "Overview" } });
  await savesMeanwhile({
    read: new RegExp(`^GET ${group}$`),
    write: new RegExp(`^PUT ${group}$`),
    change: (one) => one,
    seen: () => screen.getByText(/Someone else changed this just now/),
    save: () => press("Save"),
  });
});
