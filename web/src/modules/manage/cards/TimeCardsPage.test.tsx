// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { openAt } from "../testing";

giveSizes();
const grid = () => screen.findByRole("grid", { name: "Time Cards" });
const rowOf = async (name: string) =>
  (await within(await grid()).findByText(name)).closest('[role="row"]') as HTMLElement;
const mark = async (name: string) =>
  fireEvent.pointerDown((await rowOf(name)).children[1] as Element, { pointerType: "mouse", button: 0, ctrlKey: true });
const period = { DateStart: "2027-01-03", DateEnd: "2027-01-16" };

test("everybody's hours, and in red who has to be corrected first", async () => {
  openAt("/time-cards");
  expect((await rowOf("Testman, Otto")).textContent).toContain("01/11/2027 : the employee did not clock out.");
  expect(screen.getByText("1 card to correct")).toBeTruthy();
  await expectNoAxeFaults(document.body);
  fireEvent.doubleClick((await rowOf("Dummy, Fran")).lastElementChild as Element);
  await screen.findByRole("heading", { name: "Time Card for Fran Dummy" });
  // The arrows there go in the order of this list.
  fireEvent.click(screen.getByRole("button", { name: "Next employee" }));
  await screen.findByRole("heading", { name: "Time Card for Ira Example" });
});

test("calculated for the marked ones, and for all only after a question", async () => {
  const { of } = openAt("/time-cards");
  const calculated = () => of("POST /clockevents/Calculate").map(({ body }) => body);
  await mark("Dummy, Fran");
  await mark("Testman, Otto");
  fireEvent.click(screen.getByRole("button", { name: "Daily" }));
  await screen.findByText(/Calculated: 1\. Not calculated:/);
  expect(calculated()).toEqual([{ ...period, EmployeeNums: [1, 8], Parts: ["Daily"] }]);
  await mark("Dummy, Fran");
  await mark("Testman, Otto");
  fireEvent.click(screen.getByRole("button", { name: "Weekly" }));
  const question = within(await screen.findByRole("dialog"));
  question.getByText("Would you like to run calculations for all employees?");
  fireEvent.click(question.getByRole("button", { name: "Calculate weekly" }));
  await waitFor(() => expect(calculated()).toHaveLength(2));
  expect(calculated()[1].EmployeeNums).toHaveLength(9);
});

test("hours by hand are cleared only for marked ones, and after a question", async () => {
  const { of } = openAt("/time-cards");
  await mark("Dummy, Fran");
  fireEvent.click(screen.getByRole("button", { name: "Clear Adjusts" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Clear Manual Adjusts" }));
  const question = within(await screen.findByRole("dialog"));
  question.getByText(/This cannot be undone/);
  expect(of("POST /clockevents/ClearCalculations")).toHaveLength(0);
  fireEvent.click(question.getByRole("button", { name: "Clear" }));
  await screen.findByText("The hours by hand are cleared.");
  expect(of("POST /clockevents/ClearCalculations")[0]?.body).toEqual({ ...period, EmployeeNums: [1], Which: "Manual" });
});

test("a file for the payroll, with what the service won't like about it", async () => {
  const files: string[] = [];
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }));
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    files.push(this.download);
  });
  openAt("/time-cards", { prefs: { ADPCompanyCode: "EX" } });
  await grid();
  for (const _ of [1, 2]) {
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Export ADP$/ }));
  }
  await screen.findByText(/File created: EPIEX_01\.CSV/);
  expect(screen.getByText(/Payroll ID must be between 51 and 999999/)).toBeTruthy();
  expect(files).toEqual(["EPIEX_00.CSV", "EPIEX_01.CSV"]);
  click.mockRestore();
});

test("without the permission the page names it, and reads nothing", async () => {
  const { of } = openAt("/time-cards", { has: ["ManageModule"] });
  await screen.findByText(/Edit All Time Cards/);
  expect(of("GET /clockevents/Manage")).toHaveLength(0);
});
