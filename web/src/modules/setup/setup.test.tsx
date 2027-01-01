// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup itself with its search, and Definitions, against the made-up settings.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { moved } from "./EditList";
import { find, groupAt, groupsOf, marked } from "./entries";
import { openAt } from "./testing";

giveSizes();

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const names = () =>
  within(screen.getByRole("table", { name: "Appt Confirmed" }))
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.querySelector("td:nth-child(2)")?.textContent);
const panel = () => within(screen.getByRole("complementary"));

test("the old groups in their old order, and what is beside a page", () => {
  const [first, second] = groupsOf("Setup");
  expect(first?.title).toBe("The practice");
  expect(first?.entries.map(({ name }) => name)).toContain("Definitions");
  expect(second?.title).toBe("Appointments");
  expect(groupAt("/setup/appointments/operatories")?.title).toBe("Appointments");
  expect(groupAt("/setup/definitions/adj-types")?.title).toBe("The practice");
  expect(groupAt("/nowhere")).toBeUndefined();
  expect(second?.entries.find(({ name }) => name === "Operatories")?.isBuilt).toBe(true);
});

test("finding a setting by old and new words", () => {
  expect(find("operatories")[0]).toMatchObject({ name: "Operatories", where: "Setup > Appointments" });
  expect(find("appt confirmed")[0]).toMatchObject({ address: "/setup/definitions/appt-confirmed" });
  // By what is said about it too.
  expect(find("email bill").map(({ name }) => name)).toContain("Billing Types");
  expect(find("  ")).toEqual([]);
  expect(
    marked("Appt Confirmed", "con ap")
      .map(({ text, isFound }) => (isFound ? `[${text}]` : text))
      .join(""),
  ).toBe("[Ap]pt [Con]firmed");
});

