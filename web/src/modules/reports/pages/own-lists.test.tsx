// SPDX-License-Identifier: AGPL-3.0-or-later
// The reports of the accounts, routing slips, supplies, and lists with columns and conditions of one's own.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { slips, supplyUsage } from "../made-up/own-lists.mjs";
import { definitionList, run } from "../made-up/runs.mjs";
import { storedTime } from "../own-lists";
import { type Answers, type Asked, serve } from "../testing";

giveSizes();

let asked: Asked[];
let answers: Answers;
let granted: string[];
const today = "2027-01-12";
const sent = (name: string) => asked.filter((one) => one.name === name).map(({ body }) => body);

beforeEach(() => {
  cleanup();
  granted = ["Reports", "UserQuery", "Accounting", "ChartModule", "FamilyModule"];
  answers = {
    "GET /reports": definitionList,
    "POST /records/Names": ({ Records }) => ({
      References: (Records as { Num: number }[]).map((one) => ({ ...one, Name: `Sample, Person ${one.Num}` })),
    }),
  };
  for (const { Report } of definitionList().Items)
    answers[`POST /reports/${Report}/Run`] = (body) => run(Report, body, today);
  asked = serve(
    () => granted.map((PermType) => ({ PermType })),
    () => answers,
    {
      Prefs: [
        { PrefName: "EasyNoClinics", ValueString: "1" },
        { PrefName: "ShowFeatureEhr", ValueString: "1" },
      ],
    },
  );
});

const start = async (address: string, title: string) => {
  history.replaceState(null, "", address);
  render(<Frame />);
  await screen.findByRole("heading", { level: 1, name: title });
};
const press = (name: string, area: HTMLElement = document.body) =>
  fireEvent.click(within(area).getByRole("button", { name }));
/** Chooses in a list by the words. */
const pick = (area: HTMLElement, label: string, words: string) => {
  const list = within(area).getByLabelText<HTMLSelectElement>(label);
  fireEvent.change(list, { target: { value: within(list).getByText<HTMLOptionElement>(words).value } });
};
const texts = (grid: HTMLElement) =>
  within(grid)
    .getAllByRole("row")
    .slice(1)
    .map(
      (row) =>
        within(row)
          .queryAllByRole("gridcell")
          .map(({ textContent }) => textContent) as string[],
    );

test("the balance sheet: its three parts with their sums, the net income by words, and both sides", async () => {
  await start("/reports/balance-sheet", "Balance Sheet");
  const equity = await screen.findByRole("grid", { name: "Equity" });
  expect(sent("POST /reports/BalanceSheet/Run")).toEqual([{ Wait: 2 }]);
  expect(within(equity).getByText("Net income of this year")).toBeTruthy();
  expect(screen.getByText("Total (Equity + Liabilities)").nextSibling?.textContent).toBe("60,240.50");
  await expectNoAxeFaults();
});

test("the general ledger has each account above its entries, and keeps their order", async () => {
  await start("/reports/general-ledger", "General Ledger");
  const ledger = await screen.findByRole("grid", { name: "General Ledger" });
  expect(within(ledger).getByText("Checking (2)")).toBeTruthy();
  expect(within(ledger).queryByText("Description")).toBeNull();
  expect(texts(ledger).some((cells) => cells.includes("1021") && cells.includes("9,240.00"))).toBe(true);
  await expectNoAxeFaults();
});

