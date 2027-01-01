// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { definitionList, payTypes, run } from "../made-up/runs.mjs";
import { type Answers, type Asked, refuse, serve } from "../testing";

giveSizes();

let asked: Asked[];
let answers: Answers;
const today = "2027-01-12";
const runs = () => asked.filter(({ name }) => name.endsWith("/Run")).map(({ body }) => body);

beforeEach(() => {
  cleanup();
  answers = { "GET /reports": definitionList };
  for (const { Report } of definitionList().Items)
    answers[`POST /reports/${Report}/Run`] = (body) => run(Report, body, today);
  asked = serve(
    () => [{ PermType: "Reports" }, { PermType: "AccountModule" }],
    () => answers,
    {
      Providers: [
        { ProvNum: 1, Abbr: "EX", LName: "Example", FName: "Dana", ItemOrder: 0 },
        { ProvNum: 2, Abbr: "SA", LName: "Sample", FName: "Eli", ItemOrder: 1 },
        { ProvNum: 3, Abbr: "HID", LName: "Hidden", FName: "Flo", ItemOrder: 2, IsHiddenReport: true },
      ],
      Defs: [...payTypes],
      Prefs: [
        { PrefName: "EasyNoClinics", ValueString: "1" },
        { PrefName: "PracticeTitle", ValueString: "Example Dental" },
      ],
    },
  );
});

const start = async (address: string, title: string) => {
  history.replaceState(null, "", address);
  render(<Frame />);
  await screen.findByRole("heading", { level: 1, name: title });
};
const here = () => location.pathname + location.search;
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

test("the report is there at once, with its groups, and its choices in the address", async () => {
  await start("/reports/payments?from=2026-12-01&to=2026-12-31", "Daily Payments");
  const patients = await screen.findByRole("grid", { name: "Patient Payments" });
  expect(runs()).toEqual([{ DateFrom: "2026-12-01", DateTo: "2026-12-31", Wait: 2 }]);
  expect(within(patients).getByText("Cash: 4")).toBeTruthy();
  expect(screen.getByText("All providers")).toBeTruthy();
  expect(screen.getByText("As of 9:12 AM")).toBeTruthy();
  expect(screen.queryByText(/clinics/)).toBeNull();
  await expectNoAxeFaults();

  press("Later");
  await waitFor(() => expect(here()).toBe("/reports/payments?from=2027-01-01&to=2027-01-31"));
  await waitFor(() => expect(runs()).toHaveLength(2));
});

test("choices are made in the panel, and count after OK", async () => {
  await start("/reports/payments", "Daily Payments");
  await screen.findByRole("grid", { name: "Patient Payments" });
  expect(runs()).toEqual([{ Wait: 2 }]);
  press("Choices");
  const panel = await screen.findByRole("complementary", { name: "Choices" });
  // What the report took by itself stands there.
  expect((within(panel).getByLabelText("Show splits by provider separately") as HTMLInputElement).checked).toBe(true);
  expect(within(panel).queryByLabelText(/Hidden, Flo/)).toBeNull();
  await expectNoAxeFaults();
  fireEvent.click(within(panel).getByLabelText("SA - Sample, Eli"));
  fireEvent.click(within(panel).getByLabelText("Group by patient"));
  fireEvent.click(within(panel).getByLabelText("Cash"));
  expect(runs()).toHaveLength(1);
  fireEvent.click(within(panel).getByRole("button", { name: "OK" }));
  await waitFor(() => expect(runs()).toHaveLength(2));
  expect(runs()[1]).toMatchObject({
    ProvNums: [2],
    Options: { ByPatient: true, PatientPaymentTypes: [9303] },
  });
  expect(here()).toContain("providers=2");
  await waitFor(() => expect(screen.queryByText("All providers")).toBeNull());
  expect(screen.queryByRole("complementary", { name: "Choices" })).toBeNull();
});

test("the views of a report lie side by side, with the sums over all tables", async () => {
  await start("/reports/production-and-income", "Production and Income");
  await screen.findByRole("grid", { name: "Production and Income" });
  expect(runs()).toEqual([{ DateFrom: today, DateTo: today, Wait: 2 }]);
  expect(screen.getByText("Tot Prod")).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: "Annual" }));
  expect(await screen.findByText("Jan 2027")).toBeTruthy();
  expect(here()).toContain("View=Annual");
});