test("moving a row", () => {
  expect(moved([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
  expect(moved([1, 2, 3], 2, 0)).toEqual([3, 1, 2]);
  const keys = [1, 2, 3];
  expect(moved(keys, 0, -1)).toBe(keys);
  expect(moved(keys, 1, 3)).toBe(keys);
});

test("all of Setup, and its search", async () => {
  openAt("/setup");
  await screen.findByRole("heading", { level: 1, name: "Setup" });
  expect(screen.getByRole("link", { name: "Operatories" }).getAttribute("href")).toBe(
    "/setup/appointments/operatories",
  );
  await expectNoAxeFaults();
  fireEvent.change(screen.getByRole("searchbox", { name: "Find a setting" }), { target: { value: "confirmed" } });
  await screen.findByRole("region", { name: "Pages" });
  await expectNoAxeFaults();
  // What is gone says why.
  const field = screen.getByRole("searchbox", { name: "Find a setting" });
  fireEvent.change(field, { target: { value: "zoom" } });
  expect(await screen.findByText(/the browser zooms/)).toBeTruthy();
  fireEvent.change(field, { target: { value: "confirmed" } });
  fireEvent.click(
    within(await screen.findByRole("region", { name: "Pages" })).getByRole("link", { name: "Appt Confirmed" }),
  );
  await screen.findByRole("table", { name: "Appt Confirmed" });
  expect(screen.queryByRole("region", { name: "Pages" })).toBeNull();
});

test("the search finds a field of any page, also for who may not change it", async () => {
  openAt("/setup", { has: [] });
  await screen.findByRole("heading", { level: 1, name: "Setup" });
  const field = screen.getByRole("searchbox", { name: "Find a setting" });
  fireEvent.change(field, { target: { value: "waiting room name" } });
  const link = await screen.findByRole("link", { name: "Waiting Room Name Format" });
  expect(link.getAttribute("href")).toBe("/setup/appointments/appointment-views");
  const row = link.closest("li") as HTMLElement;
  expect(within(row).getByText("Setup > Appointments > Appointment Views")).toBeTruthy();
  expect(await within(row).findByText('You need the permission "Setup".')).toBeTruthy();
  // What the server keeps comes from its own list.
  fireEvent.change(field, { target: { value: "waiting contact amber" } });
  const kept = await screen.findByRole("link", { name: "Show a waiting contact amber after" });
  expect(kept.getAttribute("href")).toBe("/setup/crm");
  await expectNoAxeFaults();
});

test("a name is changed in its row", async () => {
  const { last } = openAt("/setup/definitions/appt-confirmed");
  await screen.findByRole("table", { name: "Appt Confirmed" });
  expect(names()).toHaveLength(7);
  await expectNoAxeFaults();
  press(/^Name of Texted/);
  const field = screen.getByRole("textbox", { name: "Name of Texted" });
  expect(document.activeElement).toBe(field);
  fireEvent.change(field, { target: { value: " " } });
  fireEvent.keyDown(field, { key: "Enter" });
  await screen.findByText("Name required.");
  fireEvent.change(field, { target: { value: "Text sent" } });
  fireEvent.keyDown(field, { key: "Enter" });
  await waitFor(() => expect(names()).toContain("Text sent"));
  expect(last("PUT /api/v1/definitions/{}")).toMatchObject({
    body: { ItemName: "Text sent" },
    ifMatch: expect.any(String),
  });
});

test("what is in use is asked about before it is hidden", async () => {
  const { last } = openAt("/setup/definitions/appt-confirmed");
  await screen.findByRole("table", { name: "Appt Confirmed" });
  fireEvent.click(screen.getByRole("switch", { name: "Hidden: Confirmed" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText(/currently in use/)).toBeTruthy();
  fireEvent.click(dialog.getByRole("button", { name: "Continue" }));
  await waitFor(() =>
    expect(screen.getByRole("switch", { name: "Hidden: Confirmed" }).getAttribute("aria-checked")).toBe("true"),
  );
  expect(last("PUT /api/v1/definitions/{}")?.query).toEqual({ Confirm: "definition_in_use" });
});

test("the order, by key", async () => {
  const { last } = openAt("/setup/definitions/appt-confirmed");
  await screen.findByRole("table", { name: "Appt Confirmed" });
  fireEvent.keyDown(screen.getByRole("button", { name: /^Move Texted/ }), { key: "ArrowUp", altKey: true });
  await waitFor(() => expect(names()?.slice(0, 3)).toEqual(["Unconfirmed", "Texted", "Left message"]));
  expect(last("POST /api/v1/definitions/SetOrder")?.body).toEqual({
    Category: "ApptConfirmed",
    DefNums: [3001, 3003, 3002, 3004, 3005, 3006, 3007],
  });
});

test("an image category: only one can keep the statements", async () => {
  const { last } = openAt("/setup/definitions/image-categories");
  await screen.findByRole("table", { name: "Image Categories" });
  press("What can be done with Letters");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));
  await screen.findByRole("heading", { name: "Edit Definition" });
  expect(panel().getByText(/Now: Statements\./)).toBeTruthy();
  fireEvent.click(panel().getByLabelText("Statements"));
  fireEvent.click(panel().getByLabelText("Lab Cases"));
  await expectNoAxeFaults();
  press("Save");
  await screen.findByText("Letters is saved.");
  // The one chosen last took the place of the one before.
  expect(last("PUT /api/v1/definitions/{}")?.body).toEqual({ ItemValue: "XB" });
});

test("a new image category is offered for claims from the beginning", async () => {
  const { last } = openAt("/setup/definitions/image-categories");
  await screen.findByRole("table", { name: "Image Categories" });
  press("Add");
  await screen.findByRole("heading", { name: "New Definition" });
  fireEvent.change(panel().getByLabelText(/^Name/), { target: { value: "For claims" } });
  fireEvent.click(panel().getByRole("switch", { name: /^Show when attaching/ }));
  expect(last("POST /api/v1/definitions/{}/ShowForClaimAttach")).toBeUndefined();
  press("Save");
  await screen.findByText("For claims is saved.");
  expect(last("POST /api/v1/definitions/{}/ShowForClaimAttach")?.body).toEqual({ IsShown: true });
});

test("a new one", async () => {
  const { last } = openAt("/setup/definitions/adj-types");
  await screen.findByRole("table", { name: "Adj Types" });
  press("Add");
  await screen.findByRole("heading", { name: "New Definition" });
  fireEvent.change(panel().getByLabelText(/^Name/), { target: { value: "Made-up write-off" } });
  press("Save");
  await panel().findByText("Valid values are +, -, or dp.");
  fireEvent.change(panel().getByLabelText("Type"), { target: { value: "1" } });
  press("Save");
  await screen.findByText("Made-up write-off is saved.");
  expect(last("POST /api/v1/definitions")?.body).toEqual({
    Category: "AdjTypes",
    ItemName: "Made-up write-off",
    ItemValue: "-",
  });
});

test("without the permission one reads", async () => {
  openAt("/setup/definitions/appt-confirmed", { has: ["Setup"] });
  await screen.findByRole("table", { name: "Appt Confirmed" });
  expect(screen.queryByRole("button", { name: /^Name of/ })).toBeNull();
  expect(screen.getByRole("button", { name: "Add" }).getAttribute("aria-disabled")).toBe("true");
  await expectNoAxeFaults();
});