test("the reports of the accounts stand in the list only for who may see the accounts", async () => {
  await start("/reports", "Reports");
  expect(await screen.findByRole("link", { name: "Profit and Loss" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Patient List" })).toBeTruthy();
  cleanup();
  granted = ["Reports"];
  await start("/reports", "Reports");
  await screen.findByRole("link", { name: "Supply Usage" });
  expect(screen.queryByText("Profit and Loss")).toBeNull();
});

test("supplies of the month before, by item and by procedure code", async () => {
  answers["GET /supplyledgers/UsageReport"] = ({ GroupBy }) => supplyUsage(String(GroupBy));
  await start("/reports/supply-usage", "Supply Usage");
  const grid = await screen.findByRole("grid", { name: "Supply Usage" });
  expect(within(grid).getByText("1,200")).toBeTruthy();
  expect(within(grid).getByText("293.23")).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("radio", { name: "By procedure code" }));
  expect(await screen.findAllByText("EX001")).toHaveLength(2);
  expect(location.search).toBe("?by=code");
});

test("routing slips: the day's visits by name, and a slip for each on paper", async () => {
  answers["POST /sheets/FillMany"] = ({ AptNums }) => slips(AptNums as number[]);
  const print = vi.fn();
  vi.stubGlobal("print", print);
  await start("/reports/routing-slips", "Routing Slips");
  expect(await screen.findByText("Sample, Person 912")).toBeTruthy();
  await act(async () => press("Print"));
  await waitFor(() => expect(print).toHaveBeenCalled());
  expect(sent("POST /sheets/FillMany")).toEqual([{ BuiltIn: "RoutingSlip", AptNums: [840, 841, 842] }]);
  expect(sent("POST /audit/trail/Printing")).toEqual([
    { Kind: "SheetBatch", Action: "Previewed", Name: "Routing Slip" },
  ]);
  expect(document.querySelector("[data-paper]")?.textContent).toBe("Visit 840Visit 841Visit 842");
  act(() => void window.dispatchEvent(new Event("afterprint")));
  await waitFor(() => expect(document.querySelector("[data-paper]")).toBeNull());
});

test("a list of patients is made once its columns are chosen, and its conditions never stand in the address", async () => {
  await start("/reports/patients-raw", "Patients - Raw");
  expect(await screen.findByRole("heading", { name: "Choose at least one column." })).toBeTruthy();
  expect(sent("POST /reports/PatientsRaw/Run")).toEqual([]);
  fireEvent.click(screen.getAllByRole("button", { name: "Choices" })[0] as HTMLElement);
  const panel = await screen.findByRole("complementary", { name: "Choices" });
  expect(within(panel).queryByLabelText("SSN")).toBeNull();
  fireEvent.click(within(panel).getByLabelText("Last Name"));
  fireEvent.click(within(panel).getByLabelText("Guarantor"));
  press("Add a condition", panel);
  pick(panel, "Field", "Last Name");
  press("OK", panel);
  expect(await within(panel).findByText("Enter a value.")).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.change(within(panel).getByRole("textbox", { name: /^Last Name/ }), {
    target: { value: "Mock" },
  });
  press("OK", panel);
  const grid = await screen.findByRole("grid", { name: "Patients - Raw" });
  expect(sent("POST /reports/PatientsRaw/Run")).toEqual([
    {
      Wait: 2,
      Options: {
        Fields: ["LName", "Guarantor", "GuarantorFullName"],
        Where: [{ Field: "LName", Compare: "Contains", Values: ["Mock"] }],
      },
    },
  ]);
  expect(within(grid).getAllByText("Stencil, Dan").length).toBeGreaterThan(0);
  expect(screen.getByText("Last Name contains Mock")).toBeTruthy();
  expect(location.search).toBe("?Fields=LName%2CGuarantor");
});

test("the patient list has a column for each condition, and is counted once for the measures", async () => {
  answers["POST /ehrmeasureevents"] = (body) => body;
  await start("/reports/patient-list", "Patient List");
  expect(await screen.findByRole("heading", { name: "Set at least one condition." })).toBeTruthy();
  fireEvent.click(screen.getAllByRole("button", { name: "Choices" })[0] as HTMLElement);
  const panel = await screen.findByRole("complementary", { name: "Choices" });
  press("Add a condition", panel);
  pick(panel, "Field", "Lab Result");
  fireEvent.change(within(panel).getByLabelText(/^Lab Result/), { target: { value: "1004-1" } });
  fireEvent.change(within(panel).getByLabelText("Lab value"), { target: { value: "200" } });
  pick(panel, "The value", "is more than");
  press("OK", panel);
  expect((await screen.findAllByText("Lab Value: 1004-1")).length).toBeGreaterThan(0);
  expect(screen.getAllByText("11/04/2026 9:30 AM")).toHaveLength(2);
  await waitFor(() => expect(sent("POST /ehrmeasureevents")).toHaveLength(1));
  expect(sent("POST /ehrmeasureevents")[0]).toMatchObject({ EventType: "PatientList" });
});

test("a time as a lab has it", () => {
  expect(storedTime("2026")).toBe("01/01/2026");
  expect(storedTime("20261104")).toBe("11/04/2026");
  expect(storedTime("20261104000000")).toBe("11/04/2026");
  expect(storedTime("")).toBe("");
});
