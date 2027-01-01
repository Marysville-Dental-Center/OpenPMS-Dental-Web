// SPDX-License-Identifier: AGPL-3.0-or-later
// Settings that the server keeps: what is typed, what is sent, and the page of the CRM made of them.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults } from "../../ui/testing";
import { canSet, type Entry, faultsOf, groupsOf, read, storedOf, wordsOf } from "./server-settings/part";
import { openAt } from "./testing";

const entry = (Type: Entry["Type"], more: Partial<Entry> = {}): Entry => ({
  Key: "Comm.A",
  Part: "Comm",
  Group: "One",
  Order: 1,
  Label: "A",
  Kind: "Setting",
  Type,
  ...more,
});

test("each type is read from what is typed", () => {
  const number = entry("Integer", { Minimum: 1, Maximum: 60, Unit: "minutes" });
  expect(read(number, "15")).toEqual({ value: 15 });
  expect(read(number, "0")).toEqual({ fault: "At least 1 minutes." });
  expect(read(number, "61")).toEqual({ fault: "At most 60 minutes." });
  expect(read(number, "1.5")).toEqual({ fault: "A whole number is needed." });
  expect(read(number, "")).toEqual({ fault: "It can't be blank." });
  expect(read({ ...number, IsNullable: true }, "")).toEqual({ value: null });
  expect(read(entry("Duration"), "1:30")).toEqual({ value: "01:30:00" });
  expect(read(entry("Duration"), "90")).toHaveProperty("fault");
  expect(read(entry("Text", { MaxLength: 3 }), "abcd")).toHaveProperty("fault");
  expect(read(entry("TextList"), [" a ", "", "b"])).toEqual({ value: ["a", "b"] });
  expect(read(entry("TextList"), ["a", "A"])).toEqual({ fault: "One of them is there twice." });
  expect(read(entry("ReferenceList", { MaxItems: 1 }), [1, 2])).toEqual({ fault: "At most 1." });
  expect(read(entry("Reference"), null)).toEqual({ fault: "Choose one." });
});

test("what the page shows, and what it can change", () => {
  const all = [entry("Text", { Group: "Two", Order: 2 }), entry("Integer", { Kind: "Constant" }), entry("Boolean")];
  expect(groupsOf(all).map(({ title }) => title)).toEqual(["Two", "One"]);
  expect(canSet(entry("ProcedureCodeGroups"))).toBe(false);
  expect(canSet(entry("Reference", { ReferenceKind: "Carrier" }))).toBe(true);
  expect(canSet(entry("Text", { Kind: "Derived" }))).toBe(false);
  expect(storedOf(entry("Integer", { Default: 4 }), {})).toBe(4);
  expect(storedOf(entry("Integer", { Kind: "Derived", Value: 7 }), { "Comm.A": 1 })).toBe(7);
  const name = () => "Fran";
  expect(wordsOf(entry("ReferenceList"), [1, 2], name)).toBe("Fran, Fran");
  expect(wordsOf(entry("Integer", { Unit: "days" }), 1200, name)).toBe("1,200 days");
  expect(wordsOf(entry("ProcedureCodeGroups"), [{ Name: "Crowns" }, { Name: "Bridges" }], name)).toBe(
    "Crowns, Bridges",
  );
  expect(faultsOf([{ field: "Comm.A[2].Name", message: "No." }, { field: "Other" }], ["Comm.A"])).toEqual({
    "Comm.A": "No.",
  });
});

const field = (label: string | RegExp) => screen.getByLabelText<HTMLInputElement>(label);

test("the CRM's settings are saved together, only those that were changed", async () => {
  const { last, asked } = openAt("/setup/crm", { has: ["Setup"] });
  await screen.findByRole("heading", { name: "CRM Setup" });
  const amber = await screen.findByLabelText(/waiting contact amber/);
  expect(screen.queryByText("Longest text")).toBeNull();
  expect(screen.getByText(/It is set in Setup > Practice/)).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.change(amber, { target: { value: "x" } });
  expect(screen.getByText(/Was: 20 minutes/)).toBeTruthy();
  fireEvent.change(screen.getByPlaceholderText("Another one"), { target: { value: "Drove by" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  const bar = screen.getByRole("region", { name: "What you changed" });
  expect(within(bar).getByText("2 changed")).toBeTruthy();
  fireEvent.click(within(bar).getByRole("button", { name: "Save" }));
  expect(await screen.findByText("A whole number is needed.")).toBeTruthy();
  expect(asked.some(({ name }) => name.startsWith("PUT"))).toBe(false);
  fireEvent.change(field(/waiting contact amber/), { target: { value: "15" } });
  fireEvent.click(within(bar).getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(last("PUT /api/v1/settings/values")).toMatchObject({
      query: { Part: "Comm" },
      body: { Values: { "Comm.Inbox.AmberAfter": 15, "Comm.LeadSources": ["Search", "Friend or family", "Drove by"] } },
    }),
  );
  expect(last("PUT /api/v1/settings/values")?.ifMatch).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole("region", { name: "What you changed" })).toBeNull());
});

test("what the server doesn't take is said at its setting", async () => {
  openAt("/setup/crm", { has: ["Setup"] });
  fireEvent.change(await screen.findByLabelText(/red \(overdue\)/), { target: { value: "5" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("Later than amber.")).toBeTruthy();
  expect(field(/red \(overdue\)/).value).toBe("5");
});

test("without the right the settings can be read", async () => {
  openAt("/setup/crm", { has: [] });
  const amber = await screen.findByLabelText<HTMLInputElement>(/waiting contact amber/);
  expect(amber.readOnly).toBe(true);
  expect(amber.value).toBe("20 minutes");
  expect(screen.getAllByText(/may look at it only/)).toHaveLength(1);
});
