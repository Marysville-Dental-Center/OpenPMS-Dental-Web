// SPDX-License-Identifier: AGPL-3.0-or-later
// What these pages put on paper: the line for the audit trail goes first, then the browser's print window opens over what stands on the page.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { giveSizes } from "../../ui/testing";
import { openAt } from "./testing";

giveSizes();
const has = [
  "ManageModule",
  "TimecardsEditAll",
  "Accounting",
  "AccountingCreate",
  "AccountingEdit",
  "EquipmentSetup",
  "MaintenanceSetup",
  "MaintenanceRecord",
  "CertificationEmployee",
  "CertificationSetup",
  "Setup",
];
const print = vi.fn();
beforeEach(() => {
  print.mockClear();
  vi.stubGlobal("print", print);
});

const papers = () => [...document.querySelectorAll<HTMLElement>("body > [data-paper]")];
const logged = ({ asked }: ReturnType<typeof openAt>) =>
  asked.filter(({ name }) => name === "POST /audit/trail/Printing").map(({ body }) => body);
/** It waits for the list. */
const pressPrint = async () => {
  const button = () => screen.getByRole("button", { name: "Print" });
  await waitFor(() => expect(button().getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(button());
};
const fromMenu = async (menu: string | RegExp, entry: string) => {
  // The menu of the page, and not that of the bar above it.
  fireEvent.click(await within(screen.getByRole("main")).findByRole("button", { name: menu }));
  fireEvent.click(await screen.findByRole("menuitem", { name: entry }));
};
const comes = async () => {
  await waitFor(() => expect(print).toHaveBeenCalledOnce());
  return papers().map((one) => one.textContent ?? "");
};

test("the equipment with its value, and nothing stays when the print window is closed", async () => {
  const page = openAt("/equipment", { has });
  await screen.findByRole("grid", { name: "Equipment" });
  await pressPrint();
  const [paper] = await comes();
  expect(paper).toMatch(/^Equipment List/);
  expect(paper).toMatch(/Total Est Value: \$[\d,.]+$/);
  expect(logged(page)).toEqual([{ Kind: "Equipment", Action: "Previewed" }]);
  fireEvent(window, new Event("afterprint"));
  await waitFor(() => expect(papers()).toHaveLength(0));
});

test("without the line for the audit trail nothing is printed", async () => {
  openAt("/equipment", {
    has,
    instead: ({ name }) => {
      if (name === "POST /audit/trail/Printing") throw new TypeError("Failed to fetch");
      return undefined;
    },
  });
  await screen.findByRole("grid", { name: "Equipment" });
  await pressPrint();
  await screen.findByText(/^Not printed\./);
  expect(print).not.toHaveBeenCalled();
});

test("a time card: the rows, what was changed by hand, and the sums in both formats", async () => {
  const page = openAt("/time-cards/1", { has });
  await screen.findByRole("grid", { name: "Time Card" });
  await pressPrint();
  const [paper = ""] = await comes();
  expect(paper).toMatch(/Time Card, \d\d\/\d\d\/\d{4} to/);
  expect(paper).toMatch(/Regular Time: \d+:\d\d \(\d+\.\d\d\)/);
  expect(paper).toContain("Protected Leave: ");
  expect(logged(page)).toEqual([{ Kind: "TimeCard", EmployeeNum: 1, Action: "Previewed" }]);
});

test("all time cards, each on a sheet of its own with one line in the audit trail; the grid by itself", async () => {
  const page = openAt("/time-cards", { has });
  const grid = await screen.findByRole("grid", { name: "Time Cards" });
  await within(grid).findAllByRole("row");
  const cards = () => page.asked.filter(({ name }) => name === "GET /clockevents/Timecard").length;
  fireEvent.click(screen.getByRole("button", { name: "Print All" }));
  const all = await comes();
  expect(all.length).toBeGreaterThan(1);
  expect(cards()).toBe(all.length);
  expect(logged(page)).toEqual([{ Kind: "TimeCards", Action: "Previewed" }]);
  fireEvent(window, new Event("afterprint"));
  print.mockClear();
  await fromMenu("More for time cards", "Print Grid");
  const [paper] = await comes();
  expect(paper).toMatch(/^Pay Period: .*Paycheck Date: /);
  expect(logged(page).at(-1)).toEqual({ Kind: "TimeCardGrid", Action: "Previewed" });
});

test("one card that can't be read stops them all", async () => {
  let count = 0;
  openAt("/time-cards", {
    has,
    instead: ({ name }) => {
      if (name !== "GET /clockevents/Timecard") return undefined;
      count += 1;
      if (count === 2) throw new TypeError("Failed to fetch");
      return undefined;
    },
  });
  await screen.findByRole("grid", { name: "Time Cards" });
  fireEvent.click(await screen.findByRole("button", { name: "Print All" }));
  await screen.findByText(/^Nothing is printed\./);
  expect(print).not.toHaveBeenCalled();
});

test("supplies, what is needed, and an order with its supplier", async () => {
  const page = openAt("/supplies", { has });
  await screen.findByRole("grid", { name: "Supplies" });
  const [list, needed] = await screen.findAllByRole("button", { name: "Print" });
  fireEvent.click(list as HTMLElement);
  expect((await comes())[0]).toMatch(/^Supply ListDate: /);
  fireEvent(window, new Event("afterprint"));
  print.mockClear();
  fireEvent.click(needed as HTMLElement);
  expect((await comes())[0]).toMatch(/^Supplies Needed/);
  expect(logged(page).map(({ Kind }) => Kind)).toEqual(["SupplyList", "SuppliesNeeded"]);
});

test("the maintenance board, the history of an account, and certifications", async () => {
  const board = openAt("/maintenance", { has });
  await screen.findByRole("grid", { name: "Maintenance" });
  await fromMenu("More", "Print");
  expect((await comes())[0]).toMatch(/^Maintenance Board\d+ overdue, \d+ due soon/);
  expect(logged(board)[0]).toMatchObject({ Kind: "MaintenanceBoard" });
  print.mockClear();
  const account = openAt("/accounting?account=1", { has });
  await screen.findByRole("grid", { name: /^Transaction History of/ });
  await fromMenu("More", "Print");
  expect((await comes())[0]).toMatch(/^Checking Account \(Asset\)/);
  expect(logged(account)[0]).toMatchObject({ Kind: "AccountHistory", AccountNum: 1 });
  print.mockClear();
  const certs = openAt("/certifications?view=complete", { has });
  await pressPrint();
  expect((await comes())[0]).toMatch(/^Certifications Completed/);
  expect(logged(certs)[0]).toMatchObject({ Kind: "Certifications" });
});