test("an entry of the menu with its own days leads to more options", async () => {
  await start("/reports/last-month?from=2020-01-01&to=2020-01-02", "Production and Income: Last Month");
  expect(await screen.findByText("12/01/2026 - 12/31/2026")).toBeTruthy();
  expect(runs()).toEqual([{ DateFrom: "2026-12-01", DateTo: "2026-12-31", Options: { View: "Monthly" }, Wait: 2 }]);
  press("More Options");
  await screen.findByRole("heading", { level: 1, name: "Production and Income" });
  expect(here()).toBe("/reports/production-and-income?View=Monthly&from=2026-12-01&to=2026-12-31");
});

test("a report that needs a word waits for it, and the word isn't in the address", async () => {
  await start("/reports/patient-notes", "Patient Notes");
  await screen.findByRole("heading", { name: "Enter the words to look for in the patients' notes." });
  expect(runs()).toEqual([]);
  fireEvent.click(screen.getAllByRole("button", { name: "Choices" }).at(-1) as HTMLElement);
  fireEvent.change(await screen.findByLabelText("Words in the notes"), { target: { value: "gate" } });
  fireEvent.keyDown(screen.getByLabelText("Words in the notes"), { key: "Enter" });
  expect(await screen.findByText(/Gate code/)).toBeTruthy();
  expect(runs()).toEqual([{ Text: "gate", Wait: 2 }]);
  expect(here()).toBe("/reports/patient-notes");
});

test("printing is entered first, and the paper has every row", async () => {
  let paper: string | null | undefined;
  const print = vi.fn(() => {
    paper = document.querySelector("[data-paper]")?.textContent;
  });
  vi.stubGlobal("print", print);
  await start("/reports/aging", "Aging of Accounts Receivable");
  await screen.findByRole("grid", { name: "Aging of Accounts Receivable" });
  press("Print");
  await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  expect(asked.at(-1)).toEqual({
    name: "POST /audit/trail/Printing",
    body: { Kind: "Report", Report: "AgingAR", Action: "Previewed" },
  });
  expect(paper).toContain("Example Dental");
  expect(paper).toContain("As of 01/12/2027");
  expect(document.querySelectorAll("[data-paper] tbody tr")).toHaveLength(25);
  window.dispatchEvent(new Event("afterprint"));
  await waitFor(() => expect(document.querySelector("[data-paper]")).toBeNull());

  answers["POST /audit/trail/Printing"] = () => refuse(503, "audit_unavailable");
  press("Print");
  expect(await screen.findByText(/Not printed/)).toBeTruthy();
  expect(print).toHaveBeenCalledTimes(1);
});

test("the file has the name of the report and its period", async () => {
  const kept: { name: string; text: Promise<string> }[] = [];
  let last: Blob | undefined;
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    last = blob as Blob;
    return "blob:x";
  });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    if (last) kept.push({ name: this.download, text: last.text() });
  });
  await start("/reports/payments?from=2026-12-01&to=2026-12-31", "Daily Payments");
  await screen.findByRole("grid", { name: "Patient Payments" });
  press("Export");
  fireEvent.click(screen.getByRole("menuitem", { name: "For a spreadsheet (.csv)" }));
  expect(kept[0]?.name).toBe("Daily Payments 12-01-2026 - 12-31-2026.csv");
  expect(await kept[0]?.text).toContain('"Check: 5"');
  expect(await screen.findByText(/The file is on this computer now/)).toBeTruthy();
});

test("a double click opens the patient's account", async () => {
  await start("/reports/aging", "Aging of Accounts Receivable");
  fireEvent.doubleClick((await screen.findAllByText("Blank, Finn"))[0] as HTMLElement);
  await waitFor(() => expect(here()).toBe("/patients/913/account"));
});

test("what can't be done says why", async () => {
  answers["POST /reports/Payments/Run"] = () => refuse(403, "not_granted", { Permissions: ["Reports"] });
  await start("/reports/payments", "Daily Payments");
  expect(await screen.findByText('You need the permission "Reports".')).toBeTruthy();
  expect(screen.getByRole("button", { name: "Print" }).getAttribute("aria-disabled")).toBe("true");
  cleanup();
  history.replaceState(null, "", "/reports/referred-procedure-tracking");
  render(<Frame />);
  expect(await screen.findByText("This report isn't here yet")).toBeTruthy();
});
