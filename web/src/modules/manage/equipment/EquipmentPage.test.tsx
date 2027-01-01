// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { openAt } from "../testing";

giveSizes();
const has = ["EquipmentSetup", "EquipmentDelete"];
const grid = () => screen.findByRole("grid", { name: "Equipment" });
const openRow = async (text: string) => {
  const row = (await within(await grid()).findByText(text)).closest('[role="row"]');
  fireEvent.doubleClick(row?.firstElementChild as Element);
  // It is read first, with its version.
  await screen.findByRole("button", { name: "Save" });
  return within(screen.getByRole("complementary", { name: "Equipment" }));
};

test("the list, what was purchased, and the sum of the values", async () => {
  openAt("/equipment", { has });
  await within(await grid()).findByText("Old chair");
  expect(within(await grid()).getByText("4,900.00")).toBeTruthy();
  await expectNoAxeFaults(document.body);
  fireEvent.click(screen.getByRole("radio", { name: "Sold" }));
  await waitFor(() => expect(screen.queryByText("Curing light")).toBeNull());
  expect(window.location.search).toBe("?show=sold");
});

test("one piece is changed with the version that was read, and only what is different goes out", async () => {
  const { asked } = openAt("/equipment", { has });
  const panel = await openRow("Curing light");
  fireEvent.change(await panel.findByRole("textbox", { name: "Location" }), { target: { value: "Op 2" } });
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await within(await grid()).findByText("Op 2");
  const sent = asked.find(({ name }) => name === "PUT /equipments/92");
  expect(sent?.body).toEqual({ Location: "Op 2" });
  expect(sent?.headers.get("If-Match")).toMatch(/^"\d+"$/);
});

test("a new one has a serial number and today's day, and asks about a day ahead", async () => {
  const { of } = openAt("/equipment", { has });
  await grid();
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  const panel = within(await screen.findByRole("complementary", { name: "Add Equipment" }));
  await expectNoAxeFaults(document.body);
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await panel.findByText("Please enter a description.");
  fireEvent.change(panel.getByRole("textbox", { name: "Description" }), { target: { value: "Scaler" } });
  fireEvent.change(panel.getByRole("textbox", { name: "Date Purchased" }), { target: { value: "01/20/2027" } });
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  const question = within(await screen.findByRole("dialog"));
  expect(of("POST /equipments")).toHaveLength(0);
  fireEvent.click(question.getByRole("button", { name: "Save anyway" }));
  await waitFor(() => expect(of("POST /equipments")).toHaveLength(1));
  expect(of("POST /equipments")[0]?.body).toMatchObject({
    Description: "Scaler",
    DatePurchased: "2027-01-20",
    SerialNumber: expect.stringMatching(/^[1-9A-Y]{4}$/),
  });
});

test("without the permission the page names it", async () => {
  openAt("/equipment", { has: [] });
  await screen.findByText(/Equipment Setup/);
});
