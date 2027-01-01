// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { openAt } from "./testing";

giveSizes();
const rowOf = (name: string) => screen.findByRole("row", { name: new RegExp(name) });
const mark = async (name: string) =>
  fireEvent.pointerDown((await rowOf(name)).firstElementChild as Element, { pointerType: "mouse", button: 0 });
const names = () =>
  within(screen.getByRole("grid", { name: "Employees" }))
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.textContent);

test("everybody stands there with their status, and one's own clock is open", async () => {
  openAt("/manage");
  await rowOf("Kai Pattern");
  expect(await screen.findByRole("button", { name: "Clock Out" })).toBeTruthy();
  expect(names()).toHaveLength(9);
  expect(screen.queryByText("Old Hand")).toBeNull();
  await expectNoAxeFaults(document.body);
});

test("another's clock: marked in the list, punched, and the list shows the new status", async () => {
  const { of, hear } = openAt("/manage");
  await mark("Otto Testman");
  fireEvent.click(await screen.findByRole("button", { name: "Clock In" }));
  await screen.findByText(/^Clocked in at/);
  expect(of("POST /clockevents/Punch")[0]?.body).toMatchObject({ EmployeeNum: 8, Punch: "In" });
  hear("employee.updated", { Key: 8 });
  await waitFor(async () => expect((await rowOf("Otto Testman")).textContent).toContain("Working"));
});

test("with the security of time cards another's clock names the permission; without it anybody may", async () => {
  openAt("/manage", { has: ["ManageModule"] });
  await mark("Otto Testman");
  await screen.findAllByText(/Edit All Time Cards/);
  expect(screen.queryByRole("button", { name: "Clock In" })).toBeNull();

  openAt("/manage", { has: ["ManageModule"], prefs: { ClockEventAllowBreak: "1" } });
  await mark("Otto Testman");
  expect(await screen.findByRole("button", { name: "Clock In" })).toBeTruthy();
});

test("View Schedule is that of the marked employees, one or several", async () => {
  openAt("/manage");
  await mark("Otto Testman");
  const ways = () => screen.findByRole("link", { name: "View Schedule" });
  await screen.findByRole("button", { name: "Clock In" });
  expect((await ways()).getAttribute("href")).toMatch(/^\/appointments\/schedules\?employees=8&providers=\d*$/);
  fireEvent.pointerDown((await rowOf("Kai Pattern")).firstElementChild as Element, {
    pointerType: "mouse",
    button: 0,
    ctrlKey: true,
  });
  await screen.findByText("2 employees are marked. Select one to clock in or out.");
  expect((await ways()).getAttribute("href")).toMatch(/\?employees=(\d+,8|8,\d+)&providers=/);
  expect(screen.queryByRole("button", { name: "Clock In" })).toBeNull();
  await expectNoAxeFaults(document.body);
});

test("the filters: by the beginning of the first name, and by whom they report to", async () => {
  openAt("/manage");
  await rowOf("Kai Pattern");
  fireEvent.change(screen.getByRole("searchbox", { name: "Filter by Name" }), { target: { value: "ot" } });
  await waitFor(() => expect(names()).toHaveLength(1));
  expect(screen.getByText("Select an employee to clock in or out.")).toBeTruthy();

  openAt("/manage?reports=5");
  await rowOf("Milo Stencil");
  expect(names()).toHaveLength(3);
});

test("Daily leads to the pages; what a practice doesn't use isn't there", async () => {
  openAt("/manage");
  const daily = within(await screen.findByRole("region", { name: "Daily" }));
  await rowOf("Kai Pattern");
  expect(daily.getByRole("button", { name: /Send Claims/ })).toBeTruthy();
  expect(daily.queryByRole("button", { name: /Collections/ })).toBeNull();
  expect(daily.queryByRole("button", { name: /Import Ins Plans/ })).toBeNull();
});
